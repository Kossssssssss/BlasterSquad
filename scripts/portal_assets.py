# Картинки для порталів (Playgama, GamePix, GameMonetize, Y8): ті самі арти, що й обкладинки CrazyGames (scripts/covers.py),
# у розмірах кожного кабінету, + скріншоти з кадрів запису геймплею (scripts/record.mjs) -> art/<портал>/
# python scripts/portal_assets.py
import os
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

logo = Image.open('art/final/logo.png').convert('RGBA')
# 2.0: ті самі чисті кадри гри, що й у covers.py
LAND, PORT, SQ = 'art/v2/shots/16x9/s02_t5.6.png', 'art/v2/shots/2x3/s00_t5.2.png', 'art/v2/shots/1x1/s01_t5.2.png'


def fit(im, w, h, zoom=1.0, cx=0.5, cy=0.5):
    s = max(w / im.width, h / im.height) * zoom
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    l = min(max(0, round(im.width * cx - w / 2)), im.width - w)
    t = min(max(0, round(im.height * cy - h / 2)), im.height - h)
    return im.crop((l, t, l + w, t + h))


def grade(im):
    """Як у covers.py: трохи соковитіше й темніші краї"""
    im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(1.04)).enhance(1.03)
    w, h = im.size
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).ellipse((-w * 0.16, -h * 0.23, w * 1.16, h * 1.23), fill=255)
    m = m.filter(ImageFilter.GaussianBlur(max(w, h) / 12))
    return Image.composite(im, ImageEnhance.Brightness(im).enhance(0.72), m)


def make(src, w, h, lw, bottom, out, zoom=1.0, cx=0.5, cy=0.5):
    """lw — ширина логотипа (0 — без логотипа), bottom — відступ логотипа від низу."""
    bg = grade(fit(Image.open(src).convert('RGB'), w, h, zoom, cx, cy)).convert('RGBA')
    if lw:
        lg = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
        x, top = (w - lw) // 2, h - lg.height - bottom
        sh = Image.new('RGBA', lg.size, (10, 20, 50, 0))
        sh.putalpha(lg.getchannel('A').point(lambda a: a * 0.45))
        sh = sh.filter(ImageFilter.GaussianBlur(lw / 60))
        bg.alpha_composite(sh, (x, top + lw // 50))
        bg.alpha_composite(lg, (x, top))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bg.convert('RGB').save(out, quality=92)
    print(out, bg.size, f'{os.path.getsize(out) / 1e6:.2f} MB')


# Скріншоти: кадри record.mjs 2.0 (art/v2/rec/<запис>/fNNNNN.jpg, 1920×1080, з HUD, REC_GPU=1) — пустеля, бос, вибір навички, луки, тундра, лава
SHOTS = ['frames/f00380', 'frames/f00650', 'frames/f00180', 's3/f00300', 's13/f00510', 's18/f00090']


def shot(name, w, h, out):
    im = fit(Image.open(f'art/v2/rec/{name}.jpg').convert('RGB'), w, h)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, quality=90)


# Playgama: обкладинки 1:1, 9:16, 16:9, скріншоти 1920×1080
make(SQ, 1080, 1080, 760, 30, 'art/playgama/cover-1080x1080.jpg')
make(PORT, 1080, 1920, 900, 90, 'art/playgama/cover-1080x1920.jpg')
make(LAND, 1920, 1080, 700, 16, 'art/playgama/cover-1920x1080.jpg')
for i, s in enumerate(SHOTS, 1):
    shot(s, 1920, 1080, f'art/playgama/screenshot-{i}.jpg')

# GamePix: обкладинка 1360×850 до 1.5 МБ, іконка 256×256 до 1 МБ (без логотипа — він там не читається)
make(LAND, 1360, 850, 520, 12, 'art/gamepix/cover-1360x850.jpg')
make(SQ, 256, 256, 0, 0, 'art/gamepix/icon-256x256.jpg', zoom=2.4, cx=0.32, cy=0.62)

# GameMonetize: три JPG
make(LAND, 512, 384, 270, 6, 'art/gamemonetize/thumb-512x384.jpg')
make(SQ, 512, 512, 360, 12, 'art/gamemonetize/thumb-512x512.jpg')
make(LAND, 512, 340, 240, 4, 'art/gamemonetize/thumb-512x340.jpg')

# Y8: картка 760×570, промо 1920×1080 і 1080×1920, скріншоти 760×570 і 1280×720
make(LAND, 760, 570, 400, 8, 'art/y8/card-760x570.jpg')
make(LAND, 1920, 1080, 700, 16, 'art/y8/promo-1920x1080.jpg')
make(PORT, 1080, 1920, 900, 90, 'art/y8/promo-1080x1920.jpg')
for i, s in enumerate(SHOTS, 1):
    shot(s, 760, 570, f'art/y8/screenshot-760x570-{i}.jpg')
    shot(s, 1280, 720, f'art/y8/screenshot-1280x720-{i}.jpg')
