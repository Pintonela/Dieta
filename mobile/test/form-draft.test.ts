import assert from 'node:assert/strict';
import test from 'node:test';

import { packDraft, unpackDraft } from '../src/domain/form-draft.ts';

const now = new Date(2026, 11, 26, 10);
test('o rascunho volta na mesma tela, com a data de hoje, e vence em uma semana', () => {
  assert.equal(packDraft('avaliar', { date: '26/12/2026', manualSource: 'dxa' }, 0, now), null, 'nada foi respondido');
  const content = packDraft('avaliar', { date: '20/12/2026', weight: '70' }, 1, now);
  assert.deepEqual(unpackDraft(content, 'avaliar', now), { form: { date: '20/12/2026', weight: '70' }, at: 1 });
  assert.equal(unpackDraft(content, 'primeira', now), null);
  assert.equal(unpackDraft(content, 'avaliar', new Date(2026, 11, 28))!.form.date, '28/12/2026');
  assert.equal(unpackDraft(content, 'avaliar', new Date(2027, 0, 5)), null);
  for (const bad of [null, '', '{', '[]', '{"screen":"avaliar","at":1}']) assert.equal(unpackDraft(bad, 'avaliar', now), null);
});
