import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const out=process.env.OFFICE_EVIDENCE_DIR;
const browser=await chromium.launch();
const result={};
try{
  const origin=process.env.OFFICE_TEST_ORIGIN;
  assert.equal(new URL(origin).hostname,'127.0.0.1');
  const [username,password]=(await readFile(process.env.OFFICE_TEST_LOGIN,'utf8')).trim().split('\n');
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const post=async(path,data)=>page.request.post(origin+path,{headers:{Origin:origin},data});
  assert.equal((await post('/api/session',{username,password})).status(),200);
  await page.goto(origin);
  await page.getByRole('main',{name:'OpenBot office team'}).waitFor();
  const call=async data=>{
    const res=await post('/api/office',{workspace:'ops',...data});
    const body=await res.json();assert(res.ok(),JSON.stringify(body));return body;
  };
  assert.equal((await post('/api/run',{workspace:'ops',prompt:'hello'})).status(),404);
  const cancel=await call({action:'preview',kind:'create',name:'Cancelled',role:'Clerk',instructions:'Check the agenda.'});
  await call({action:'cancel',id:cancel.id});
  assert.equal((await post('/api/office',{workspace:'ops',action:'confirm',...cancel})).status(),409);
  await page.getByRole('button',{name:'New',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'New agent',exact:true}).click();
  await page.getByLabel('name',{exact:true}).fill('Do not create');
  await page.getByLabel('role',{exact:true}).fill('Clerk');
  await page.getByLabel('instructions',{exact:true}).fill('Review a synthetic agenda.');
  await page.getByRole('button',{name:'Review profile'}).click();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  assert(!(await call({action:'list'})).profiles.some(p=>p.name==='Do not create'));
  const suffix=Date.now().toString().slice(-5);
  async function clickConfirm(){
    const reply=page.waitForResponse(r=>r.url().endsWith('/api/office')&&r.request().postDataJSON().action==='confirm');
    await page.getByRole('button',{name:'Confirm and send'}).click();
    const res=await reply,body=await res.json();console.log('confirm',res.status(),body.error||'ok');assert(res.ok());return body;
  }
  const created=[];
  let confirmedCreate;
  for(const [role,instructions] of [['Lead','Write concise synthetic meeting agendas.'],['Reviewer','Check quantities and missing agenda items.']]){
    await page.getByRole('button',{name:'New',exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'New agent',exact:true}).click();
    await page.getByLabel('name',{exact:true}).fill(role+' '+suffix);
    await page.getByLabel('role',{exact:true}).fill(role);
    await page.getByLabel('instructions',{exact:true}).fill(instructions);
    await page.getByRole('button',{name:'Review profile'}).click();
    const sent=page.waitForRequest(r=>r.url().endsWith('/api/office')&&r.postDataJSON().action==='confirm');
    const r=await clickConfirm();created.push(r.profile);confirmedCreate=(await sent).postDataJSON();
    const replay=await post('/api/office',confirmedCreate);assert.equal(replay.status(),200);
    assert.equal((await replay.json()).profile.id,r.profile.id);
  }
  await page.getByRole('navigation',{name:'Chats'}).getByRole('button').filter({hasText:created[1].name}).click();
  await page.getByRole('button',{name:'Edit profile'}).click();
  await page.getByRole('heading',{name:'Edit agent'}).waitFor();
  await page.getByLabel('role',{exact:true}).fill('Office reviewer');
  if(out)await page.screenshot({path:join(out,'office-edit-profile.png')});
  await page.getByRole('button',{name:'Review profile'}).click();
  const edited=await clickConfirm();assert.equal((await call({action:'profile',agent:edited.profile.id})).role,'Office reviewer');
  if(out)await page.screenshot({path:join(out,'office-roles.png')});
  result.profiles=created.map(p=>({id:p.id,name:p.name}));result.editedRole=edited.profile.role;
  await page.getByRole('button',{name:'New assignment',exact:true}).click();
  await page.getByRole('combobox').nth(0).selectOption(created[0].id);
  await page.getByRole('combobox').nth(1).selectOption(created[1].id);
  await page.getByRole('button',{name:'Review assignment'}).click();
  const initial=await clickConfirm();result.channel=initial.channel;
  for(let i=0;i<3;i++){
    let snapshot;
    for(let j=0;j<75;j++){
      snapshot=await call({action:'channel',channel:initial.channel});
      if(snapshot.tasks.some(t=>t.state==='failed'))throw Error('OpenBot marked a channel assignment failed');
      if(snapshot.tasks.filter(t=>t.state==='completed').length>=i+1&&snapshot.replies.length>=i+1)break;
      await delay(1000);
    }
    console.log('channel stage',i,snapshot.tasks.map(t=>t.state),snapshot.replies.length);
    assert(snapshot.tasks.filter(t=>t.state==='completed').length>=i+1);
    if(i<2){
      const refreshed=page.waitForResponse(r=>r.url().endsWith('/api/office')&&r.request().postDataJSON().action==='channel');
      await page.getByRole('button',{name:'Refresh status'}).click(); await refreshed;
      await page.getByRole('button',{name:i===0?'Review handoff to reviewer':'Review return to lead'}).click();
      await clickConfirm();
    }else{
      assert.deepEqual(snapshot.replies.map(r=>r.agent),[created[0].id,created[1].id,created[0].id]);
      assert.equal(new Set(snapshot.tasks.map(t=>t.id)).size,3);
      result.tasks=snapshot.tasks;result.replies=snapshot.replies;
      await page.getByRole('button',{name:'Refresh status'}).click();
      await page.getByText(snapshot.replies.at(-1).text,{exact:false}).last().waitFor();
      if(out)await page.screenshot({path:join(out,'office-final.png'),fullPage:true});
      await page.setViewportSize({width:390,height:844});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(out)await page.screenshot({path:join(out,'office-phone-chat.png')});
      await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('button',{name:/Workspace/}).click();
      await page.getByRole('textbox',{name:'Search chats'}).fill(created[1].name);
      if(out)await page.screenshot({path:join(out,'office-phone-workspace.png')});
      await page.getByRole('navigation',{name:'Chats'}).getByRole('button').filter({hasText:created[1].name}).click();
      await page.getByRole('heading',{name:created[1].name,exact:true}).waitFor();
      assert(await page.getByRole('button',{name:'Edit profile'}).isVisible());
      await page.reload();await page.getByRole('heading',{name:created[1].name,exact:true}).waitFor();
      result.phone={width:390,height:844,searched:true,openedAgent:true};
    }
  }
  const other=await browser.newPage(),peer=process.env.OFFICE_PEER_ORIGIN;
  assert.equal(new URL(peer).hostname,'127.0.0.1');
  const [peerName,peerPassword]=(await readFile(process.env.OFFICE_PEER_LOGIN,'utf8')).trim().split('\n');
  const peerPost=(base,path,data)=>other.request.post(base+path,{headers:{Origin:base},data});
  assert.equal((await peerPost(peer,'/api/session',{username:peerName,password:peerPassword})).status(),200);
  const peerCall=data=>peerPost(peer,'/api/office',{workspace:'field',...data});
  assert.equal((await peerCall({action:'conversation',agent:created[0].id})).status(),404);
  assert.equal((await peerCall({action:'channel',channel:result.channel})).status(),404);
  assert.equal((await peerCall({action:'preview',kind:'edit',agent:created[0].id,name:'Foreign',role:'Reviewer',instructions:'Check notebooks.'})).status(),404);
  assert.equal((await peerCall({...confirmedCreate,workspace:'field'})).status(),404);
  assert.equal((await peerPost(origin,'/api/office',{action:'list',workspace:'ops'})).status(),401);
  const view=await (await peerCall({action:'list'})).json();
  assert(!view.profiles.some(p=>created.some(a=>p.id===a.id)));
  result.isolation='Foreign profile, channel, edit and replay denied; separate session rejected';
  result.model='nemotron-3.5-lightning';
  if(out)await writeFile(join(out,'office-results.json'),JSON.stringify(result,null,2));
}finally{await browser.close()}
