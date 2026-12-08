import { readInput, turnEvents } from '../../../lib/agent.js';
import { requireSession, requireWorkspace } from '../../../lib/access.js';
import { recordRun } from '../../../lib/access-store.js';
import { failure, PRIVATE_HEADERS, sameOrigin } from '../../../lib/http.js';

export const runtime='nodejs';
export const dynamic='force-dynamic';

export async function POST(request) {
  let session, turn;
  try {
    sameOrigin(request);
    session=requireSession(request);
    turn=await readInput(request);
    requireWorkspace(session,turn.workspace.id);
  } catch (error) {return failure(error);}
  const events=turnEvents(turn), encoder=new TextEncoder();
  let index=0, cancelled=false;
  return new Response(new ReadableStream({
    async pull(controller) {
      if (index>0 && index<events.length) await new Promise(resolve=>setTimeout(resolve,25));
      if (cancelled) return;
      if (request.signal.aborted || index===events.length) return controller.close();
      const event=events[index++];
      if (event.type==='done') {
        try {
          requireWorkspace(requireSession(request),turn.workspace.id);
          event.id=recordRun(session.account.id,turn.workspace.id,{
            input:turn.prompt, text:events.filter(x=>x.type==='delta').map(x=>x.text).join(''),
            tools:events.filter(x=>x.type==='tool'), sources:event.sources, status:'done',
          });
        } catch {
          return controller.error(new Error('Could not save the run'));
        }
      }
      controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));
    },
    cancel() {cancelled=true;},
  }),{headers:{...PRIVATE_HEADERS,'Content-Type':'application/x-ndjson; charset=utf-8',
    'Cache-Control':'private, no-store, no-transform','X-Accel-Buffering':'no'}});
}
