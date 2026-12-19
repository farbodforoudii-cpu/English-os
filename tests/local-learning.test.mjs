import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBackup } from '../js/backup.js';
import { chooseTask, attemptTask } from '../js/curriculum.js';
import { newCard, review } from '../js/cards.js';

const now = new Date('2026-12-10T12:00:00Z');

test('backup preserves FSRS state and excludes device-only settings and draft', () => {
  const card = newCard({id:'card-1', kind:'word', front:'time to deliver', back:'lead time', now});
  const portable = { format:'english-os', version:1, records:{ sessions:[], cards:[card], mistakes:[] },
    learning:{ goal:'business', settings:{pass:'synthetic'}, 'session-draft':{id:'local'} } };
  assert.deepEqual(parseBackup(portable), { records:portable.records, learning:{goal:'business'} });
  assert.throws(() => parseBackup({...portable, version:2}), /not a supported/);
  assert.throws(() => parseBackup({...portable, records:{...portable.records, cards:[card, card]}}), /Invalid backup/);
  assert.throws(() => parseBackup({...portable, records:{...portable.records, cards:[{...card,srs:{}}]}}), /Invalid backup/);
});

test('practice honors a goal, records assisted evidence, and schedules earlier review of assisted answers', () => {
  const task = chooseTask({goal:'sport', now});
  assert.equal(task.domain, 'sport');
  const attempt = attemptTask(task, task.answer, true, now);
  assert.deepEqual(attempt, {at:now.toISOString(),correct:true,assisted:true});
  const tomorrow = new Date(now.getTime() + 86400000);
  assert.notEqual(chooseTask({goal:'sport',progress:{[task.id]:attempt},now}).id, task.id);
  assert.equal(chooseTask({goal:'sport',progress:{[task.id]:attempt},now:tomorrow}).id, task.id);
});

test('delayed recall counts due reviews after at least a day', () => {
  const card = newCard({id:'card',kind:'fix',front:'I am agree',back:'I agree',now});
  const immediate = review(card, 4, now);
  assert.equal(immediate.recall, undefined);
  const delayed = review(immediate, 3, new Date(immediate.due));
  assert.deepEqual(delayed.recall, {attempts:1,recalled:1});
});
