import {discovery,library,changeSkill} from "./skill-library.js";
import {settingsSchema,getSettings,saveSettings,contextFor,requireTeammate} from './office-settings.js';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {database} from './access-store.js';
import {requireSession,requireWorkspace} from './access.js';
import {failure,HttpError,json,readJson,sameOrigin} from './http.js';

const stages=['Draft a two-sentence agenda for a synthetic office meeting about restocking 12 notebooks.',
  'Review the draft for clarity and check that the quantity is 12 notebooks.',
  'Write the final two-sentence agenda using the draft and review.'];
const intro='Introduce your office role in one short sentence.';
const caps='agent-create-model,agent-create-operation-v1,agent-instructions-v1,channel-chats-v1';
const guid=()=>randomUUID();
const invalid=(message,status=400)=>{throw new HttpError(message,status)};
function bounded(value,max){
  if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x1f]/.test(value)) invalid('Invalid profile field');
  return value.trim();
}
async function team(dir,method,path,data){
  const token=(await readFile(join(dir,'session'),'utf8')).trim();
  return new Promise((resolve,reject)=>{
    const req=http.request({socketPath:join(dir,'team.sock'),path,method,signal:AbortSignal.timeout(18000),
      headers:{authorization:'Bearer '+token,'content-type':'application/json','OpenBot-App-Version':'0.87.0',
        'OpenBot-Protocol-Version':'9','OpenBot-Capabilities':caps}},res=>{
      const chunks=[];let size=0;
      res.on('error',reject);res.on('data',c=>{size+=c.length;if(size>1048576)res.destroy(Error('Response too large'));else chunks.push(c)});
      res.on('end',()=>{try{
        if(res.statusCode<200||res.statusCode>=300)throw new HttpError('OpenBot declined the operation (HTTP '+res.statusCode+')',502);
        resolve(JSON.parse(Buffer.concat(chunks).toString()));
      }catch(e){reject(e)}});
    });
    req.on('error',reject);req.end(data===undefined?undefined:JSON.stringify(data));
  });
}
function schema(db){
  settingsSchema(db);
  db.exec(`CREATE TABLE IF NOT EXISTS office_intent(id TEXT PRIMARY KEY,owner TEXT,workspace TEXT,body TEXT,state TEXT,result TEXT,expires INTEGER);
    CREATE TABLE IF NOT EXISTS office_chat_send(owner TEXT,workspace TEXT,agent TEXT,request TEXT,body TEXT,state TEXT,PRIMARY KEY(owner,workspace,request));
    CREATE TABLE IF NOT EXISTS office_turn(ticket TEXT PRIMARY KEY,prompt TEXT NOT NULL,claimed INTEGER DEFAULT 0,expires INTEGER);
    CREATE TABLE IF NOT EXISTS office_stage(channel TEXT,step INTEGER,PRIMARY KEY(channel,step));
    CREATE UNIQUE INDEX IF NOT EXISTS office_first_confirm ON office_intent(owner,workspace,body) WHERE state='sending';`);
}
function ticket(db,prompt){
  const id=guid().replaceAll('-','');
  db.prepare("INSERT INTO office_turn(ticket,prompt,expires) VALUES(?,?,unixepoch()+180)").run(id,prompt);
  return 'OFFICE-TURN:'+id;
}
function safeId(value){if(typeof value!=='string'||!/^[A-Za-z0-9-]{1,100}$/.test(value))invalid('Invalid record');return value}
async function profiles(dir){
  const rows=await team(dir,'GET','/v1/agents');
  return rows.map(a=>({id:safeId(a.id),name:a.name,role:a.title||'',description:a.description||'',chatEnabled:a.provider==='acp'&&a.model==='office/nemotron-3.5-lightning'}));
}
const readInstructions=(dir,agentId)=>team(dir,'POST','/v1/admin/agents/instructions',{agentId});
async function details(dir,id){
  const profile=(await profiles(dir)).find(a=>a.id===id);
  if(!profile)invalid('Unknown agent',404);
  return {...profile,instructions:(await readInstructions(dir,id)).text};
}
async function saveProfile(dir,id,p,expected){
  await team(dir,'PATCH','/v1/agents/'+safeId(id),{name:p.name,title:p.role,description:p.instructions});
  await team(dir,'POST','/v1/admin/agents/instructions/save',{agentId:id,text:p.instructions,expected});
  const saved=await details(dir,id);
  if(saved.name!==p.name||saved.role!==p.role||saved.instructions!==p.instructions)invalid('Profile read-back differs',502);
  return saved;
}
// Native office prompts carry a short-lived model ticket that is server-only.
function displayText(text){
  return typeof text==='string'?text.replace(/OFFICE-TURN:[a-f0-9]{32}/gi,'').trim().slice(0,3500):'';
}
async function conversation(dir,id){
  const profile=await details(dir,id);
  const log=await team(dir,'GET','/v1/agents/'+id+'/conversation');
  const messages=log.messages.filter(m=>
    m.author==='user'||(['assistant','agent'].includes(m.author)&&[null,undefined,'final_answer'].includes(m.itemType))
  ).slice(-100).map(m=>({id:m.id,author:m.author==='user'?'You':profile.name,own:m.author==='user',
    text:displayText(m.text),at:m.createdAt,status:m.status})).filter(m=>m.text);
  const last=log.messages.at(-1);
  const state=last?.status==='failed'||last?.itemType==='error'?'failed':log.activeTurnId||last?.author==='user'?'waiting':'idle';
  return {profile,messages,state};
}
async function sendChat(db,dir,owner,workspace,input){
  const agent=safeId(input.agent);
  if(typeof input.request!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.request))invalid('Invalid message ID');
  const body=typeof input.text==='string'?input.text.trim():'';
  if(!body||body.length>2000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body)||/OFFICE-TURN:/i.test(body))invalid('Enter a text message of up to 2,000 characters.');
  const chat=await conversation(dir,agent);
  if(!chat.profile.chatEnabled)invalid('This agent does not use the office chat provider.',403);
  const key=[owner,workspace,input.request];
  const inserted=db.prepare("INSERT OR IGNORE INTO office_chat_send VALUES(?,?,?,?,?,'sending')").run(owner,workspace,agent,input.request,body);
  if(!inserted.changes){
    const prior=db.prepare('SELECT agent,body,state FROM office_chat_send WHERE owner=? AND workspace=? AND request=?').get(...key);
    if(prior.agent!==agent||prior.body!==body)invalid('Message ID already used',409);
    if(prior.state!=='accepted')invalid('Delivery is unconfirmed. Refresh the conversation before sending another message.',409);
    return json({accepted:true,replay:true});
  }
  try{
    const marker=ticket(db,JSON.stringify({type:'office-direct-chat',officeContext:contextFor(db,[owner,workspace,agent],true),role:chat.profile.role,instructions:chat.profile.instructions,
      history:chat.messages.filter(m=>m.status==='completed').slice(-10).map(m=>({role:m.own?'user':'assistant',content:m.text.slice(0,2000)})),message:body}));
    await team(dir,'POST','/v1/agents/'+agent+'/messages',{text:marker+'\n'+body,attachmentDraftIds:[],replyToMessageId:null,clientMessageId:input.request});
    db.prepare("UPDATE office_chat_send SET state='accepted' WHERE owner=? AND workspace=? AND request=?").run(...key);
    return json({accepted:true},202);
  }catch{invalid('Delivery is unconfirmed. Refresh the conversation to check its history.',502)}
}
async function channel(dir,id){
  const p=await team(dir,'POST','/v1/channels/read',{channelId:safeId(id)});
  return {id:p.channel.id,name:p.channel.name,title:p.channel.title,
    messages:p.messages.filter(m=>!m.superseded&&['agent','member'].includes(m.author.kind)).slice(-100)
      .map(m=>({id:m.id,author:m.author.kind==='member'?'You':m.author.name,own:m.author.kind==='member',
        text:displayText(m.message.text),at:m.message.createdAt})).filter(m=>m.text),
    lead:p.channel.leadAgentId,members:p.channel.members.map(m=>m.agentId),
    tasks:p.tasks.map(t=>({id:t.id,agent:t.ownerAgentId,state:t.state})),
    replies:p.messages.filter(m=>m.author.kind==='agent'&&!m.superseded&&m.message.text?.trim()).map(m=>({
      id:m.id,agent:m.author.id,text:m.message.text.slice(0,3500),task:m.taskId}))};
}
const command=(dir,body)=>team(dir,'POST','/v1/channels/commands',body);
async function prepare(dir,input,db,scope){
  if(['create','edit'].includes(input.kind)){
    const p={kind:input.kind,name:bounded(input.name,48),role:bounded(input.role,64),instructions:bounded(input.instructions,600)};
    if(input.kind==='create')return {...p,firstTask:intro};
    const current=await details(dir,safeId(input.agent));
    return {...p,agent:current.id,expected:current.instructions};
  }
  if(input.kind==='start'){
    const ids=(await profiles(dir)).map(a=>a.id);
    if(input.lead===input.reviewer||![input.lead,input.reviewer].every(id=>ids.includes(id)))invalid('Choose two different team agents');
    requireTeammate(db,scope,input.lead,input.reviewer);
    return {kind:'start',lead:input.lead,reviewer:input.reviewer,assignment:stages[0]};
  }
  if(input.kind==='advance'){
    const ch=await channel(dir,input.channel);
    const step=input.step;
    if(![1,2].includes(step)||ch.members.length!==2)invalid('Invalid office step');
    const reviewer=ch.members.find(a=>a!==ch.lead);
    const prior=ch.replies.filter(m=>m.agent===(step===1?ch.lead:reviewer)&&ch.tasks.some(t=>t.id===m.task&&t.state==='completed')).at(-1);
    if(!prior)invalid('Previous role has not completed its assignment',409);
    const draft=ch.replies.find(m=>m.agent===ch.lead);
    const sender=step===1?ch.lead:reviewer;
    requireTeammate(db,scope,sender,step===1?reviewer:ch.lead);
    return {kind:'advance',sender,channel:ch.id,step,agent:step===1?reviewer:ch.lead,previous:prior.id,
      context:step===2?[draft?.text,prior.text].filter(Boolean).join('\n'):prior.text,assignment:stages[step]};
  }
  invalid('Unknown office action');
}
async function perform(db,dir,id,p,scope){
  if(p.kind==='create'){
    const marker=ticket(db,JSON.stringify({assignment:intro,role:p.role,instructions:p.instructions}));
    const a=await team(dir,'POST','/v1/agents',{name:p.name,description:p.instructions,avatarHue:null,avatarSeed:'office',
      provider:'acp',model:'office/nemotron-3.5-lightning',initialMessage:intro+' '+marker,operationId:id});
    return {profile:await saveProfile(dir,a.id,p,(await readInstructions(dir,a.id)).text)};
  }
  if(p.kind==='edit')return {profile:await saveProfile(dir,p.agent,p,p.expected)};
  const first=p.kind==='start', channelId=first?'office-'+id:p.channel,step=first?0:p.step;
  requireTeammate(db,scope,first?p.lead:p.sender,first?p.reviewer:p.agent);
  if(!first&&!db.prepare('SELECT 1 FROM office_stage WHERE channel=? AND step=?').get(channelId,step-1))invalid('Unknown preceding assignment',409);
  if(!db.prepare('INSERT OR IGNORE INTO office_stage VALUES(?,?)').run(channelId,step).changes)invalid('Assignment already submitted',409);
  if(first)await command(dir,{type:'save',channelId,operationId:guid(),draft:{name:'Office agenda',title:'Notebook restocking',instructions:'Three manually approved office assignments.',members:[{agentId:p.lead},{agentId:p.reviewer}],leadAgentId:p.lead}});
  const agent=first?p.lead:p.agent,profile=await details(dir,agent);
  const marker=ticket(db,JSON.stringify({assignment:p.assignment,officeContext:contextFor(db,[...scope,agent],false),role:profile.role,instructions:profile.instructions,exercise:stages[0],prior:p.context||''}));
  await command(dir,{type:'send',operationId:id,channelId,text:p.assignment+' '+marker,recipientAgentId:agent,
    replyToMessageId:null,attachmentDraftIds:[]});
  return {channel:channelId,step};
}
export async function office(request){
  try{
    sameOrigin(request);
    const session=requireSession(request),input=await readJson(request,16384);
    const account=session.account.id,workspace=requireWorkspace(session,input.workspace).id;
    if(process.env.OPENBOT_OFFICE_MODE!=='1')invalid('Office is offline',503);
    if(account!==process.env.OPENBOT_PILOT_ACCOUNT_ID||workspace!==process.env.OPENBOT_PILOT_WORKSPACE)invalid('Office unavailable',403);
    const dir=process.env.OPENBOT_PILOT_BRIDGE;if(!dir)invalid('Office is offline',503);
    const db=database();schema(db);
    if(['createSkill','editSkill','deleteSkill','installSkill'].includes(input.action))return json({library:changeSkill(db,[account,workspace],input)});
    if(input.action==='settings'||input.action==='saveSettings'){
      const roster=(await profiles(dir)).map(p=>p.id), agent=safeId(input.agent);
      if(!roster.includes(agent))invalid('Unknown agent',404);
      const key=[account,workspace,agent];
      const settings=input.action==='settings'?getSettings(db,key):saveSettings(db,key,input.settings||{},roster);
      return json({settings,library:library(db,[account,workspace]),discovery});
    }
    if(input.action==='list'){
      const rows=db.prepare("SELECT json_extract(result,'$.channel') AS id,MAX(json_extract(result,'$.step')) AS step FROM office_intent WHERE owner=? AND workspace=? AND state='done' AND json_extract(result,'$.channel') IS NOT NULL GROUP BY json_extract(result,'$.channel')").all(account,workspace);
      const allowed=new Map(rows.map(row=>[row.id,row.step]));
      const native=await team(dir,'GET','/v1/channels');
      const channels=native.filter(c=>allowed.has(c.id)).map(c=>({id:c.id,step:allowed.get(c.id),name:c.name,title:c.title,
        preview:displayText(c.lastMessage?.text).slice(0,160),at:c.lastMessage?.at||c.createdAt}));
      return json({profiles:await profiles(dir),channels});
    }
    if(input.action==='sendChat')return await sendChat(db,dir,account,workspace,input);
    if(input.action==='conversation')return json(await conversation(dir,safeId(input.agent)));
    if(input.action==='profile')return json(await details(dir,safeId(input.agent)));
    if(input.action==='channel'||input.action==='preview'&&input.kind==='advance'){
      const known=db.prepare("SELECT 1 FROM office_intent WHERE owner=? AND workspace=? AND state='done' AND json_extract(result,'$.channel')=?").get(account,workspace,safeId(input.channel));
      if(!known)invalid('Unknown office assignment',404);
    }
    if(input.action==='channel')return json(await channel(dir,input.channel));
    if(input.action==='preview'){
      const body=await prepare(dir,input,db,[account,workspace]),id=guid();db.prepare("INSERT INTO office_intent VALUES(?,?,?,?,'pending',NULL,unixepoch()+300)").run(id,account,workspace,JSON.stringify(body));
      return json({id,body});
    }
    const row=db.prepare('SELECT * FROM office_intent WHERE owner=? AND workspace=? AND id=?').get(account,workspace,safeId(input.id));
    if(!row)invalid('Unknown confirmation',404);
    if(input.action==='cancel'){
      if(!db.prepare("UPDATE office_intent SET state='cancelled' WHERE id=? AND state='pending'").run(row.id).changes)invalid('Already submitted',409);
      return json({cancelled:true});
    }
    if(input.action!=='confirm'||JSON.stringify(input.body)!==row.body)invalid('Confirm the exact preview');
    if(row.state==='done')return json(JSON.parse(row.result));
    const pending=JSON.parse(row.body);
    if(pending.kind==='start')requireTeammate(db,[account,workspace],pending.lead,pending.reviewer);
    if(pending.kind==='advance')requireTeammate(db,[account,workspace],pending.sender,pending.agent);
    if(!db.prepare("UPDATE office_intent SET state='sending' WHERE id=? AND state='pending' AND expires>=unixepoch()").run(row.id).changes)invalid('Already submitted, cancelled or expired',409);
    const result=await perform(db,dir,row.id,JSON.parse(row.body),[account,workspace]);
    db.prepare("UPDATE office_intent SET state='done',result=? WHERE id=?").run(JSON.stringify(result),row.id);
    return json(result,201);
  }catch(e){return failure(e)}
}
