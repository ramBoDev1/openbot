'use client';
import {useState} from 'react';
const blank={name:'',description:'',instructions:''};
export function SkillLibrary({items,discovery,enabled,onToggle,change,busy}){
  const [tab,setTab]=useState('Agent'),[query,setQuery]=useState(''),[preview,setPreview]=useState(null),[editor,setEditor]=useState(null);
  const switchTab=value=>{setTab(value);setPreview(null);setEditor(null);setQuery('')};
  const matches=row=>(row.name+' '+row.description+' '+row.instructions).toLowerCase().includes(query.trim().toLowerCase());
  const rows=(tab==='Find skills'?discovery:items).filter(matches);
  return <section className="skill-library"><h3>Skills</h3><nav aria-label="Skill views">{['Agent','Installed','Find skills'].map(value=><button type="button" aria-pressed={tab===value} onClick={()=>switchTab(value)} key={value}>{value}</button>)}</nav>
    <p>{tab==='Agent'?'Choose the skills this agent can use in replies.':tab==='Installed'?'Manage editable copies in this workspace.':'Search the built-in catalog and preview a skill before installing.'}</p>
    {tab!=='Agent'&&<label>Search skills<input value={query} onChange={e=>{setQuery(e.target.value);setPreview(null)}}/></label>}
    {tab==='Installed'&&<button type="button" onClick={()=>setEditor({...blank})}>Create skill</button>}
    {editor?<div className="skill-detail">{Object.keys(blank).map(key=><label key={key}>{key[0].toUpperCase()+key.slice(1)}
      {key==='instructions'?<textarea aria-label="Instructions" maxLength={1200} value={editor[key]} onChange={e=>setEditor({...editor,[key]:e.target.value})}/>:<input aria-label={key==="name"?"Name":"Description"} maxLength={key==='name'?64:240} value={editor[key]} onChange={e=>setEditor({...editor,[key]:e.target.value})}/>}</label>)}
      <button type="button" className="ow-primary" disabled={busy||Object.keys(blank).some(k=>!editor[k].trim())} onClick={async()=>{if(await change({...editor,action:editor.id?'editSkill':'createSkill'}))setEditor(null)}}>Save skill</button>
      <button type="button" onClick={()=>setEditor(null)}>Cancel edit</button></div>:
    <div>{rows.map(row=><div className="skill-row" key={row.id}>{tab==='Agent'?<label><input type="checkbox" checked={enabled.includes(row.id)} onChange={()=>onToggle(row.id)}/>{row.name}</label>:
      <button type="button" aria-expanded={preview===row.id} onClick={()=>setPreview(preview===row.id?null:row.id)}>{row.name}</button>}<p>{row.description}</p>
      {preview===row.id&&<div className="skill-detail"><small>{tab==='Find skills'?row.source:row.source?'Editable catalog copy':'Created in this workspace'}</small><p>{row.instructions}</p>
        {tab==='Find skills'?<button type="button" className="ow-primary" disabled={busy||items.some(s=>s.source===row.id)} onClick={()=>change({action:'installSkill',id:row.id})}>{items.some(s=>s.source===row.id)?'Installed in workspace':'Install skill'}</button>:
        <><button type="button" onClick={()=>setEditor({...row})}>Edit skill</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm('Remove this skill from the workspace and all agents?'))change({action:'deleteSkill',id:row.id,revision:row.revision})}}>Remove skill</button></>}</div>}</div>)}
      {!rows.length&&<p>{query?'No matching skills.':tab==='Agent'?'No installed skills yet. Open Find skills or create one under Installed.':'Your library is empty.'}</p>}</div>}
  </section>
}
