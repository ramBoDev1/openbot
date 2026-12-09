'use client';
import {useState} from 'react';
export function OpenBotPilot({workspace}){
  const [name,setName]=useState(''),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function act(action){
    setBusy(true);setMessage('');
    try{
      const res=await fetch('/api/openbot/agents',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspace,name,action,...preview,confirmed:action==='confirm'})});
      const data=await res.json();
      if(!res.ok)throw Error(data.error);
      if(action==='preview')setPreview(data);
      else {setPreview(null);setMessage(data.agentId?'OpenBot Agent ID: '+data.agentId:'Cancelled');}
    }catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  return <section className="panel"><h2>OpenBot pilot</h2>
    <label>Agent name <input value={name} maxLength={48} disabled={busy||!!preview} onChange={e=>setName(e.target.value)}/></label>
    {preview?<><h3>First task for {preview.name}</h3><p>{preview.firstTask}</p>
      <button className="primary" disabled={busy} onClick={()=>act('confirm')}>Create and send first task</button>
      <button className="secondary" disabled={busy} onClick={()=>act('cancel')}>Cancel</button></>:
      <button className="secondary" disabled={busy||!name.trim()} onClick={()=>act('preview')}>Review first task</button>}
    {message&&<p role="status">{message}</p>}</section>;
}
