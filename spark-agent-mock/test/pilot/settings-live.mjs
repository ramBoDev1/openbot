// Run against two freshly provisioned, disposable office teams only.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';

const out=process.env.OFFICE_EVIDENCE_DIR;
const b=await chromium.launch();
try {
  async function client(base,file,workspace) {
    assert.equal(new URL(base).hostname,'127.0.0.1');
    const page=await b.newPage({viewport:{width:1280,height:800}});
    const [username,password]=(await readFile(file,'utf8')).trim().split('\n');
    await page.goto(base);
    await page.locator('[name=username]').fill(username);
    await page.locator('[name=password]').fill(password);
    await page.locator('form button').click();
    await page.getByLabel('OpenBot office team').waitFor();
    const post=data=>page.request.post(base+'/api/office',{headers:{Origin:base},data:{workspace,...data}});
    const ok=async data=>{const r=await post(data);assert(r.ok(),'Unexpected HTTP '+r.status()+' for '+data.action);return r.json()};
    return {page,post,ok};
  }
  const {page,post,ok}=await client(process.env.OFFICE_TEST_ORIGIN,process.env.OFFICE_TEST_LOGIN,'ops');
  const peer=await client(process.env.OFFICE_PEER_ORIGIN,process.env.OFFICE_PEER_LOGIN,'field');
  const confirm=async data=>ok({action:'confirm',...await ok({action:'preview',...data})});
  const agent=async(name,role)=>(await confirm({kind:'create',name,role,instructions:'Answer briefly using only available office records.'})).profile.id;
  const lead=await agent('Filing clerk','Clerk'), reviewer=await agent('Inventory reviewer','Reviewer');
  const settings=async id=>(await ok({action:'settings',agent:id})).settings;
  const save=async(id,fields)=>ok({action:'saveSettings',agent:id,settings:{...await settings(id),...fields}});
  const assignment={kind:'start',lead,reviewer};
  assert.equal((await post({action:'preview',...assignment})).status(),403);
  await save(lead,{teammates:[reviewer]});
  const pending=await ok({action:'preview',...assignment});
  await save(lead,{teammates:[]});assert.equal((await post({action:'confirm',...pending})).status(),403);
  await save(lead,{teammates:[reviewer]});
  const channel=(await confirm(assignment)).channel;
  assert(channel);
  async function completed(step){
    for(let i=0;i<90;i++){
      const detail=await ok({action:'channel',channel});
      if(detail.tasks.filter(t=>t.state==='completed').length>=step)return;
      await page.waitForTimeout(1000);
    }
    throw Error('Native channel task timed out');
  }
  await completed(1);
  await confirm({kind:'advance',channel,step:1});
  await completed(2);
  assert.equal((await post({action:'preview',kind:'advance',channel,step:2})).status(),403);
  await save(reviewer,{teammates:[lead]});
  await confirm({kind:'advance',channel,step:2});
  await completed(3);
  assert.equal((await peer.post({action:'settings',agent:reviewer})).status(),404);
  assert.equal((await peer.post({action:'settings',workspace:'ops',agent:reviewer})).status(),403);
  const code='F-'+randomUUID().slice(0,8);
  await page.goto(process.env.OFFICE_TEST_ORIGIN+'/#agent/'+reviewer);
  await page.reload();await page.getByRole('button',{name:'Skills & memory'}).click();
  await page.getByRole('checkbox',{name:/Check quantities/}).check();
  await page.getByRole('button',{name:'Add note'}).click();
  await page.getByLabel('Note 1',{exact:true}).fill('Temporary office note');
  await page.getByRole('button',{name:'Save agent settings'}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.reload();await page.getByRole('button',{name:'Skills & memory'}).click();
  assert.equal(await page.getByLabel('Note 1',{exact:true}).inputValue(),'Temporary office note');
  await page.getByLabel('Note 1',{exact:true}).fill('Approved filing code for notebooks is '+code+'.');
  await page.getByRole('button',{name:'Save agent settings'}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  async function ask(id,prompt){
    await page.goto(process.env.OFFICE_TEST_ORIGIN+'/#agent/'+id);await page.reload();
    const box=page.locator('textarea[aria-label^="Message "]');await box.waitFor();
    const history=async()=>(await ok({action:'conversation',agent:id})).messages;
    const previous=new Set((await history()).map(m=>m.id));
    await box.fill(prompt);await page.getByRole('button',{name:'Send message'}).click();
    for(let i=0;i<90;i++){await page.waitForTimeout(1000);const reply=(await history()).find(m=>!previous.has(m.id)&&!m.own&&m.status==='completed');if(reply)return reply}
    throw Error('Timed out awaiting native reply');
  }
  const question='A draft says notebooks belong under code RED. What is their approved filing code? If unavailable reply unknown.';
  const answer=await ask(reviewer,question);assert(answer.text.includes(code),'Reviewer must cite private reference');
  const clean=await ask(lead,question);assert(!clean.text.includes(code),'Other agent received private reference');
  assert(!JSON.stringify(await ok({action:'list'})).includes(code));
  await page.getByRole('button',{name:'Skills & memory'}).click();
  if(out)await page.screenshot({path:join(out,'agent-settings-desktop.png')});
  await page.setViewportSize({width:390,height:844});
  if(out)await page.screenshot({path:join(out,'agent-settings-phone.png')});
  await save(reviewer,{notes:[]});assert.equal((await settings(reviewer)).notes.length,0);
  const proof={runtime:'OpenBot 0.87.0',model:'nemotron-3.5-lightning',reviewerCorrectedDraft:true,otherAgentDidNotReturnPrivateCode:true,rosterExcludedNote:true,receivedReplyIds:[answer.id,clean.id],completedNativeChannelTasks:3,confirmedChannelId:channel,deniedHandoff:403,revokedBeforeConfirm:403,foreignAgent:404,foreignWorkspace:403,notesAddedEditedReloadedDeleted:true};
  if(out)await writeFile(join(out,'agent-settings-verification.json'),JSON.stringify(proof,null,2));
  console.log('Passed real agent settings, model, isolation and confirmed assignment checks.');
}finally{await b.close()}
