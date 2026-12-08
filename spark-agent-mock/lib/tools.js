// These tools make no I/O. Their arguments and outputs are approved fixtures only.
const fixtures = {
  check_stock: (workspace) => ({
    asset: workspace.asset, stock: workspace.stock,
    source: {label:'สต็อกจำลอง', reference:workspace.asset},
    detail: 'อ่านสต็อกจำลองของ ' + workspace.asset,
  }),
  search_policy: (workspace) => ({
    title: workspace.title, rule: workspace.rule,
    source: {label:workspace.title, reference:workspace.doc},
    detail: 'อ่านนโยบาย ' + workspace.doc,
  }),
  draft_request: (_workspace, {stock, policy}) => ({
    text: [
      'ร่างใบคำขอ (ข้อมูลจำลอง)', 'อุปกรณ์: ' + stock.asset + ' จำนวน 1 ชิ้น',
      'คงเหลือก่อนยื่นคำขอ: ' + stock.stock + ' ชิ้น', 'เงื่อนไข: ' + policy.rule,
      'ผู้ขอและวันที่: [ระบุในร่างของคุณ]', 'สถานะ: ยังไม่ได้ส่งหรือจองอุปกรณ์',
    ].join('\n'),
    detail: 'จัดทำร่างตัวอย่างในหน่วยความจำ ไม่ได้ส่ง',
  }),
};

export function createToolRunner(workspace) {
  const steps = [];
  return {
    steps,
    run(id, input) {
      if (!Object.hasOwn(fixtures, id)) throw new Error('Unknown mock tool');
      const output = fixtures[id](workspace, input);
      steps.push({type:'tool', id, detail:output.detail});
      return output;
    },
  };
}
