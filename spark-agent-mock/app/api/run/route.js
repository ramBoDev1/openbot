import { InputError, readInput, turnEvents } from '../../../lib/agent.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  let turn;
  try {
    turn = await readInput(request);
  } catch (error) {
    const expected = error instanceof InputError;
    return Response.json({error: expected ? error.message : 'เริ่ม Agent ไม่สำเร็จ'},
      {status: expected ? error.status : 500, headers: {'Cache-Control':'no-store'}});
  }
  const events = turnEvents(turn);
  const encoder = new TextEncoder();
  let index = 0, cancelled = false;
  return new Response(new ReadableStream({
    async pull(controller) {
      if (index > 0 && index < events.length) await new Promise(r => setTimeout(r, 25));
      if (cancelled) return;
      if (request.signal.aborted || index === events.length) return controller.close();
      controller.enqueue(encoder.encode(JSON.stringify(events[index++]) + '\n'));
    },
    cancel() { cancelled = true; },
  }), {headers: {
    'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control':'no-store, no-transform',
    'X-Content-Type-Options':'nosniff', 'X-Accel-Buffering':'no',
  }});
}
