import { createSession, revokeSession, verifyLogin } from '../../../lib/access-store.js';
import { requireSession, publicSession } from '../../../lib/access.js';
import { failure, json, readJson, sameOrigin, sessionCookie, tokenFrom } from '../../../lib/http.js';

export const runtime='nodejs';
export const dynamic='force-dynamic';

export function GET(request) {
  try {return json(publicSession(requireSession(request)));} catch (error) {return failure(error);}
}

export async function POST(request) {
  try {
    sameOrigin(request);
    const credentials=await readJson(request, 2048);
    const verified=await verifyLogin(credentials?.username, credentials?.password);
    if (verified.status === 429) return json({error:'ลองเข้าสู่ระบบอีกครั้งในอีกสักครู่'},429,{'Retry-After':'60'});
    if (verified.status !== 200) return json({error:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'},401);
    revokeSession(tokenFrom(request));
    const {token,maxAge}=createSession(verified.id);
    return json({ok:true},200,{'Set-Cookie':sessionCookie(token,maxAge)});
  } catch (error) {return failure(error);}
}

export function DELETE(request) {
  try {
    sameOrigin(request);
    revokeSession(tokenFrom(request));
    return json({ok:true},200,{'Set-Cookie':sessionCookie('',0)});
  } catch (error) {return failure(error);}
}
