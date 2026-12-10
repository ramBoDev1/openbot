import {HttpError} from './http.js';

import {librarySchema,library} from './skill-library.js';
export function settingsSchema(db) {
  librarySchema(db);
  db.exec('CREATE TABLE IF NOT EXISTS office_settings(owner TEXT, workspace TEXT, agent TEXT, revision INTEGER, data TEXT NOT NULL, PRIMARY KEY(owner, workspace, agent))');
}
export function getSettings(db, key) {
  const row = db.prepare('SELECT revision,data FROM office_settings WHERE owner=? AND workspace=? AND agent=?').get(...key);
  const ids=new Set(library(db,key.slice(0,2)).map(s=>s.id));
  const settings=row ? {...JSON.parse(row.data), revision:row.revision} : {skills:[],notes:[],teammates:[],revision:0};
  return {...settings,skills:settings.skills.filter(id=>ids.has(id))};
}
export function saveSettings(db, key, input, roster) {
  const ids=new Set(library(db,key.slice(0,2)).map(s=>s.id));
  const {skills, notes, teammates, revision} = input;
  const validList = (rows,max,accept) => Array.isArray(rows) && rows.length <= max && new Set(rows).size === rows.length && rows.every(accept);
  if (!Number.isSafeInteger(revision) || revision<0 || !validList(skills,6,s=>ids.has(s)) ||
      !validList(notes,8,n=>typeof n==='string' && n===n.trim() && n.length>0 && n.length<=240 && !/[\x00-\x1f\x7f]/.test(n)) ||
      !validList(teammates,32,t=>t!==key[2] && roster.includes(t))) throw new HttpError('Invalid agent settings',400);
  const data=JSON.stringify({skills,notes,teammates});
  const write=revision===0 ? db.prepare('INSERT OR IGNORE INTO office_settings VALUES(?,?,?,1,?)').run(...key,data) :
    db.prepare('UPDATE office_settings SET revision=revision+1,data=? WHERE owner=? AND workspace=? AND agent=? AND revision=?').run(data,...key,revision);
  if (!write.changes) throw new HttpError('Settings changed. Reopen before saving.',409);
  return getSettings(db,key);
}
export function contextFor(db,key,privateChat) {
  const settings=getSettings(db,key);
  return {skills:library(db,key.slice(0,2)).filter(s=>settings.skills.includes(s.id)).map(({name,instructions})=>({name,instructions})),notes:privateChat?settings.notes:[]};
}
export function requireTeammate(db,scope,from,to) {
  if(from===to || !getSettings(db,[...scope,from]).teammates.includes(to)) throw new HttpError('This agent has not approved that teammate.',403);
}
