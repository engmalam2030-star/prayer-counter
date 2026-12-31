// اختبارات منطق العدّ — من غير كاميرا ومن غير متصفح.
// بيتشغّل بـ: node --test test/counter.test.mjs
//
// المنطق نفسه بيتقرا من index.html (نفس اللي بيشتغل في التطبيق)،
// فمفيش نسخة تانية من الكود تتفرّع عنه.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'index.html'), 'utf8');
const m = html.match(/<script id="rakah-core">([\s\S]*?)<\/script>/);
assert.ok(m, 'script#rakah-core مش موجود في index.html');

const sandbox = {};
vm.runInNewContext(m[1], sandbox, { filename: 'rakah-core.js' });
const { extractCues, createCounter, DEFAULTS } = sandbox.RakahCore;

// ---------- أدوات مساعدة ----------

function lm(over) {
  const base = [];
  for (let i = 0; i < 33; i++) base.push({ x: 0.5, y: 0.5, visibility: 1 });
  base[11] = { x: 0.40, y: 0.60, visibility: 1 }; // كتف شمال
  base[12] = { x: 0.60, y: 0.60, visibility: 1 }; // كتف يمين
  base[0] = { x: 0.50, y: 0.45, visibility: 1 };  // الجداد فوق الكتفين
  base[7] = { x: 0.44, y: 0.45, visibility: 1 };
  base[8] = { x: 0.56, y: 0.45, visibility: 1 };
  base[2] = { x: 0.47, y: 0.44, visibility: 1 };
  base[5] = { x: 0.53, y: 0.44, visibility: 1 };
  return Object.assign(base, over || {});
}

const STAND = { dropUnits: -0.20, bodyScale: 0.30 };
const DOWN = { dropUnits: 0.80, bodyScale: 0.40 };
const RISE = { dropUnits: -0.20, bodyScale: 0.30 };
// التنعيم محتاج وقت عشان يرجع لوضع القيام، فمقطع القيام بعد السجدة طويل

// بيمشي وقت بمقاطع، كل إطار ١٠٠ مللي
function seg(counter, cue, ms, t) {
  const end = t + ms;
  while (t < end) {
    t += 100;
    counter.update({ valid: true, dropUnits: cue.dropUnits, bodyScale: cue.bodyScale }, t);
  }
  return t;
}

function oneSujud(counter, t) {
  t = seg(counter, STAND, 600, t);
  t = seg(counter, DOWN, 1000, t);
  t = seg(counter, RISE, 1400, t);
  return t;
}

// ---------- extractCues ----------

test('cues: مفيش نقاط → invalid', () => {
  assert.equal(extractCues(null, 1.33).valid, false);
  assert.equal(extractCues([], 1.33).reason, 'no-landmarks');
});

test('cues: نقاط أقل من ٣٣ → invalid', () => {
  assert.equal(extractCues([{ x: 0, y: 0 }], 1.33).reason, 'no-landmarks');
});

test('cues: كتف مخفي → invalid', () => {
  const l = lm();
  l[11].visibility = 0.1;
  assert.equal(extractCues(l, 1.33).reason, 'shoulders-hidden');
});

test('cues: كتفين قريبين جداً → invalid', () => {
  const l = lm();
  l[11].x = 0.50; l[12].x = 0.505;
  assert.equal(extractCues(l, 1.33).reason, 'shoulders-too-small');
});

test('cues: راس مخفي → invalid', () => {
  const l = lm();
  l[0].visibility = 0; l[7].visibility = 0; l[8].visibility = 0;
  l[2].visibility = 0; l[5].visibility = 0;
  assert.equal(extractCues(l, 1.33).reason, 'head-hidden');
});

test('cues: قيام → الراس فوق الكتفين (drop سالب)', () => {
  const c = extractCues(lm(), 1.33);
  assert.equal(c.valid, true);
  assert.ok(c.dropUnits < 0, 'drop لازم يكون سالب في القيام: ' + c.dropUnits);
  assert.equal(c.headSource, 'nose');
});

test('cues: سجود → الراس تحت الكتفين (drop موجب)', () => {
  const l = lm({ 0: { x: 0.5, y: 0.95, visibility: 1 } });
  const c = extractCues(l, 1.33);
  assert.equal(c.valid, true);
  assert.ok(c.dropUnits > 0.15, 'drop لازم يكون موجب: ' + c.dropUnits);
});

test('cues: الودان بديل للجداد', () => {
  const l = lm({ 0: { x: 0.5, y: 0.45, visibility: 0.1 } });
  assert.equal(extractCues(l, 1.33).headSource, 'ears');
});

test('cues: العينين بديل أخير', () => {
  const l = lm({ 0: { x: 0.5, y: 0.45, visibility: 0 }, 7: { x: 0.44, y: 0.45, visibility: 0 }, 8: { x: 0.56, y: 0.45, visibility: 0 } });
  assert.equal(extractCues(l, 1.33).headSource, 'eyes');
});

test('cues: عرض الصورة بيأثر على عرض الكتفين مش على drop', () => {
  const a = extractCues(lm(), 1.0);
  const b = extractCues(lm(), 2.0);
  assert.ok(b.bodyScale > a.bodyScale, 'bodyScale لازم يكبر مع عرض الصورة');
  assert.ok(Math.abs(a.dropUnits) > Math.abs(b.dropUnits), 'drop منسوب لعرض الكتفين');
});

// ---------- العدّ ----------

test('عدّاد جديد: صفر ركعات وصفر سجدات', () => {
  const s = createCounter().snapshot();
  assert.equal(s.rakah, 0);
  assert.equal(s.sujudInRakah, 0);
  assert.equal(s.sujudInRakah, 0);
  assert.equal(s.sujuds, 0);
  assert.equal(s.state, 'UP');
});

test('سجدة واحدة: نقطة واحدة من غير ما الركعة تزيد', () => {
  const c = createCounter();
  oneSujud(c, 0);
  const s = c.snapshot();
  assert.equal(s.sujuds, 1);
  assert.equal(s.sujudInRakah, 1);
  assert.equal(s.rakah, 0);
  assert.equal(s.state, 'UP');
});

test('سجدتين: الركعة تزيد والنقطتين يفضوا', () => {
  const c = createCounter();
  let t = oneSujud(c, 0);
  oneSujud(c, t);
  const s = c.snapshot();
  assert.equal(s.rakah, 1);
  assert.equal(s.sujudInRakah, 0);
  assert.equal(s.sujuds, 2);
});

test('أربع سجدات: ركعتين', () => {
  const c = createCounter();
  let t = 0;
  for (let i = 0; i < 4; i++) t = oneSujud(c, t);
  assert.equal(c.snapshot().rakah, 2);
  assert.equal(c.snapshot().sujudInRakah, 0);
});

test('مفيش سقف: ١٠ ركعات = ٢٠ سجدة', () => {
  const c = createCounter();
  let t = 0;
  for (let i = 0; i < 20; i++) t = oneSujud(c, t);
  const s = c.snapshot();
  assert.equal(s.rakah, 10);
  assert.equal(s.sujuds, 20);
  assert.equal(s.sujudInRakah, 0);
});

test('نزلة قصيرة مش سجدة (minSujudMs)', () => {
  // نفس الحركة بالظبط: بالسقف الافتراضي تتحسب، وبسقف ٥ ثواني تترفض
  const ok = createCounter();
  oneSujud(ok, 0);
  assert.equal(ok.snapshot().sujuds, 1);

  const strict = createCounter({ config: { minSujudMs: 5000 } });
  oneSujud(strict, 0);
  assert.equal(strict.snapshot().sujuds, 0);
  assert.equal(strict.snapshot().rakah, 0);
  assert.ok(strict.log().some((e) => e.type === 'rejected-short'), 'لازم يتسجّل إنها اترفضت');
});

test('نزلة خفيفة (١٠٪) مش سجدة أصلاً', () => {
  const c = createCounter({ config: { cueAlpha: 1 } });
  let t = seg(c, STAND, 600, 0);
  t = seg(c, { dropUnits: 0.10, bodyScale: 0.31 }, 800, t);
  seg(c, RISE, 600, t);
  assert.equal(c.snapshot().sujuds, 0);
  assert.ok(!c.log().some((e) => e.type === 'down'));
});

test('قيام لحظة قصيرة في نص السجدة مايحسبش سجدتين', () => {
  const c = createCounter();
  let t = seg(c, STAND, 600, 0);
  t = seg(c, DOWN, 700, t);
  t = seg(c, RISE, 200, t);   // أقل من exitHoldMs
  t = seg(c, DOWN, 700, t);
  t = seg(c, RISE, 1400, t);
  assert.equal(c.snapshot().sujuds, 1);
});

test('الكاميرا مش شايفة الجسم: العدّ بيقف من غير ما الحالة تضيع', () => {
  const c = createCounter();
  let t = oneSujud(c, 0);
  for (let i = 0; i < 20; i++) { t += 100; c.update({ valid: false }, t); }
  assert.equal(c.snapshot().sujudInRakah, 1);
  oneSujud(c, t);
  assert.equal(c.snapshot().rakah, 1);
});

test('متابعة من صلاة محفوظة: ركعتين + سجدة', () => {
  const c = createCounter({ rakah: 2, sujudInRakah: 1 });
  const s0 = c.snapshot();
  assert.equal(s0.rakah, 2);
  assert.equal(s0.sujudInRakah, 1);
  assert.equal(s0.sujuds, 5);
  oneSujud(c, 0);
  assert.equal(c.snapshot().rakah, 3);
  assert.equal(c.snapshot().sujudInRakah, 0);
});

test('متابعة: قيمة sujudInRakah أي حاجة غير صفر تبقى ١', () => {
  assert.equal(createCounter({ rakah: 1, sujudInRakah: 7 }).snapshot().sujudInRakah, 1);
  assert.equal(createCounter({ rakah: 1, sujudInRakah: 0 }).snapshot().sujudInRakah, 0);
});

test('الشكل الجديد للحالة: مفيش total ومفيش done', () => {
  const c = createCounter({ rakah: 4 });
  const s = c.snapshot();
  assert.equal('total' in s, false);
  assert.equal('done' in s, false);
  assert.deepEqual(Object.keys(s).sort(), ['baseline', 'rakah', 'state', 'sujudInRakah', 'sujuds']);
});

test('السجل بيسجّل خلاص الركعة', () => {
  const c = createCounter();
  let t = oneSujud(c, 0);
  oneSujud(c, t);
  const rows = c.log().filter((e) => e.type === 'sujud');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].newRakah, false);
  assert.equal(rows[1].newRakah, true);
  assert.equal(rows[1].rakah, 1);
});

test('العتبات الافتراضية موجودة وكلها أرقام', () => {
  for (const k of Object.keys(DEFAULTS)) assert.equal(typeof DEFAULTS[k], 'number', k);
});

// ---------- كاش الموديل (sw.js) ----------

// القاعدة نفسها بتتقرا من sw.js، زي منطق العدّ بالظبط: مفيش نسخة تانية.
const sw = readFileSync(join(here, '..', 'sw.js'), 'utf8');
const fnSrc = sw.match(/function isModelAsset\(url\) \{[\s\S]*?\n\}/);
assert.ok(fnSrc, 'isModelAsset مش موجودة في sw.js');
const isModelAsset = vm.runInNewContext(fnSrc[0] + '; isModelAsset', {});

test('كاش الموديل: رابط الموديل الحقيقي اللي في index.html بيتكاش', () => {
  const m = html.match(/const MODEL = '([^']+)'/);
  assert.ok(m, 'ثابت MODEL مش موجود في index.html');
  assert.equal(isModelAsset(new URL(m[1])), true, m[1]);
});

test('كاش الموديل: wasm بتاع MediaPipe من jsdelivr بيتكاش', () => {
  assert.equal(isModelAsset(new URL('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm/vision_wasm_internal.js')), true);
  assert.equal(isModelAsset(new URL('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/vision_bundle.mjs')), true);
});

test('كاش الموديل: ملفات تانية ما بتتكاشش', () => {
  assert.equal(isModelAsset(new URL('https://storage.googleapis.com/other-bucket/file.bin')), false);
  assert.equal(isModelAsset(new URL('https://cdn.jsdelivr.net/npm/lodash/index.js')), false);
  assert.equal(isModelAsset(new URL('https://example.com/mediapipe-models/x.task')), false);
  assert.equal(isModelAsset(new URL('https://engmalam2030-star.github.io/prayer-counter/index.html')), false);
});

test('كاش الموديل: نسخة الـservice worker اتغيّرت', () => {
  const v = sw.match(/const VERSION = '([^']+)'/);
  assert.ok(v, 'VERSION مش موجود في sw.js');
  assert.notEqual(v[1], 'v3-2026-12-30');
});

// ---------- بداية الصلاة: جديد افتراضياً، متابعة باختيار صريح ----------

const { resolveStart } = sandbox.RakahCore;
const SAVED = { rakah: 2, sujudInRakah: 1 };

test('البداية الافتراضية صلاة جديدة من صفر (مش متابعة صامتة)', () => {
  assert.equal(resolveStart(SAVED, 'fresh'), null);
  assert.equal(resolveStart(SAVED, undefined), null);
  assert.equal(resolveStart(SAVED, ''), null);
});

test('المتابعة بتحصل بس لما المستخدم يختارها', () => {
  assert.deepEqual(resolveStart(SAVED, 'resume'), SAVED);
  assert.equal(resolveStart(null, 'resume'), null, 'مفيش محفوظ → صفر، مش خطأ');
});

test('شاشة الصلاة فيها زرار إنهاء ظاهر + شاشة البداية فيها زرار المتابعة', () => {
  const pray = html.match(/<section id="screen-pray"[\s\S]*?<\/section>/);
  assert.ok(pray, 'screen-pray مش موجودة');
  assert.ok(/<button id="endBtn"[^>]*>إنهاء الصلاة<\/button>/.test(pray[0]), 'زرار إنهاء الصلاة مش جوه شاشة الصلاة');
  const start = html.match(/<section id="screen-start"[\s\S]*?<\/section>/);
  assert.ok(start, 'screen-start مش موجودة');
  assert.ok(/<button id="resumeBtn"[^>]*hidden/.test(start[0]), 'زرار المتابعة لازم يبدأ مخفي');
});
