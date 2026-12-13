// زبان من — English OS. Open → see today's session → tap the orb → talk.
import { db, uid, requestPersistence } from './db.js';
import { assess, ITEMS } from './assessment.js';
import { recommend } from './recommend.js';
import { CHARACTERS, DOMAINS, scenarioById } from './content.js';
import { partnerSystem, kickoff, COACH_SYSTEM, transcriptText, parseCoach, parsePartner, prepSystem, parsePrep } from './prompts.js';
import { newCard, review, dueCards, preview, RATINGS } from './cards.js';
import * as voice from './voice.js';
import * as api from './provider.js';
import { createOrb } from './orb.js';

const APP_VERSION = 'v5';
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');

const S = { sessions: [], cards: [], mistakes: [], settings: { minutes: 15, style: [], pass: '', fa: true, natural: false }, days: [], skip: [], orb: null };

async function load() {
  [S.sessions, S.cards, S.mistakes] = await Promise.all([db.all('sessions'), db.all('cards'), db.all('mistakes')]);
  S.settings = { ...S.settings, ...((await db.get('settings')) || {}) };
  S.days = (await db.get('days')) || [];
  S.assessment = await db.get('assessment');
  api.setPass(S.settings.pass);
  api.setNaturalVoice(S.settings.natural);
}
const saveSettings = () => db.set('settings', S.settings);
async function markDay() {
  const d = new Date().toLocaleDateString('en-CA');
  if (!S.days.includes(d)) { S.days.push(d); S.days = S.days.slice(-400); await db.set('days', S.days); }
}
function streak() {
  const set = new Set(S.days); let n = 0; const d = new Date();
  if (!set.has(d.toLocaleDateString('en-CA'))) d.setDate(d.getDate() - 1);
  while (set.has(d.toLocaleDateString('en-CA'))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function dayLabel() {
  const d = new Date(), h = d.getHours();
  const part = h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  return `${d.toLocaleDateString('en-US', { weekday: 'long' })} ${part}`;
}

function mountOrb(el, size) {
  if (S.orb) S.orb.destroy();
  const c = document.createElement('canvas');
  el.appendChild(c);
  S.orb = createOrb(c, { size });
  return S.orb;
}
const orbSize = (k = 1) => Math.round(Math.min(220, window.innerWidth * 0.52, window.innerHeight * 0.23) * k);

// ---------- Home
function home() {
  stopSession();
  const rec = recommend({ sessions: S.sessions, mistakes: S.mistakes, cards: S.cards, assessment: S.assessment, skip: S.skip });
  S.rec = rec;
  const due = dueCards(S.cards).length;
  const n = streak();
  const [before, name] = splitTitle(rec.title, CHARACTERS[rec.character].name);
  app.innerHTML = `
  <section class="screen home">
    <div class="top"><span>${dayLabel()}</span><span>${api.isDemo() ? '<span class="badge">Demo</span>' : n ? `${n} day${n > 1 ? 's' : ''}` : ''}</span></div>
    <button class="orb-wrap orb-btn" id="orb" aria-label="Start talking"></button>
    <p class="hint">Touch to start talking</p>
    <h1>${before}${name ? `<em>${esc(name)}</em>` : ''}</h1>
    <p class="meta">${esc(rec.line)} · ${S.settings.minutes} minutes${rec.mode === 'listen' ? ' · listen first' : ''}</p>
    <p class="why">${esc(rec.goal)}</p>
    <p class="small muted">${esc(rec.why)}${rec.focus ? ` Practice focus: ${esc(rec.focus)}.` : ''}</p>
    ${S.assessment ? '' : '<button class="pill" id="assessment">Check your starting level</button>'}
    <div class="chips" role="group" aria-label="Session length">
      ${[5, 15, 30].map(m => `<button class="chip" data-min="${m}" aria-pressed="${S.settings.minutes === m}">${m} min</button>`).join('')}
    </div>
    <div class="center links"><button class="link" id="prep">Prepare first <span class="fa-inline">· آماده‌سازی</span></button><button class="link" id="another">Something else</button></div>
    <nav class="nav">
      <button data-go="review">Review${due ? ` <b>${due}</b>` : ''}</button>
      <button data-go="progress">Progress</button>
      <button data-go="style">My style</button>
    </nav>
  </section>`;
  mountOrb($('#orb'), orbSize()).set('idle');
  $('#orb').onclick = () => { voice.unlock(); startSession(rec); };
  app.querySelectorAll('.chip').forEach(b => b.onclick = () => { S.settings.minutes = +b.dataset.min; saveSettings(); home(); });
  $('#prep').onclick = () => prepView(rec);
  if ($('#assessment')) $('#assessment').onclick = () => assessmentView();
  $('#another').onclick = () => { S.skip.push(rec.scenario); if (S.skip.length > 12) S.skip = []; home(); };
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
}
function splitTitle(title, name) {
  const i = title.lastIndexOf(name);
  return i > 0 && i + name.length === title.length ? [esc(title.slice(0, i)), name] : [esc(title), ''];
}
const go = v => ({ home, review: reviewView, progress: progressView, style: styleView, settings: settingsView }[v] || home)();

function assessmentView(answers = []) {
  const item = ITEMS[answers.length];
  app.innerHTML = `<section class="screen">
    <div class="top"><button id="back">‹ Back</button><span>${answers.length + 1} / ${ITEMS.length}</span></div>
    <h2>Starting check</h2>
    <p class="small">Reading and language choices guide practice difficulty.</p>
    <p class="card">${esc(item.prompt)}</p>
    <div class="section">${item.options.map((text, i) => `<p><button class="pill wide" data-option="${i}">${esc(text)}</button></p>`).join('')}</div>
    <p class="err" id="assessmentError" role="alert" hidden></p>
  </section>`;
  $('#back').onclick = home;
  const options = app.querySelectorAll('[data-option]');
  options.forEach(button => button.onclick = async () => {
    const next = [...answers, Number(button.dataset.option)];
    if (next.length < ITEMS.length) return assessmentView(next);
    options.forEach(option => { option.disabled = true; });
    const result = { ...assess(next), at: new Date().toISOString() };
    try { await db.set('assessment', result); }
    catch {
      const error = $('#assessmentError');
      if (error) {
        error.textContent = 'Could not save your result. Choose your answer again to retry.';
        error.hidden = false;
        options.forEach(option => { option.disabled = false; });
      }
      return;
    }
    S.assessment = result;
    if ($('#assessmentError')) progressView();
  });
}

// ---------- Session
let SES = null;
function stopSession() {
  if (!SES) return;
  SES.ended = true;
  if (SES.rec) SES.rec.cancel();
  voice.stopPlayback();
  voice.closeMic();
  clearInterval(SES.clock);
  SES = null;
}

async function startSession(rec) {
  const sc = scenarioById(rec.scenario), ch = CHARACTERS[sc.who];
  SES = {
    rec: null, ended: false, busy: false, turns: [], started: Date.now(), scenario: sc, ch,
    level: rec.level, minutes: S.settings.minutes, system: partnerSystem({ scenario: sc.id, level: rec.level, style: S.settings.style, minutes: S.settings.minutes, focus: rec.focus }),
  };
  app.innerHTML = `
  <section class="screen session">
    <div class="top"><span>${esc(ch.name)} · ${esc(ch.line)}</span><span id="clock"></span></div>
    <button class="orb-wrap orb-btn" id="orb" aria-label="Talk"></button>
    <p class="hint" id="hint">${esc(ch.name)} is getting ready…</p>
    <div class="caption"><p class="them" id="them"></p><p class="fa them-fa" id="themFa" hidden></p><p class="you" id="you" hidden></p></div>
    <div class="help" id="help" hidden></div>
    <p class="err" id="err" hidden></p>
    <form class="type" id="typeForm" hidden><input id="typeIn" autocomplete="off" placeholder="Type instead…" enterkeyhint="send"><button class="pill" type="submit">Send</button></form>
    <div class="bar"><button class="pill" id="faBtn" aria-pressed="${S.settings.fa}">فارسی</button><button class="pill" id="helpBtn">Help me</button><button class="pill" id="kbd" aria-label="Type instead">Type</button><button class="pill solid" id="end">Finish</button></div>
  </section>`;
  const orb = mountOrb($('#orb'), orbSize(0.85));
  orb.set('think');
  const clock = $('#clock');
  SES.clock = setInterval(() => {
    const left = SES.minutes * 60 - (Date.now() - SES.started) / 1000;
    clock.textContent = left > 0 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : 'Time’s up';
  }, 500);
  $('#orb').onclick = onOrbTap;
  $('#end').onclick = finish;
  $('#faBtn').onclick = () => { S.settings.fa = !S.settings.fa; saveSettings(); $('#faBtn').setAttribute('aria-pressed', S.settings.fa); showFa(); };
  $('#helpBtn').onclick = showHelp;
  $('#kbd').onclick = () => { const f = $('#typeForm'); f.hidden = !f.hidden; if (!f.hidden) $('#typeIn').focus(); };
  $('#typeForm').onsubmit = e => { e.preventDefault(); const t = $('#typeIn').value.trim(); if (t) { $('#typeIn').value = ''; sendTurn({ text: t }); } };

  try { await voice.openMic(); } catch (e) { showErr('Microphone is off. Allow it in Settings, or use Type.'); }
  try {
    const r = withParts(await api.open({ system: SES.system, scenario: sc.id }));
    if (!SES || SES.ended) return;
    SES.turns.push({ role: 'model', text: r.reply });
    await say(r);
    listen();
  } catch (e) { showErr(e.message); hint('Tap the orb to try again'); orb.set('off'); SES.retryOpen = true; }
}

const hint = t => { const h = $('#hint'); if (h) h.textContent = t; };
function showErr(m) { const e = $('#err'); if (e) { e.textContent = m; e.hidden = !m; } }

async function say(r) {
  if (!SES || SES.ended) return;
  $('#them').textContent = r.reply;
  SES.last = r;
  showFa();
  const h = $('#help'); h.hidden = true; h.innerHTML = '';
  S.orb.set('speak', voice.outLevel);
  hint('Tap to interrupt');
  try {
    if (r.audio) await voice.play(r.audio);
    else {
      // The phone's voice gives no level signal; give the orb a soft pulse instead.
      const t0 = performance.now();
      S.orb.set('speak', () => 0.25 + 0.2 * Math.sin((performance.now() - t0) / 120));
      await voice.speak(r.reply);
    }
  } catch { await voice.speak(r.reply); }
}

async function listen() {
  if (!SES || SES.ended || SES.busy) return;
  if (!$('#typeForm').hidden && document.activeElement === $('#typeIn')) { S.orb.set('idle'); hint('Type your answer'); return; }
  try { await voice.openMic(); } catch { S.orb.set('idle'); hint('Microphone is off · use Type'); return; }
  S.orb.set('listen', voice.micLevel);
  hint('Listening… tap when you are done');
  const ses = SES;
  ses.rec = voice.record({ onSpeech: () => hint('Listening… tap when you are done') });
  const res = await ses.rec.promise;
  ses.rec = null;
  if (SES !== ses || ses.ended) return;
  if (!res) { S.orb.set('idle'); hint('Tap the orb when you are ready'); return; }
  sendTurn({ audio: res.base64, mime: res.mime });
}

async function sendTurn({ audio, mime, text }) {
  if (!SES || SES.busy) return;
  if (SES.rec) { SES.rec.cancel(); SES.rec = null; }
  SES.busy = true;
  showErr('');
  S.orb.set('think');
  hint('…');
  if (text) showYou(text);
  try {
    const messages = [{ role: 'user', text: kickoff(SES.scenario.id) }, ...SES.turns];
    const r = withParts(await api.turn({ system: SES.system, messages, audio, mime, text, scenario: SES.scenario.id }));
    if (!SES || SES.ended) return;
    SES.busy = false;
    if (r.empty || !r.you) { S.orb.set('idle'); hint('I didn’t catch that · tap and try again'); return; }
    showYou(r.you);
    SES.turns.push({ role: 'user', text: r.you }, { role: 'model', text: r.reply });
    await say(r);
    listen();
  } catch (e) {
    if (!SES) return;
    SES.busy = false;
    showErr(e.message);
    S.orb.set('idle');
    hint('Tap the orb to try again');
  }
}
function showYou(t) { const y = $('#you'); y.textContent = t; y.hidden = false; }

// The partner's answer may carry a Persian translation and suggested answers.
function withParts(r) {
  if (r.empty) return r;
  const p = parsePartner(r.raw || r.reply);
  return { ...r, reply: r.reply && !r.raw ? r.reply : p.reply, fa: p.fa, suggestions: p.suggestions };
}
function showFa() {
  const el = $('#themFa');
  if (!el || !SES || !SES.last) return;
  el.textContent = SES.last.fa || '';
  el.hidden = !S.settings.fa || !SES.last.fa;
}
// "Help me": stop listening, show ways to answer. Tap one to hear it, then say it yourself.
function showHelp() {
  if (!SES || !SES.last) return;
  if (SES.rec) SES.rec.cancel();
  voice.stopPlayback();
  const h = $('#help');
  const list = SES.last.suggestions || [];
  h.innerHTML = list.length
    ? `<p class="label">You could say… <span class="muted">(tap to hear, then say it)</span></p>` + list.map((x, i) => `<button class="sugg" data-i="${i}"><span class="en">${esc(x.en)}</span>${x.fa ? `<span class="fa">${esc(x.fa)}</span>` : ''}</button>`).join('')
    : `<p class="small">No suggestions for this line. Try a short answer, or ask: “Sorry, could you say that again?”</p>`;
  h.hidden = false;
  h.querySelectorAll('.sugg').forEach(b => b.onclick = () => voice.speak(list[+b.dataset.i].en, { rate: 0.85 }));
  S.orb.set('idle');
  hint('Read it, then tap the orb and say your answer');
}

function onOrbTap() {
  voice.unlock();
  if (!SES || SES.busy) return;
  if (SES.retryOpen) { SES.retryOpen = false; return startSession(S.rec); }
  if (voice.isSpeaking()) { voice.stopPlayback(); return; } // say() resolves, then listen() starts
  if (SES.rec) { SES.rec.stop(); return; }
  listen();
}

async function finish() {
  if (!SES) return home();
  const turns = SES.turns.slice(), sc = SES.scenario, ch = SES.ch, level = SES.level, minutes = SES.minutes;
  const said = turns.filter(t => t.role === 'user').length;
  stopSession();
  if (!said) return home();
  app.innerHTML = `<section class="screen center"><div class="top"><span>${esc(ch.name)}</span><span></span></div>
    <div class="orb-wrap" id="orb"></div><p class="hint">Your coach is reading the conversation…</p></section>`;
  mountOrb($('#orb'), 160).set('think');
  const now = new Date();
  const ses = { id: uid(), at: now.toISOString(), domain: sc.domain, scenario: sc.id, character: ch.id, mode: sc.mode, level, minutes, turns, coach: null, scores: null, feedback: null, demo: api.isDemo() };
  if (!ses.demo) {
    while (true) {
      try { await db.put('sessions', ses); break; }
      catch {
        const retry = await new Promise(resolve => {
          app.innerHTML = '<section class="screen"><p class="err">Could not save your conversation.</p><button class="pill" id="retry">Retry save</button><button class="pill" id="discard">Return to Today</button></section>';
          $('#retry').onclick = () => resolve(true);
          $('#discard').onclick = () => resolve(false);
        });
        if (!retry) return home();
      }
    }
    S.sessions.push(ses);
  }
  let error = '';
  try {
    const coach = parseCoach((await api.coach({ system: COACH_SYSTEM, transcript: transcriptText(turns, ch.name) })).json);
    if (!coach) throw new Error('The coach returned incomplete feedback.');
    if (!ses.demo) await saveFindings(ses, coach, now);
    Object.assign(ses, { coach, scores: coach.scores });
  } catch (e) { error = e.message; }
  if (!ses.demo) await markDay().catch(() => {});
  summary(ses, error);
}

async function saveFindings(ses, coach, now) {
  const cards = [], mistakes = [];
  for (const f of coach.findings) {
    cards.push(newCard({ id: uid(), kind: 'fix', front: f.said, back: f.better, note: f.why, fa: f.fa, domain: ses.domain, source: ses.id, now }));
    const key = (f.key || f.better).toLowerCase();
    if (mistakes.some(m => m.key === key)) continue;
    const old = S.mistakes.find(m => m.key === key && m.domain === ses.domain);
    mistakes.push({ id: old?.id || uid(), key, word: f.key || f.better, domain: ses.domain,
      said: f.said, better: f.better, count: (old?.count || 0) + 1, open: true, last: now.toISOString() });
  }
  for (const w of coach.words) cards.push(newCard({ id: uid(), kind: 'word', front: w.meaning, back: w.word, note: w.example, fa: w.fa, domain: ses.domain, source: ses.id, now }));
  await db.saveFeedback({ ...ses, coach, scores: coach.scores }, cards, mistakes);
  S.cards.push(...cards);
  for (const m of mistakes) { const i = S.mistakes.findIndex(x => x.id === m.id); i >= 0 ? (S.mistakes[i] = m) : S.mistakes.push(m); }
}

function faBlock(fa) {
  return fa ? `<button class="fa-toggle" data-fa>فارسی</button><p class="fa fa-line" hidden>${esc(fa)}</p>` : '';
}
function wireFa(root) {
  root.querySelectorAll('[data-fa]').forEach(b => b.onclick = () => { const p = b.nextElementSibling; p.hidden = !p.hidden; });
}

function summary(ses, err) {
  const c = ses.coach;
  app.innerHTML = `
  <section class="screen">
    <div class="top"><span>${esc(CHARACTERS[ses.character].name)} · done</span><span>${ses.demo ? '<span class="badge">Demo</span>' : ''}</span></div>
    <h2 style="margin-top:18px">${c ? esc(c.summary) : (ses.demo ? 'Demo session ended.' : 'Session saved.')}</h2>
    ${err ? `<p class="err" style="text-align:left">${esc(err)} ${ses.demo ? '' : 'Your conversation is saved.'}</p>` : ''}
    ${c ? `<div class="scores">${['fluency', 'accuracy', 'vocab'].map(k => `<div class="score"><b>${c.scores[k]}</b><span>${k === 'vocab' ? 'Vocabulary' : k[0].toUpperCase() + k.slice(1)}</span></div>`).join('')}</div>` : ''}
    ${c && c.findings.length ? `<div class="section"><p class="label">Say it better</p>${c.findings.map(f => `<div class="card"><p class="said">${esc(f.said)}</p><p class="better">${esc(f.better)}</p><p class="small">${esc(f.why)}</p>${faBlock(f.fa)}</div>`).join('')}</div>` : ''}
    ${c && c.words.length ? `<div class="section"><p class="label">Words you needed</p>${c.words.map(w => `<div class="card"><p class="better">${esc(w.word)}</p><p class="small">${esc(w.meaning)}</p><p class="small muted">“${esc(w.example)}”</p>${faBlock(w.fa)}</div>`).join('')}</div>` : ''}
    ${c ? `<p class="small muted" style="margin-top:14px">${ses.demo ? 'Try sample review cards below.' : `${c.findings.length + c.words.length} cards added to your review.`}</p>` : ''}
    <div class="section"><p class="label">How was this session?</p><div class="feedback">
      ${[['easier', 'Too hard'], ['same', 'Just right'], ['harder', 'Too easy'], ['other', 'Different style']].map(([k, l]) => `<button class="chip" data-fb="${k}" aria-pressed="false">${l}</button>`).join('')}
    </div></div>
    ${c && (c.findings.length + c.words.length) ? `<button class="done-btn" id="quiz">Test me now</button><button class="pill wide" id="done">Later</button>` : `<button class="done-btn" id="done">Done</button>`}
  </section>`;
  wireFa(app);
  app.querySelectorAll('[data-fb]').forEach(b => b.onclick = async () => {
    app.querySelectorAll('[data-fb]').forEach(x => x.setAttribute('aria-pressed', x === b));
    ses.feedback = b.dataset.fb;
    if (!ses.demo) await db.put('sessions', ses);
  });
  $('#done').onclick = () => { S.skip = []; home(); };
  const q = $('#quiz');
  if (q) q.onclick = () => { S.skip = []; reviewView(ses.demo ? { demo: demoCards(ses) } : { source: ses.id }); };
}

// ---------- Review (works offline)
// opts.source: only the cards from one session (the quiz right after it); opts.demo: throwaway cards.
function reviewView(opts = {}) {
  stopSession();
  const quiz = !!(opts.source || opts.demo);
  const pool = opts.demo || (opts.source ? S.cards.filter(c => c.source === opts.source) : S.cards);
  const done = opts.done || new Set();
  const due = (quiz ? pool : dueCards(pool)).filter(c => !done.has(c.id));
  if (!due.length) {
    const msg = quiz ? `Quiz done: ${done.size} of ${done.size} answered. These cards come back in Review when it is time.`
      : S.cards.length ? 'All caught up. New cards come from your sessions.' : 'No cards yet. Finish a session and your coach adds the best ones here.';
    app.innerHTML = `<section class="screen"><div class="top"><button id="back">‹ Back</button><span></span></div>
      <p class="empty">${msg}</p>${quiz ? '<button class="done-btn" id="fin">Done</button>' : !S.cards.length ? '<button class="done-btn" id="fin">Start a session</button>' : ''}</section>`;
    $('#back').onclick = home; const f = $('#fin'); if (f) f.onclick = home; return;
  }
  const c = due[0];
  const q = c.kind === 'fix'
    ? `<p class="small">How do you say this correctly?</p><p class="q said" style="margin-top:8px">${esc(c.front)}</p>`
    : `<p class="small">Which English word or phrase means…</p><p class="q" style="margin-top:8px">${esc(c.front)}</p>${c.fa ? `<p class="fa fa-line" style="text-align:center">${esc(c.fa)}</p>` : ''}`;
  app.innerHTML = `<section class="screen">
    <div class="top"><button id="back">‹ Back</button><span>${quiz ? 'Quiz · ' : ''}${due.length} left</span></div>
    <div class="review-card" id="rc">${q}
      <div class="a" id="ans" hidden><p class="better">${esc(c.back)}</p>${c.note ? `<p class="small">${esc(c.note)}</p>` : ''}${c.kind === 'fix' ? faBlock(c.fa) : ''}
        <button class="fa-toggle" id="hear">▶︎ Hear it again</button></div>
    </div>
    <p class="hint" id="say" style="margin-top:16px">Say your answer out loud first <span class="fa-inline">· اول بلند بگو</span></p>
    <div class="bar" id="show"><button class="pill solid wide" id="reveal">Show answer</button></div>
    <div class="rates" id="rates" hidden>${RATINGS.map((r, i) => `<button data-r="${r.id}">${r.label}<small>${opts.demo ? '' : preview(c)[i]}</small></button>`).join('')}</div>
  </section>`;
  wireFa(app);
  $('#back').onclick = home;
  $('#hear').onclick = () => voice.speak(c.back, { rate: 0.85 });
  $('#reveal').onclick = () => { $('#ans').hidden = false; $('#show').hidden = true; $('#say').hidden = true; $('#rates').hidden = false; voice.speak(c.back, { rate: 0.85 }); };
  app.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => {
    if (!opts.demo) {
      const next = review(c, +b.dataset.r);
      await db.put('cards', next);
      S.cards[S.cards.findIndex(x => x.id === c.id)] = next;
      // A fix that is now remembered for days closes its mistake.
      if (c.kind === 'fix' && new Date(next.due) - Date.now() > 3 * 86400000) {
        const m = S.mistakes.find(x => x.better === c.back && x.open);
        if (m) { m.open = false; await db.put('mistakes', m); }
      }
      await markDay();
    }
    done.add(c.id);
    reviewView({ ...opts, done });
  });
}

// Demo sessions save nothing, but the quiz can still be tried with the demo feedback.
function demoCards(ses) {
  const now = new Date();
  return [
    ...ses.coach.findings.map((f, i) => newCard({ id: 'demo-f' + i, kind: 'fix', front: f.said, back: f.better, note: f.why, fa: f.fa, domain: ses.domain, now })),
    ...ses.coach.words.map((w, i) => newCard({ id: 'demo-w' + i, kind: 'word', front: w.meaning, back: w.word, note: w.example, fa: w.fa, domain: ses.domain, now })),
  ];
}

// ---------- Prepare: the phrases you will need, before you talk
async function prepView(rec) {
  stopSession();
  const sc = scenarioById(rec.scenario);
  app.innerHTML = `<section class="screen">
    <div class="top"><button id="back">‹ Back</button><span>Prepare</span></div>
    <h2 style="margin-top:18px">${esc(sc.title)}</h2>
    <p class="small">${esc(sc.goal)}</p>
    <div id="prepBody" class="section"><p class="hint">Finding the phrases you will need…</p></div>
    <button class="done-btn" id="go">Start talking</button>
  </section>`;
  $('#back').onclick = home;
  $('#go').onclick = () => { voice.unlock(); startSession(rec); };
  const key = 'prep:' + sc.id + ':' + rec.level;
  let d = await db.get(key);
  if (!d) {
    try { d = parsePrep((await api.coach({ system: prepSystem({ scenario: sc.id, level: rec.level }), transcript: 'Prepare me.' })).json); if (d && !api.isDemo()) await db.set(key, d); }
    catch (e) { const b = $('#prepBody'); if (b) b.innerHTML = `<p class="err" style="text-align:left">${esc(e.message)}</p>`; return; }
  }
  const body = $('#prepBody');
  if (!body) return;
  if (!d) { body.innerHTML = '<p class="small">Could not prepare phrases this time. You can still start.</p>'; return; }
  body.innerHTML = (d.tip ? `<p class="fa fa-line">${esc(d.tip)}</p>` : '') + d.phrases.map((p, i) => `
    <button class="card phrase" data-i="${i}">
      <span class="better">${esc(p.en)}</span> <span class="fa fa-line">${esc(p.fa)}</span>
      ${p.example ? `<span class="small">“${esc(p.example)}”</span>` : ''}${p.example_fa ? `<span class="fa fa-line">${esc(p.example_fa)}</span>` : ''}
    </button>`).join('') + '<p class="small muted" style="margin-top:10px">Tap a phrase to hear it. Say it out loud once.</p>';
  body.querySelectorAll('.phrase').forEach(b => b.onclick = () => { const p = d.phrases[+b.dataset.i]; voice.speak(p.example || p.en, { rate: 0.85 }); });
}

// ---------- Progress
function progressView() {
  stopSession();
  const real = S.sessions.filter(s => !s.demo).sort((a, b) => new Date(b.at) - new Date(a.at));
  const lvl = recommend({ sessions: real, assessment: S.assessment }).level;
  const learned = S.cards.filter(c => c.srs && c.srs.state === 2).length;
  const byDomain = DOMAINS.filter(d => d.active).map(d => ({ d, n: real.filter(s => s.domain === d.id).length }));
  app.innerHTML = `<section class="screen">
    <div class="top"><button id="back">‹ Back</button><span>${streak()} day streak</span></div>
    <h2 style="margin-top:18px">Practice difficulty ${lvl} / 5</h2>
    <p class="small">${S.assessment ? `Starting check: ${S.assessment.correct} / ${ITEMS.length} correct. ${S.assessment.gaps.length ? `Topics to practice: ${esc(S.assessment.gaps.join(', '))}.` : ''}` : 'Complete the starting check for a reading and language baseline.'}</p>
    <div class="scores"><div class="score"><b>${real.length}</b><span>Sessions</span></div><div class="score"><b>${S.cards.length}</b><span>Cards</span></div><div class="score"><b>${learned}</b><span>In spaced review</span></div></div>
    <div class="section"><p class="label">Practice by area</p>${byDomain.map(x => `<div class="list-row"><span>${esc(x.d.name)}</span><span class="muted">${x.n}</span></div>`).join('')}</div>
    <div class="section"><p class="label">Recent sessions</p>${real.slice(0, 12).map(s => `<div class="list-row"><span>${esc(scenarioById(s.scenario)?.title || s.scenario)}<br><span class="small muted">${new Date(s.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></span><span class="muted">${s.scores ? Math.round((s.scores.fluency + s.scores.accuracy + s.scores.vocab) / 3 * 10) / 10 : '–'}</span></div>`).join('') || '<p class="muted small">Nothing yet.</p>'}</div>
  </section>`;
  $('#back').onclick = home;
}

// ---------- My style + settings
function styleView() {
  stopSession();
  app.innerHTML = `<section class="screen">
    <div class="top"><button id="back">‹ Back</button><button id="settings">Settings</button></div>
    <h2 style="margin-top:18px">My style</h2>
    <p class="small">Rules every character and your coach will follow. Write them in English or Persian.</p>
    <div class="section" id="rules">${S.settings.style.map((r, i) => `<div class="list-row"><span>${esc(r)}</span><button data-del="${i}">Remove</button></div>`).join('') || '<p class="muted small">No rules yet. Examples: “Challenge me more”, “Use more business idioms”, “Speak slower”.</p>'}</div>
    <form class="type" id="add" style="margin-top:18px"><input id="rule" class="field" placeholder="Add a rule…" maxlength="160"><button class="pill solid" type="submit">Add</button></form>
  </section>`;
  $('#back').onclick = home;
  $('#settings').onclick = settingsView;
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { S.settings.style.splice(+b.dataset.del, 1); saveSettings(); styleView(); });
  $('#add').onsubmit = e => { e.preventDefault(); const v = $('#rule').value.trim(); if (v) { S.settings.style.push(v); saveSettings(); styleView(); } };
}

function settingsView() {
  app.innerHTML = `<section class="screen">
    <div class="top"><button id="back">‹ Back</button><span>${APP_VERSION}</span></div>
    <h2 style="margin-top:18px">Settings</h2>
    <div class="section"><p class="label">Server pass</p>
      <p class="small">The pass you set as <code>LANG_PASS</code> in Supabase. Without it the app runs in demo mode.</p>
      <form class="type" id="passForm"><input id="pass" class="field" type="password" autocomplete="off" value="${esc(S.settings.pass)}" placeholder="Pass"><button class="pill solid">Save</button></form>
      <p class="small" id="status"></p>
    </div>
    <div class="section"><p class="label">Voice</p>
      <p class="small">Fast uses your iPhone’s voice and answers right away. Natural sounds more human but adds a few seconds to every answer.</p>
      <div class="chips" style="justify-content:flex-start">
        <button class="chip" data-voice="fast" aria-pressed="${!S.settings.natural}">Fast</button>
        <button class="chip" data-voice="natural" aria-pressed="${S.settings.natural}">Natural</button>
      </div>
    </div>
    <div class="section"><p class="label">Privacy</p>
      <p class="small">Your voice is turned into text on the server and never stored. Conversations stay on this phone. Free AI services may use what you say to improve their models, so don’t share real business or personal data.</p>
    </div>
    <div class="section"><p class="label">Data</p><button class="pill" id="wipe">Delete everything on this phone</button></div>
  </section>`;
  $('#back').onclick = styleView;
  app.querySelectorAll('[data-voice]').forEach(b => b.onclick = async () => {
    S.settings.natural = b.dataset.voice === 'natural'; api.setNaturalVoice(S.settings.natural); await saveSettings();
    app.querySelectorAll('[data-voice]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  const st = $('#status');
  $('#passForm').onsubmit = async e => {
    e.preventDefault();
    S.settings.pass = $('#pass').value.trim(); api.setPass(S.settings.pass); await saveSettings();
    if (!S.settings.pass) { st.textContent = 'Demo mode.'; return; }
    st.textContent = 'Checking…';
    try { const p = await api.ping(); st.textContent = `Connected. Speech: ${p.stt ? 'yes' : 'no'} · Gemini: ${p.gemini ? 'yes' : 'no'} · Groq: ${p.groq ? 'yes' : 'no'}`; }
    catch (err) { st.textContent = err.message; }
  };
  $('#wipe').onclick = async () => {
    if (!confirm('Delete all sessions, cards and settings on this phone?')) return;
    await db.wipe(); location.reload();
  };
}

// ---------- Start
(async () => {
  await load();
  home();
  requestPersistence();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  document.addEventListener('visibilitychange', () => { if (document.hidden && SES) { SES.rec && SES.rec.cancel(); voice.stopPlayback(); } });
})();
