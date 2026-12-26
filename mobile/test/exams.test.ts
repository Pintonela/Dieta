import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseExams } from '../src/domain/exams.ts';

const answer = (exams: unknown) => JSON.stringify({ version: 3, state: { exams } });

test('organiza os exames por grupo, do mais novo para o mais antigo', () => {
  const [recent, old] = parseExams(answer([
    { id: 'a', fileName: 'antigo.pdf', uploadedAt: '2026-01-10T12:00:00Z', results: [{ category: 'Hemograma', label: 'Hemoglobina', value: '14,1', unit: 'g/dL', details: '13 a 17' }] },
    { id: 'b', fileName: 'novo.PDF', uploadedAt: '2026-10-10T12:00:00Z', text: 'texto do laudo', results: [{ label: 'Ferritina', value: 90 }, { category: 'Hemograma', label: 'VCM', value: '' }, { label: ' ' }, null] },
  ]));
  assert.equal(recent.name, 'novo');
  assert.equal(recent.total, 2);
  assert.deepEqual(recent.groups[0], { category: 'Outros exames', results: [{ label: 'Ferritina', value: '90', unit: '', details: '' }] });
  assert.equal(old.groups[0].results[0].details, '13 a 17');
  assert.ok(!JSON.stringify(recent).includes('texto do laudo'));
});

test('exame sem resultado ou sem data continua na lista, e conta vazia não dá erro', () => {
  const [exam] = parseExams(answer([{ id: 'c', text: 'sem linhas' }]));
  assert.deepEqual([exam.name, exam.savedOn, exam.total], ['Exame', null, 0]);
  assert.deepEqual(parseExams(answer(undefined)), []);
  assert.deepEqual(parseExams(JSON.stringify({ version: 0, state: null })), []);
  assert.throws(() => parseExams('{"error":"x"}'));
});
