export const WORKSPACES = Object.freeze([
  {id: 'ops', name: 'ห้องปฏิบัติการ', badge: 'OPS', asset: 'OPS-014', stock: 3,
    title: 'ขั้นตอนยืมอุปกรณ์', doc: 'OPS-DOC-01',
    rule: 'ยื่นคำขอก่อน 1 วันทำการ และคืนอุปกรณ์ภายใน 5 วันทำการ'},
  {id: 'field', name: 'ทีมภาคสนาม', badge: 'FLD', asset: 'FLD-026', stock: 1,
    title: 'ขั้นตอนเบิกอุปกรณ์ภาคสนาม', doc: 'FLD-DOC-02',
    rule: 'แจ้งหัวหน้าทีมก่อนเบิก และคืนอุปกรณ์ภายใน 2 วันทำการ'},
]);

export const TOOLS = Object.freeze([
  {id:'search_policy', title:'ค้นเอกสาร', note:'อ่านเฉพาะนโยบายตัวอย่างของพื้นที่ที่เลือก'},
  {id:'check_stock', title:'ตรวจสต็อก', note:'ตรวจจำนวนคงเหลือของอุปกรณ์สมมติ'},
  {id:'draft_request', title:'ร่างใบคำขอ', note:'สร้างข้อความตัวอย่าง ไม่ส่งหรือบันทึกใบคำขอ'},
]);

export function examples(asset) {
  return [
    'ยืมอุปกรณ์ต้องทำอย่างไร',
    'เช็กสต็อก ' + asset,
    'ร่างใบคำขอยืม ' + asset,
    'ส่งใบคำขอให้หัวหน้าทีม',
  ];
}
