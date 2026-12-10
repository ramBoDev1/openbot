'use client';
import {useEffect,useRef,useState} from 'react';
import './office-workspace.css';
import {AgentSettings} from './agent-settings.js';
import {DirectComposer} from './direct-composer.js';

const emptyProfile={name:'',role:'',instructions:''};
const initials=name=>(name||'?').split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();
const date=value=>value?new Date(value).toLocaleDateString(undefined,{month:'short',day:'numeric'}):'';
const stamp=value=>value?new Date(value).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';
function Face({name}){return <span aria-hidden="true" className="ow-face" style={{'--hue':Array.from(name||'').reduce((n,c)=>n+c.charCodeAt(0),0)%360}}>{initials(name)}</span>}
function Modal({title,close,children}){
  const ref=useRef(null);
  useEffect(()=>{const d=ref.current;d.showModal();return()=>d.close()},[]);
  return <dialog className="ow-dialog" aria-label={title} ref={ref} onCancel={e=>{e.preventDefault();close()}}>
    <header><h2>{title}</h2><button aria-label="Close" onClick={close}>×</button></header>{children}</dialog>;
}
export function OfficeTeam({workspace,logout}){
  const [items,setItems]=useState({profiles:[],channels:[]}),[selected,setSelected]=useState(null);
  const [pane,setPane]=useState('chat'),[filter,setFilter]=useState('All'),[query,setQuery]=useState('');
  const [dialog,setDialog]=useState(''),[form,setForm]=useState(emptyProfile),[edit,setEdit]=useState('');
  const [lead,setLead]=useState(''),[reviewer,setReviewer]=useState(''),[preview,setPreview]=useState(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[collapsed,setCollapsed]=useState(false);
  const [settings,setSettings]=useState(null);
  const timeline=useRef(null),locked=useRef(false);
  async function post(data){
    const res=await fetch('/api/office',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspace,...data})});
    const body=await res.json();if(!res.ok)throw Error(body.error);return body;
  }
  async function act(fn){
    if(locked.current)return;locked.current=true;setBusy(true);setError('');
    try{await fn()}catch(e){setError(e.message)}finally{locked.current=false;setBusy(false)}
  }
  async function list(){const data=await post({action:'list'});setItems(data);return data}
  async function open(kind,id,remember=true){
    const data=kind==='channel'?await post({action:'channel',channel:id}):await post({action:'conversation',agent:id});
    setSelected({kind,id,...data});setPane('chat');
    const hash='#'+kind+'/'+encodeURIComponent(id);
    if(remember&&location.hash!==hash)history.pushState(null,'',hash);
  }
  useEffect(()=>{
    async function restore(){
      const data=await list(),[kind,id]=location.hash.slice(1).split('/');
      if(kind==='agent'&&data.profiles.some(p=>p.id===id))await open(kind,id,false);
      else if(kind==='channel'&&data.channels.some(c=>c.id===id))await open(kind,id,false);
      else if(data.profiles.some(p=>p.chatEnabled))await open('agent',data.profiles.find(p=>p.chatEnabled).id,false);
      else if(data.channels[0])await open('channel',data.channels[0].id,false);
      else setPane('workspace');
    }
    const navigate=()=>act(restore);
    navigate();window.addEventListener('popstate',navigate);
    return()=>window.removeEventListener('popstate',navigate);
  },[workspace]);
  useEffect(()=>{if(timeline.current)timeline.current.scrollTop=timeline.current.scrollHeight},[selected]);
  const agent=selected?.profile,channel=items.channels.find(c=>c.id===selected?.id);
  const activeId=selected?.id;
  async function refreshChat(id){
    const data=await post({action:'conversation',agent:id});
    setSelected(current=>current?.id===id?{...current,...data}:current);
  }
  useEffect(()=>{
    if(!agent||selected.state!=='waiting')return;
    let stopped=false,timer;
    const deadline=Date.now()+100000;
    async function update(){
      try{
        const data=await post({action:'conversation',agent:activeId});
        if(stopped)return;
        setSelected(current=>current?.id===activeId?{...current,...data}:current);
        if(data.state!=='waiting')return;
        if(Date.now()>deadline){setError('Still waiting. Refresh status to check again.');return}
        timer=setTimeout(update,1200);
      }catch{if(!stopped)setError('Could not refresh the conversation. Use Refresh status to retry.')}
    }
    timer=setTimeout(update,700);return()=>{stopped=true;clearTimeout(timer)};
  },[activeId,selected?.state]);
  const name=agent?.name||selected?.name||'Chats';
  const profile=id=>items.profiles.find(a=>a.id===id);
  const showSettings=()=>act(async()=>{
    const data=await post({action:'settings',agent:agent.id});
    setSettings({...data,agent:agent.id});setDialog('settings');
  });
  const showProfile=()=>{setEdit(agent.id);setForm({name:agent.name,role:agent.role,instructions:agent.instructions});setDialog('profile')};
  const newProfile=()=>{setEdit('');setForm(emptyProfile);setDialog('profile')};
  function assignment(){setLead(agent?.id||'');setReviewer('');setDialog('assignment')}
  const review=data=>act(async()=>{setPreview(await post({action:'preview',...data}));setDialog('confirm')});
  const close=()=>act(async()=>{if(preview)await post({action:'cancel',id:preview.id});setPreview(null);setDialog('')});
  const confirm=()=>act(async()=>{const r=await post({action:'confirm',...preview});setPreview(null);setDialog('');
    await list();if(r.profile)await open('agent',r.profile.id);else if(r.channel)await open('channel',r.channel)});
  const rows=[...items.profiles.map(a=>({kind:'agent',id:a.id,name:a.name,tag:a.role,detail:a.description})),
    ...items.channels.map(c=>({kind:'channel',id:c.id,name:c.name,tag:'Channel',detail:c.preview||c.title,at:c.at}))];
  const visible=rows.filter(r=>(filter==='All'||filter===(r.kind==='agent'?'Agents':'Channels'))&&
    [r.name,r.tag,r.detail].join(' ').toLowerCase().includes(query.toLowerCase()));
  const step=channel?.step??0;
  const advance=()=>review({kind:'advance',channel:selected.id,step:step+1});
  const nextLabel=step===0?'Review handoff to reviewer':'Review return to lead';
  const latest=selected?.tasks?.at(-1);
  return <main className={'ow-shell'+(collapsed?' ow-collapse':'')} data-pane={pane} aria-label="OpenBot office team">
    <nav className="ow-rail" aria-label="Server"><span title={workspace} className="ow-server">{initials(workspace)}</span>
      <button aria-label="Show workspace" title="Workspace" onClick={()=>{setCollapsed(false);setPane('workspace')}}>☷</button>
      <button className="ow-account" title="Account" aria-label="Account" onClick={()=>setDialog('account')}>{initials(workspace)}</button></nav>
    <aside className="ow-side"><header><strong>{workspace}</strong><button title="Collapse sidebar" aria-label="Collapse sidebar" onClick={()=>setCollapsed(true)}>◧</button></header>
      <div className="ow-tools"><label><span aria-hidden="true">⌕</span><input aria-label="Search chats" placeholder="Search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <button className="ow-add" title="New" aria-label="New" onClick={()=>setDialog('new')}>＋</button></div>
      <div className="ow-tabs">{['All','Agents','Channels'].map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f}</button>)}</div>
      <nav className="ow-list" aria-label="Chats">{visible.map(r=><button key={r.id} title={[r.name,r.tag,r.at?stamp(r.at):null].filter(Boolean).join(' · ')} aria-current={selected?.id===r.id?'page':undefined} disabled={busy} onClick={()=>act(()=>open(r.kind,r.id))}>
        {r.kind==='agent'?<Face name={r.name}/>:<span className="ow-hash">#</span>}<span className="ow-row"><span><b>{r.name}</b><small>{r.tag}</small></span><em>{r.detail}</em></span><time>{date(r.at)}</time></button>)}
        {!visible.length&&<p>{query?'No matching chats':'No chats yet'}</p>}</nav></aside>
    <section className="ow-chat"><header>{collapsed&&<button aria-label="Expand sidebar" onClick={()=>setCollapsed(false)}>◧</button>}
      <h1>{name}</h1><span>·</span><span>{agent?.role||selected?.title||workspace}</span>
      <small>Nemotron 3.5 Lightning</small>{agent&&<button onClick={showSettings}>Skills &amp; memory</button>}{agent&&<button aria-label="Edit profile" title="Edit profile" onClick={showProfile}>⚙</button>}</header>
      <div className="ow-body"><div className="ow-scroll" ref={timeline}>
      {!!selected?.messages?.length&&<time className="ow-date">{stamp(selected.messages[0].at)}</time>}
      {selected?.messages?.map(m=><article className={m.own?'ow-msg ow-own':'ow-msg'} key={m.id}>
        {!m.own&&<div className="ow-author"><Face name={m.author}/><strong>{m.author}</strong></div>}<p>{m.text}</p></article>)}
      {!selected?.messages?.length&&<div className="ow-empty"><h2>{selected?'No messages yet':'Choose a chat'}</h2>
        {agent?<p>Send a message to {agent.name}.</p>:<button onClick={newProfile}>New agent</button>}</div>}</div>
      {error&&!dialog&&<p role="alert" className="ow-error">{error}</p>}
      <footer>{selected?.tasks?.length>0&&<details className="ow-tasks"><summary>Tasks <span>{selected.tasks.filter(t=>t.state==='completed').length}/{selected.tasks.length}</span></summary>
        {selected.tasks.map(t=><div key={t.id}>{profile(t.agent)?.name||'Agent'}<span>{t.state}</span></div>)}</details>}
        {agent?.chatEnabled?<><DirectComposer key={agent.id} agent={agent} busy={busy} state={selected.state} onSend={async attempt=>{
          await post({action:'sendChat',agent:agent.id,...attempt});
          setSelected(current=>current?.id===agent.id?{...current,state:'waiting'}:current);
          await refreshChat(agent.id);
        }}/><div className="ow-chat-tools"><button aria-label="New assignment" onClick={assignment}>New assignment</button>
          <button aria-label="Refresh status" onClick={()=>act(()=>refreshChat(agent.id))}>Refresh status</button></div></>:
        <div className="ow-compose"><button aria-label="New assignment" title="New assignment" onClick={assignment}>＋</button>
          <button className="ow-prompt" disabled={busy||(channel&&step<2&&latest?.state!=='completed')} onClick={channel&&step<2?advance:assignment}>{channel&&step<2?nextLabel:'Start office assignment'}</button>
          {selected&&<button title="Refresh status" aria-label="Refresh status" onClick={()=>act(async()=>{await list();await open(selected.kind,selected.id)})}>↻</button>}</div>}</footer></div></section>
    <nav className="ow-mobile" aria-label="Mobile navigation">{['chat','workspace'].map(p=><button key={p} aria-pressed={pane===p} onClick={()=>setPane(p)}>{p==='chat'?'◯  Chat':'▦  Workspace'}</button>)}</nav>
    {dialog&&<Modal title={({settings:'Agent settings',new:'New',account:'Account',profile:edit?'Edit agent':'New agent',assignment:'Office assignment',confirm:'Review before sending'})[dialog]} close={close}>
      {error&&<p role="alert" className="ow-error">{error}</p>}
      {dialog==='settings'&&settings&&<AgentSettings initial={settings.settings} library={settings.library} discovery={settings.discovery} change={async data=>{
          if(locked.current)return null;locked.current=true;setBusy(true);setError('');
          try{const result=await post(data);setSettings(current=>({...current,library:result.library}));return result.library}
          catch(e){setError(e.message);return null}finally{locked.current=false;setBusy(false)}
        }} busy={busy}
        peers={items.profiles.filter(p=>p.id!==settings.agent)} save={value=>act(async()=>{
          await post({action:'saveSettings',agent:settings.agent,settings:value});setDialog('');setSettings(null);
        })}/>}
      {dialog==='new'&&<div className="ow-actions"><button onClick={newProfile}>New agent</button><button onClick={assignment}>New assignment</button></div>}
      {dialog==='account'&&<><p>Workspace · {workspace}</p><button onClick={logout}>Sign out</button></>}
      {dialog==='profile'&&<form onSubmit={e=>{e.preventDefault();review({kind:edit?'edit':'create',agent:edit,...form})}}>
        {['name','role','instructions'].map(k=><label key={k}>{k}{k==='instructions'?<textarea required maxLength={600} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/>:<input required maxLength={k==='name'?48:64} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/>}</label>)}
        <button className="ow-primary" disabled={busy}>Review profile</button></form>}
      {dialog==='assignment'&&<><p>Draft, review and finalize an agenda for restocking 12 notebooks.</p>
        {[['Lead',lead,setLead],['Reviewer',reviewer,setReviewer]].map(([l,v,change])=><label key={l}>{l}<select aria-label={l} value={v} onChange={e=>change(e.target.value)}><option value="">Choose agent</option>{items.profiles.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>)}
        <button className="ow-primary" disabled={busy||!lead||!reviewer||lead===reviewer} onClick={()=>review({kind:'start',lead,reviewer})}>Review assignment</button></>}
      {dialog==='confirm'&&preview&&<><dl>{Object.entries(preview.body).filter(([k])=>['name','role','instructions','firstTask','lead','reviewer','agent','context','assignment'].includes(k)).map(([k,v])=><div key={k}><dt>{k==='firstTask'?'First task':k}</dt><dd>{profile(v)?.name||v}</dd></div>)}</dl>
        <div className="ow-actions"><button disabled={busy} onClick={close}>Cancel</button><button className="ow-primary" disabled={busy} onClick={confirm}>Confirm and send</button></div></>}
    </Modal>}
  </main>;
}
