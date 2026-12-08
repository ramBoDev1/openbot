import { clearRuns, listRuns, readRun } from '../../../lib/access-store.js';
import { requireSession, requireWorkspace } from '../../../lib/access.js';
import { failure, json, sameOrigin } from '../../../lib/http.js';

export const runtime='nodejs';
export const dynamic='force-dynamic';

export function GET(request) {
  try {
    const session=requireSession(request);
    const args=new URL(request.url).searchParams;
    const workspace=requireWorkspace(session,args.get('workspace'));
    const id=args.get('id');
    if (id !== null) {
      const row=readRun(session.account.id,workspace.id,id);
      return row ? json(row) : json({error:'ไม่พบรอบการทำงาน'},404);
    }
    return json({runs:listRuns(session.account.id,workspace.id)});
  } catch(error) {return failure(error);}
}

export function DELETE(request) {
  try {
    sameOrigin(request);
    const session=requireSession(request);
    const workspace=requireWorkspace(session,new URL(request.url).searchParams.get('workspace'));
    clearRuns(session.account.id,workspace.id);
    return json({ok:true});
  } catch(error) {return failure(error);}
}
