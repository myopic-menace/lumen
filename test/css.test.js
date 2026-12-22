// app.css in one piece: no merge leftovers, and no comment left open, which would silently hide every rule after it.
const fs = require('fs'), path = require('path'), assert = require('assert');
const css = fs.readFileSync(path.join(__dirname, '../assets/web/app.css'), 'utf8');
assert.ok(!/^(<{7}|={7}|>{7})( |$)/m.test(css), 'merge markers left in app.css');
const rules = css.replace(/\/\*[\s\S]*?\*\//g, ''), nested = (css.match(/\/\*[\s\S]*?\*\//g) || []).filter(c => c.indexOf('/*', 2) > 0);
assert.ok(!/\/\*|\*\//.test(rules) && !nested.length, 'a comment in app.css is not closed or not opened');
assert.strictEqual(rules.split('{').length, rules.split('}').length, 'braces in app.css do not match');
console.log('css: 3 checks passed');
