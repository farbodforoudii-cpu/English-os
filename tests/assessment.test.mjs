import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assess, ITEMS } from '../js/assessment.js';
import { recommend } from '../js/recommend.js';
import { partnerSystem } from '../js/prompts.js';

const answers = ITEMS.map(item => item.answer);
const wrong = ITEMS.map(item => (item.answer + 1) % item.options.length);

test('starting check uses complete demonstrated results to set difficulty and identify gaps', () => {
  assert.equal(assess([0]), null);
  assert.equal(assess([9, ...answers.slice(1)]), null);
  assert.equal(assess(answers).level, 3);
  const baseline = assess(wrong);
  assert.equal(baseline.level, 1);
  assert.equal(baseline.gaps.length, ITEMS.length);
  const rec = recommend({ assessment: baseline, sessions: [{ demo: true, feedback: 'harder' }] });
  assert.equal(rec.level, 1);
  assert.match(partnerSystem(rec), /Practice objective: "Reading for detail"/);
});

test('recurring errors in the recommended area become the practice objective', () => {
  const rec = recommend({ mistakes: [
    { domain: 'daily', open: true, word: 'past', count: 1 },
    { domain: 'daily', open: true, word: 'request', better: 'Could you send me a quote?', count: 3 },
    { domain: 'daily', open: false, word: 'greeting', count: 5 },
  ] });
  assert.equal(rec.focus, 'Could you send me a quote?');
});
