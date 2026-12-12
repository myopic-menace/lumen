// Renders each artboard in ../source to ../screens as a PNG (390 x 844 at 2x) plus all-screens.png.
// Usage: npm i playwright-core && node render.mjs   (uses the installed Chrome; set CHROME to override)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, process.argv[2] || '../source');
const out = path.resolve(here, process.argv[3] || '../screens');
const shim = fs.readFileSync(path.join(here, 'shim.js'), 'utf8');
const names = { Main: '1-today', Sleep: '2-sleep', Recovery: '3-recovery', Trends: '4-trends', Log: '5-log', Breathe: '6-breathe', Scan: '7-scan' };
const order = JSON.parse(fs.readFileSync(path.join(src, 'canvas.json'), 'utf8')).order;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-mock-'));
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const shots = [];
for (const file of order) {
  const html = fs.readFileSync(path.join(src, file), 'utf8')
    .replace('<script src="./support.js"></script>', () => '<script>' + shim + '</script>');
  fs.writeFileSync(path.join(tmp, file), html);
  await page.goto(pathToFileURL(path.join(tmp, file)).href, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const png = path.join(out, names[file.split('.')[0]] + '.png');
  await page.screenshot({ path: png });
  shots.push(png);
  console.log('wrote', path.relative(here, png));
}

const gap = 28, w = 390, h = 844;
await page.setViewportSize({ width: shots.length * (w + gap) + gap, height: h + gap * 2 });
await page.setContent('<body style="margin:0;background:#0A0F1B;display:flex;gap:' + gap + 'px;padding:' + gap + 'px">' +
  shots.map(p => '<img width="' + w + '" height="' + h + '" style="border-radius:34px" src="data:image/png;base64,' + fs.readFileSync(p).toString('base64') + '">').join('') + '</body>');
await page.screenshot({ path: path.join(out, 'all-screens.png') });
console.log('wrote all-screens.png');
await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
