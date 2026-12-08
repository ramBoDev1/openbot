export class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status=status;
  }
}

export const PRIVATE_HEADERS = {'Cache-Control':'private, no-store', 'Vary':'Cookie', 'X-Content-Type-Options':'nosniff'};
export const json = (data, status=200, headers={}) => Response.json(data, {status,headers:{...PRIVATE_HEADERS,...headers}});

export async function readJson(request, limit=8192) {
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    throw new HttpError('ต้องใช้ application/json',415);
  if (!request.body) throw new HttpError('ไม่พบข้อมูล');
  if (Number(request.headers.get('content-length')) > limit) throw new HttpError('ข้อมูลเกินขนาดที่กำหนด',413);
  const reader=request.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0, data='';
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>limit) {await reader.cancel().catch(() => {}); throw new HttpError('ข้อมูลเกินขนาดที่กำหนด',413);}
      data+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(data+decoder.decode());
  } catch (error) {if (error instanceof HttpError) throw error; throw new HttpError('JSON ไม่ถูกต้อง');}
  finally {reader.releaseLock();}
}

export const failure = (error) => error instanceof HttpError
  ? json({error:error.message},error.status) : json({error:'ระบบไม่พร้อมใช้งาน'},500);

function origin() {
  const value=new URL(process.env.AGENT_LAB_ORIGIN || 'http://127.0.0.1:3000');
  const loopback=['localhost','127.0.0.1','[::1]'].includes(value.hostname);
  if (value.username || value.password || value.pathname !== '/' || value.search || value.hash ||
      !(value.protocol === 'https:' || (loopback && value.protocol === 'http:')))
    throw new Error('AGENT_LAB_ORIGIN must be a bare HTTPS origin or loopback HTTP origin.');
  return value;
}

export function sameOrigin(request) {
  if (request.headers.get('origin') !== origin().origin) throw new HttpError('ต้นทางคำขอไม่ถูกต้อง',403);
}

function cookieSpec() {
  const secure=origin().protocol === 'https:';
  return {secure, name:secure ? '__Host-agent_lab':'agent_lab_local'};
}

export function sessionCookie(token, maxAge) {
  const {secure,name}=cookieSpec();
  return name+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(secure?'; Secure':'');
}

export function tokenFrom(request) {
  const {name}=cookieSpec();
  const matches=(request.headers.get('cookie') || '').split(';').map(x=>x.trim())
    .filter(x=>x.startsWith(name+'='));
  return matches.length === 1 ? matches[0].slice(name.length+1) : '';
}
