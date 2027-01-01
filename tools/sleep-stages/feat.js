// Each lab night's beats (JSON) to the rows of numbers the app itself works out, so teaching and the phone use the same code.
const fs = require('fs'), S = require('../../assets/web/js/stages.js');
process.argv.slice(2).forEach(p => { const o = JSON.parse(fs.readFileSync(p)), x = S.features(o.beats, o.n), a = new Float32Array(x.length * 11); x.forEach((r, i) => a.set(r, i * 11)); fs.writeFileSync(p.replace('.json', '.f32'), Buffer.from(a.buffer)); });
