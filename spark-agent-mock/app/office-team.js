'use client';
import {useEffect,useState} from 'react';
const blank={name:'',role:'',instructions:''};
export function OfficeTeam({workspace,logout}){
  const [profiles,setProfiles]=useState([]),[form,setForm]=useState(blank),[edit,setEdit]=useState('');
  const [lead,setLead]=useState(''),[reviewer,setReviewer]=useState(''),[preview,setPreview]=useState(null);
  const [channels,setChannels]=useState([]),[current,setCurrent]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function post(data){
    const res=await fetch('/api/office',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspace,...data})});
    const value=await res.json();if(!res.ok)throw Error(value.error);return value;
  }
  async function refresh(id){
    const data=await post({action:'list'});setProfiles(data.profiles);setChannels(data.channels);
    if(id)setCurrent(await post({action:'channel',channel:id}));
  }
  async function act(fn){setBusy(true);setError('');try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}}
  useEffect(()=>{act(()=>refresh())},[workspace]);
  const review=data=>act(async()=>setPreview(await post({action:'preview',...data})));
  const selected=channels.find(c=>c.id===current?.id);
  return <main className="panel" style={{maxWidth:880,margin:'1rem auto',padding:'1.5rem'}}>
    <header><h1>OpenBot office team</h1><p>{workspace} · Nemotron 3.5 Lightning</p><button onClick={logout}>Sign out</button></header>
    {error&&<p role="alert">{error}</p>}
    {preview?<section><h2>Review before sending</h2><dl>{Object.entries(preview.body).filter(([k])=>k!=='expected').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <button disabled={busy} onClick={()=>act(async()=>{const result=await post({action:'confirm',...preview});setPreview(null);setForm(blank);setEdit('');await refresh(result.channel||current?.id)})}>Confirm and send</button>
      <button disabled={busy} onClick={()=>act(async()=>{await post({action:'cancel',id:preview.id});setPreview(null)})}>Cancel</button></section>:
    <><section><h2>Team members</h2>{profiles.map(a=><button key={a.id} disabled={busy} onClick={()=>act(async()=>{const p=await post({action:'profile',agent:a.id});setForm(p);setEdit(a.id)})}>{a.name} · {a.role}</button>)}
      <h3>{edit?'Edit agent':'New agent'}</h3>{['name','role','instructions'].map(k=><label key={k}>{k}<input value={form[k]} maxLength={{name:48,role:64,instructions:600}[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}
      <button disabled={busy||!form.name||!form.role||!form.instructions} onClick={()=>review({kind:edit?'edit':'create',agent:edit,...form})}>Review profile</button>
      {edit&&<button onClick={()=>{setEdit('');setForm(blank)}}>New agent</button>}</section>
      <section><h2>Office assignment</h2><p>Draft, review and finalize an agenda for restocking 12 notebooks. Confirm each handoff.</p>
      {[['Lead',lead,setLead],['Reviewer',reviewer,setReviewer]].map(([label,value,change])=><label key={label}>{label}<select value={value} onChange={e=>change(e.target.value)}><option value="">Choose agent</option>{profiles.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>)}
      <button disabled={busy||!lead||!reviewer||lead===reviewer} onClick={()=>review({kind:'start',lead,reviewer})}>Review assignment</button>
      {channels.map(c=><button key={c.id} onClick={()=>act(()=>refresh(c.id))}>Open {c.id}</button>)}
      {current&&<article><h3>Channel results</h3><p>{current.id}</p>{current.tasks.map(t=><p key={t.id}>{profiles.find(p=>p.id===t.agent)?.name} · {t.state} · {t.id}</p>)}
      {current.replies.map(r=><p key={r.id}><strong>{profiles.find(p=>p.id===r.agent)?.name}</strong> {r.text}</p>)}
      <button disabled={busy} onClick={()=>act(()=>refresh(current.id))}>Refresh status</button>
      {selected&&selected.step<2&&<button disabled={busy} onClick={()=>review({kind:'advance',channel:current.id,step:selected.step+1})}>{selected.step===0?'Review handoff to reviewer':'Review return to lead'}</button>}</article>}</section></>}
  </main>;
}
