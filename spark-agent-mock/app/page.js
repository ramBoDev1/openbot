'use client';

import { useRef, useState } from 'react';
import { WORKSPACES, TOOLS, examples } from '../lib/fixtures.js';
import { readEvents } from '../lib/stream.js';

const VIEWS = [['dashboard','ภาพรวม','◫'],['chat','แชต','◌'],['agent','Agent','◇'],['settings','ตั้งค่า','⚙']];
const TITLES = {dashboard:'ภาพรวม',chat:'แชตกับ Agent',agent:'เครื่องมือของ Agent',settings:'ตั้งค่าเดโม'};
const STATUS = {running:'กำลังทำงาน', done:'เสร็จแล้ว', cancelled:'หยุดแล้ว', error:'ไม่สำเร็จ'};

export default function Home() {
  const [view, setView] = useState('dashboard');
  const [workspace, setWorkspace] = useState('ops');
  const [logs, setLogs] = useState({});
  const [prompt, setPrompt] = useState('');
  const [showTrace, setShowTrace] = useState(true);
  const [busy, setBusy] = useState(false);
  const current = useRef(null);
  const nextId = useRef(0);
  const record = WORKSPACES.find(x => x.id === workspace);
  const items = logs[workspace] || [];
  const example = examples(record.asset);
  const toolName = (id) => TOOLS.find(t => t.id === id)?.title || id;

  function stop() { current.current?.abort(); }

  function selectWorkspace(value) {
    stop();
    setPrompt('');
    setWorkspace(value);
  }

  async function send(value) {
    const input = value.trim();
    if (current.current || !input || input.length > 800) return;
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
      await readEvents(response, event => {
        if (event.type === 'start' && event.workspace !== scope) throw new Error('พื้นที่ของคำตอบไม่ตรงกัน');
        if (event.type === 'delta') patch(x => ({...x,text:x.text + event.text}));
        if (event.type === 'tool') patch(x => ({...x,tools:[...x.tools,event]}));
        if (event.type === 'done') patch(x => ({...x,sources:event.sources || []}));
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

  function reset() {
    stop(); setPrompt('');
    setLogs(old => ({...old,[workspace]:[]}));
  }

  return <div className="shell">
    <aside className="sidebar" aria-label="เมนูหลัก">
      <div className="brand"><span className="logomark" aria-hidden="true">٭</span><div>Agent Lab<small>SPARK MOCK</small></div></div>
      <nav>{VIEWS.map(([id, name, icon]) =>
        <button key={id} type="button" className={view === id ? 'nav selected' : 'nav'}
          aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}><span aria-hidden="true">{icon}</span>{name}</button>)}</nav>
      <div className="aside-note"><i /> โหมดจำลองเท่านั้น<small>ไม่เชื่อมต่อบริการภายนอก</small></div>
    </aside>
    <main className="main" id="main">
      <header className="top"><div><div className="kicker">WORKSPACE / {record.badge}</div><h1>{TITLES[view]}</h1></div>
        <label className="workspace">พื้นที่ตัวอย่าง <select value={workspace} onChange={e => selectWorkspace(e.target.value)}>
          {WORKSPACES.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      </header>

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
          <div className="chips">{example.map(value => <button key={value} disabled={busy} onClick={() => send(value)}>{value}</button>)}</div>
        </section>
      </>}

      {view === 'chat' && <section className="chat-layout" aria-label="พื้นที่แชต">
        <div className="messages" aria-label="บทสนทนา">
          {items.length === 0 && <div className="panel empty"><p className="kicker">MOCK AGENT</p><h2>วันนี้อยากลองอะไร?</h2><p>ทุกคำตอบมาจากชุดข้อมูลสมมติของพื้นที่ {record.name}</p>
            <div className="chips">{example.map(value => <button key={value} disabled={busy} onClick={() => send(value)}>{value}</button>)}</div></div>}
          {items.map(item => <article key={item.id} className="turn">
            <p className="user-message">{item.input}</p>
            <div className="panel answer" aria-busy={item.status === 'running'}><div className="answer-head"><b>Agent</b><span role="status">{STATUS[item.status]}</span></div>
              {item.text && <p className="response">{item.text}</p>}
              {item.error && <p role="alert" className="error">{item.error}</p>}
              {showTrace && item.tools.length > 0 && <details open><summary>เครื่องมือที่เรียก ({item.tools.length})</summary>
                <ol className="trace">{item.tools.map((t, index) => <li key={index}><b>{toolName(t.id)}</b> · {t.detail}</li>)}</ol></details>}
              {item.sources.length > 0 && <ul className="sources" aria-label="แหล่งข้อมูลตัวอย่าง">{item.sources.map(s =>
                <li key={s.reference}>{s.label} <code>{s.reference}</code></li>)}</ul>}
            </div>
          </article>)}
        </div>
        <form className="composer panel" onSubmit={e => {e.preventDefault(); send(prompt);}}>
          <label htmlFor="prompt">ข้อความถึง Mock Agent</label>
          <textarea id="prompt" rows="2" value={prompt} maxLength={800} onChange={e => setPrompt(e.target.value)} placeholder="เช่น ยืมอุปกรณ์ต้องทำอย่างไร" />
          <div className="compose-footer"><small>{prompt.length}/800 · ใช้ข้อมูลสมมติเท่านั้น</small>
            {busy ? <button className="secondary" type="button" onClick={stop}>หยุด</button> :
              <button className="primary" type="submit" disabled={!prompt.trim()}>ส่งข้อความ</button>}</div>
        </form>
      </section>}

      {view === 'agent' && <section aria-label="รายการเครื่องมือ">
        <div className="panel intro"><p className="kicker">RUNNER / DETERMINISTIC</p><h2>Office Ops Mock</h2><p>Agent เลือกเครื่องมือจากข้อความในแชตด้วยกฎที่กำหนดไว้ล่วงหน้า ไม่ได้เรียกโมเดล AI จริง</p></div>
        <div className="tool-grid">{TOOLS.map((t,i) => <section className="panel tool" key={t.id}><span className="index">0{i + 1}</span><h2>{t.title}</h2><p>{t.note}</p><code>{t.id}</code></section>)}</div>
      </section>}

      {view === 'settings' && <section className="panel settings"><h2>การแสดงผล</h2>
        <label className="setting"><span>แสดงขั้นตอนที่ Agent เรียกเครื่องมือ</span><input type="checkbox" checked={showTrace} onChange={e => setShowTrace(e.target.checked)} /></label>
        <div className="setting"><span>ล้างแชตของพื้นที่นี้<br /><small>ข้อมูลอยู่ในแท็บนี้เท่านั้น รีเฟรชแล้วจะหาย</small></span>
          <button type="button" className="secondary" disabled={!items.length} onClick={reset}>ล้างแชต</button></div>
        <p className="fineprint">พื้นที่ตัวอย่างช่วยแยกชุดข้อมูล แต่ไม่ได้แทนระบบบัญชีผู้ใช้หรือการแยกผู้เช่าจริง</p>
      </section>}
    </main>
  </div>;
}
