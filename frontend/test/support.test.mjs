import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function mod() {
  const source = await readFile(new URL('../src/lib/support.ts', import.meta.url), 'utf8');
  const stripped = source.replace(/import \{ api \} from '\.\/api';\n?/, 'const api = {};\n');
  const { outputText } = ts.transpileModule(stripped, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('support: status labels and tones', async () => {
  const { STATUS_LABEL, STATUS_TONE } = await mod();
  assert.equal(STATUS_LABEL.OPEN, 'Açık');
  assert.equal(STATUS_LABEL.ANSWERED, 'Yanıtlandı');
  assert.equal(STATUS_LABEL.CLOSED, 'Kapalı');
  assert.equal(STATUS_TONE.CLOSED, 'neutral');
});

test('support: canReply is false on closed cases, canClose excludes partners', async () => {
  const { canReply, canClose } = await mod();
  for (const role of ['CUSTOMER', 'PARTNER', 'ADMIN']) {
    assert.equal(canReply('OPEN', role), true);
    assert.equal(canReply('ANSWERED', role), true);
    assert.equal(canReply('CLOSED', role), false);
  }
  assert.equal(canClose('OPEN', 'PARTNER'), false);
  assert.equal(canClose('OPEN', 'CUSTOMER'), true);
  assert.equal(canClose('CLOSED', 'ADMIN'), false);
});

test('support: validation mirrors backend limits', async () => {
  const { validateNewCase, validateMessage } = await mod();
  assert.deepEqual(validateNewCase('Konu', 'Mesaj'), { subject: null, message: null });
  assert.ok(validateNewCase('  ', 'x').subject);
  assert.ok(validateNewCase('x', '').message);
  assert.equal(validateNewCase('a'.repeat(150), 'x').subject, null);
  assert.ok(validateNewCase('a'.repeat(151), 'x').subject);
  assert.equal(validateMessage('a'.repeat(4000)), null);
  assert.ok(validateMessage('a'.repeat(4001)));
});

test('support: capabilitiesText is honest when the decision is pending', async () => {
  const { capabilitiesText } = await mod();
  const t = capabilitiesText({ liveChat: false, channels: [], hours: null, decisionPending: true });
  assert.equal(t, 'Telefonla destek henüz yok. Talebinize bu sayfadan yanıt verilir.');
  assert.ok(!/canlı/i.test(t));
  assert.ok(!/belirlenmedi/.test(t));
  const d = capabilitiesText({ liveChat: false, channels: ['E-posta'], hours: '09-18', decisionPending: false });
  assert.match(d, /E-posta/);
  assert.match(d, /09-18/);
});

// ---- PERSONA-FIXES 11.1/11.2: cases without an order ----

test('support: caseOrigin never prints "Sipariş #null" and names the topic', async () => {
  const { caseOrigin } = await mod();
  assert.equal(caseOrigin({ orderId: 'abc', topic: null }), 'Sipariş #abc');
  assert.equal(caseOrigin({ orderId: null, topic: 'ACCESSIBILITY' }), 'Erişilebilirlik ve özel ihtiyaç');
  assert.equal(caseOrigin({ orderId: null, topic: 'BEFORE_ORDER' }), 'Satın almadan önce bir soru');
  assert.equal(caseOrigin({ orderId: null }), 'Genel talep');
  assert.ok(!/null|undefined/.test(caseOrigin({ orderId: null, topic: null })));
});

test('support: the topics without an order carry the contract labels in order; DATE_CHANGE is an order topic', async () => {
  const { TOPIC_LABEL, TOPIC_ORDER, caseOrigin } = await mod();
  assert.deepEqual(TOPIC_ORDER, ['GENERAL', 'BEFORE_ORDER', 'ACCESSIBILITY', 'PERSONAL_DATA', 'BUSINESS']);
  assert.deepEqual(TOPIC_ORDER.map(t => TOPIC_LABEL[t]), [
    'Genel soru', 'Satın almadan önce bir soru', 'Erişilebilirlik ve özel ihtiyaç', 'Kişisel verilerim (KVKK)', 'İşletme başvurusu ve panel',
  ]);
  assert.equal(TOPIC_LABEL.DATE_CHANGE, 'Tarih değişikliği');
  assert.equal(caseOrigin({ orderId: 'ab12', topic: 'DATE_CHANGE' }), 'Sipariş #ab12 · Tarih değişikliği');
});

test('support: validateNewTopicCase asks for a topic, subject and message', async () => {
  const { validateNewTopicCase } = await mod();
  assert.equal(validateNewTopicCase('', 'Konu', 'Mesaj').topic, 'Bir konu seçin.');
  assert.deepEqual(validateNewTopicCase('GENERAL', 'Konu', 'Mesaj'), { topic: null, subject: null, message: null });
  assert.equal(validateNewTopicCase('GENERAL', ' ', 'Mesaj').subject, 'Başlık boş olamaz.');
  assert.equal(validateNewTopicCase('GENERAL', 'x'.repeat(151), 'Mesaj').subject, 'Başlık en fazla 150 karakter olabilir.');
  assert.equal(validateNewTopicCase('BUSINESS', 'Konu', '').message, 'Mesaj boş olamaz.');
});

test('support: topicFromParam accepts only the four topics (/support?topic=BUSINESS)', async () => {
  const { topicFromParam } = await mod();
  assert.equal(topicFromParam('BUSINESS'), 'BUSINESS');
  assert.equal(topicFromParam('GENERAL'), 'GENERAL');
  assert.equal(topicFromParam('business'), undefined);
  assert.equal(topicFromParam('x'), undefined);
  assert.equal(topicFromParam(null), undefined);
});

test('support A2: "Yeni yanıt" while an answered case was updated after the customer last opened it', async () => {
  const { hasNewAnswer } = await mod();
  const c = { id: 'a', status: 'ANSWERED', updatedAt: '2027-01-01T10:00:00Z' };
  assert.equal(hasNewAnswer(c, {}), true);
  assert.equal(hasNewAnswer(c, { a: '2027-01-01T10:05:00Z' }), false);
  assert.equal(hasNewAnswer(c, { a: '2027-01-01T09:00:00Z' }), true);
  assert.equal(hasNewAnswer({ ...c, status: 'OPEN' }, {}), false);
  assert.equal(hasNewAnswer({ ...c, status: 'CLOSED' }, {}), false);
});

test('support A3: the customer closes with "Sorunum çözüldü" and is told that a new message reopens', async () => {
  const { resolvedLabel, reopenHint } = await mod();
  assert.equal(resolvedLabel(), 'Sorunum çözüldü');
  assert.match(reopenHint(), /yeniden açar/);
});

test('y5: a case about an order shows the short order number', async () => {
  const { caseOrigin } = await mod();
  assert.equal(caseOrigin({ orderId: '45a4089e-1111-2222-3333-444455556666', topic: null }), 'Sipariş #45a4089e');
});
