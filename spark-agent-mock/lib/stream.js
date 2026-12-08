export async function readEvents(response, onEvent) {
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    throw new Error(details.error || 'เริ่ม Agent ไม่สำเร็จ');
  }
  if (!response.body || !response.headers.get('content-type')?.startsWith('application/x-ndjson'))
    throw new Error('เซิร์ฟเวอร์ไม่ได้ส่งสตรีมที่คาดไว้');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let buffer = '', started = false, finished = false;
  function consume(line) {
    if (!line.trim()) return;
    if (finished) throw new Error('พบข้อมูลหลังจบการตอบ');
    const event = JSON.parse(line);
    if (!started && event.type !== 'start') throw new Error('สตรีมไม่มีจุดเริ่มต้น');
    if (event.type === 'start') {
      if (started) throw new Error('พบจุดเริ่มต้นซ้ำ');
      started = true;
    } else if (event.type === 'done') finished = true;
    else if (!['tool','delta'].includes(event.type)) throw new Error('ไม่รู้จักเหตุการณ์จาก Agent');
    onEvent(event);
  }
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, {stream:true});
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) consume(line);
    }
    consume(buffer + decoder.decode());
    if (!finished) throw new Error('สตรีมจบก่อน Agent ตอบครบ');
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
