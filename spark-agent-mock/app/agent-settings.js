'use client';
import {SkillLibrary} from './skill-library.js';
import {useState} from 'react';

export function AgentSettings({initial,library,discovery,change,peers,save,busy}){
  const [draft,setDraft]=useState(initial);
  function toggle(field,id){
    setDraft(current=>({...current,[field]:current[field].includes(id)?current[field].filter(v=>v!==id):[...current[field],id]}));
  }
  function updateNotes(notes){setDraft(current=>({...current,notes}))}
  return <form onSubmit={e=>{e.preventDefault();save({...draft,notes:draft.notes.map(n=>n.trim())})}}>
    <SkillLibrary items={library} discovery={discovery} enabled={draft.skills} onToggle={id=>toggle('skills',id)} busy={busy} change={async data=>{
      const result=await change(data);
      if(result)setDraft(state=>({...state,skills:state.skills.filter(id=>result.some(s=>s.id===id))}));
      return Boolean(result);
    }}/>
    <fieldset><legend>Private memory</legend><p>Notes guide direct replies. Add reference text for this agent. Omit credentials.</p>
      {draft.notes.map((note,i)=><div key={i}><input aria-label={'Note '+(i+1)} required maxLength={240} value={note}
        onChange={e=>updateNotes(draft.notes.map((v,j)=>j===i?e.target.value:v))}/>
        <button type="button" onClick={()=>updateNotes(draft.notes.filter((_,j)=>j!==i))}>Remove note {i+1}</button></div>)}
      <button type="button" disabled={draft.notes.length>=8} onClick={()=>updateNotes([...draft.notes,''])}>Add note</button></fieldset>
    <fieldset><legend>Allowed teammates</legend><p>Allow this agent to send a confirmed handoff to the selected teammates.</p>
      {peers.map(p=><label key={p.id}><input type="checkbox" checked={draft.teammates.includes(p.id)} onChange={()=>toggle('teammates',p.id)}/>{p.name}</label>)}</fieldset>
    <button className="ow-primary" disabled={busy}>Save agent settings</button>
  </form>;
}
