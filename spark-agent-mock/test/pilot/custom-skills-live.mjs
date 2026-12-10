// Run on disposable workspaces with an empty skill library.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
const browser=await chromium.launch(),out=process.env.OFFICE_EVIDENCE_DIR;
async function client(origin,login,workspace){
  assert.equal(new URL(origin).hostname,'127.0.0.1');
  const page=await browser.newPage(),[username,password]=(await readFile(login,'utf8')).trim().split('\n');
  await page.goto(origin);await page.locator('[name=username]').fill(username);await page.locator('[name=password]').fill(password);
  await page.locator('form button').click();await page.getByLabel('OpenBot office team').waitFor();
  const post=data=>page.request.post(origin+'/api/office',{headers:{Origin:origin},data:{workspace,...data}});
  const ok=async data=>{const r=await post(data);assert(r.ok(),data.action+' HTTP '+r.status());return r.json()};
  return {origin,page,post,ok};
}
try{
  const a=await client(process.env.OFFICE_TEST_ORIGIN,process.env.OFFICE_TEST_LOGIN,'ops');
  const b=await client(process.env.OFFICE_PEER_ORIGIN,process.env.OFFICE_PEER_LOGIN,'field');
  const proof=[];
  for(const [label,client,peer] of [['desktop',a,b],['phone',b,a]]){
    const {page,ok,origin}=client;
    await page.setViewportSize(label==='desktop'?{width:1280,height:800}:{width:390,height:844});
    const create=async name=>(await ok({action:'confirm',...await ok({action:'preview',kind:'create',name,role:'Guide',instructions:'Answer the travel question briefly.'})})).profile.id;
    const agent=await create('Trail guide'),control=await create('City guide');
    async function open(id){await page.goto(origin+'/#agent/'+id);await page.reload();await page.locator('textarea[aria-label^="Message "]').waitFor()}
    const button=name=>page.getByRole('button',{name,exact:true});
    async function settings(){await button('Skills & memory').click();await page.getByRole('dialog').waitFor()}
    async function save(){await button('Save agent settings').click();await page.getByRole('dialog').waitFor({state:'hidden'})}
    await open(agent);await settings();await button('Find skills').click();
    const search=page.getByLabel('Search skills');await search.fill('xyz-no-match');await page.getByText('No matching skills.').waitFor();
    await search.fill('packing');await button('Packing checklist').click();await page.getByText('Bundled catalog v1').waitFor();
    if(out)await page.locator('.skill-library').screenshot({path:join(out,'find-skills-'+label+'.png')});
    await button('Install skill').click();await button('Installed in workspace').waitFor();
    await button('Installed').click();await button('Packing checklist').click();await button('Edit skill').click();
    const marker='TRAIL KIT '+label.toUpperCase();
    await page.getByLabel('Instructions',{exact:true}).fill('For a packing question begin with the exact heading '+marker+'. Then list three items.');
    await button('Save skill').click();await button('Edit skill').waitFor();
    const current=await ok({action:'settings',agent}),skill=current.library.find(s=>s.source==='packing');
    assert(!current.settings.skills.includes(skill.id));
    assert.equal((await peer.post({action:'editSkill',...skill,name:'Changed'})).status(),404);
    assert.equal((await peer.post({action:'settings',agent})).status(),404);
    await button('Agent').click();await page.getByLabel('Packing checklist').check();await save();
    await page.reload();await settings();assert(await page.getByLabel('Packing checklist').isChecked());
    if(out)await page.locator('.skill-library').screenshot({path:join(out,'enabled-skills-'+label+'.png')});
    await save();
    async function ask(id){
      await open(id);const history=async()=>(await ok({action:'conversation',agent:id})).messages;
      const prior=new Set((await history()).map(m=>m.id));
      await page.locator('textarea[aria-label^="Message "]').fill('What should I pack for a short walk in the rain?');
      await button('Send message').click();
      for(let i=0;i<90;i++){await page.waitForTimeout(1000);const reply=(await history()).find(m=>!prior.has(m.id)&&!m.own&&m.status==='completed');if(reply)return reply}
      throw Error('Native reply timed out');
    }
    const active=await ask(agent);assert(active.text.includes(marker),'Edited skill heading missing');
    await page.reload();await page.getByText(active.text,{exact:true}).last().waitFor();
    const plain=await ask(control);assert(!plain.text.includes(marker));
    await open(agent);await settings();await page.getByLabel('Packing checklist').uncheck();await save();
    assert.deepEqual((await ok({action:'settings',agent})).settings.skills,[]);
    await settings();await page.getByLabel('Packing checklist').check();await save();
    await settings();await button('Installed').click();await button('Create skill').click();
    await page.getByLabel('Name',{exact:true}).fill('Tiny poems');await page.getByLabel('Description',{exact:true}).fill('Three-line poems');
    await page.getByLabel('Instructions',{exact:true}).fill('Use exactly three lines.');await button('Save skill').click();
    await button('Tiny poems').click();page.once('dialog',d=>d.accept());await button('Remove skill').click();await button('Tiny poems').waitFor({state:'detached'});
    await button('Packing checklist').click();page.once('dialog',d=>d.accept());await button('Remove skill').click();await button('Packing checklist').waitFor({state:'detached'});
    const end=await ok({action:'settings',agent});assert.equal(end.library.length,0);assert.equal(end.settings.skills.length,0);
    proof.push({viewport:label,enabledReply:active.text,comparisonReply:plain.text,replyIds:[active.id,plain.id],persisted:true,customCrud:true,reactivation:true,foreignEdit:404});
  }
  if(out)await writeFile(join(out,'custom-skills-verification.json'),JSON.stringify({runtime:'OpenBot 0.87.0',model:'nemotron-3.5-lightning',proof},null,2));
  console.log('Both browser sizes passed discovery, editable installation, activation, native replies and removal.');
}finally{await browser.close()}
