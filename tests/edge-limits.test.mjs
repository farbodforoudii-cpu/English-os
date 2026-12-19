import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRequest } from '../supabase/functions/lang/limits.mjs';

const req = body => new Request('https://example.invalid/lang', {method:'POST',body:JSON.stringify(body)});

test('Edge validates history, bytes and audio before invoking a provider', async () => {
  assert.equal((await readRequest(req({action:'turn', audio:'YQ==', mime:'audio/webm;codecs=opus'}))).action, 'turn');
  await assert.rejects(readRequest(req({action:'turn', messages:Array(13).fill({role:'user', text:'hello'})})), {status:400});
  await assert.rejects(readRequest(req({action:'turn', messages:[{role:'system',text:'invalid'}]})), {status:400});
  await assert.rejects(readRequest(req({action:'turn', audio:'not base64'})), {status:400});
  await assert.rejects(readRequest(req({action:'turn', audio:'A'.repeat(2 * 1024 * 1024)})), {status:413});
});
