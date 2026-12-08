export const WORKSPACES = Object.freeze([
  {id: 'ops', name: 'ห้องปฏิบัติการ', badge: 'OPS', asset: 'OPS-014', stock: 3,
    title: 'ขั้นตอนยืมอุปกรณ์', doc: 'OPS-DOC-01',
    rule: 'ยื่นคำขอก่อน 1 วันทำการ และคืนอุปกรณ์ภายใน 5 วันทำการ'},
  {id: 'field', name: 'ทีมภาคสนาม', badge: 'FLD', asset: 'FLD-026', stock: 1,
    title: 'ขั้นตอนเบิกอุปกรณ์ภาคสนาม', doc: 'FLD-DOC-02',
    rule: 'แจ้งหัวหน้าทีมก่อนเบิก และคืนอุปกรณ์ภายใน 2 วันทำการ'},
]);
