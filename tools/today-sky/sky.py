"""Draws Lumen's Today sky: one row of hills, four kinds of light. python3 sky.py <out dir>   (needs numpy and Pillow)
sky-sunrise, sky-morning, sky-midday, sky-far .webp: 412 x 520 units at 2x, already mixed with the Dusk fade at 55%."""
import sys, numpy as np
from PIL import Image
W, H = 824, 1040
X, Y = np.meshgrid(np.arange(W) / 2, np.arange(H) / 2)
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
MINT, PERI, LIL = rgb('#8FE9DC'), rgb('#96A5F5'), rgb('#C79BE6')
def ramp(y, stops):  # vertical gradient
    return np.stack([np.interp(y, [s[0] for s in stops], [rgb(s[1])[k] for s in stops]) for k in range(3)], -1)
DUSK = ramp(Y, [(0, '#04091A'), (503, '#141F38'), (915, '#000103')])
BASE = ramp(Y, [(0, '#04091A'), (520, '#101B33')])
screen = lambda b, a: 1 - (1 - b) * (1 - np.clip(a, 0, 1))
def wave(n, seed, scale):  # smooth 1D noise
    v = np.random.default_rng(seed).random(int(n / scale) + 3); x = np.arange(n) / scale; i = x.astype(int); f = x - i; f = f * f * (3 - 2 * f)
    return v[i] * (1 - f) + v[i + 1] * f
def blur(a, r):
    k = int(r * 3) + 1; g = np.exp(-(np.arange(-k, k + 1) ** 2) / (2 * r * r)); g /= g.sum()
    a = np.pad(a, ((k, k), (k, k), (0, 0)), 'edge')
    for ax in (0, 1): a = np.apply_along_axis(lambda v: np.convolve(v, g, 'valid'), ax, a)
    return a
def glow(cx, cy, rx, ry, c, a): return (a * np.exp(-(((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2)))[..., None] * c
def curtain(path, height, seed, edge, rays):
    n = .5 * wave(W, seed, 46) + .3 * wave(W, seed + 1, 17) + .2 * wave(W, seed + 2, 7); ray = (1 - rays) + rays * 1.5 * n; hh = height * (.6 + .8 * wave(W, seed + 3, 90))
    d = path[None, :] - Y; I = (np.exp(-np.maximum(d, 0) / hh) * (d > 0) + np.exp(np.minimum(d, 0) / edge) * (d <= 0)) * ray
    t = np.clip(d / (hh * 2.1), 0, 1)[..., None]
    return I[..., None] * np.where(t < .5, MINT * (1 - 2 * t) + PERI * 2 * t, PERI * (2 - 2 * t) + LIL * (2 * t - 1))

# The hills are the same in every picture, so they never move while the light blends.
xs = np.arange(W) / 2
HILL = 286 + 16 * np.sin(xs / 63 + 1.2) + 9 * np.sin(xs / 24 + .3) + 5 * np.sin(xs / 11) + 4 * wave(W, 5, 13)
M = np.clip(Y - HILL + .5, 0, 1)[..., None]

def day(sky, lights, hill, rim):
    im = ramp(Y, sky)
    for cx, cy, rx, ry, c, a in lights: im = screen(im, glow(cx, cy, rx, ry, rgb(c), a))
    c, cx, w, a = rim  # a little light caught along the ridge
    h = rgb(hill) + (np.exp(-np.maximum(Y - HILL, 0) / 5) * a * np.exp(-((X - cx) / w) ** 2))[..., None] * rgb(c)
    return im * (1 - M) + h * M

def far_off():
    rng = np.random.default_rng(7)
    im = screen(BASE, blur(curtain(292 + 10 * np.sin(xs / 60), 62, 31, 26, .6), 4) * 1.05)
    im = im * (1 - M) + rgb('#060C1D') * M; st = np.zeros((H, W))
    for _ in range(70):  # small still stars above the hills
        a, b, s, k = rng.random() * W, rng.random() * 430, .5 + rng.random() ** 3 * 1.6, .25 + .6 * rng.random()
        st += np.exp(-((Y * 2 - b) ** 2 + (X * 2 - a) ** 2) / (s * s)) * k
    return screen(im, st[..., None] * np.array([.85, .92, 1]) * (1 - M))

out = sys.argv[1] if len(sys.argv) > 1 else '.'
a = .55 * np.clip((520 - Y) / 220, 0, 1)[..., None]  # 55%, solid to 300 units, gone by 520
grain = (np.random.default_rng(1).random((H, W, 1)) - .5) / 170
SKIES = {
    'sky-sunrise': day([(0, '#0B1130'), (150, '#1D2250'), (240, '#453768'), (300, '#6B4A74'), (520, '#141B38')],
        [(74, 300, 165, 64, '#FF9C7A', .72), (74, 302, 62, 26, '#FFD9A8', .6), (120, 290, 320, 110, '#E09AC8', .24)],
        '#0B1026', ('#E8A0A8', 70, 130, .42)),
    'sky-morning': day([(0, '#0F1F47'), (150, '#22407A'), (260, '#47699F'), (310, '#5E82B0'), (520, '#17284A')],
        [(170, 262, 230, 120, '#8FC6FF', .5), (170, 284, 120, 44, '#FFE2B8', .34)],
        '#0B152E', ('#A8C8F0', 170, 170, .3)),
    'sky-midday': day([(0, '#143266'), (150, '#26508F'), (260, '#3F6FA8'), (310, '#5480B4'), (520, '#182C52')],
        [(300, 30, 280, 180, '#6FB0F2', .36), (200, 300, 330, 60, '#A8DCFF', .3)],
        '#0D1A38', ('#9CC4EE', 240, 240, .22)),
    'sky-far': far_off(),
}
for name, art in SKIES.items():
    Image.fromarray((np.clip(DUSK * (1 - a) + art * a + grain, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{out}/{name}.webp', quality=95, method=6)
