/* Lumen: why a ring sync did not finish, in plain words, with the one thing to do about it (0.122).
   The phone's own message says what happened in the Bluetooth code; this turns it, and what the phone reports about
   itself (Bluetooth on, permission given, the ring's last known charge), into a title, a line on what to do and a button.
   Pure: no page and no phone. Every screen that shows a failed sync reads the same answer. */
(function (root) {
  'use strict';
  var DAY = 86400000, PER_DAY = 15; // a ring lasts roughly a week on a charge, so about 15% a day
  // What is probably left in the ring now, or null when its charge was never read.
  function charge(x) {
    if (typeof x.battery !== 'number' || !(x.battery >= 0)) return null;
    var days = x.lastSync > 0 && x.now > x.lastSync ? (x.now - x.lastSync) / DAY : 0;
    return Math.max(0, x.battery - days * PER_DAY);
  }
  /* msg: what the sync reported. x: { bt, perm (false when the phone says no, undefined when unknown), battery, lastSync, now }.
     Returns { kind, title, text, act, button, short, blocked }: act is the app's action for the button, short its label on
     a toast, and blocked is true when no sync can work until the person changes something on the phone. */
  function why(msg, x) {
    x = x || {};
    var m = String(msg || ''), sync = function (kind, title, text) { return { kind: kind, title: title, text: text, act: 'ringsync', button: 'Sync now', short: 'Try again', blocked: false }; };
    var tail = / The ring was not reset\./.test(m) ? ' The ring was not reset.' : '', o;
    if (/^Could not finish sync: /.test(m)) o = sync('save', 'Couldn\'t save the readings', m.replace(/^Could not finish sync: /, ''));
    else if (/no Bluetooth/.test(m)) o = sync('none', 'This phone has no Bluetooth', 'Lumen needs it to read your ring.');
    else if (x.perm === false || /Allow Nearby devices/.test(m)) o = { kind: 'perm', title: 'Lumen isn\'t allowed to use Bluetooth', text: 'Allow Nearby devices so your ring can sync.', act: 'ringallow', button: 'Allow Nearby devices', short: 'Allow', blocked: true };
    else if (x.bt === false || /Bluetooth is off/.test(m)) o = { kind: 'bt', title: 'Bluetooth is off', text: 'Your ring can\'t sync until it\'s on.', act: 'ringbton', button: 'Turn on Bluetooth', short: 'Turn on', blocked: true };
    else if (/paused Bluetooth scanning/.test(m)) o = sync('wait', 'Android paused the search', 'Too many tries in a row. Wait a minute, then sync again.');
    else if (/scan for the ring|start a connection/.test(m)) o = sync('radio', 'Bluetooth isn\'t responding', 'Turn Bluetooth off and on again, then sync.');
    else if (/start pairing|pairing wasn't completed/.test(m)) o = sync('pair', 'Your phone needs to pair again', 'Sync again, and tap Pair when your phone asks.');
    else if (/is in factory reset/.test(m)) o = sync('key', 'Your ring was reset', 'Forget it under More options in Ring settings, then pair it again.');
    else if (/belongs to another app/.test(m)) o = sync('key', 'Your ring is set up with another app', 'Factory reset it, then pair it with Lumen again.');
    else if (/did not accept Lumen's key/.test(m)) o = sync('key', 'Your ring didn\'t accept Lumen\'s key', 'Sync again. If it keeps happening, the ring may have been set up with another app.');
    else if (/ring is (already )?busy/.test(m)) o = sync('busy', 'Your ring is busy', 'Lumen is already reading it. Try again in a moment.');
    else if (/more data but sent none|read limit/.test(m)) o = sync('more', 'There\'s more to read', 'Sync again to get the rest.');
    else if (/disconnected|link dropped|did not finish its reply|send to the ring|accept a request|reply channel|ring replies/.test(m)) o = sync('drop', 'Your ring lost its connection', 'Keep it close to your phone, then sync again. It picks up where it stopped.');
    else if (/wasn't found|No ring found|not connect to the ring|did not answer/.test(m)) {
      var c = charge(x);
      o = c !== null && c <= 5 ? sync('flat', 'Your ring may be out of battery', 'Put it on its charger near your phone, then sync again.')
        : sync('reach', 'Couldn\'t reach your ring', 'Bring it close to your phone or put it on its charger, then sync again.');
    } else o = sync('other', 'The last sync didn\'t finish', m || 'Sync again.');
    if (tail && o.text.indexOf(tail.trim()) < 0) o.text += tail;
    return o;
  }
  var api = { why: why };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LumenRingWhy = api;
})(typeof window !== 'undefined' ? window : globalThis);
