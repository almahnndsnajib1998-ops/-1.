const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'app-enhancements.js'), 'utf8');

function loadEnhancements(initialValues = {}, failRecoveryWrite = false) {
  const values = new Map(Object.entries(initialValues));
  const alerts = [];
  const errors = [];
  const listeners = new Map();
  const localStorage = {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      if (failRecoveryWrite && key.startsWith('ym_criminal_v1_recovery_')) throw new Error('quota exceeded');
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    }
  };
  const window = {
    localStorage,
    alert(message) {
      alerts.push(message);
    },
    addEventListener(name, callback) {
      listeners.set(name, callback);
    }
  };
  vm.runInNewContext(source, { window, console: { error: (...args) => errors.push(args) }, Date });
  return { api: window.CriminalEnhancements, values, alerts, errors, listeners };
}

test('accepts a structurally valid database and rejects malformed or duplicate cases', () => {
  const { api } = loadEnhancements();
  assert.equal(api.validDatabase({ cases: [{ id: 'case-1', title: 'قضية' }], active: 'case-1' }), true);
  assert.equal(api.validDatabase({ cases: [{ id: 'case-1', title: 'أ' }, { id: 'case-1', title: 'ب' }], active: null }), false);
  assert.equal(api.validDatabase({ cases: [{ id: 'case-1', title: 'قضية', facts: {} }], active: 'case-1' }), false);
  assert.equal(api.validDatabase({ cases: [], active: 'missing' }), false);
});

test('normalizes missing legacy arrays and clears an archived active case', () => {
  const { api } = loadEnhancements();
  const normalized = api.normalizeDatabase({
    cases: [{ id: 'old', title: 'مؤرشفة', archivedAt: '2026-01-01' }, { id: 'new', title: 'نشطة' }],
    active: 'old'
  });
  assert.deepEqual(Array.from(normalized.cases[1].facts), []);
  assert.equal(normalized.active, 'new');
});

test('archives cases without losing their records and restores the active selection', () => {
  const { api } = loadEnhancements();
  const database = {
    cases: [{ id: 'one', title: 'الأولى', facts: [{ act: 'فعل' }] }, { id: 'two', title: 'الثانية' }],
    active: 'one'
  };
  assert.equal(api.archiveCase(database, 'one', '2026-12-29T00:00:00.000Z'), true);
  assert.equal(database.active, 'two');
  assert.equal(database.cases[0].facts[0].act, 'فعل');
  assert.equal(api.restoreCase(database, 'one'), true);
  assert.equal(database.active, 'two');
  assert.equal('archivedAt' in database.cases[0], false);
});

test('stores and removes drafts without accepting empty or duplicate drafts', () => {
  const { api } = loadEnhancements();
  const caseFile = { drafts: [] };
  const draft = { id: 'draft-1', title: 'شكوى', text: 'نص المسودة' };
  assert.equal(api.storeDraft(caseFile, draft), true);
  assert.equal(api.storeDraft(caseFile, draft), false);
  assert.equal(api.storeDraft(caseFile, { id: 'empty', text: '  ' }), false);
  assert.equal(api.removeDraft(caseFile, 'missing'), false);
  assert.equal(api.removeDraft(caseFile, 'draft-1'), true);
  assert.deepEqual(Array.from(caseFile.drafts), []);
});

test('preserves invalid local data for recovery and removes it from the active database key', () => {
  const { values, alerts } = loadEnhancements({ ym_criminal_v1: '{bad json' });
  assert.equal(values.has('ym_criminal_v1'), false);
  assert.equal([...values.keys()].some((key) => key.startsWith('ym_criminal_v1_recovery_')), true);
  assert.equal(alerts.length, 1);
});

test('leaves valid local data untouched during startup preflight', () => {
  const raw = JSON.stringify({ cases: [], active: null });
  const { values, alerts } = loadEnhancements({ ym_criminal_v1: raw });
  assert.equal(values.get('ym_criminal_v1'), raw);
  assert.equal(alerts.length, 0);
});

test('does not delete corrupt original data when a recovery copy cannot be written', () => {
  const { values, alerts, errors } = loadEnhancements({ ym_criminal_v1: '{bad json' }, true);
  assert.equal(values.get('ym_criminal_v1'), '{bad json');
  assert.equal([...values.keys()].some((key) => key.startsWith('ym_criminal_v1_recovery_')), false);
  assert.match(alerts[0], /أبقينا البيانات الأصلية/);
  assert.equal(errors.length, 1);
});
