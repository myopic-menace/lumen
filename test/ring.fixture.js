/* A made-up ring events file: one night and one day, shared by the tests. */
'use strict';
function hx(arr) { return arr.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
function le32(v) { return hx([v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]); }
// A made-up night: bed 10:30 PM Dec 10, up 6:30 AM Dec 11 (Denver), then a day of activity.
var bedUnix = Date.UTC(2026, 11, 11, 5, 30) / 1000;  // 10:30 PM MST
var S = 1000000, E = S + 8 * 36000;
var L = ['A ' + S + ' ' + bedUnix];
function ev(tag, ts, hex) { L.push('E ' + tag.toString(16) + ' ' + ts + ' ' + hex); }
// 960 epochs of 30 s: 20 awake (10 min to fall asleep), then repeating deep, light x3, rem, ... and some awake
var ph = [];
for (var i = 0; i < 20; i++) ph.push(3);
var cyc = [0, 0, 1, 1, 1, 1, 1, 1, 2, 2];  // 20% deep, 60% light, 20% rem
while (ph.length < 960) ph.push(cyc[ph.length % 10]);
var bytes = [];
for (i = 0; i < ph.length; i += 4) bytes.push((ph[i] << 6) | (ph[i + 1] << 4) | (ph[i + 2] << 2) | ph[i + 3]);
for (i = 0; i < bytes.length; i += 13) ev(0x5a, E + 100 + i, hx([1].concat(bytes.slice(i, i + 13))));
ev(0x76, E + 50, le32(S) + le32(E));
ev(0x76, E + 60, le32(S) + le32(E - 3000));  // a shorter re-send of the same night is ignored
ev(0x5d, S + 36000, hx([55, 40, 52, 45, 50, 50, 54, 41]));
ev(0x46, S + 40000, hx([0x48, 0x0d, 0x48, 0x0d]));  // 34.00 C twice
ev(0x6a, S + 50000, hx([110, 0, 0, 0, 120, 0, 3, 1, 0, 0]));  // breathing 15
ev(0x6a, S + 50000, hx([110, 0, 0, 0, 120, 0, 3, 1, 0, 0]));  // duplicate line is counted once
// daytime: 7:00 AM to 9:00 PM, one activity event every 13 min with 13 one-minute bins; MET 3.0 for 2 minutes of each
var dayStartDs = S + (8 * 3600 + 30 * 60) * 10;  // 7:00 AM
for (var k = 1; k <= 64; k++) ev(0x50, dayStartDs + k * 13 * 600, hx([1, 30, 30, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12]));
var text = L.join('\n') + '\n';

module.exports = { text: text, S: S };
