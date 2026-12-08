import { expect, test } from '@playwright/test';

test('dashboard → real browser HTTP stream → mock tools and sources; settings and reset', async ({page}) => {
  const outbound = [];
  page.on('request', request => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:3031') outbound.push(request.url());
  });
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'ภาพรวม',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'ร่างใบคำขอยืม OPS-014',exact:true}).click();
  await expect(page.getByRole('status').last()).toHaveText('เสร็จแล้ว');
  await expect(page.locator('.response')).toContainText('ยังไม่ได้ส่งหรือจองอุปกรณ์');
  await expect(page.locator('.trace li')).toHaveCount(3);
  await expect(page.getByText('OPS-DOC-01',{exact:true})).toBeVisible();

  await page.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
  await page.getByRole('checkbox').uncheck();
  await page.getByRole('button',{name:'แชต',exact:true}).click();
  await expect(page.locator('.trace')).toHaveCount(0);
  await expect(page.locator('.response')).toBeVisible();
  await page.getByRole('button',{name:'Agent',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Office Ops Mock'})).toBeVisible();
  await page.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
  await page.getByRole('button',{name:'ล้างแชต'}).click();
  await page.getByRole('button',{name:'แชต',exact:true}).click();
  await expect(page.getByRole('heading',{name:'วันนี้อยากลองอะไร?'})).toBeVisible();
  expect(outbound).toEqual([]);
});

test('mobile: workspace switch scopes result; actual send stays disabled by policy', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByLabel('พื้นที่ตัวอย่าง').selectOption('field');
  await page.getByRole('button',{name:'เช็กสต็อก FLD-026',exact:true}).click();
  await expect(page.locator('.response')).toContainText('เหลือ 1 ชิ้น');
  await expect(page.getByRole('status').last()).toHaveText('เสร็จแล้ว');
  await page.getByLabel('ข้อความถึง Mock Agent').fill('ส่งใบคำขอให้หัวหน้าทีม');
  await page.getByRole('button',{name:'ส่งข้อความ'}).click();
  await expect(page.locator('.response').last()).toContainText('ไม่ส่งหรือเปลี่ยนแปลงข้อมูลจริง');
  await expect(page.getByRole('status').last()).toHaveText('เสร็จแล้ว');
  await page.getByLabel('พื้นที่ตัวอย่าง').selectOption('ops');
  await expect(page.getByRole('heading',{name:'วันนี้อยากลองอะไร?'})).toBeVisible();
  await expect(page.getByText('FLD-026',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
