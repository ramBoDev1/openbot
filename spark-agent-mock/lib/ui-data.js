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
