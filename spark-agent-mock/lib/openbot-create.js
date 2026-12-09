import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {database} from './access-store.js';
import {requireSession,requireWorkspace} from './access.js';
import {failure,HttpError,json,readJson,sameOrigin} from './http.js';

export const firstTask='Reply with the word Ready. This is a synthetic pilot. Do not use tools.';
function binding(account,workspace){
  const {OPENBOT_PILOT_ACCOUNT_ID,OPENBOT_PILOT_WORKSPACE,OPENBOT_PILOT_BRIDGE}=process.env;
  if(!OPENBOT_PILOT_BRIDGE) throw new HttpError('OpenBot pilot is offline',503);
  if(account!==OPENBOT_PILOT_ACCOUNT_ID || workspace!==OPENBOT_PILOT_WORKSPACE) throw new HttpError('Pilot workspace unavailable',403);
  return OPENBOT_PILOT_BRIDGE;
}

async function sendCreate(directory,id,name){
  const token=(await readFile(join(directory,'session'),'utf8')).trim();
  const body=JSON.stringify({name,description:'Synthetic pilot agent',avatarHue:null,avatarSeed:'pilot',
    provider:'acp',model:'synthetic-pilot/fixture',initialMessage:firstTask,operationId:id});
  return new Promise((resolve,reject)=>{
    const req=http.request({socketPath:join(directory,'team.sock'),method:'POST',path:'/v1/agents',
      signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',
        'OpenBot-App-Version':'0.87.0','OpenBot-Protocol-Version':'9','OpenBot-Capabilities':'agent-create-operation-v1,agent-create-model'}},res=>{
      const chunks=[];let bytes=0;
      res.on('error',reject);
      res.on('data',chunk=>{bytes+=chunk.length;if(bytes>65536)res.destroy(new Error('oversized response'));else chunks.push(chunk);});
      res.on('end',()=>{
        try{
          if(res.statusCode!==201) {console.warn('OpenBot create status',res.statusCode);throw Error('creation failed');}
          const record=JSON.parse(Buffer.concat(chunks).toString());
          if(typeof record.id!=='string'||!record.id||record.name!==name) throw Error('unexpected identity');
          resolve(record.id);
        }catch(error){reject(error);}
      });
    });
    req.on('error',reject);req.end(body);
  });
}

export async function createOpenBotAgent(request){
  try{
    sameOrigin(request);
    const session=requireSession(request), input=await readJson(request,2048);
    const account=session.account.id, workspace=requireWorkspace(session,input?.workspace).id;
    const directory=binding(account,workspace), db=database();
    db.exec(`CREATE TABLE IF NOT EXISTS openbot_intents(
      id TEXT PRIMARY KEY,account TEXT NOT NULL,workspace TEXT NOT NULL,name TEXT NOT NULL,
      task TEXT NOT NULL,expires INTEGER NOT NULL,state TEXT NOT NULL,agent_id TEXT)`);
    if(input.action==='preview'){
      const name=input.name?.trim?.();
      if(!name || !/^[a-zA-Z0-9 -]{1,48}$/.test(name)) throw new HttpError('Use 1–48 letters, digits, spaces or hyphens.');
      const id=randomUUID();
      db.prepare("INSERT INTO openbot_intents VALUES(?,?,?,?,?,?,'pending',NULL)").run(id,account,workspace,name,firstTask,Date.now()+300000);
      return json({id,name,firstTask});
    }
    if(typeof input.id!=='string') throw new HttpError('Preview required');
    const row=db.prepare('SELECT * FROM openbot_intents WHERE id=? AND account=? AND workspace=?').get(input.id,account,workspace);
    if(!row) throw new HttpError('Unknown preview',404);
    if(input.action==='cancel'){
      if(!db.prepare("UPDATE openbot_intents SET state='cancelled' WHERE id=? AND state='pending'").run(row.id).changes) throw new HttpError('Preview already closed',409);
      return json({cancelled:true});
    }
    if(input.action!=='confirm'||input.confirmed!==true||input.name!==row.name||input.firstTask!==row.task||row.task!==firstTask) throw new HttpError('Confirm the exact preview',400);
    if(row.state==='done') return json({agentId:row.agent_id});
    if(row.expires<Date.now()||!db.prepare("UPDATE openbot_intents SET state='sending' WHERE id=? AND state='pending'").run(row.id).changes)
      throw new HttpError('Preview expired, cancelled or already submitted',409);
    try{
      const agentId=await sendCreate(directory,row.id,row.name);
      db.prepare("UPDATE openbot_intents SET state='done',agent_id=? WHERE id=?").run(agentId,row.id);
      return json({agentId},201);
    }catch(error){console.warn('OpenBot create failure',error.code || error.name);throw new HttpError('Creation outcome unverified. Inspect the dedicated runtime before another attempt.',502);}
  }catch(error){return failure(error);}
}
