/* Why a ring sync failed, in plain words: every message the phone can give (RingLink.java, RingProto.java, MainActivity.java). */
'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const { why } = require('../assets/web/js/ringwhy.js');
let n = 0;
const t = (name, f) => { f(); n++; console.log('  ok ' + name); };
const NOW = Date.UTC(2026, 11, 22, 19), kind = (m, x) => why(m, Object.assign({ bt: true, perm: true, battery: 80, lastSync: NOW - 3600e3, now: NOW }, x)).kind;

t('Bluetooth off is named, with a way to turn it on', () => {
  const w = why('Bluetooth is off. Turn it on, then try again.', { bt: false, perm: true });
  assert.deepEqual([w.kind, w.title, w.act, w.button, w.blocked], ['bt', 'Bluetooth is off', 'ringbton', 'Turn on Bluetooth', true]);
});
t('Bluetooth off explains any other message: it can go off halfway through', () => {
  assert.equal(kind('The ring disconnected. Keep it on the charger near your phone and try again.', { bt: false }), 'bt');
  assert.equal(kind('Could not connect to the ring.', { bt: false }), 'bt');
});
t('but not a failed save', () => assert.equal(kind('Could not finish sync: Reading data is still on the phone', { bt: false }), 'save'));
t('a missing permission comes first, because turning Bluetooth on needs it', () => {
  const w = why('Allow Nearby devices for Lumen and retry.', { bt: false, perm: false });
  assert.deepEqual([w.kind, w.act, w.blocked], ['perm', 'ringallow', true]);
});
t('out of reach, or probably flat', () => {
  const m = 'The ring wasn\'t found. Keep it close to the phone and try again.';
  assert.equal(kind(m), 'reach'); assert.equal(kind(m, { battery: undefined }), 'reach'); assert.equal(kind(m, { battery: -1 }), 'reach');
  assert.equal(kind(m, { battery: 4 }), 'flat');
  assert.equal(kind(m, { battery: 40, lastSync: NOW - 3 * 864e5 }), 'flat');
  assert.equal(kind(m, { battery: 90, lastSync: NOW - 2 * 864e5 }), 'reach');
});
t('a failed hand-back keeps saying the ring was not reset', () => {
  assert.match(why('Bluetooth is off. Turn it on, then try again. The ring was not reset.', { bt: false }).text, /The ring was not reset\.$/);
  assert.equal(why('Something new. The ring was not reset.', {}).text.match(/not reset/g).length, 1);
});
t('an unknown message is shown as it is', () => { const w = why('Something new', {}); assert.deepEqual([w.kind, w.text], ['other', 'Something new']); });
t('every message RingLink can end a sync with is explained', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/com/ev/lumen/RingLink.java'), 'utf8');
  const all = [...src.matchAll(/(?:Exception|Lost|super)\("((?:[^"\\]|\\.)*)"/g)].map(m => m[1]);
  assert.ok(all.length > 25);
  // Pairing and hand-back only, or not something a person can act on.
  const own = /^Could not save |isn't giving a heart rate|^The ring is already paired|remembers this ring|didn't keep Lumen's key|refused pairing|couldn't read|Finish pairing|No ring is paired|Pair the ring first|send the reset|save ring data|start its workout heart rate|stopped answering/; // the last two only show in a workout, as they are
  assert.deepEqual(all.filter(m => !own.test(m) && kind(m) === 'other'), []);
});
console.log('\n' + n + ' ring reason tests passed');
