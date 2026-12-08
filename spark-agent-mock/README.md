# Agent Lab · Authenticated Spark Mock Pilot

เดโม Next.js แบบล็อกอินสำหรับ pilot ภายใน ทดสอบ Agent ด้วยข้อมูลและเครื่องมือสมมติเท่านั้น ไม่เรียก OpenBot, โมเดลจริง หรือบริการภายนอก ไม่ต้องใช้ API key หรือ GPU

## รันในเครื่อง

ใช้ Node.js 24+ กับ npm บน macOS/Linux หรือ WSL:

```sh
npm ci
node scripts/account.js create pilot-ops ops
node scripts/account.js create pilot-field field
npm run dev
```

เปิด http://127.0.0.1:3000 ตาม URL นี้ (ไม่สลับไป `localhost` เว้นแต่ตั้ง `AGENT_LAB_ORIGIN` ให้ตรงกัน) คำสั่งสร้างผู้ใช้พิมพ์รหัสผ่านสุ่ม **หนึ่งครั้งใน terminal** ส่งให้ผู้ทดสอบผ่านช่องทางส่วนตัว ไม่ใส่ใน repo หรือบันทึกกองกลาง ไม่มีผู้ใช้หรือรหัสผ่านเริ่มต้น หากต้องการนำบัญชีออก:

```sh
node scripts/account.js remove pilot-ops
```

คำสั่ง remove เพิกถอนเซสชัน **และลบประวัติ mock ของบัญชีนั้น** ถ้าจะเปลี่ยนรหัสผ่านใน pilot ให้ลบแล้วสร้างใหม่โดยเข้าใจผลดังกล่าว ไม่รองรับ self-registration, reset password, SSO หรือ MFA

ลองบัญชี `pilot-ops` กับปุ่ม **ร่างใบคำขอยืม OPS-014** แล้วกดรหัสเพื่อเปิดแหล่งข้อมูลในหน้าแชต ประวัติจะอยู่หลังรีเฟรช ล็อกเอาต์แล้วลอง `pilot-field`: จะเห็นเฉพาะข้อมูลของทีมภาคสนามและไม่เห็นประวัติของอีกบัญชี

## รันด้วย Docker

```sh
docker compose up --build -d
docker compose exec mock-agent node scripts/account.js create pilot-ops ops
docker compose exec mock-agent node scripts/account.js create pilot-field field
```

เปิด http://127.0.0.1:3030. พอร์ตผูกกับ loopback และ SQLite อยู่ใน named volume. ไม่ใช้ `down -v` หากต้องการเก็บสถานะ. ใช้ SSH local forwarding เมื่อต้องลองจากอีกเครื่อง โดยให้พอร์ตปลายทางตรงกับ origin:

```sh
ssh -N -L 3030:127.0.0.1:3030 spark-user@SPARK_LAN_IP
```

หากทดลองหลัง reverse proxy ให้ใช้ HTTPS ที่ proxy และตั้ง `AGENT_LAB_ORIGIN=https://ชื่อโฮสต์ของคุณ` ให้ตรงกับ origin ที่ผู้ใช้เปิด ห้ามเปิด dev server หรือพอร์ต HTTP ตรงสู่อินเทอร์เน็ต. `AGENT_LAB_DB_PATH` ตั้งตำแหน่งไฟล์ SQLite แบบ absolute; ใช้ไดเรกทอรีเฉพาะที่ผู้ใช้บริการเขียนได้ ไม่อยู่ใน web root และไม่แชร์กับบัญชีอื่น

## สิทธิ์และขอบเขต

- ตรวจคุกกี้เซสชันและสมาชิก workspace ฝั่งเซิร์ฟเวอร์สำหรับการรัน Agent การอ่านเอกสาร และการอ่าน/ล้างประวัติ ไม่อาศัย workspace selector เพื่ออนุญาต
- ประวัติผูกกับบัญชีและ workspace; สมาชิกสองคนใน workspace เดียวกันไม่สามารถดูประวัติส่วนตัวของกันและกันได้ ข้อมูลเอกสาร mock ภายใน workspace อ่านได้ตามสมาชิก
- รหัสผ่านเก็บแบบ salted scrypt; เก็บแฮชของ opaque session token ใน SQLite; session หมดอายุหลัง 24 ชม. หรือถูกเพิกถอนเมื่อล็อกเอาต์ คุกกี้ HttpOnly และ SameSite=Strict; HTTPS ใช้ Secure และ `__Host-`. การเขียนต้องมาจาก origin ที่ตั้งไว้
- เก็บเฉพาะ 100 รอบล่าสุดต่อบัญชีต่อ workspace และแสดง 25 รอบล่าสุด ใส่เฉพาะข้อมูลสมมติ ผู้ทดสอบล้างประวัติของตนเองใน Settings ได้
- จำกัดความถี่การล็อกอินในหน่วยความจำของ process และออกแบบให้รัน **เพียงหนึ่ง instance** ตอน pilot; ยังไม่มีการจัดเก็บ audit log แบบรวมศูนย์, retention ตามเวลา, การสำรอง/กู้คืนที่ผ่านการซ้อม หรือการประเมินโหลดบน Spark

ก่อนเปิดเป็น SaaS จริง ให้มี IdP/SSO และ MFA ตามนโยบายองค์กร, shared rate limits, durable DB พร้อม backup/restore และ audit, review การแยก tenant และทดสอบทราฟฟิก ข้อมูลจริงและการเรียกเครื่องมือที่เขียนหรือส่งต้องทำในงานแยกหลังยืนยันสิทธิ์และสถาปัตยกรรม

## Tests

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

Playwright ใช้ production build, SQLite ชั่วคราวและรหัสผ่านทดสอบสุ่ม ตรวจเข้าระบบ, แยกข้อมูลด้วยสองบัญชี, เอกสาร, ปฏิเสธการส่งจริง, ประวัติหลังรีเฟรชและการเพิกถอนเซสชัน ตั้ง `PLAYWRIGHT_CHROMIUM_EXECUTABLE` ได้หากระบบมี Chromium อยู่แล้ว


### ทดสอบก่อนนำขึ้น Spark

`npm test` ตรวจ Agent, สตรีม, เซสชันและสิทธิ์ฝั่ง API. `npm run test:e2e -- --reporter=list,html` รัน Chromium กับ production build และสร้างรายงานพร้อมภาพจากบางขั้นตอน (ใช้ข้อมูลจำลองเท่านั้น) ครอบคลุมหน้าจอมือถือขนาด 320px และเดสก์ท็อป การเข้าสู่ระบบผิด/ถูก การเปลี่ยน workspace เครื่องมือและแหล่งข้อมูล การหยุด/ลองใหม่ การตั้งค่าและการล้างประวัติ เปิดรายงานด้วย `npx playwright show-report`.

บน Spark ให้รัน Compose แบบ loopback แล้วลองผ่าน SSH tunnel ตามด้านบน ตรวจสองบัญชีและลองรีสตาร์ตด้วย `docker compose restart mock-agent` เพื่อยืนยันว่าข้อมูลใน volume ยังอยู่ ก่อนเปลี่ยนไปใช้โมเดลหรือข้อมูลจริง.
