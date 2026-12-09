import {requireSession,requireWorkspace} from './access.js';
import {failure,HttpError,readJson,sameOrigin} from './http.js';

// The 0.87.0 Team API always queues the required initialMessage.
// Keep the refusal on the server until a reviewed upstream contract supports idle creation.
export async function createOpenBotAgent(request) {
  try {
    sameOrigin(request);
    const session=requireSession(request);
    const input=await readJson(request,2048);
    requireWorkspace(session,input?.workspace);
    if(typeof input.name!=='string' || !input.name.trim() || input.name.length>60)
      throw new HttpError('กรุณาระบุชื่อ Agent ไม่เกิน 60 ตัวอักษร');
    throw new HttpError('OpenBot 0.87.0 เริ่มงานทันทีเมื่อสร้าง Agent ระบบนี้ต้องรอให้ผู้ใช้กดส่งก่อน',409);
  } catch(error) {
    return failure(error);
  }
}
