"""Packt CC0-Fototexturen und erzeugt die übrigen Oberflächen. Aufruf: texturen.py <asset-ordner> <ziel> [teil]"""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from scipy.spatial import cKDTree
SRC, OUT = sys.argv[1], sys.argv[2]; PART = sys.argv[3] if len(sys.argv) > 3 else 'alle'
S = 1024; rng = np.random.default_rng(4)
lin = lambda a: (a / 255.) ** 2.2
def load(p, s=S): return np.asarray(Image.open(f'{SRC}/{p}').convert('RGB').resize((s, s), Image.LANCZOS), np.float32)
def fbm(s, f0, octv, pers=.5, seed=0):
    """kachelbares Rauschen über Fourier-Filter"""
    r = np.random.default_rng(seed); n = np.fft.fft2(r.standard_normal((s, s))); fx = np.fft.fftfreq(s) * s; k = np.hypot(*np.meshgrid(fx, fx)); a = np.zeros_like(k)
    for i in range(octv): c = f0 * 2 ** i; a += pers ** i * np.exp(-((k - c) / (c * .5)) ** 2) / np.sqrt(c)
    v = np.real(np.fft.ifft2(n * a)); return (v - v.mean()) / (v.std() + 1e-9)
def normal(h, k): # h in 0..1, k Steilheit
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; l = np.sqrt(dx * dx + dy * dy + 1); return -dx / l, -dy / l
def cells(n, s=S, seed=1, jitter=None):
    """kachelbare Steine: Abstand zu nächster und zweitnächster Zelle, Zellnummer"""
    r = np.random.default_rng(seed); p = r.random((n, 2)) * s; q = np.concatenate([p + [a * s, b * s] for a in (-1, 0, 1) for b in (-1, 0, 1)]); y, x = np.mgrid[0:s, 0:s]; d, i = cKDTree(q).query(np.stack([x.ravel(), y.ravel()], 1) + (0 if jitter is None else jitter), k=2); return d[:, 0].reshape(s, s), d[:, 1].reshape(s, s), (i[:, 0] % n).reshape(s, s)
norm01 = lambda a: np.clip((a - np.percentile(a, .5)) / (np.percentile(a, 99.5) - np.percentile(a, .5)), 0, 1)
def rel(l): # lineare Farbe relativ zum Mittelwert: rel = t*t*4
    m = l.reshape(-1, 3).mean(0); return np.clip(np.sqrt(l / m / 4), 0, 1) * 255
def flat(l, sig=150): # großflächige Helligkeitsflecken entfernen, damit Kacheln nicht auffallen
    lum = l.mean(2); b = nd.gaussian_filter(lum, sig, mode='wrap'); return l * (lum.mean() / (b + 1e-3))[..., None] ** .8
def photo(d, nor, disp=None, sig=150):
    l = flat(lin(load(d)), sig); n = load(nor) / 127.5 - 1; h = norm01(load(disp).mean(2)) if disp else norm01(nd.gaussian_filter(l.mean(2), 2, mode='wrap')); return rel(l), np.stack([n[..., 0], -n[..., 1], h], 2)
def proc(alb, h, k): nx, ny = normal(h, k); return rel(alb), np.stack([nx, ny, h], 2)
def asphalt():
    d1, d2, i = cells(26000, seed=2); e = np.clip((d2 - d1) / 3.4, 0, 1); r = np.random.default_rng(3); tone = r.random(26000)[i]; lift = r.random(26000)[i]
    h = np.clip(e ** .6 * (.45 + .55 * lift), 0, 1) * .8 + fbm(S, 5, 4, seed=5) * .03 + .1; stone = (lift > .62) * e
    c = .062 + .02 * fbm(S, 4, 5, seed=6) * .5 + stone * (.03 + .12 * tone ** 3) + .02 * e; cr = np.abs(fbm(S, 2, 4, .55, seed=9)); cr = np.exp(-(cr / .012) ** 2) * (fbm(S, 2, 2, seed=11) > .9); h = h - cr * .5; c = c * (1 - cr * .7)
    return proc(np.clip(np.stack([c * 1.01, c, c * .985], 2), .012, 1), np.clip(h, 0, 1), 2.2)
def gravel():
    warp = np.stack([fbm(S, 9, 3, seed=21).ravel(), fbm(S, 9, 3, seed=22).ravel()], 1) * 5; H = np.zeros((S, S)); C = np.zeros((S, S, 3)) + .1
    for n, rad, sd in ((9000, 1, 31), (3200, .8, 32), (900, .55, 33)):
        d1, d2, i = cells(n, seed=sd, jitter=warp); R = np.random.default_rng(sd); keep = (R.random(n) < rad)[i]; e = np.clip((d2 - d1) / (S / np.sqrt(n) * .75), 0, 1); h = np.sqrt(np.clip(1 - (1 - e) ** 2, 0, 1)) * np.sqrt(9000 / n) * .22 * keep * (.7 + .5 * R.random(n)[i]); t = R.random((n, 1)); base = np.array([.30, .255, .2]) * (.45 + t * .95) * (1 + (R.random((n, 3)) - .5) * .16); m = h > H; H = np.where(m, h, H); C = np.where(m[..., None], base[i] * (.35 + .65 * np.clip(e * 2.2, 0, 1))[..., None], C)
    H = norm01(H + .02 * fbm(S, 40, 3, seed=35)); return proc(C * (1 + .1 * fbm(S, 60, 3, seed=36))[..., None].clip(.6, 1.5), H, 5)
def paver():
    n = 8; y, x = np.mgrid[0:S, 0:S].astype(np.float32); wob = fbm(S, 12, 3, seed=41) * 1.3; row = np.floor(y / (S / n)); xs = x + wob + (row % 2) * S / n / 2; u = (xs % (S / n)) / (S / n); v = ((y + wob) % (S / n)) / (S / n); ed = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)) * S / n; h = np.clip((ed - 2) / 7, 0, 1); h = 1 - (1 - h) ** 2.5; cid = ((np.floor(xs / (S / n)) % n) * 13 + row * 7).astype(int); R = np.random.default_rng(42).random((400, 2)); tilt = (R[cid, 0] - .5) * .12
    c = np.array([.33, .315, .29])[None, None] * (.75 + .45 * R[cid, 1])[..., None] * (1 + .09 * fbm(S, 30, 4, seed=43) + .07 * fbm(S, 3, 4, seed=44))[..., None]; c = c * (.28 + .72 * h)[..., None]; H = np.clip(h * .85 + tilt * h + .025 * fbm(S, 50, 3, seed=45), 0, 1); return proc(c.clip(.01, 1), H, 5)
def sand():
    a, f = photo('forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg', 'forrest_ground_03_2k_jpg/forrest_ground_03_nor_2k.jpg'); y, x = np.mgrid[0:S, 0:S]; w = fbm(S, 2, 3, seed=51) * 20; rip = .5 + .5 * np.sin((y + w) / S * 2 * np.pi * 11 + fbm(S, 5, 2, seed=52) * .5); rip = rip ** 1.4; g = fbm(S, 130, 3, seed=53); h = np.clip(rip * .8 + .05 * g + .1, 0, 1); c = np.array([.62, .5, .33])[None, None] * (1 + .1 * g + .12 * (rip - .5))[..., None]; return proc(c.clip(.05, 1), h, 6)
def grass():
    a, f = photo('aerial_grass_rock_2k_jpg/aerial_grass_rock_diff_2k.jpg', 'aerial_grass_rock_2k_jpg/aerial_grass_rock_nor_2k.jpg', sig=60); im = Image.new('L', (S * 2, S * 2), 40); d = ImageDraw.Draw(im); r = np.random.default_rng(61) # Halme von oben
    for k in range(52000):
        x, y = r.random(2) * S * 2; an = r.random() * 6.28; l = 14 + r.random() * 34; v = int(50 + 190 * (k / 52000) ** 1.2 * (.6 + .4 * r.random()))
        for ox in (-2 * S, 0, 2 * S):
            for oy in (-2 * S, 0, 2 * S):
                if -60 < x + ox < 2 * S + 60 and -60 < y + oy < 2 * S + 60: bx, by = x + ox + np.cos(an) * l * .5, y + oy + np.sin(an) * l * .5; d.line([(x + ox, y + oy), (bx, by), (bx + np.cos(an + .5) * l * .5, by + np.sin(an + .5) * l * .5)], fill=v, width=3)
    b = np.asarray(im.resize((S, S), Image.LANCZOS), np.float32) / 255; b = b / b.mean(); h = norm01(b); ph = (a / 255) ** 2 * 4; dry = np.clip(fbm(S, 6, 4, seed=62) * .35 + .3, 0, 1)[..., None]; tint = np.array([1, 1, 1]) * (1 - dry * .35) + np.array([1.5, 1.12, .8]) * dry * .35; c = b[..., None] ** 1.15 * tint * (.55 + .45 * ph); nx, ny = normal(h, 2.4); return rel(c.clip(.01, 9)), np.stack([nx, ny, h], 2)
def rock():
    a, f = photo('rock_05_2k_jpg/rock_05_diff_2k.jpg', 'rock_05_2k_jpg/rock_05_nor_2k.jpg', 'rock_05_2k_jpg/rock_05_disp_2k.jpg'); b, q = photo('mossy_rock_2k_jpg/mossy_rock_diff_2k.jpg', 'mossy_rock_2k_jpg/mossy_rock_nor_2k.jpg', 'mossy_rock_2k_jpg/mossy_rock_disp_2k.jpg'); m = np.clip(fbm(S, 3, 4, seed=71) * .8 + .45, 0, 1)[..., None]; return a * (1 - m * .6) + b * m * .6, f * (1 - m * .6) + q * m * .6
if PART in ('alle', 'boden'):
    L = [grass(), rock(), sand(), photo('Snow004_2K-JPG/Snow004_2K_Color.jpg', 'Snow004_2K-JPG/Snow004_2K_Normal.jpg', 'Snow004_2K-JPG/Snow004_2K_Displacement.jpg'), photo('forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg', 'forrest_ground_03_2k_jpg/forrest_ground_03_nor_2k.jpg'), asphalt(), gravel(), paver()]
    A = np.concatenate([l[0] for l in L]).clip(0, 255).astype(np.uint8); F = np.concatenate([np.dstack([l[1][..., 0] * 127.5 + 127.5, l[1][..., 1] * 127.5 + 127.5, l[1][..., 2] * 255]) for l in L]).clip(0, 255).astype(np.uint8)
    Image.fromarray(A).save(f'{OUT}/boden_farbe.jpg', quality=80, subsampling=0); Image.fromarray(F).save(f'{OUT}/boden_form.jpg', quality=78, subsampling=0)
if PART in ('alle', 'rinde'):
    Image.fromarray(load('bark_brown_02_2k_jpg/bark_brown_02_diff_2k.jpg', 512).astype(np.uint8)).save(f'{OUT}/rinde.jpg', quality=85); Image.fromarray(load('bark_brown_02_2k_jpg/bark_brown_02_nor_2k.jpg', 512).astype(np.uint8)).save(f'{OUT}/rinde_n.jpg', quality=88); Image.fromarray(load('brown_planks_04_2k_jpg/brown_planks_04_diff_2k.jpg', 1024).astype(np.uint8)).save(f'{OUT}/holz.jpg', quality=84); Image.fromarray(load('brown_planks_04_2k_jpg/brown_planks_04_nor_2k.jpg', 1024).astype(np.uint8)).save(f'{OUT}/holz_n.jpg', quality=86)
if PART in ('alle', 'laub'):
    # 2 x 2 Felder: Fichtenzweig, Eichenlaub, Birkenlaub, Gras. Zweige wachsen von unten nach oben.
    Z = 2048; at = Image.new('RGBA', (2 * Z, 2 * Z), (0, 0, 0, 0)); r = np.random.default_rng(81)
    def leaf(d, x, y, a, l, w, col):
        p = []; n = 7
        for s in (1, -1):
            for i in range(n + 1): t = (i if s > 0 else n - i) / n; ww = w * np.sin(np.pi * t ** .8) * (1 + .16 * np.sin(t * 19)); p.append((x + np.cos(a) * l * t - np.sin(a) * ww * s, y + np.sin(a) * l * t + np.cos(a) * ww * s))
        d.polygon(p, fill=col); m = tuple(min(255, int(c * 1.3) + 8) for c in col[:3]) + (255,); d.line([(x, y), (x + np.cos(a) * l * .92, y + np.sin(a) * l * .92)], fill=m, width=2)
    def cell(f):
        im = Image.new('RGBA', (Z, Z), (0, 0, 0, 0)); f(ImageDraw.Draw(im)); return im
    def spruce(d):
        def twig(x, y, a, l, w, dep):
            ex, ey = x + np.cos(a) * l, y + np.sin(a) * l; d.line([(x, y), (ex, ey)], fill=(74, 52, 34, 255), width=max(3, int(w)))
            for i in range(int(l / 5.2)):
                t = (i + r.random()) / (l / 5.2); px, py = x + np.cos(a) * l * t, y + np.sin(a) * l * t; nl = (34 + 20 * r.random()) * (1 - .35 * t); sh = (.42 + .34 * r.random()) * (1 + .75 * t) * (.8 if dep else 1)
                for s in (-1, 1): b = a + s * (.75 + .4 * r.random()); c = (int(62 * sh), int(96 * sh), int(50 * sh), 255); d.line([(px, py), (px + np.cos(b) * nl, py + np.sin(b) * nl)], fill=c, width=5)
            if dep:
                m = 13 if dep > 1 else 6
                for i in range(m):
                    t = .05 + i * .9 / m
                    for s in (-1, 1): twig(x + np.cos(a) * l * t, y + np.sin(a) * l * t, a + s * (.8 + .3 * r.random()), l * (.44 if dep > 1 else .3) * ((1 - t) ** .75 + .07) * (.8 + .35 * r.random()), w * .5, dep - 1)
        twig(Z / 2, Z - 10, -np.pi / 2, Z * .92, 22, 2)
    def broad(cols, n, l, w):
        def f(d):
            tips = []
            def br(x, y, a, le, wi, k):
                ex, ey = x + np.cos(a) * le, y + np.sin(a) * le; d.line([(x, y), (ex, ey)], fill=(84, 66, 48, 255), width=max(3, int(wi)))
                for t in np.linspace(.3, 1, 6): tips.append((x + (ex - x) * t, y + (ey - y) * t, a))
                if k:
                    for s in (-1, 0, 1): br(ex, ey, a + s * .62 + (r.random() - .5) * .4, le * .62, wi * .6, k - 1)
            for a in (-.55, 0, .55): br(Z / 2, Z * .93, -np.pi / 2 + a, Z * .27, 20, 2)
            for k in range(n):
                x, y, a = tips[int(r.random() * len(tips))]; x += r.normal() * 74; y += r.normal() * 74; c = cols[int(r.random() * len(cols))]; sh = .5 + .62 * k / n + .15 * r.random(); L = l * (.7 + .6 * r.random())
                if 40 < x < Z - 40 and 40 < y < Z - 40: leaf(d, x, y, a + r.normal() * 1.1, L, L * w, tuple(int(min(255, q * sh)) for q in c) + (255,))
        return f
    def gras(d):
        for k in range(230):
            x = Z * (.06 + .88 * r.random()); h = Z * (.35 + .6 * r.random() ** 1.3); b = (r.random() - .5) * 420; w = 9 + 13 * r.random(); sh = .55 + .5 * k / 230; dry = r.random() < .22; c = (150, 138, 78) if dry else (98 + r.random() * 30, 122, 52); L, R = [], []
            for t in np.linspace(0, 1, 9): cx, cy, ww = x + b * t * t, Z - h * t, w * (1 - t ** 1.7); L.append((cx - ww, cy)); R.append((cx + ww, cy))
            d.polygon(L + R[::-1], fill=tuple(int(min(255, q * sh)) for q in c) + (255,))
            if dry and r.random() < .5:
                for t in range(12): d.ellipse([x + b * (.8 + t * .017) ** 2 - 12, Z - h * (.8 + t * .017) - 14, x + b * (.8 + t * .017) ** 2 + 12, Z - h * (.8 + t * .017) + 14], fill=(166, 146, 92, 255))
    for i, f in enumerate((spruce, broad([(82, 112, 44), (96, 126, 50), (70, 98, 40), (118, 134, 58)], 5200, 64, .29), broad([(122, 142, 58), (140, 152, 62), (106, 132, 52), (150, 150, 60)], 5200, 54, .36), gras)): at.paste(cell(f), ((i % 2) * Z, (i // 2) * Z))
    at = at.resize((2048, 2048), Image.LANCZOS); a = np.asarray(at, np.float32).copy(); al = a[..., 3:] / 255 # Farbe unter die transparenten Ränder ziehen
    ys = [];
    for cy in (0, 1024):
        rowp = []
        for cx in (0, 1024):
            c = a[cy:cy + 1024, cx:cx + 1024, :3]; q = al[cy:cy + 1024, cx:cx + 1024]; acc = c * q; wt = q.copy()
            for sg in (2, 6, 20, 80): f1 = nd.gaussian_filter(c * q, (sg, sg, 0)); f2 = nd.gaussian_filter(q, (sg, sg, 0)); acc = np.where(wt < .02, f1 / (f2 + 1e-5), acc); wt = np.where(wt < .02, (f2 > 1e-3) * 1., wt)
            m = (c * q).sum((0, 1)) / q.sum(); rowp.append(np.where(q > .02, c, np.where(wt > .5, acc, m)))
        ys.append(np.concatenate(rowp, 1))
    a[..., :3] = np.concatenate(ys, 0); Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(f'{OUT}/laub.webp', quality=88, exact=True, method=5)
if PART in ('alle', 'haus'):
    # Fassade 4 x 4 Felder: R,G,B Farbe (Putz hell, wird eingefärbt); Form: Normale x,y + Glasmaske
    K = 512; Z = 4 * K; img = Image.new('RGB', (Z, Z), (226, 226, 226)); hgt = Image.new('L', (Z, Z), 170); msk = Image.new('L', (Z, Z), 0); d, h, m = ImageDraw.Draw(img), ImageDraw.Draw(hgt), ImageDraw.Draw(msk); r = np.random.default_rng(91)
    for j in range(4):
        for i in range(4):
            x, y, w, hh = i * K + 146, j * K + 118, 220, 268; d.rectangle([x - 26, y - 26, x + w + 26, y + hh + 20], fill=(205, 200, 190)); h.rectangle([x - 26, y - 26, x + w + 26, y + hh + 20], fill=205); d.rectangle([x - 40, y + hh + 14, x + w + 40, y + hh + 34], fill=(178, 174, 166)); h.rectangle([x - 40, y + hh + 14, x + w + 40, y + hh + 34], fill=250); d.rectangle([x - 6, y - 6, x + w + 6, y + hh + 6], fill=(92, 88, 82)); h.rectangle([x - 6, y - 6, x + w + 6, y + hh + 6], fill=40); d.rectangle([x, y, x + w, y + hh], fill=(236, 234, 228)); h.rectangle([x, y, x + w, y + hh], fill=85)
            for a, b, c, e in ((x + 14, y + 14, x + w / 2 - 8, y + 78), (x + w / 2 + 8, y + 14, x + w - 14, y + 78), (x + 14, y + 94, x + w / 2 - 8, y + hh - 14), (x + w / 2 + 8, y + 94, x + w - 14, y + hh - 14)):
                d.rectangle([a, b, c, e], fill=(30, 36, 42)); h.rectangle([a, b, c, e], fill=50); m.rectangle([a, b, c, e], fill=255)
            if r.random() < .7:
                v = int(r.integers(120, 190)); q = r.random() * .5 + .2
                for a, b in ((x + 14, x + 14 + w * .42 * q), (x + w - 14 - w * .42 * q, x + w - 14)):
                    for s in range(int(a), int(b)): t = int(v * (.72 + .28 * np.sin(s * .45))); d.line([(s, y + 14), (s, y + hh - 14)], fill=(t, int(t * .96), int(t * .88)))
                d.rectangle([x + 14, y + 78, x + w - 14, y + 94], fill=(236, 234, 228)); d.rectangle([x + w / 2 - 8, y, x + w / 2 + 8, y + hh], fill=(236, 234, 228))
    A = np.asarray(img, np.float32) / 255; Hh = nd.gaussian_filter(np.asarray(hgt, np.float32) / 255, 1.6); Mk = np.asarray(msk, np.float32) / 255; wall = (Hh > .62) & (Hh < .72); n1 = fbm(Z, 90, 4, seed=92); n2 = fbm(Z, 3, 5, seed=93); Hh = Hh + wall * n1 * .018; st = np.zeros((Z, Z))
    for j in range(4):
        for i in range(4):
            for k in range(26): xx = i * K + 108 + int(r.random() * 300); y0 = j * K + 420; ln = int(30 + r.random() * 62); st[y0:y0 + ln, xx:xx + int(2 + r.random() * 7)] += np.linspace(.32, 0, min(ln, Z - y0))[:, None] * r.random()
    st = nd.gaussian_filter(st, 2); A = A * (1 + (n1 * .035 + n2 * .035) * wall)[..., None]; A = A * (1 - st)[..., None]; ao = np.clip(1 - (nd.gaussian_filter(Hh, 14) - Hh) * 1.3, .45, 1); A = A * ao[..., None]; nx, ny = normal(Hh, 5); Image.fromarray((A * 255).clip(0, 255).astype(np.uint8)).resize((Z // 2, Z // 2), Image.LANCZOS).save(f'{OUT}/fassade.jpg', quality=88, subsampling=0); Image.fromarray(np.dstack([nx * 127.5 + 127.5, ny * 127.5 + 127.5, Mk * 255]).clip(0, 255).astype(np.uint8)).resize((Z // 2, Z // 2), Image.LANCZOS).save(f'{OUT}/fassade_form.jpg', quality=88, subsampling=0)
    # Ziegel
    Z = 1024; n = 8; y, x = np.mgrid[0:Z, 0:Z].astype(np.float32); c = Z / n; row = np.floor(y / c); u = ((x + (row % 2) * c / 2) % c) / c; v = (y % c) / c; hh = (.35 + .4 * np.sin(np.pi * np.clip(u * 1.04, 0, 1)) ** .7) * (.55 + .45 * v); hh = hh * np.clip(u / .05, 0, 1) * np.clip((1 - u) / .03, 0, 1); cid = (np.floor((x + (row % 2) * c / 2) / c) % n * 31 + row * 7).astype(int); R = np.random.default_rng(95).random((999, 3)); mo = np.clip(fbm(Z, 5, 5, seed=96) - .6, 0, 1); col = np.ones((Z, Z, 3)) * (.62 + .3 * R[cid, 0])[..., None] * (1 + (R[cid] - .5) * .08) * (.5 + .5 * np.clip(v * 5, 0, 1))[..., None] * (1 + .06 * fbm(Z, 70, 3, seed=97))[..., None]; col = col * (1 - mo[..., None] * .5) + np.array([.3, .36, .2]) * mo[..., None] * .45; nx, ny = normal(hh, 9); Image.fromarray((col * 255).clip(0, 255).astype(np.uint8)).save(f'{OUT}/dach.jpg', quality=85); Image.fromarray(np.dstack([nx * 127.5 + 127.5, ny * 127.5 + 127.5, hh * 255]).clip(0, 255).astype(np.uint8)).save(f'{OUT}/dach_form.jpg', quality=88, subsampling=0)
