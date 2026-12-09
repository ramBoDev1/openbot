// Requires two independently provisioned disposable OpenBot 0.87.0 runtimes.
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {provision} from '../../lib/access-store.js';

const workspaces=['ops','field'];
const bridges=await Promise.all(workspaces.map(w=>realpath(process.env['PILOT_BRIDGE_'+w.toUpperCase()])));
assert.notEqual(...bridges);
const state=await mkdtemp(join(tmpdir(),'openbot-live-'));
process.env.AGENT_LAB_DB_PATH=join(state,'synthetic.sqlite');
const server=resolve(process.env.PILOT_WEB_SERVER);
const children=[];
let browser;

async function records(i,identity=i){
  const token=(await readFile(join(bridges[identity],'session'),'utf8')).trim();
  return new Promise((resolve,reject)=>{
    http.get({socketPath:join(bridges[i],'team.sock'),path:'/v1/agents',signal:AbortSignal.timeout(5000),
      headers:{Authorization:'Bearer '+token,'OpenBot-App-Version':'0.87.0','OpenBot-Protocol-Version':'9'}},r=>{
      let body='';r.on('data',c=>{body+=c});r.on('error',reject);r.on('end',()=>{
        try{resolve({status:r.statusCode,agents:r.statusCode===200?JSON.parse(body):[]});}catch(e){reject(e);}
      });
    }).on('error',reject);
  });
}

try{
  browser=await chromium.launch();
  const members=[];
  for(const [i,workspace] of workspaces.entries()){
    const username='synthetic-'+workspace,password=randomBytes(24).toString('base64url');
    const id=await provision(username,workspace,password);
    // Let the OS select a free loopback port.
    const socket=(await import('node:net')).createServer();
    await new Promise(r=>socket.listen(0,'127.0.0.1',r));
    const port=socket.address().port;
    await new Promise(r=>socket.close(r));
    const origin='http://127.0.0.1:'+port;
    const child=spawn(process.execPath,[server],{stdio:'ignore',env:{
      PATH:process.env.PATH,AGENT_LAB_DB_PATH:process.env.AGENT_LAB_DB_PATH,AGENT_LAB_ORIGIN:origin,
      HOSTNAME:'127.0.0.1',PORT:String(port),NEXT_TELEMETRY_DISABLED:'1',
      OPENBOT_PILOT_ACCOUNT_ID:id,OPENBOT_PILOT_WORKSPACE:workspace,OPENBOT_PILOT_BRIDGE:bridges[i]}});
    children.push(child);
    const page=await browser.newPage();
    let ready=false;
    for(let n=0;n<100&&!ready;n++){
      if(child.exitCode!==null)throw Error('Web process failed to start');
      ready=await fetch(origin).then(r=>r.ok,()=>false);
      if(!ready)await delay(100);
    }
    assert(ready);
    const login=await page.request.post(origin+'/api/session',{headers:{Origin:origin},data:{username,password}});
    assert.equal(login.status(),200);
    await page.goto(origin);
    await page.getByRole('button',{name:'Agent',exact:true}).click();
    members.push({page,origin,workspace});
  }

  const evidence=[];
  for(const [i,{page,origin,workspace}] of members.entries()){
    const other=members[1-i];
    const post=(client,target,data)=>client.request.post(target.origin+'/api/openbot/agents',
      {headers:{Origin:target.origin},data});
    const target=members[i];
    const list=async(index)=>{const res=await records(index);assert.equal(res.status,200);return res.agents};
    const before=await list(i), peerBefore=await list(1-i);
    assert([401,403].includes((await records(i,1-i)).status));
    const name='Synthetic '+workspace+' '+randomBytes(3).toString('hex');
    await page.getByLabel('Agent name').fill(name);
    const review=page.getByRole('button',{name:'Review first task'});
    await review.click();await page.getByRole('button',{name:'Cancel',exact:true}).click();
    await page.getByText('Cancelled',{exact:true}).waitFor();
    assert.equal((await list(i)).length,before.length);
    const got=page.waitForResponse(r=>r.url().endsWith('/openbot/agents'));
    await review.click();
    const preview=await (await got).json();
    await page.getByText(preview.firstTask,{exact:true}).waitFor();
    const data={action:'confirm',confirmed:true,workspace,...preview};
    assert.equal((await post(other.page,target,data)).status(),403);
    assert.equal((await post(other.page,other,{...data,workspace:other.workspace})).status(),404);
    assert.equal((await post(page,target,{...data,confirmed:false})).status(),400);
    assert.equal((await list(i)).length,before.length);
    // Race a duplicate only after the UI click emits its confirmed request.
    const outgoing=page.waitForRequest(r=>r.url().endsWith('/openbot/agents')&&r.postDataJSON().action==='confirm');
    const result=page.waitForResponse(r=>r.url().endsWith('/openbot/agents'));
    await page.getByRole('button',{name:'Create and send first task'}).click();
    await outgoing;
    const [a,b]=await Promise.all([result,post(page,target,data)]);
    assert([a.status(),b.status()].includes(201));
    assert([200,409].includes(a.status()===201?b.status():a.status()));
    const replay=await post(page,target,data);assert.equal(replay.status(),200);
    const {agentId}=await replay.json();
    const after=await list(i);
    assert.equal(after.length,before.length+1);
    assert(after.some(r=>r.id===agentId&&r.name===name));
    const peerAfter=await list(1-i);
    assert.equal(peerAfter.length,peerBefore.length);
    assert(!peerAfter.some(r=>r.id===agentId));
    evidence.push({workspace,name,agentId,before:before.length,after:after.length,peerUnchanged:true,
      createStatuses:[a.status(),b.status()],replay:replay.status(),foreignPreviewRejected:true,foreignRuntimeTokenRejected:true});
  }
  const report=JSON.stringify({runtime:'OpenBot 0.87.0',provider:'synthetic ACP fixture',evidence},null,2);
  if(process.env.PILOT_PROOF_FILE)await writeFile(process.env.PILOT_PROOF_FILE,report,{flag:'wx',mode:0o600});
  console.log(report);
}finally{
  await browser?.close();
  await Promise.all(children.map(child=>new Promise(resolve=>{
    if(child.exitCode!==null||child.signalCode)return resolve();
    child.once('exit',resolve);child.kill();
  })));
  await rm(state,{recursive:true,force:true});
}
