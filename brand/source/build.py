"""Builds the Carapace logo kit: mark, wordmark, lockups, avatar, favicons, share image.
Needs: shapely, fonttools, brotli, uharfbuzz, cairosvg, and the Manrope 500/800 woff2 files."""
import math, os, sys, io
from shapely.geometry import Polygon, LineString
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb
import cairosvg

FONT_DIR = sys.argv[1]; OUT = sys.argv[2]
INK, CORAL, WHITE, INK2, SOFT = '#0d1b2a', '#ff7a59', '#ffffff', '#1b2b3c', '#c9d3de'

# ---------- mark geometry (32 x 32 grid) ----------
KP = [(16, 2.2), (28, 9), (28, 21.8), (16, 30), (4, 21.8), (4, 9)]   # outline: a shell that comes to a point
CX, CY = 16.0, 15.8                                                # centre of the middle plate
MID = (16.0, 16.1)                                                 # centre of the whole mark

def hexagon(r):
    return Polygon([(CX + r * math.cos(math.radians(-90 + 60 * i)), CY + r * math.sin(math.radians(-90 + 60 * i))) for i in range(6)])
def ray(angle, width, length=40):
    return LineString([(CX, CY), (CX + length * math.cos(math.radians(angle)), CY + length * math.sin(math.radians(angle)))]).buffer(width / 2, cap_style=2)
def pieces(shape):
    return [g for g in (shape.geoms if hasattr(shape, 'geoms') else [shape]) if g.area > 0.3]
def clean(coords):
    pts = [tuple(p) for p in coords[:-1]]; out = []
    for i, p in enumerate(pts):
        a, b = pts[i - 1], pts[(i + 1) % len(pts)]
        if math.dist(p, a) < 1e-6: continue
        cross = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])
        if abs(cross) > 1e-6: out.append(p)
    return out
def n(v): return ('%.2f' % v).rstrip('0').rstrip('.')
def rounded(pts, r):
    """Path for a convex polygon with every corner eased by radius r, as lines and true arcs."""
    d = ''; k = len(pts)
    for i in range(k):
        a, p, b = pts[i - 1], pts[i], pts[(i + 1) % k]
        u1 = ((p[0] - a[0]) / math.dist(p, a), (p[1] - a[1]) / math.dist(p, a))
        u2 = ((b[0] - p[0]) / math.dist(b, p), (b[1] - p[1]) / math.dist(b, p))
        turn = math.acos(max(-1, min(1, u1[0] * u2[0] + u1[1] * u2[1])))
        t = r * math.tan(turn / 2)
        s = (p[0] - u1[0] * t, p[1] - u1[1] * t); e = (p[0] + u2[0] * t, p[1] + u2[1] * t)
        sweep = 1 if (u1[0] * u2[1] - u1[1] * u2[0]) > 0 else 0
        d += ('M' if i == 0 else 'L') + n(s[0]) + ' ' + n(s[1]) + 'A' + n(r) + ' ' + n(r) + ' 0 0 ' + str(sweep) + ' ' + n(e[0]) + ' ' + n(e[1])
    return d + 'z'

def mark_shapes(kind):
    """kind 'full': six plates and a centre cut by three hairlines. kind 'small': six plates and a plain centre, wider gaps."""
    r, gap = (5.0, 2.4) if kind == 'full' else (4.6, 2.9)
    centre = hexagon(r)
    ring = Polygon(KP).difference(hexagon(r + gap / math.cos(math.radians(30))))
    for x, y in KP: ring = ring.difference(ray(math.degrees(math.atan2(y - CY, x - CX)), gap))
    out = [(clean(list(g.exterior.coords)), 0.9) for g in pieces(ring)]
    if kind == 'full':
        cube = centre
        for a in (-30, 90, 210): cube = cube.difference(ray(a, 0.5))
        out += [(clean(list(g.exterior.coords)), 0.3) for g in pieces(cube)]
    else:
        out.append((clean(list(centre.exterior.coords)), 0.9))
    return out
def mark_path(kind, scale=1.0, cx=MID[0], cy=MID[1]):
    """One path for the whole mark, scaled about its centre and moved so that centre sits at (cx, cy)."""
    d = ''
    for pts, r in mark_shapes(kind):
        d += rounded([((x - MID[0]) * scale + cx, (y - MID[1]) * scale + cy) for x, y in pts], r * scale)
    return d
MARK_W, MARK_H = 24.0, 27.8    # size of the drawn mark on the 32 grid

# ---------- wordmark ----------
class Face:
    def __init__(self, weight):
        tt = TTFont(os.path.join(FONT_DIR, 'manrope-latin-%d-normal.woff2' % weight)); tt.flavor = None
        buf = io.BytesIO(); tt.save(buf); self.tt = tt; self.gs = tt.getGlyphSet(); self.order = tt.getGlyphOrder()
        self.upm = tt['head'].unitsPerEm; self.cap = tt['OS/2'].sCapHeight / self.upm
        self.hb = hb.Font(hb.Face(buf.getvalue()))
    def text(self, s, size, x, baseline, tracking=0.0):
        """Outlined text. Returns (path d, right edge x). Kerning comes from the font; tracking is in em."""
        b = hb.Buffer(); b.add_str(s); b.guess_segment_properties(); hb.shape(self.hb, b, {'kern': True, 'liga': False})
        k = size / self.upm; pen = SVGPathPen(self.gs, ntos=n); cur = x
        for info, pos in zip(b.glyph_infos, b.glyph_positions):
            self.gs[self.order[info.codepoint]].draw(TransformPen(pen, (k, 0, 0, -k, cur + pos.x_offset * k, baseline - pos.y_offset * k)))
            cur += pos.x_advance * k + tracking * size
        return pen.getCommands(), cur - tracking * size
F800 = Face(800); F500 = Face(500)
TRACK = -0.035

# ---------- file helpers ----------
def write(rel, body, vb, w=None, h=None):
    path = os.path.join(OUT, rel); os.makedirs(os.path.dirname(path), exist_ok=True)
    x0, y0, vw, vh = vb
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s %s %s %s" width="%s" height="%s">%s</svg>\n' % (n(x0), n(y0), n(vw), n(vh), n(w or vw), n(h or vh), body)
    open(path, 'w').write(svg); return svg
def png(svg, rel, w, h):
    cairosvg.svg2png(bytestring=svg.encode(), write_to=os.path.join(OUT, rel), output_width=w, output_height=h)
def P(d, fill): return '<path fill="%s" d="%s"/>' % (fill, d)

# 1. mark alone
for kind, stem in (('full', 'mark'), ('small', 'mark-small')):
    d = mark_path(kind)
    for name, fill in (('ink', INK), ('coral', CORAL), ('white', WHITE), ('currentcolor', 'currentColor')):
        write('mark/%s-%s.svg' % (stem, name), P(d, fill), (0, 0, 32, 32))

# 2. wordmark
size = 100.0; base = F800.cap * size
d, right = F800.text('Carapace', size, 0, base, TRACK)
wm_vb = (0, -2, math.ceil(right), math.ceil(base + 0.23 * size) + 2)
for name, fill in (('ink', INK), ('white', WHITE)):
    write('wordmark/wordmark-%s.svg' % name, P(d, fill), wm_vb)

# 3. lockups
def horizontal(kind, mark_fill, text_fill, rel):
    M, size, gap = 58.0, 52.0, 14.0; s = M / 32
    mw, mh = MARK_W * s, MARK_H * s
    cap = F800.cap * size; base = mh / 2 + cap / 2
    md = mark_path(kind, s, mw / 2, mh / 2)
    td, right = F800.text('Carapace', size, mw + gap, base, TRACK)
    write(rel, P(md, mark_fill) + P(td, text_fill), (0, 0, math.ceil(right), math.ceil(max(mh, base + 0.23 * size))))
def stacked(kind, mark_fill, text_fill, rel):
    M, size, gap = 96.0, 40.0, 18.0; s = M / 32
    mw, mh = MARK_W * s, MARK_H * s
    _, tw = F800.text('Carapace', size, 0, 0, TRACK)
    W = math.ceil(max(mw, tw)); base = mh + gap + F800.cap * size
    md = mark_path(kind, s, W / 2, mh / 2)
    td, _ = F800.text('Carapace', size, (W - tw) / 2, base, TRACK)
    write(rel, P(md, mark_fill) + P(td, text_fill), (0, 0, W, math.ceil(base + 0.23 * size)))
for name, mf, tf in (('ink', INK, INK), ('white', WHITE, WHITE), ('coral-white', CORAL, WHITE)):
    horizontal('full', mf, tf, 'lockup/horizontal-%s.svg' % name)
    horizontal('small', mf, tf, 'lockup/horizontal-small-%s.svg' % name)
    stacked('full', mf, tf, 'lockup/stacked-%s.svg' % name)

# 4. avatar (square, safe in a round crop)
def avatar(bg, fg, rel):
    body = '<rect width="512" height="512" fill="%s"/>' % bg + P(mark_path('full', 11.4, 256, 256), fg)
    svg = write(rel + '.svg', body, (0, 0, 512, 512)); png(svg, rel + '-512.png', 512, 512); return body
a1 = avatar(INK, CORAL, 'avatar/avatar-ink'); avatar(CORAL, INK, 'avatar/avatar-coral')

# 5. favicons
fav = '<rect width="32" height="32" rx="8" fill="%s"/>' % INK + P(mark_path('small', 0.8, 16, 16), CORAL)
svg = write('favicon/favicon.svg', fav, (0, 0, 32, 32)); png(svg, 'favicon/favicon-32.png', 32, 32)
touch = '<rect width="180" height="180" fill="%s"/>' % INK + P(mark_path('full', 4.3, 90, 90), CORAL)
svg = write('favicon/apple-touch-icon.svg', touch, (0, 0, 180, 180)); png(svg, 'favicon/apple-touch-icon-180.png', 180, 180)
big = '<rect width="512" height="512" rx="128" fill="%s"/>' % INK + P(mark_path('full', 12.8, 256, 256), CORAL)
svg = write('favicon/icon-512.svg', big, (0, 0, 512, 512)); png(svg, 'favicon/icon-512.png', 512, 512)

# 6. share image 1200 x 630
s = 56 / 32; body = '<rect width="1200" height="630" fill="%s"/>' % INK
body += P(mark_path('small', s, 80 + MARK_W * s / 2, 108), CORAL)
td, _ = F800.text('Carapace', 44, 80 + MARK_W * s + 14, 108 + F800.cap * 44 / 2, TRACK); body += P(td, WHITE)
for i, line in enumerate(('Talk to an LLM,', 'get a website')):
    td, _ = F800.text(line, 68, 80, 300 + i * 80, -0.035); body += P(td, WHITE)
for i, line in enumerate(('The AI-native CMS.', 'No server. No database. No admin.')):
    td, _ = F500.text(line, 28, 80, 470 + i * 40, -0.01); body += P(td, SOFT)
body += P(mark_path('full', 400 / 32, 950, 315), CORAL)
svg = write('share/share-image.svg', body, (0, 0, 1200, 630)); png(svg, 'share/share-image-1200x630.png', 1200, 630)

# overview sheet (for checking)
def read(rel): return open(os.path.join(OUT, rel)).read().split('>', 1)[1].rsplit('</svg>', 1)[0]
def vb(rel): return open(os.path.join(OUT, rel)).read().split('viewBox="')[1].split('"')[0]
def place(rel, x, y, h): 
    a = [float(v) for v in vb(rel).split()]; w = h * a[2] / a[3]
    return '<svg x="%g" y="%g" width="%g" height="%g" viewBox="%s">%s</svg>' % (x, y, w, h, vb(rel), read(rel))
o = '<rect width="1600" height="1180" fill="#f6f8fa"/>'
o += '<rect x="40" y="40" width="480" height="300" fill="#fff"/><rect x="560" y="40" width="480" height="300" fill="%s"/><rect x="1080" y="40" width="480" height="300" fill="%s"/>' % (INK, CORAL)
o += place('mark/mark-ink.svg', 190, 100, 180) + place('mark/mark-coral.svg', 610, 100, 180) + place('mark/mark-white.svg', 830, 100, 180) + place('mark/mark-ink.svg', 1230, 100, 180)
o += '<rect x="40" y="380" width="760" height="200" fill="#fff"/><rect x="840" y="380" width="720" height="200" fill="%s"/>' % INK
o += place('lockup/horizontal-ink.svg', 80, 440, 80) + place('lockup/horizontal-coral-white.svg', 880, 440, 80)
o += '<rect x="40" y="620" width="380" height="260" fill="#fff"/><rect x="460" y="620" width="340" height="260" fill="%s"/>' % INK
o += place('lockup/stacked-ink.svg', 110, 650, 200) + place('lockup/stacked-coral-white.svg', 510, 650, 200)
o += place('avatar/avatar-ink.svg', 840, 620, 260) + '<circle cx="1260" cy="750" r="130" fill="%s"/>' % INK + '<svg x="1130" y="620" width="260" height="260" viewBox="0 0 512 512">%s</svg>' % P(mark_path('full', 11.4, 256, 256), CORAL)
o += place('favicon/favicon.svg', 1430, 620, 16) + place('favicon/favicon.svg', 1460, 620, 32) + place('favicon/icon-512.svg', 1430, 680, 96) + place('favicon/apple-touch-icon.svg', 1430, 790, 90)
o += '<rect x="40" y="920" width="760" height="220" fill="#fff"/>' + place('lockup/horizontal-small-ink.svg', 80, 950, 28) + place('mark/mark-small-ink.svg', 80, 1010, 16) + place('mark/mark-small-ink.svg', 110, 1002, 32) + place('mark/mark-small-ink.svg', 160, 990, 56) + place('mark/mark-ink.svg', 240, 978, 80) + place('wordmark/wordmark-ink.svg', 400, 1000, 60)
o += place('share/share-image.svg', 840, 920, 220)
osvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1180" viewBox="0 0 1600 1180">%s</svg>' % o
cairosvg.svg2png(bytestring=osvg.encode(), write_to=os.path.join(OUT, 'overview.png'))
print('cap', F800.cap, 'wordmark vb', wm_vb)
