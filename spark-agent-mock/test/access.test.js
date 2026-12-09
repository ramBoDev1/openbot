import assert from 'node:assert/strict';
import test,{after} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {provision, createSession, database} from '../lib/access-store.js';
import {sessionCookie} from '../lib/http.js';
import * as sessionAPI from '../app/api/session/route.js';
import * as runsAPI from '../app/api/runs/route.js';
import * as docsAPI from '../app/api/documents/route.js';
import {POST as run} from '../app/api/run/route.js';
import {readEvents} from '../lib/stream.js';

const dir=mkdtempSync(join(tmpdir(),'agent-access-'));
process.env.AGENT_LAB_DB_PATH=join(dir,'state.sqlite');
const origin='http://127.0.0.1:3000';
process.env.AGENT_LAB_ORIGIN=origin;
after(()=>{database().close();rmSync(dir,{recursive:true,force:true});});
const password=randomBytes(24).toString('base64url');
async function account(name,workspace) {
  const id=await provision(name,workspace,password);
  const token=createSession(id).token;
  return {id,token,cookie:sessionCookie(token,60).split(';')[0]};
}
const ops=await account('ops-user','ops');
const field=await account('field-user','field');
const peer=await account('ops-peer','ops');

function request(path,{method='GET',user,body,from=origin}={}) {
  return new Request(origin+path,{method,headers:{...(user?{cookie:user.cookie}:{}),
    origin:from,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
}

test('authenticated views only expose assigned workspace; no anonymous access', async()=>{
  assert.equal(sessionAPI.GET(request('/api/session')).status,401);
  assert.equal(runsAPI.GET(request('/api/runs?workspace=ops')).status,401);
  const profile=await sessionAPI.GET(request('/api/session',{user:ops})).json();
  assert.deepEqual(profile.workspaces.map(x=>x.id),['ops']);
  assert.equal(profile.workspaces[0].rule,undefined);
  assert.equal((await run(request('/api/run',{method:'POST',body:{workspace:'ops',prompt:'test'}}))).status,401);
});

test('forged workspace and cross-workspace document reads are rejected', async()=>{
  const result=await run(request('/api/run',{method:'POST',user:field,body:{workspace:'ops',prompt:'ร่างใบคำขอยืม OPS-014'}}));
  assert.equal(result.status,403);
  assert.equal(docsAPI.GET(request('/api/documents?workspace=ops&ref=OPS-DOC-01',{user:field})).status,403);
  assert.equal(docsAPI.GET(request('/api/documents?workspace=field&ref=OPS-DOC-01',{user:field})).status,404);
  const ok=docsAPI.GET(request('/api/documents?workspace=ops&ref=OPS-DOC-01',{user:ops}));
  assert.equal(ok.status,200);
  assert.match(ok.headers.get('cache-control'),/no-store/);
});

test('run history is server owned; even another user in the same workspace cannot read it', async()=>{
  const stream=await run(request('/api/run',{method:'POST',user:ops,body:{
    workspace:'ops',prompt:'เช็กสต็อก OPS-014',accountId:field.id}}));
  let done;
  await readEvents(stream,event=>{if(event.type==='done') done=event;});
  assert.match(done.id,/^[0-9a-f-]{36}$/);
  const url='/api/runs?workspace=ops&id='+done.id;
  assert.equal(runsAPI.GET(request(url,{user:ops})).status,200);
  assert.equal(runsAPI.GET(request(url,{user:field})).status,403);
  assert.equal(runsAPI.GET(request(url,{user:peer})).status,404);
  assert.deepEqual((await runsAPI.GET(request('/api/runs?workspace=ops',{user:peer})).json()).runs,[]);
  assert.equal(runsAPI.DELETE(request('/api/runs?workspace=ops',{method:'DELETE',user:peer})).status,200);
  assert.equal(runsAPI.GET(request(url,{user:ops})).status,200);
  assert.equal(runsAPI.DELETE(request('/api/runs?workspace=ops',{method:'DELETE',user:ops})).status,200);
  assert.equal(runsAPI.GET(request(url,{user:ops})).status,404);
});

test('cross-origin requests cannot log in, run or clear history', async()=>{
  const options={method:'POST',user:ops,from:'https://untrusted.invalid',body:{workspace:'ops',prompt:'hi'}};
  assert.equal((await sessionAPI.POST(request('/api/session',options))).status,403);
  assert.equal((await run(request('/api/run',options))).status,403);
  assert.equal(runsAPI.DELETE(request('/api/runs?workspace=ops',{...options,method:'DELETE',body:undefined})).status,403);
});

test('valid login issues a fresh HttpOnly cookie and logout invalidates it', async()=>{
  const login=await sessionAPI.POST(request('/api/session',{method:'POST',body:{username:'ops-user',password}}));
  assert.equal(login.status,200);
  const header=login.headers.get('set-cookie');
  assert.match(header,/HttpOnly; SameSite=Strict/);
  const user={cookie:header.split(';')[0]};
  assert.equal(sessionAPI.GET(request('/api/session',{user})).status,200);
  const out=sessionAPI.DELETE(request('/api/session',{method:'DELETE',user}));
  assert.match(out.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal(sessionAPI.GET(request('/api/session',{user})).status,401);
});

test('HTTPS uses host-only Secure cookies and invalid HTTP public configuration fails',()=>{
  try {
    process.env.AGENT_LAB_ORIGIN='https://pilot.example';
    assert.match(sessionCookie('test',5),/^__Host-agent_lab=test; Path=\/; HttpOnly; SameSite=Strict; Max-Age=5; Secure$/);
    process.env.AGENT_LAB_ORIGIN='http://pilot.example';
    assert.throws(()=>sessionCookie('test',5));
  } finally {process.env.AGENT_LAB_ORIGIN=origin;}
});

test('OpenBot creation is disabled until scoped and rejects invalid sessions',async t=>{
  const {POST:create}=await import('../app/api/openbot/agents/route.js');
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network access');});
  const path='/api/openbot/agents';
  const post=(user,workspace,from=origin)=>create(request(path,{method:'POST',user,from,body:{name:'Synthetic helper',workspace}}));
  assert.equal((await post(undefined,'ops')).status,401);
  assert.equal((await post(field,'ops')).status,403);
  assert.equal((await post(ops,'ops','https://invalid.example')).status,403);
  for(const member of [ops,peer]){
    const result=await post(member,'ops');
    assert.equal(result.status,503);
    assert.deepEqual(Object.keys(await result.json()),['error']);
  }
  assert.equal(network.mock.callCount(),0);
});

test('OpenBot uncertain replies quarantine the confirmed operation',async t=>{
  const {createServer}=await import('node:http');
  const {writeFileSync}=await import('node:fs');
  const {POST:create}=await import('../app/api/openbot/agents/route.js');
  const post=(user,body)=>create(request('/api/openbot/agents',{method:'POST',user,body:{workspace:'ops',...body}}));
  const socket=join(dir,'team.sock');
  let calls=0;
  const server=createServer((req,res)=>{calls++;res.destroy();});
  await new Promise((resolve,reject)=>server.once('error',reject).listen(socket,resolve));
  t.after(()=>new Promise(r=>server.close(r)));
  writeFileSync(join(dir,'session'),randomBytes(32).toString('hex'),{mode:0o600});
  const config={OPENBOT_PILOT_ACCOUNT_ID:ops.id,OPENBOT_PILOT_WORKSPACE:'ops',OPENBOT_PILOT_BRIDGE:dir};
  for(const [key,value] of Object.entries(config)){
    const saved=process.env[key];process.env[key]=value;
    t.after(()=>{if(saved===undefined)delete process.env[key];else process.env[key]=saved});
  }
  assert.equal((await post(peer,{action:'preview',name:'Synthetic test'})).status,403);
  const preview=await (await post(ops,{action:'preview',name:'Synthetic test'})).json();
  const confirm={...preview,action:'confirm',confirmed:true};
  assert.equal((await post(ops,{...confirm,firstTask:'Different task'})).status,400);
  assert.equal((await post(ops,{...confirm,name:'Different name'})).status,400);
  assert.equal(calls,0);
  assert.equal((await post(ops,confirm)).status,502);
  assert.equal(calls,1);
  assert.equal((await post(ops,confirm)).status,409);
  assert.equal(calls,1);
  const cancelled=await (await post(ops,{action:'preview',name:'Synthetic cancel'})).json();
  assert.equal((await post(ops,{...cancelled,action:'cancel'})).status,200);
  assert.equal((await post(ops,{...cancelled,action:'confirm',confirmed:true})).status,409);
  assert.equal(calls,1);
});
