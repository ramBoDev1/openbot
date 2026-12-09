'use client';
import {useRef,useState} from 'react';

export function DirectComposer({agent,busy,state,onSend}){
  const [draft,setDraft]=useState(''),[sending,setSending]=useState(false),[error,setError]=useState('');
  const attempt=useRef(null),lock=useRef(false);
  async function send(e){
    e.preventDefault();
    const text=draft.trim();
    if(!text||lock.current||busy||state==='waiting')return;
    lock.current=true;setSending(true);setError('');
    const key='office-pending-chat/'+agent.id;
    try{
      if(attempt.current?.text!==text){
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
        const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
        let previous;
        try{previous=JSON.parse(sessionStorage.getItem(key))}catch{}
        const request=previous?.hash===hash?previous.request:crypto.randomUUID();
        attempt.current={text,request};
        try{sessionStorage.setItem(key,JSON.stringify({hash,request}))}catch{}
      }
      await onSend(attempt.current);setDraft('');attempt.current=null;
      try{sessionStorage.removeItem(key)}catch{}
    }
    catch(err){setError(err.message)}
    finally{lock.current=false;setSending(false)}
  }
  return <form onSubmit={send} className="ow-direct">
    <div aria-live="polite">{error||({waiting:'Waiting for reply…',failed:'OpenBot reported a failed turn. Check the conversation before sending again.'})[state]}</div>
    <div className="ow-compose"><textarea aria-label={'Message '+agent.name} placeholder={'Message '+agent.name} rows={2}
      maxLength={2000} value={draft} readOnly={sending} onChange={e=>{setDraft(e.target.value);setError('')}}/>
      <button type="submit" aria-label="Send message" title="Send message" disabled={busy||sending||!draft.trim()||state==='waiting'}>↑</button></div>
  </form>;
}
