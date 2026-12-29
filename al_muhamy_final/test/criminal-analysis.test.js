const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'criminal-analysis.js'), 'utf8');
const window = {};
vm.runInNewContext(source, { window, Date });
const { analyzeCase } = window.CriminalAnalysis;

test('reports independent missing fact attribution fields without inferring an actor', () => {
  const result = analyzeCase({
    facts: [{ id: 'f1', title: 'الفعل الأول', act: 'وصف مدعى', actor: '', source: 'إفادة' }],
    parties: [{ id: 'p1', name: 'قريب الموكل', role: 'قريب', act: '', proof: '' }]
  });

  assert.ok(result.findings.some((item) => item.code === 'FACT_ACTOR_MISSING' && item.entityId === 'f1'));
  assert.ok(result.findings.some((item) => item.code === 'PARTY_ATTRIBUTION_BASIS_MISSING' && item.entityId === 'p1'));
  assert.equal(result.findings.some((item) => /مسؤول|مدان/.test(item.title)), false);
});

test('sorts only parseable dates and leaves other dates out of chronology', () => {
  const result = analyzeCase({
    facts: [
      { id: 'later', title: 'لاحق', date: '2026-03-15' },
      { id: 'unknown', title: 'غير مؤرخ', date: 'فترة غير محددة' },
      { id: 'earlier', title: 'سابق', date: '2026-01-03' }
    ]
  });

  assert.deepEqual(Array.from(result.chronology, (item) => item.id), ['earlier', 'later']);
  assert.equal(result.summary.facts, 3);
});

test('flags completed procedure without proof and inconsistent execution status', () => {
  const result = analyzeCase({
    actions: [
      { id: 'a1', title: 'طلب', status: 'نفذ بمستند', proof: '' },
      { id: 'a2', title: 'قرار', status: 'صدر قرار ولم يثبت تنفيذه', execution: 'تم التنفيذ' }
    ]
  });

  assert.ok(result.findings.some((item) => item.code === 'ACTION_EXECUTION_PROOF_MISSING' && item.entityId === 'a1'));
  assert.ok(result.findings.some((item) => item.code === 'ACTION_EXECUTION_STATUS_REVIEW' && item.entityId === 'a2'));
});

test('requires explicit valid fact, party, and evidence relationships', () => {
  const missing = analyzeCase({
    facts: [{ id: 'f1', title: 'نفس العنوان', actor: 'شخص' }],
    evidence: [{ id: 'e1', name: 'نفس العنوان', target: 'نفس العنوان' }]
  });
  assert.ok(missing.findings.some((item) => item.code === 'FACT_PARTY_LINK_MISSING'));
  assert.ok(missing.findings.some((item) => item.code === 'FACT_EVIDENCE_LINK_MISSING'));
  assert.ok(missing.findings.some((item) => item.code === 'EVIDENCE_FACT_LINK_MISSING'));

  const invalid = analyzeCase({
    facts: [{ id: 'f1', title: 'فعل', actor: 'شخص', partyId: 'missing-party' }],
    parties: [],
    evidence: [{ id: 'e1', name: 'دليل', factId: 'missing-fact' }]
  });
  assert.ok(invalid.findings.some((item) => item.code === 'FACT_PARTY_LINK_INVALID'));
  assert.ok(invalid.findings.some((item) => item.code === 'EVIDENCE_FACT_LINK_INVALID'));
});

test('returns no completeness findings for a complete record without claiming legal sufficiency', () => {
  const result = analyzeCase({
    facts: [{ id: 'f', title: 'فعل', act: 'وصف', actor: 'شخص', partyId: 'p', date: '2026-01-01', source: 'محضر', result: 'أثر' }],
    parties: [{ id: 'p', name: 'شخص', act: 'فعل', proof: 'دليل', counter: 'احتمال مقابل' }],
    evidence: [{ id: 'e', name: 'دليل', factId: 'f', source: 'مصدر', target: 'فعل', integrity: 'سليم', supports: 'وجه دلالة', challenge: 'حدود' }],
    actions: []
  });

  assert.equal(result.findings.length, 0);
  assert.match(result.disclaimer, /لا يثبت الوقائع/);
});
