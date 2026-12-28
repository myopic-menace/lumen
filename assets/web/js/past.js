/* Lumen used to keep habits and to-dos. 0.146 took them out: Lumen is about longevity, and a to-do list belongs in an app
   made for one. Nothing was deleted. store.js moves them into S.past = { habit, todo, list }, every backup keeps them,
   and this file writes the ones still open as plain text, so they can be copied somewhere else.
   Plain JS, no DOM, so Node tests can run it. */
(function (root) {
  'use strict';
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function kept(S, k) { var l = S.past && S.past[k]; return (Array.isArray(l) ? l : []).filter(function (x) { return x && !x.del && x.name; }); }
  function todos(S) { return kept(S, 'todo').filter(function (t) { return !t.done; }).sort(function (a, b) { return (a.due || '9').localeCompare(b.due || '9') || String(a.name).localeCompare(String(b.name)); }); }
  function habits(S) { return kept(S, 'habit').filter(function (h) { return !h.archived; }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); }); }
  function date(d) { return MONTHS[+d.slice(5, 7) - 1] + ' ' + +d.slice(8, 10) + ', ' + d.slice(0, 4); }
  function clock(m) { var h = Math.floor(m / 60), n = m % 60; return (h % 12 || 12) + ':' + (n < 10 ? '0' : '') + n + (h < 12 ? ' AM' : ' PM'); }
  function onDays(mask) {
    mask = (mask || 127) & 127;
    return mask === 127 ? 'every day' : mask === 31 ? 'weekdays' : mask === 96 ? 'weekends' : 'every ' + DAYS.filter(function (x, i) { return mask >> i & 1; }).join(', ');
  }
  function every(n, one) { return n > 1 ? 'every ' + n + ' ' + one + 's' : 'every ' + one; }
  function repeats(t) {
    var n = t.every || 1;
    switch (t.repeat) {
      case 'days': return every(n, 'day');
      case 'weeks': return every(n, 'week');
      case 'months': return every(n, 'month');
      case 'years': return every(n, 'year');
      case 'weekdays': return onDays(t.days);
      case 'monthDays': return 'every month' + (Array.isArray(t.monthDays) && t.monthDays.length ? ' on the ' + t.monthDays.map(function (d) { return d > 0 ? d : 'last day'; }).join(', ') : '');
      case 'quarter': return 'every quarter';
      case 'year': return 'every year';
      default: return '';
    }
  }
  function todoLine(t) {
    var bits = [t.due ? 'due ' + date(t.due) : '', t.time >= 0 ? clock(t.time) : '', repeats(t)].filter(Boolean);
    var out = ['- ' + t.name + (bits.length ? ' (' + bits.join(', ') + ')' : '')];
    if (t.notes) String(t.notes).split('\n').forEach(function (l) { if (l.trim()) out.push('  ' + l.trim()); });
    (Array.isArray(t.subtasks) ? t.subtasks : []).forEach(function (s) { if (s && s.text) out.push('  - ' + s.text + (s.done ? ' (done)' : '')); });
    return out.join('\n');
  }
  function habitLine(h) {
    var when = h.sched === 'perWeek' ? (h.perWeek || 3) + ' days a week' : h.sched === 'weekTotal' ? 'every week' : onDays(h.sched === 'days' ? h.days : 127);
    var goal = h.kind && h.kind !== 'check' && h.goal ? h.goal + ' ' + (h.unit || (h.kind === 'timer' ? 'min' : '')) : '', at = (Array.isArray(h.remind) ? h.remind : []).map(clock).join(' and ');
    return '- ' + h.name + ' (' + [h.avoid ? 'to avoid' : '', goal.trim(), when, at].filter(Boolean).join(', ') + ')';
  }
  // All of it as text: to-dos under the list they were on, soonest first, then habits. '' when there is nothing.
  function text(S) {
    var T = todos(S), H = habits(S), names = {}, by = {}, out = [];
    kept(S, 'list').forEach(function (l) { names[l.id] = l.name; });
    T.forEach(function (t) { var n = names[t.list] || 'To-dos'; (by[n] = by[n] || []).push(todoLine(t)); });
    Object.keys(by).sort(function (a, b) { return (b === 'To-dos') - (a === 'To-dos') || a.localeCompare(b); }).forEach(function (n) { out.push(n + '\n' + by[n].join('\n')); });
    if (H.length) out.push('Habits\n' + H.map(habitLine).join('\n'));
    return out.join('\n\n');
  }
  // How many are left to copy: { todos, habits, say: '76 to-dos and 5 habits' }, or null.
  function left(S) {
    var t = todos(S).length, h = habits(S).length; if (!t && !h) return null;
    return { todos: t, habits: h, say: [t ? t + (t === 1 ? ' to-do' : ' to-dos') : '', h ? h + (h === 1 ? ' habit' : ' habits') : ''].filter(Boolean).join(' and ') };
  }
  // An old habit entry's amount, with the unit that habit had: '12 pages'.
  function amount(S, e) { var h = kept(S, 'habit').filter(function (x) { return x.id === e.item; })[0]; return (e.value + ' ' + (h ? h.unit || (h.kind === 'timer' ? 'min' : '') : '')).trim(); }
  var api = { text: text, left: left, amount: amount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenPast = api;
})(this);
