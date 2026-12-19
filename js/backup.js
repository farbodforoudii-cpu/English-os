// Portable, local-only learning history. Device preferences and server credentials are excluded.
export const BACKUP_LIMIT = 16 * 1024 * 1024;
export const DATA_STORES = ['sessions', 'cards', 'mistakes'];
export const PORTABLE_KEYS = ['assessment', 'goal', 'practice', 'days'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = value => typeof value === 'string';
const date = value => string(value) && Number.isFinite(Date.parse(value));
const textList = value => Array.isArray(value) && value.every(string);
const scores = value => object(value) && ['fluency', 'accuracy', 'vocab'].every(key => Number.isFinite(value[key]));
const validators = {
  sessions: r => date(r.at) && string(r.scenario) && string(r.domain) &&
    (!r.scores || scores(r.scores)) && (!r.turns || (Array.isArray(r.turns) &&
    r.turns.every(t => object(t) && ['user', 'model'].includes(t.role) && string(t.text)))),
  cards: r => ['fix', 'word'].includes(r.kind) && string(r.front) && string(r.back) &&
    date(r.due) && (r.recall === undefined || (object(r.recall) && Number.isSafeInteger(r.recall.attempts) &&
    Number.isSafeInteger(r.recall.recalled) && r.recall.recalled >= 0 && r.recall.attempts >= r.recall.recalled)) &&
    object(r.srs) && date(r.srs.due) &&
    (r.srs.last_review == null || date(r.srs.last_review)) &&
    ['stability','difficulty','scheduled_days','reps','lapses','state','learning_steps']
      .every(key => Number.isFinite(r.srs[key])),
  mistakes: r => string(r.key) && string(r.domain) && string(r.better) &&
    Number.isSafeInteger(r.count) && r.count > 0 && typeof r.open === 'boolean',
  assessment: a => object(a) && a.version === 1 && Number.isInteger(a.correct) && a.correct >= 0 && a.correct <= 6 &&
    [1, 2, 3].includes(a.level) && textList(a.gaps),
  goal: g => ['balanced', 'daily', 'business', 'sport', 'tech'].includes(g),
  practice: p => object(p) && Object.values(p).every(a => object(a) && date(a.at) &&
    typeof a.correct === 'boolean' && typeof a.assisted === 'boolean'),
  days: textList,
};

export function parseBackup(file) {
  if (!object(file) || file.format !== 'english-os' || file.version !== 1 ||
      !object(file.records) || !object(file.learning)) throw new Error('This is not a supported English OS backup.');
  for (const name of DATA_STORES) {
    const records = file.records[name];
    const ids = new Set();
    if (!Array.isArray(records) || records.some(record => {
      if (!object(record) || !string(record.id) || !record.id || ids.has(record.id) || !validators[name](record)) return true;
      ids.add(record.id);
      return false;
    })) throw new Error('Invalid backup data in ' + name + '.');
  }
  for (const key of PORTABLE_KEYS) {
    if (Object.hasOwn(file.learning, key) && !validators[key](file.learning[key])) throw new Error('Invalid backup data in ' + key + '.');
  }
  return {
    records: Object.fromEntries(DATA_STORES.map(key => [key, file.records[key]])),
    learning: Object.fromEntries(PORTABLE_KEYS.filter(key => Object.hasOwn(file.learning, key)).map(key => [key, file.learning[key]])),
  };
}
