import { expect, test } from '@playwright/test';
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const nav=page=>page.getByRole('navigation');
async function signIn(page,account) {
  await page.goto('/');
  await page.getByLabel('ชื่อผู้ใช้').fill(account);
  await page.getByLabel('รหัสผ่าน').fill(process.env.AGENT_LAB_E2E_PASSWORD);
  await button(page,'เข้าสู่ระบบ').click();
  await expect(page.getByRole('heading',{name:'ภาพรวม',exact:true})).toBeVisible();
}
async function shot(page,info,name) {
  const path=info.outputPath(name+'.png');
  await page.screenshot({path,animations:'disabled'});
  await info.attach(name,{path,contentType:'image/png'});
}
async function fits(page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}

test.describe('phone layout',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  test('thumb-size navigation, narrow settings, and chat composer stay usable',async({page},info)=>{
    await signIn(page,'demo-phone');
    await expect(nav(page).getByRole('button',{name:'ภาพรวม',exact:true})).toHaveAttribute('aria-current','page');
    await expect(nav(page)).toHaveCSS('position','fixed');
    for(const name of ['ภาพรวม','แชต','Agent','ตั้งค่า']) {
      expect((await nav(page).getByRole('button',{name,exact:true}).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await fits(page);
    await shot(page,info,'Agent-Lab-mobile-dashboard');
    await button(page,'ร่างใบคำขอยืม OPS-014').click();
    await expect(page.locator('.response')).toContainText('ยังไม่ได้ส่งหรือจองอุปกรณ์');
    await expect(page.locator('.turn').getByRole('status')).toHaveText('เสร็จแล้ว');
    await expect(button(page,'ส่งข้อความ')).toBeInViewport({ratio:1});
    const navBottom=await nav(page).boundingBox();
    const form=await page.locator('.composer').boundingBox();
    expect(form.y+form.height).toBeLessThanOrEqual(navBottom.y+1);
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    await expect(button(page,'OPS-DOC-01')).toBeInViewport({ratio:1});
    await shot(page,info,'Agent-Lab-mobile-chat');
    await page.setViewportSize({width:320,height:640});
    await nav(page).getByRole('button',{name:'ตั้งค่า',exact:true}).click();
    await fits(page);
    await page.getByRole('checkbox').uncheck();
    await expect(page.getByRole('checkbox')).not.toBeChecked();
    await button(page,'ล้างแชต').click();
    await expect(page.getByRole('dialog')).toBeInViewport({ratio:1});
    await button(page,'ยกเลิก').click();
    await page.setViewportSize({width:844,height:390});
    await expect(nav(page)).toHaveCSS('position','fixed');
    await fits(page);
    await nav(page).getByRole('button',{name:'แชต',exact:true}).click();
    await expect(page.locator('.composer')).toHaveCSS('position','static');
    await button(page,'ส่งข้อความ').scrollIntoViewIfNeeded();
    await expect(button(page,'ส่งข้อความ')).toBeInViewport({ratio:1});
  });
});

test('desktop retains the left sidebar and inline workspace picker',async({page},info)=>{
  await page.setViewportSize({width:1366,height:900});
  await signIn(page,'demo-desktop');
  await expect(page.locator('.shell')).toHaveCSS('display','grid');
  await expect(nav(page)).toHaveCSS('position','static');
  await expect(page.locator('.top')).toHaveCSS('display','flex');
  expect((await page.locator('.sidebar').boundingBox()).width).toBe(220);
  await fits(page);
  await shot(page,info,'Agent-Lab-desktop');
});
