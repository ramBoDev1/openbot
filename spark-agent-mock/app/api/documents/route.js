import { requireSession, requireWorkspace } from '../../../lib/access.js';
import { failure, json } from '../../../lib/http.js';

export const runtime='nodejs';
export const dynamic='force-dynamic';

export function GET(request) {
  try {
    const session=requireSession(request), args=new URL(request.url).searchParams;
    const workspace=requireWorkspace(session,args.get('workspace')), reference=args.get('ref');
    if (reference === workspace.doc) return json({reference,title:workspace.title,text:workspace.rule});
    if (reference === workspace.asset) return json({reference,title:'สต็อกจำลอง',text:'คงเหลือ '+workspace.stock+' ชิ้น'});
    return json({error:'ไม่พบแหล่งข้อมูล'},404);
  } catch(error) {return failure(error);}
}
