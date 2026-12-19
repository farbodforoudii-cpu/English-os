const BODY_LIMIT = 2 * 1024 * 1024;
const MAX_CONTEXT_MESSAGES = 12;

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function readRequest(req) {
  if (Number(req.headers.get('content-length')) > BODY_LIMIT) throw new RequestError(413, 'Request too large.');
  const reader = req.body?.getReader();
  if (!reader) throw new RequestError(400, 'Missing request body.');
  const decoder = new TextDecoder();
  let total = 0, text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > BODY_LIMIT) {
      void reader.cancel().catch(() => {});
      throw new RequestError(413, 'Request too large.');
    }
    text += decoder.decode(value, { stream: true });
  }
  let body;
  try { body = JSON.parse(text + decoder.decode()); }
  catch { throw new RequestError(400, 'Invalid request body.'); }
  if (!body || !['ping', 'open', 'turn', 'coach', 'tts'].includes(body.action)) throw new RequestError(400, 'Unknown action.');
  const limits = { system: 8000, text: 1600, transcript: 12000, mime: 128, voice: 64, kickoff: 500 };
  for (const [key, limit] of Object.entries(limits)) {
    if (body[key] !== undefined && (typeof body[key] !== 'string' || body[key].length > limit)) {
      throw new RequestError(400, 'Invalid ' + key + '.');
    }
  }
  if (body.messages !== undefined && (!Array.isArray(body.messages) ||
      body.messages.length > MAX_CONTEXT_MESSAGES || body.messages.some(message => !message ||
        !['user', 'model'].includes(message.role) || typeof message.text !== 'string' || message.text.length > 1600))) {
    throw new RequestError(400, 'Invalid conversation context.');
  }
  if (body.audio !== undefined && (typeof body.audio !== 'string' ||
      !/^[-+.\w]+\/[-+.\w]+(?:;[-+.\w=]+)*$/.test(body.mime || 'audio/mp4') ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(body.audio) || body.audio.length % 4 !== 0)) {
    throw new RequestError(400, 'Invalid audio.');
  }
  return body;
}
