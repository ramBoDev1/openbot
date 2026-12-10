// Two private synthetic OpenBot runtimes with independent local ACP brokers.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';

const browser=await chromium.launch();
const origin=process.env.OFFICE_TEST_ORIGIN,peerOrigin=process.env.OFFICE_PEER_ORIGIN;
const out=process.env.OFFICE_EVIDENCE_DIR;
for(const url of [origin,peerOrigin])assert.equal(new URL(url).hostname,'127.0.0.1');
async function login(page,url,file){
  const [username,password]=(await readFile(file,'utf8')).trim().split('\n');
  assert.equal((await page.request.post(url+'/api/session',{headers:{Origin:url},data:{username,password}})).status(),200);
}
const post=(page,url,workspace,body)=>page.request.post(url+'/api/office',{headers:{Origin:url},data:{workspace,...body}});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  await login(page,origin,process.env.OFFICE_TEST_LOGIN);
  await page.goto(origin);
  const composer=page.getByRole('textbox',{name:/^Message /}),send=page.getByRole('button',{name:'Send message'});
  await composer.waitFor();assert(await composer.isEditable());assert(await send.isDisabled());
  const list=await (await post(page,origin,'ops',{action:'list'})).json();
  const selectedName=(await composer.getAttribute('aria-label')).slice(8);
  const agent=list.profiles.find(p=>p.name===selectedName).id;
  async function history(){return (await(await post(page,origin,'ops',{action:'conversation',agent})).json()).messages}
  const initial=await history();
  for(const text of [' ','x'.repeat(2001),'OFFICE-TURN:reserved']){
    assert.equal((await post(page,origin,'ops',{action:'sendChat',agent,text,request:randomUUID()})).status(),400);
  }
  const peer=await browser.newPage();await login(peer,peerOrigin,process.env.OFFICE_PEER_LOGIN);
  const wrong={action:'sendChat',agent,text:'synthetic note',request:randomUUID()};
  assert.equal((await post(peer,peerOrigin,'field',wrong)).status(),404);
  assert.equal((await post(peer,peerOrigin,'ops',wrong)).status(),403);
  const word='Cedar-'+randomUUID().slice(0,6);
  const prompts=['Reply with this exact meeting label: '+word,'What was the meeting label in my previous message? Include it, then add the number 27.'];
  const evidence=[];
  for(const [i,text] of prompts.entries()){
    if(i===1)await page.setViewportSize({width:390,height:844});
    await composer.fill(text);
    assert(await composer.isEditable());assert.deepEqual((await history()).map(m=>m.id),i===0?initial.map(m=>m.id):evidence[0].ids);
    if(out&&i===0)await page.screenshot({path:join(out,'direct-compose.png')});
    const request=page.waitForRequest(r=>r.url().endsWith('/api/office')&&r.postDataJSON().action==='sendChat');
    const accepted=page.waitForResponse(r=>r.url().endsWith('/api/office')&&r.request().postDataJSON().action==='sendChat');
    await send.click();const response=await accepted;
    assert.equal(response.status(),202,JSON.stringify(await response.json()));
    const data=(await request).postDataJSON();
    assert.equal((await post(page,origin,'ops',data)).status(),200);
    assert.equal((await post(page,origin,'ops',{...data,text:'Changed request'})).status(),409);
    const previous=new Set((i===0?initial.map(m=>m.id):evidence[0].ids));
    let messages,reply;
    for(let attempt=0;attempt<90;attempt++){
      messages=await history();reply=messages.filter(m=>!previous.has(m.id)&&!m.own&&m.status==='completed').at(-1);
      if(reply)break;await page.waitForTimeout(1000);
    }
    assert(reply,'Missing persisted native answer');assert.equal(messages.filter(m=>!previous.has(m.id)&&m.text===text&&m.own).length,1);
    await page.getByText(reply.text,{exact:true}).last().waitFor({timeout:10000});
    await page.reload();await page.getByText(reply.text,{exact:true}).last().waitFor();
    assert(await composer.isEditable());assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(out)await page.screenshot({path:join(out,i?'direct-phone.png':'direct-desktop.png')});
    evidence.push({prompt:text,answer:reply.text,userId:messages.find(m=>!previous.has(m.id)&&m.own&&m.text===text).id,replyId:reply.id,ids:messages.map(m=>m.id)});
  }
  assert(evidence[0].answer.includes(word));assert(evidence[1].answer.includes(word)&&evidence[1].answer.includes('27'));
  const recoveryText='For delivery check '+word+', reply with the word Amber.';
  const sendIds=[];
  page.on('request',r=>{if(r.url().endsWith('/api/office')&&r.method()==='POST'&&r.postDataJSON().text===recoveryText)sendIds.push(r.postDataJSON().request)});
  let interrupted=false;
  await page.route('**/api/office',async route=>{
    const data=route.request().postDataJSON();
    if(!interrupted&&data.action==='sendChat'&&data.text===recoveryText){
      interrupted=true;const response=await route.fetch();assert.equal(response.status(),202);
      return route.abort('failed');
    }
    await route.continue();
  });
  await composer.fill(recoveryText);await send.click();
  await page.locator('.ow-direct [aria-live]').filter({hasText:/fetch|network|load/i}).waitFor();
  assert.equal(await composer.inputValue(),recoveryText);
  await page.unroute('**/api/office');
  await page.reload();await composer.waitFor();await composer.fill(recoveryText);
  await send.click();
  await page.waitForFunction(()=>document.querySelector('.ow-direct textarea')?.value==='');
  assert.equal(sendIds.length,2);assert.equal(sendIds[0],sendIds[1]);
  assert.equal((await history()).filter(m=>m.own&&m.text===recoveryText).length,1);
  const report={agent,model:'nemotron-3.5-lightning',desktop:[1280,800],phone:[390,844],replayStatus:200,conflictingReplay:409,
    lostAckRetryAfterReload:true,foreignAgent:404,foreignWorkspace:403,reloadVerified:true,turns:evidence.map(({ids,...record})=>record)};
  if(out)await writeFile(join(out,'direct-proof.json'),JSON.stringify(report,null,2));
  console.log('Two native direct replies verified across reload, including prior-turn recall.');
}finally{await browser.close()}
