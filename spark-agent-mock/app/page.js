'use client';

import { useEffect, useRef, useState } from 'react';
import {OfficeTeam} from './office-team.js';
import {OpenBotPilot} from './openbot-pilot.js';
import { TOOLS, examples } from '../lib/ui-data.js';
import { readEvents } from '../lib/stream.js';

const VIEWS = [['dashboard','ภาพรวม','◫'],['chat','แชต','◌'],['agent','Agent','◇'],['settings','ตั้งค่า','⚙']];
const TITLES = {dashboard:'ภาพรวม',chat:'แชตกับ Agent',agent:'เครื่องมือของ Agent',settings:'ตั้งค่าเดโม'};
const STATUS = {running:'กำลังทำงาน', done:'เสร็จแล้ว', cancelled:'หยุดแล้ว', error:'ไม่สำเร็จ'};

export default function Home() {
  const [session, setSession]=useState(undefined);
  const [error, setError]=useState('');
  const [pending, setPending]=useState(false);

  useEffect(() => {
    const controller=new AbortController();
    fetch('/api/session',{cache:'no-store',signal:controller.signal})
      .then(async r => {
        if (r.status===401) return null;
        if (!r.ok) throw Error('ตรวจสอบการเข้าสู่ระบบไม่สำเร็จ');
        return r.json();
      }).then(value=>setSession(value)).catch(e=>{if (!controller.signal.aborted) {setError(e.message);setSession(null);}});
    return ()=>controller.abort();
  },[]);

  async function login(event) {
    event.preventDefault(); setPending(true); setError('');
    const body=Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      if (!response.ok) throw Error((await response.json()).error || 'เข้าสู่ระบบไม่สำเร็จ');
      const profile=await fetch('/api/session',{cache:'no-store'});
      if (!profile.ok) throw Error('เปิดเซสชันไม่สำเร็จ');
      setSession(await profile.json());
    } catch(e) {setError(e.message);} finally {setPending(false);}
  }

  async function logout() {
    try {
      const r=await fetch('/api/session',{method:'DELETE'});
      if (!r.ok) throw Error('ออกจากระบบไม่สำเร็จ');
      setError('');setSession(null);
    } catch(e) {setError(e.message);}
  }

  if (session===undefined) return <main className="login"><p role="status">กำลังตรวจสอบการเข้าสู่ระบบ…</p></main>;
  if (!session) return <main className={process.env.NEXT_PUBLIC_OPENBOT_OFFICE==='1'?'login ow-login':'login'}>
    <form className="panel login-card" onSubmit={login}>
      <p className="kicker">{process.env.NEXT_PUBLIC_OPENBOT_OFFICE==='1'?'OpenBot · Office workspace':'AGENT LAB / PRIVATE PILOT'}</p><h1>เข้าสู่ระบบ</h1>
      <p>{process.env.NEXT_PUBLIC_OPENBOT_OFFICE==='1'?'ใช้บัญชีของคุณเพื่อเปิดแชตและช่องงานของทีม':'ใช้บัญชีทดสอบที่ผู้ดูแลสร้างให้ ข้อมูลในเดโมเป็นข้อมูลสมมติเท่านั้น'}</p>
      <label>ชื่อผู้ใช้<input name="username" autoComplete="username" required maxLength={40} /></label>
      <label>รหัสผ่าน<input name="password" autoComplete="current-password" required type="password" maxLength={128} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={pending}>{pending?'กำลังเข้าสู่ระบบ…':'เข้าสู่ระบบ'}</button>
    </form></main>;
  if (!session.workspaces.length) return <main className="login"><p>บัญชีนี้ยังไม่มีสิทธิ์เข้า workspace</p><button className="secondary" onClick={logout}>ออกจากระบบ</button>{error&&<p role="alert">{error}</p>}</main>;
  if(process.env.NEXT_PUBLIC_OPENBOT_OFFICE==='1')return <OfficeTeam workspace={session.workspaces[0].id} logout={logout}/>;
  return <Portal key={session.username} session={session} logout={logout} logoutError={error} expired={()=>{setError('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');setSession(null);}} />;
}

function Portal({session,logout,logoutError,expired}) {
  const [view, setView] = useState('dashboard');
  const [workspace, setWorkspace] = useState(session.workspaces[0].id);
  const [logs, setLogs] = useState({});
  const [prompt, setPrompt] = useState('');
  const [showTrace, setShowTrace] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading]=useState(true);
  const [clearing, setClearing]=useState(false);
  const [source, setSource]=useState(null);
  const [notice, setNotice]=useState('');
  const clearDialog=useRef(null);
  const sourceDialog=useRef(null);
  const sourceRequest=useRef(null);
  const [historyError, setHistoryError]=useState('');
  const current = useRef(null);
  const nextId = useRef(0);
  const record = session.workspaces.find(x => x.id === workspace);
  const items = logs[workspace] || [];
  const example = examples(record.asset);
  const toolName = (id) => TOOLS.find(t => t.id === id)?.title || id;

  useEffect(() => {
    const controller=new AbortController();
    fetch('/api/runs?workspace='+encodeURIComponent(workspace),{cache:'no-store',signal:controller.signal})
      .then(async r => {
        if (r.status===401) {expired();return;}
        if (!r.ok) throw Error('โหลดประวัติไม่สำเร็จ');
        const {runs}=await r.json();
        if (!controller.signal.aborted) setLogs(old=>({...old,[workspace]:runs}));
      }).catch(e=>{if (!controller.signal.aborted) setHistoryError(e.message);})
      .finally(()=>{if (!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
    // Workspace navigation owns this read. Auth failures unmount this portal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[workspace]);
  useEffect(()=>()=>{current.current?.abort();sourceRequest.current?.abort();},[]);
  useEffect(()=>{
    try {setShowTrace(localStorage.getItem('agent-lab:trace:'+session.username)!=='hidden');}
    catch { /* An unavailable browser store does not prevent using the demo. */ }
  },[session.username]);

  function toggleTrace(visible) {
    setShowTrace(visible);
    try {localStorage.setItem('agent-lab:trace:'+session.username,visible?'shown':'hidden');}
    catch { /* The toggle still works for the current page. */ }
  }

  async function openSource(reference) {
    sourceRequest.current?.abort();
    const controller=new AbortController();
    sourceRequest.current=controller;
    setSource({reference});
    sourceDialog.current.showModal();
    try {
      const response=await fetch('/api/documents?'+new URLSearchParams({workspace,ref:reference}),
        {signal:controller.signal,cache:'no-store'});
      if (controller.signal.aborted) return;
      if (response.status===401) {expired();return;}
      if (!response.ok) throw Error('โหลดแหล่งข้อมูลไม่สำเร็จ');
      const document=await response.json();
      if (!controller.signal.aborted) setSource(document);
    } catch {
      if (!controller.signal.aborted) setSource({reference,error:'โหลดแหล่งข้อมูลไม่สำเร็จ ลองเปิดใหม่อีกครั้ง'});
    }
  }
  function stop() { current.current?.abort(); }

  function selectWorkspace(value) {
    stop();
    setLoading(true);setHistoryError('');setPrompt('');setNotice('');
    setWorkspace(value);
  }

  async function send(value) {
    const input = value.trim();
    if (current.current || loading || clearing || !input || input.length > 800) return;
    const scope = workspace, id = ++nextId.current, controller = new AbortController();
    current.current = controller;
    setBusy(true); setPrompt(''); setView('chat');
    const patch = (update) => setLogs(old => ({...old,
      [scope]: (old[scope] || []).map(item => item.id === id ? update(item) : item)}));
    setLogs(old => ({...old, [scope]:[...(old[scope] || []),
      {id, input, text:'', tools:[], sources:[], status:'running'}].slice(-25)}));
    try {
      const response = await fetch('/api/run', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspace: scope, prompt:input}), signal:controller.signal,
      });
      if (response.status===401) {expired();return;}
      await readEvents(response, event => {
        if (event.type === 'start' && event.workspace !== scope) throw new Error('พื้นที่ของคำตอบไม่ตรงกัน');
        if (event.type === 'delta') patch(x => ({...x,text:x.text + event.text}));
        if (event.type === 'tool') patch(x => ({...x,tools:[...x.tools,event]}));
        if (event.type === 'done') patch(x => ({...x,sources:event.sources || [],runId:event.id}));
      });
      patch(x => ({...x,status:'done'}));
    } catch (error) {
      patch(x => ({...x,status:controller.signal.aborted ? 'cancelled':'error',
        error:controller.signal.aborted ? '' : (error.message || 'ลองอีกครั้ง')}));
    } finally {
      if (current.current === controller) {
        current.current = null;
        setBusy(false);
      }
    }
  }

  async function reset() {
    if (clearing) return;
    const scope=workspace;
    setClearing(true);setHistoryError('');setNotice('');
    try {
      const r=await fetch('/api/runs?workspace='+encodeURIComponent(scope),{method:'DELETE'});
      if (r.status===401) {expired();return;}
      if (!r.ok) throw Error('ล้างประวัติไม่สำเร็จ');
      setLogs(old=>({...old,[scope]:[]}));
      setPrompt('');
      setNotice('ล้างประวัติของพื้นที่นี้แล้ว');
      clearDialog.current?.close();
    } catch {
      setHistoryError('ล้างประวัติไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setClearing(false);
    }
  }

  return <div className="shell">
    <aside className="sidebar" aria-label="เมนูหลัก">
      <div className="brand"><span className="logomark" aria-hidden="true">٭</span><div>Agent Lab<small>SPARK MOCK</small></div></div>
      <nav>{VIEWS.map(([id, name, icon]) =>
        <button key={id} type="button" className={view === id ? 'nav selected' : 'nav'}
          aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}><span aria-hidden="true">{icon}</span>{name}</button>)}</nav>
      <div className="aside-note"><i /> โหมดจำลองเท่านั้น<small>บัญชี {session.username}</small></div>
    </aside>
    <main className="main" id="main">
      <header className="top"><div><div className="kicker">WORKSPACE / {record.badge}</div><h1>{TITLES[view]}</h1></div>
        <label className="workspace">พื้นที่ตัวอย่าง <select disabled={clearing} value={workspace} onChange={e => selectWorkspace(e.target.value)}>
          {session.workspaces.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      </header>

      {(historyError || logoutError) && <p className="error" role="alert">{historyError || logoutError}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {view === 'dashboard' && <>
        <section className="hero"><p className="kicker">DEMO ENVIRONMENT / 01</p><h2>ลองรัน Agent<br />ตั้งแต่ต้นจนจบ</h2>
          <p>ถามนโยบาย เช็กอุปกรณ์ หรือร่างใบคำขอ แล้วดูว่า Agent เรียกเครื่องมืออะไรทีละขั้น</p>
          <button className="primary" onClick={() => setView('chat')}>เริ่มแชต <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 13 13 3M5 3h8v8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        </section>
        <div className="stats" aria-label="สถิติเดโม">
          <div className="panel"><small>รอบที่เสร็จในพื้นที่นี้</small><strong>{items.filter(x => x.status === 'done').length}</strong></div>
          <div className="panel"><small>เครื่องมือจำลอง</small><strong>{TOOLS.length}</strong></div>
          <div className="panel"><small>ปลายทางภายนอก</small><strong>0</strong></div>
        </div>
        <section className="panel examples"><h2>ลองคำสั่งตัวอย่าง</h2>
          <div className="chips">{example.map(value => <button key={value} disabled={busy || loading} onClick={() => send(value)}>{value}</button>)}</div>
        </section>
      </>}

      {view === 'chat' && <section className="chat-layout" aria-label="พื้นที่แชต">
        <div className="messages" aria-label="บทสนทนา">
          {loading && <p className="fineprint" role="status">กำลังโหลดประวัติ…</p>}
          {!loading && items.length === 0 && <div className="panel empty"><p className="kicker">MOCK AGENT</p><h2>วันนี้อยากลองอะไร?</h2><p>ทุกคำตอบมาจากชุดข้อมูลสมมติของพื้นที่ {record.name}</p>
            <div className="chips">{example.map(value => <button key={value} disabled={busy || loading} onClick={() => send(value)}>{value}</button>)}</div></div>}
          {items.map(item => <article key={item.id} className="turn">
            <p className="user-message">{item.input}</p>
            <div className="panel answer" aria-busy={item.status === 'running'}><div className="answer-head"><b>Agent</b><span role="status">{STATUS[item.status]}</span></div>
              {item.text && <p className="response">{item.text}</p>}
              {item.error && <p role="alert" className="error">{item.error}</p>}
              {showTrace && item.tools.length > 0 && <details open><summary>เครื่องมือที่เรียก ({item.tools.length})</summary>
                <ol className="trace">{item.tools.map((t, index) => <li key={index}><b>{toolName(t.id)}</b> · {t.detail}</li>)}</ol></details>}
              {item.sources.length > 0 && <ul className="sources" aria-label="แหล่งข้อมูลตัวอย่าง">{item.sources.map(s =>
                <li key={s.reference}>{s.label} <button className="source-link" type="button" onClick={()=>openSource(s.reference)}><code>{s.reference}</code></button></li>)}</ul>}
            </div>
          </article>)}
        </div>
        <form className="composer panel" onSubmit={e => {e.preventDefault(); send(prompt);}}>
          <label htmlFor="prompt">ข้อความถึง Mock Agent</label>
          <textarea id="prompt" rows="2" value={prompt} maxLength={800} onChange={e => setPrompt(e.target.value)} placeholder="เช่น ยืมอุปกรณ์ต้องทำอย่างไร" />
          <div className="compose-footer"><small>{prompt.length}/800 · ใช้ข้อมูลสมมติเท่านั้น</small>
            {busy ? <button className="secondary" type="button" onClick={stop}>หยุด</button> :
              <button className="primary" type="submit" disabled={loading || !prompt.trim()}>ส่งข้อความ</button>}</div>
        </form>
      </section>}

      {view === 'agent' && <section aria-label="รายการเครื่องมือ">
        {process.env.NEXT_PUBLIC_OPENBOT_PILOT==="1" && <OpenBotPilot key={workspace} workspace={workspace}/>}
        <div className="panel intro"><p className="kicker">RUNNER / DETERMINISTIC</p><h2>Office Ops Mock</h2><p>Agent เลือกเครื่องมือจากข้อความในแชตด้วยกฎที่กำหนดไว้ล่วงหน้า ไม่ได้เรียกโมเดล AI จริง</p></div>
        <div className="tool-grid">{TOOLS.map((t,i) => <section className="panel tool" key={t.id}><span className="index">0{i + 1}</span><h2>{t.title}</h2><p>{t.note}</p><code>{t.id}</code></section>)}</div>
      </section>}

      {view === 'settings' && <section className="panel settings"><h2>การแสดงผล</h2>
        <label className="setting"><span>แสดงขั้นตอนที่ Agent เรียกเครื่องมือ</span><input type="checkbox" checked={showTrace} onChange={e => toggleTrace(e.target.checked)} /></label>
        <div className="setting"><span>ล้างแชตของพื้นที่นี้<br /><small>ประวัติบันทึกสำหรับบัญชีนี้เท่านั้น</small></span>
          <button type="button" className="secondary" disabled={busy || loading || clearing || !items.some(x=>x.status==='done')} onClick={()=>clearDialog.current.showModal()}>ล้างแชต</button></div>
        <div className="setting"><span>{session.username}</span><button type="button" className="secondary" onClick={()=>{stop();logout();}}>ออกจากระบบ</button></div>
        <p className="fineprint">นี่เป็น pilot ภายใน ข้อมูลและเครื่องมือยังเป็น mock ทั้งหมด</p>
      </section>}
      <dialog className="panel modal" ref={sourceDialog} aria-labelledby="source-title"
        onClose={()=>sourceRequest.current?.abort()}>
        <h2 id="source-title">{source?.title || 'แหล่งข้อมูลตัวอย่าง'}</h2>
        {source?.reference && <p className="kicker">{source.reference}</p>}
        {source?.text ? <p>{source.text}</p> : source?.error
          ? <p className="error" role="alert">{source.error}</p> : <p role="status">กำลังโหลดแหล่งข้อมูล…</p>}
        <form method="dialog"><button className="secondary">ปิดแหล่งข้อมูล</button></form>
      </dialog>
      <dialog className="panel modal" ref={clearDialog} aria-labelledby="clear-title"
        onCancel={event=>{if (clearing) event.preventDefault();}}>
        <h2 id="clear-title">ล้างประวัติแชต?</h2>
        <p>จะลบประวัติของบัญชีนี้ในพื้นที่ {record.name} เท่านั้น และกู้คืนไม่ได้</p>
        {historyError && <p className="error" role="alert">{historyError}</p>}
        <form method="dialog" className="modal-actions">
          <button className="secondary" disabled={clearing}>ยกเลิก</button>
          <button className="danger" type="button" disabled={clearing} onClick={reset}>
            {clearing?'กำลังล้าง…':'ยืนยันล้างประวัติ'}
          </button>
        </form>
      </dialog>
    </main>
  </div>;
}
