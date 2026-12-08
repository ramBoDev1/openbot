import { expect, test } from '@playwright/test';

const btn=(page,name)=>page.getByRole('button',{name,exact:true});
const title=(page,name)=>page.getByRole('heading',{name,exact:true});
const last=page=>page.locator('.turn').last();

async function snap(page,info,label){
  const path=info.outputPath(label+'.png');
  await page.screenshot({path,animations:'disabled',fullPage:true});
  await info.attach(label,{path,contentType:'image/png'});
}

async function login(page,username){
  await page.getByLabel('ชื่อผู้ใช้').fill(username);
  await page.getByLabel('รหัสผ่าน').fill(process.env.AGENT_LAB_E2E_PASSWORD);
  await btn(page,'เข้าสู่ระบบ').click();
  await expect(title(page,'ภาพรวม')).toBeVisible();
}

async function done(page,text) {
  await expect(last(page).getByRole('status')).toHaveText('เสร็จแล้ว');
  await expect(last(page).locator('.response')).toContainText(text);
}

async function typePrompt(page,prompt){
  await page.getByLabel('ข้อความถึง Mock Agent').fill(prompt);
  await btn(page,'ส่งข้อความ').click();
}

test('Login rejects invalid credentials; keyboard and all four views fit mobile',async({page},info)=>{
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:320,height:760});
  await page.goto('/');
  await expect(title(page,'เข้าสู่ระบบ')).toBeVisible();
  await snap(page,info,'01-mobile-login');
  await page.getByLabel('ชื่อผู้ใช้').fill('demo-layout');
  await page.getByLabel('รหัสผ่าน').fill('invalid-demo');
  await page.getByLabel('รหัสผ่าน').press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('รหัสผ่าน').fill('');
  await snap(page,info,'02-invalid-login');
  await login(page,'demo-layout');
  await expect(page.getByLabel('พื้นที่ตัวอย่าง').locator('option')).toHaveCount(1);
  await snap(page,info,'03-mobile-dashboard');
  for (const [nav,heading] of [['เริ่มแชต','แชตกับ Agent'],['Agent','เครื่องมือของ Agent'],['ตั้งค่า','ตั้งค่าเดโม'],['ภาพรวม','ภาพรวม']]) {
    await btn(page,nav).click();
    await expect(title(page,heading)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(nav==='เริ่มแชต') {
      await expect(btn(page,'ส่งข้อความ')).toBeDisabled();
      await page.getByLabel('ข้อความถึง Mock Agent').fill(' '.repeat(4));
      await expect(btn(page,'ส่งข้อความ')).toBeDisabled();
      await page.getByLabel('ข้อความถึง Mock Agent').fill('');
      await snap(page,info,'04-mobile-empty-chat');
    }
    if(nav==='Agent') {
      await expect(page.locator('.tool-grid .tool')).toHaveCount(3);
      await snap(page,info,'05-mobile-agent-tools');
    }
    if(nav==='ตั้งค่า') {
      await expect(btn(page,'ล้างแชต')).toBeDisabled();
      await snap(page,info,'06-mobile-settings');
    }
  }
  expect(errors).toEqual([]);
});

test('Policy, stock, draft and reference viewer use only the selected workspace',async({page},info)=>{
  await page.setViewportSize({width:1160,height:760});
  await page.goto('/');
  await login(page,'demo-dual');
  await btn(page,'ยืมอุปกรณ์ต้องทำอย่างไร').click();
  await done(page,'คืนอุปกรณ์ภายใน 5 วันทำการ');
  await expect(last(page).locator('.trace')).toContainText('ค้นเอกสาร');
  await snap(page,info,'07-policy-answer');
  await btn(page,'OPS-DOC-01').click();
  await expect(page.getByRole('dialog')).toContainText('คืนอุปกรณ์ภายใน 5 วันทำการ');
  await snap(page,info,'08-policy-reference');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(btn(page,'OPS-DOC-01')).toBeFocused();
  await page.getByLabel('พื้นที่ตัวอย่าง').selectOption('field');
  await expect(page.locator('.turn')).toHaveCount(0);
  await btn(page,'เช็กสต็อก FLD-026').click();
  await done(page,'เหลือ 1 ชิ้น');
  await expect(last(page).locator('.trace')).toContainText('ตรวจสต็อก');
  await snap(page,info,'09-field-stock');
  await btn(page,'FLD-026').click();
  await expect(page.getByRole('dialog')).toContainText('คงเหลือ 1 ชิ้น');
  await snap(page,info,'10-stock-reference');
  await btn(page,'ปิดแหล่งข้อมูล').click();
  await page.getByLabel('พื้นที่ตัวอย่าง').selectOption('ops');
  await expect(page.locator('.response')).toContainText('5 วันทำการ');
  await btn(page,'ภาพรวม').click();
  await btn(page,'ร่างใบคำขอยืม OPS-014').click();
  await done(page,'ยังไม่ได้ส่งหรือจองอุปกรณ์');
  await expect(last(page).locator('.trace li')).toHaveCount(3);
  await snap(page,info,'11-draft-and-three-tools');
  await typePrompt(page,'เช็กสต็อก FLD-026');
  await done(page,'ไม่ค้นข้ามพื้นที่');
  await expect(last(page).locator('.trace')).toHaveCount(0);
  await snap(page,info,'12-out-of-scope-asset');
  await typePrompt(page,'วันนี้อากาศเป็นอย่างไร');
  await done(page,'ไม่มีคำตอบในชุดข้อมูลตัวอย่าง');
  await snap(page,info,'13-out-of-scope-message');
  await btn(page,'ตั้งค่า').click();
  await page.getByRole('checkbox').uncheck();
  await page.reload();
  await btn(page,'แชต').click();
  await expect(page.locator('.turn')).toHaveCount(4);
  await expect(page.locator('.trace')).toHaveCount(0);
  await snap(page,info,'14-history-after-reload-trace-hidden');
  await btn(page,'ตั้งค่า').click();
  await page.getByRole('checkbox').check();
  await btn(page,'แชต').click();
  await expect(page.locator('.trace')).toHaveCount(2);
  await btn(page,'ตั้งค่า').click();
  await btn(page,'ล้างแชต').click();
  await expect(page.getByRole('dialog')).toContainText('ห้องปฏิบัติการ');
  await snap(page,info,'15-confirm-clear');
  await btn(page,'ยกเลิก').click();
  await btn(page,'แชต').click();
  await expect(page.locator('.turn')).toHaveCount(4);
  await btn(page,'ตั้งค่า').click();
  await btn(page,'ล้างแชต').click();
  await btn(page,'ยืนยันล้างประวัติ').click();
  await expect(page.getByRole('status')).toContainText('ล้างประวัติของพื้นที่นี้แล้ว');
  await snap(page,info,'16-clear-success');
  await page.reload();
  await btn(page,'แชต').click();
  await expect(title(page,'วันนี้อยากลองอะไร?')).toBeVisible();
  await page.getByLabel('พื้นที่ตัวอย่าง').selectOption('field');
  await expect(page.locator('.response')).toContainText('เหลือ 1 ชิ้น');
});

test('Stop and unavailable stream never appear completed; retry works and nothing is sent',async({page},info)=>{
  await page.setViewportSize({width:1024,height:768});
  await page.goto('/');
  await login(page,'demo-guard');
  await page.route('**/api/run',route=>route.fulfill({status:503,json:{error:'ระบบจำลองไม่พร้อม ลองใหม่'}}),{times:1});
  await btn(page,'ส่งใบคำขอให้หัวหน้าทีม').click();
  await expect(last(page).getByRole('alert')).toHaveText('ระบบจำลองไม่พร้อม ลองใหม่');
  await expect(last(page).getByRole('status')).toHaveText('ไม่สำเร็จ');
  await snap(page,info,'17-stream-error');
  let release;
  const hold=new Promise(resolve=>{release=resolve;});
  await page.route('**/api/run',async route=>{await hold;await route.abort().catch(()=>{});},{times:1});
  await typePrompt(page,'ร่างใบคำขอยืม FLD-026');
  await expect(btn(page,'หยุด')).toBeVisible();
  await snap(page,info,'18-run-in-progress');
  await btn(page,'หยุด').click();
  release();
  await expect(last(page).getByRole('status')).toHaveText('หยุดแล้ว');
  await snap(page,info,'19-run-stopped');
  await typePrompt(page,'ส่งใบคำขอให้หัวหน้าทีม');
  await done(page,'ไม่ส่งหรือเปลี่ยนแปลงข้อมูลจริง');
  await expect(last(page).locator('.trace')).toHaveCount(0);
  await snap(page,info,'20-real-send-refused');
  await btn(page,'ตั้งค่า').click();
  await btn(page,'ออกจากระบบ').click();
  await expect(title(page,'เข้าสู่ระบบ')).toBeVisible();
  const response=await page.request.get('/api/runs?workspace=field');
  expect(response.status()).toBe(401);
  await snap(page,info,'21-after-logout');
});
