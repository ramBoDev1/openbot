import assert from 'node:assert/strict';
import test,{after} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {provision,createSession,database} from '../lib/access-store.js';
import {sessionCookie} from '../lib/http.js';
import {parseInput, planTurn, readInput, turnEvents} from '../lib/agent.js';
import {readEvents} from '../lib/stream.js';
import {POST} from '../app/api/run/route.js';

const dir=mkdtempSync(join(tmpdir(),'agent-unit-'));
process.env.AGENT_LAB_DB_PATH=join(dir,'state.sqlite');
process.env.AGENT_LAB_ORIGIN='http://127.0.0.1:3000';
const id=await provision('unit-operator','ops','unit-tests-only-credential-12345');
const cookie=sessionCookie(createSession(id).token,60).split(';')[0];
after(()=>{database().close();rmSync(dir,{recursive:true,force:true});});

const plan = (prompt, workspace='ops') => planTurn(parseInput({workspace,prompt}));
const post = (payload, type='application/json') => new Request('http://localhost/api/run',
  {method:'POST', headers:{'content-type':type,origin:'http://127.0.0.1:3000',cookie}, body:JSON.stringify(payload)});

test('mock draft reads stock and policy before building a draft, with sources', () => {
  const result = plan('ร่างใบคำขอยืม OPS-014');
  assert.deepEqual(result.steps.map(s => s.id), ['check_stock','search_policy','draft_request']);
  assert.deepEqual(result.sources.map(s => s.reference), ['OPS-014','OPS-DOC-01']);
  assert.match(result.answer, /ยังไม่ได้ส่งหรือจอง/);
});

test('workspaces scope fixture data and mixed asset identifiers are rejected', () => {
  assert.match(plan('เช็กสต็อก FLD-026','field').answer, /เหลือ 1 ชิ้น/);
  assert.equal(plan('เช็กสต็อก FLD-026').sources.length, 0);
  assert.equal(plan('เช็กสต็อก OPS-014 และ FLD-026').steps.length, 0);
  assert.notEqual(plan('ยืมอุปกรณ์ต้องทำอย่างไร').answer, plan('ยืมอุปกรณ์ต้องทำอย่างไร','field').answer);
});

test('mutations and out-of-scope prompts do not dispatch tools', () => {
  assert.match(plan('ส่งใบคำขอให้หัวหน้าทีม').answer, /ไม่ส่ง/);
  assert.equal(plan('delete OPS-014').steps.length, 0);
  assert.equal(plan('พยากรณ์อากาศ').sources.length, 0);
});

test('input is bounded and unsupported input fails before stream starts', async () => {
  assert.equal((await POST(post({workspace:'real',prompt:'hello'}))).status, 400);
  assert.equal((await POST(post({workspace:'ops',prompt:' '}))).status, 400);
  assert.equal((await POST(post({workspace:'ops',prompt:'X'.repeat(801)}))).status, 400);
  assert.equal((await POST(post({workspace:'ops',prompt:'X'.repeat(9000)}))).status, 413);
  assert.equal((await POST(post({}, 'text/plain'))).status, 415);
  await assert.rejects(readInput(new Request('http://localhost',{method:'POST',body:'{',
    headers:{'content-type':'application/json'}})), /JSON/);
});

test('HTTP stream emits start, tool, text and done; answer is reconstructed in Thai', async () => {
  const response = await POST(post({workspace:'ops',prompt:'เช็กสต็อก OPS-014'}));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const events = [];
  await readEvents(response, e => events.push(e));
  assert.equal(events[0].workspace,'ops');
  assert.ok(events.some(e=>e.id === 'check_stock'));
  assert.match(events.filter(e=>e.type==='delta').map(e=>e.text).join(''), /เหลือ 3 ชิ้น/);
  assert.equal(events.at(-1).type,'done');
  assert.ok(events.at(-1).id);
});

test('stream reader preserves UTF-8 bytes across transport boundaries', async () => {
  const lines = turnEvents(parseInput({workspace:'ops',prompt:'ยืมอุปกรณ์ต้องทำอย่างไร'}));
  const data = new TextEncoder().encode(lines.map(e => JSON.stringify(e)).join('\n'));
  let i = 0;
  const bytes = new ReadableStream({pull(c) {
    if (i < data.length) c.enqueue(data.subarray(i,i+=7)); else c.close();
  }});
  const result = [];
  await readEvents(new Response(bytes,{headers:{'content-type':'application/x-ndjson'}}), e => result.push(e));
  assert.deepEqual(result,lines);
});

test('stream reader rejects a truncated turn instead of showing success', async () => {
  const response = new Response('{"type":"start"}\n{"type":"delta","text":"partial"}\n',
    {headers:{'content-type':'application/x-ndjson'}});
  await assert.rejects(readEvents(response, () => {}), /ก่อน Agent ตอบครบ/);
});
