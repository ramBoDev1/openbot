import { WORKSPACES } from './fixtures.js';
import { createToolRunner } from './tools.js';

import { HttpError, readJson } from './http.js';
export { HttpError as InputError };

export function parseInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError('ข้อมูลไม่ถูกต้อง');
  const workspace = WORKSPACES.find((item) => item.id === input.workspace);
  if (!workspace) throw new HttpError('ไม่พบพื้นที่ตัวอย่าง');
  if (typeof input.prompt !== 'string') throw new HttpError('กรุณาระบุข้อความ');
  const prompt = input.prompt.trim();
  if (!prompt || prompt.length > 800) throw new HttpError('ใส่ข้อความ 1–800 ตัวอักษร');
  return {workspace, prompt};
}

export function planTurn({workspace, prompt}) {
  const {steps, run} = createToolRunner(workspace);
  const assets = [...new Set(prompt.match(/\b[A-Z]{2,8}-\d{2,8}\b/gi)?.map(x => x.toUpperCase()) || [])];
  const result = (answer, sources = []) => ({steps, answer, sources});
  if (/(?:ส่ง|สั่งซื้อ|จอง|อนุมัติ|ลบ|แก้ไข|แจ้ง|ติดต่อ|\b(?:send|order|book|approve|delete|update|notify|contact)\b)/iu.test(prompt))
    return result('เดโมนี้ไม่ส่งหรือเปลี่ยนแปลงข้อมูลจริง ฉันช่วยร่างใบคำขอให้ดูได้');
  if (assets.some(id => id !== workspace.asset))
    return result('ไม่พบรหัสที่ขอในพื้นที่ตัวอย่างที่เลือก ฉันจะไม่ค้นข้ามพื้นที่');
  if (/(?:ร่าง|draft)/iu.test(prompt) && /(?:คำขอ|ยืม|เบิก|loan|request)/iu.test(prompt)) {
    const stock = run('check_stock');
    const policy = run('search_policy');
    const draft = run('draft_request', {stock, policy});
    return result(draft.text, [stock.source, policy.source]);
  }
  if (/(?:สต็อก|คงเหลือ|stock|inventory)/iu.test(prompt) || assets.length) {
    const stock = run('check_stock');
    return result(stock.asset + ' เหลือ ' + stock.stock + ' ชิ้นใน ' + workspace.name, [stock.source]);
  }
  if (/(?:ยืมอุปกรณ์|เบิกอุปกรณ์|นโยบาย|ขั้นตอนยืม|loan policy|equipment policy)/iu.test(prompt)) {
    const policy = run('search_policy');
    return result(policy.title + ': ' + policy.rule, [policy.source]);
  }
  return result('ไม่มีคำตอบในชุดข้อมูลตัวอย่าง ลองถามขั้นตอนยืม ตรวจสต็อก หรือร่างใบคำขอ');
}

export async function readInput(request) {
  return parseInput(await readJson(request));
}

export function turnEvents(turn) {
  const {steps, answer, sources} = planTurn(turn);
  const chunks = Array.from(new Intl.Segmenter('th', {granularity:'grapheme'}).segment(answer), x => x.segment);
  const events = [{type:'start', workspace:turn.workspace.id}, ...steps];
  for (let n = 0; n < chunks.length; n += 36) events.push({type:'delta', text:chunks.slice(n, n + 36).join('')});
  events.push({type:'done', sources});
  return events;
}
