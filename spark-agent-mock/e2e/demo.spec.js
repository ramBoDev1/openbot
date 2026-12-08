import { expect, test } from '@playwright/test';

async function login(page,username) {
  await page.goto('/');
  await page.getByLabel('ชื่อผู้ใช้').fill(username);
  await page.getByLabel('รหัสผ่าน').fill(process.env.AGENT_LAB_E2E_PASSWORD);
  await page.getByRole('button',{name:'เข้าสู่ระบบ',exact:true}).click();
  await expect(page.getByRole('heading',{name:'ภาพรวม',exact:true})).toBeVisible();
}

test('login → draft → mock tools and doc → reload → clear history → logout', async ({page}) => {
  const outbound=[];
  page.on('request',req=>{if(new URL(req.url()).origin!=='http://127.0.0.1:3031') outbound.push(req.url());});
  await login(page,'demo-ops');
  await expect(page.getByLabel('พื้นที่ตัวอย่าง').locator('option')).toHaveCount(1);
  await page.getByRole('button',{name:'ร่างใบคำขอยืม OPS-014',exact:true}).click();
  await expect(page.getByRole('status').last()).toHaveText('เสร็จแล้ว');
  await expect(page.locator('.response')).toContainText('ยังไม่ได้ส่งหรือจองอุปกรณ์');
  await expect(page.locator('.trace li')).toHaveCount(3);
  const doc=await page.getByRole('link',{name:'OPS-DOC-01'}).getAttribute('href');
  expect((await page.request.get(doc)).status()).toBe(200);
  await page.reload();
  await page.getByRole('button',{name:'แชต',exact:true}).click();
  await expect(page.locator('.response')).toContainText('ยังไม่ได้ส่งหรือจองอุปกรณ์');
  await page.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
  await page.getByRole('checkbox').uncheck();
  await page.getByRole('button',{name:'แชต',exact:true}).click();
  await expect(page.locator('.trace')).toHaveCount(0);
  await page.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
  await page.getByRole('button',{name:'ล้างแชต'}).click();
  await page.getByRole('button',{name:'แชต',exact:true}).click();
  await expect(page.getByRole('heading',{name:'วันนี้อยากลองอะไร?'})).toBeVisible();
  await page.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
  await page.getByRole('button',{name:'ออกจากระบบ'}).click();
  await expect(page.getByRole('heading',{name:'เข้าสู่ระบบ'})).toBeVisible();
  expect((await page.request.get('/api/runs?workspace=ops')).status()).toBe(401);
  expect(outbound).toEqual([]);
});

test('second account on mobile cannot open first workspace data or send a real request', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await login(page,'demo-field');
  await expect(page.getByLabel('พื้นที่ตัวอย่าง')).toHaveValue('field');
  expect((await page.request.get('/api/runs?workspace=ops')).status()).toBe(403);
  expect((await page.request.get('/api/documents?workspace=ops&ref=OPS-DOC-01')).status()).toBe(403);
  await page.getByRole('button',{name:'เช็กสต็อก FLD-026',exact:true}).click();
  await expect(page.locator('.response')).toContainText('เหลือ 1 ชิ้น');
  await expect(page.getByRole('status').last()).toHaveText('เสร็จแล้ว');
  await page.getByLabel('ข้อความถึง Mock Agent').fill('ส่งใบคำขอให้หัวหน้าทีม');
  await page.getByRole('button',{name:'ส่งข้อความ'}).click();
  await expect(page.locator('.response').last()).toContainText('ไม่ส่งหรือเปลี่ยนแปลงข้อมูลจริง');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
