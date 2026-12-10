import {randomUUID} from 'node:crypto';
import {HttpError} from './http.js';
export const discovery=[
  {id:'packing',name:'Packing checklist',description:'Group travel essentials by when you need them.',instructions:'For packing questions, start with the exact heading PACK MAP. Use three short sections named Wear, Carry and Stow.'},
  {id:'translation',name:'Translation companion',description:'Translate a phrase and explain its tone.',instructions:'Give a natural translation followed by a literal translation and one sentence on tone.'},
  {id:'story',name:'Story sparks',description:'Develop an idea into three scene prompts.',instructions:'Suggest three concise scenes in order. Give each a setting, a choice and a consequence.'}
].map(item=>({...item,source:'Bundled catalog v1'}));
export function librarySchema(db){
  db.exec('CREATE TABLE IF NOT EXISTS custom_skill(owner TEXT NOT NULL,workspace TEXT NOT NULL,id TEXT NOT NULL,source TEXT,name TEXT NOT NULL,description TEXT NOT NULL,instructions TEXT NOT NULL,revision INTEGER NOT NULL,PRIMARY KEY(owner,workspace,id),UNIQUE(owner,workspace,source))');
}
export function library(db,scope){
  return db.prepare('SELECT id,source,name,description,instructions,revision FROM custom_skill WHERE owner=? AND workspace=? ORDER BY name,id').all(...scope);
}
function field(value,max){
  if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value))throw new HttpError('Invalid skill text',400);
  return value.trim();
}
export function changeSkill(db,scope,input){
  const {action,id,revision}=input;
  db.exec('BEGIN IMMEDIATE');
  try{
    const rows=library(db,scope);
    if(action==='installSkill'||action==='createSkill'){
      let data=input,source=null;
      if(action==='installSkill'){
        data=discovery.find(x=>x.id===id);
        if(!data)throw new HttpError('Unknown catalog skill',404);
        source=data.id;
      }
      if(!source||!rows.some(x=>x.source===source)){
        if(rows.length>=48)throw new HttpError('Library is full',409);
        db.prepare('INSERT INTO custom_skill VALUES(?,?,?,?,?,?,?,1)').run(...scope,randomUUID(),source,field(data.name,64),field(data.description,240),field(data.instructions,1200));
      }
    }else{
      const row=rows.find(x=>x.id===id);
      if(!row)throw new HttpError('Unknown skill',404);
      if(row.revision!==revision)throw new HttpError('Skill changed. Reopen the library.',409);
      if(action==='editSkill')db.prepare('UPDATE custom_skill SET name=?,description=?,instructions=?,revision=revision+1 WHERE owner=? AND workspace=? AND id=?').run(field(input.name,64),field(input.description,240),field(input.instructions,1200),...scope,id);
      else if(action==='deleteSkill')db.prepare('DELETE FROM custom_skill WHERE owner=? AND workspace=? AND id=?').run(...scope,id);
      else throw new HttpError('Unknown operation',400);
    }
    const result=library(db,scope);db.exec('COMMIT');return result;
  }catch(error){db.exec('ROLLBACK');throw error}
}
