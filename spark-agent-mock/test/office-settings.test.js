import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {settingsSchema,getSettings,saveSettings,contextFor,requireTeammate} from '../lib/office-settings.js';
test('agent settings are isolated, versioned and directional',()=>{
  const db=new DatabaseSync(':memory:'),scope=['owner','space'],key=[...scope,'lead'];
  settingsSchema(db);
  const blank=getSettings(db,key);
  assert.throws(()=>requireTeammate(db,scope,'lead','reviewer'));
  const saved=saveSettings(db,key,{...blank,skills:['filing'],notes:['Use the blue folder.'],teammates:['reviewer']},['lead','reviewer']);
  requireTeammate(db,scope,'lead','reviewer');
  assert.throws(()=>requireTeammate(db,scope,'reviewer','lead'));
  assert.throws(()=>saveSettings(db,key,blank,['lead']));
  for(const other of [['another','space','lead'],['owner','other','lead'],[...scope,'reviewer']]) assert.deepEqual(getSettings(db,other),blank);
  assert.deepEqual(contextFor(db,key,true).notes,saved.notes);
  assert.deepEqual(contextFor(db,key,false).notes,[]);
  for(const change of [{teammates:['foreign']},{teammates:['lead']},{skills:['shell']},{notes:['x'.repeat(241)]}])
    assert.throws(()=>saveSettings(db,key,{...saved,...change},['lead','reviewer']));
  const edited=saveSettings(db,key,{...saved,notes:['Use the yellow folder.']},['lead','reviewer']);
  saveSettings(db,key,{...edited,notes:[],teammates:[]},['lead','reviewer']);
  assert.deepEqual(getSettings(db,key).notes,[]);assert.throws(()=>requireTeammate(db,scope,'lead','reviewer'));
  db.close();
});
