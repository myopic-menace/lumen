#!/usr/bin/env node
/* Draws the pictures behind the Today screen from the Duskfall 2.0 standard (0.95).
   node tools/duskfall-art/render.cjs <Duskfall-Standard-2.0.html> [out dir, default assets/web/img]
   Needs Playwright with Chromium. The shader is read from the standard itself, so the art is the standard's own.

   fan.webp         412 units wide, 2.62 px a unit: phones
   fan-wide.webp    692 units wide, 1.5 px a unit: anything wider than 535 px
   fan-frost.webp   the art as the standard's frosted glass shows it (20 px blur, saturation 1.35), fading out by 520
   fan-digits.webp  the art as the glass number shows it (7 px blur, brightness 1.4, saturation 1.25)

   All four start at the standard's crop (70 units down) and are 612 units tall, enough for its smallest scale. The
   dimming behind the title is left out of the first two: app.css adds it, so it can follow the phone's status bar. */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [, , standard, out = path.join(__dirname, '../../assets/web/img')] = process.argv;
if (!standard) { console.error('Give the path of the Duskfall standard.'); process.exit(1); }
const html = fs.readFileSync(standard, 'utf8');
const frag = html.match(/var FRAG=`([^`]+)`/)[1];
const DIM = 'mix(.6,1.,smoothstep(84.,180.,p.y-Y))';
if (!frag.includes(DIM)) throw new Error('The shader changed: check the dimming term.');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const shots = await page.evaluate(([frag, DIM]) => {
    const H = 612;
    // units wide, px per unit, units of room above the crop (for the blurs), dimmed behind the title or not
    function draw(units, k, room, dim) {
      const c = document.createElement('canvas'); c.width = Math.round(units * k); c.height = Math.round((H + room * 2) * k);
      const g = c.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true }), p = g.createProgram();
      const src = frag.replace(DIM, dim ? 'mix(.6,1.,smoothstep(84.,180.,p.y-70.))' : '1.');
      [[g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(v,0.,1.);}'], [g.FRAGMENT_SHADER, src]].forEach(s => { const x = g.createShader(s[0]); g.shaderSource(x, s[1]); g.compileShader(x); g.attachShader(p, x); });
      g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p));
      g.useProgram(p); const u = n => g.getUniformLocation(p, n);
      g.uniform2f(u('R'), c.width, c.height); g.uniform1f(u('K'), k); g.uniform1f(u('Y'), 70 - room); g.uniform1f(u('u'), 1);
      g.viewport(0, 0, c.width, c.height); g.drawArrays(g.TRIANGLES, 0, 3); return c;
    }
    function filtered(filter, fade) {
      const room = 60, src = draw(692 + room * 2, 1, room, true), c = document.createElement('canvas'); c.width = 692; c.height = H;
      const x = c.getContext('2d'); x.filter = filter; x.drawImage(src, -room, -room);
      // Solid while the art is, then gone where the art is gone. It holds a little longer, so the sharp art never shows through a card.
      if (fade) { x.filter = 'none'; x.globalCompositeOperation = 'destination-in'; const m = x.createLinearGradient(0, 0, 0, H); m.addColorStop(430 / H, '#000'); m.addColorStop(520 / H, 'transparent'); x.fillStyle = m; x.fillRect(0, 0, 692, H); }
      return c;
    }
    const url = (c, q) => c.toDataURL('image/webp', q);
    return {
      'fan.webp': url(draw(412, 1080 / 412, 0, false), .86), 'fan-wide.webp': url(draw(692, 1.5, 0, false), .86),
      'fan-frost.webp': url(filtered('blur(20px) saturate(1.35)', true), .9), 'fan-digits.webp': url(filtered('blur(7px) brightness(1.4) saturate(1.25)', false), .85),
    };
  }, [frag, DIM]);
  fs.mkdirSync(out, { recursive: true });
  for (const [name, data] of Object.entries(shots)) { const b = Buffer.from(data.split(',')[1], 'base64'); fs.writeFileSync(path.join(out, name), b); console.log(name, b.length, 'bytes'); }
  await browser.close();
})();
