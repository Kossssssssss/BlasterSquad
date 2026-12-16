# Обкладинки: кадр із гри (scripts/cover_shot.mjs)
# + логотип art/final/logo.png унизу -> art/covers/
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
logo = Image.open('art/final/logo.png').convert('RGBA')

def fit(im, w, h):
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    l, t = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((l, t, l + w, t + h))

def grade(im):
    """Трохи соковитіше за гру й темніші краї — кадр «читається» дрібним у каталозі"""
    im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(1.04)).enhance(1.03)
    w, h = im.size
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).ellipse((-w * 0.16, -h * 0.23, w * 1.16, h * 1.23), fill=255)
    m = m.filter(ImageFilter.GaussianBlur(max(w, h) / 12))
    return Image.composite(im, ImageEnhance.Brightness(im).enhance(0.72), m)

def make(src, w, h, lw, bottom, out):
    """bottom — відступ логотипа від низу: зверху зліва CrazyGames ставить свої бейджі."""
    bg = grade(fit(Image.open(src).convert('RGB'), w, h)).convert('RGBA')
    lg = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    x = (w - lw) // 2
    top = h - lg.height - bottom
    sh = Image.new('RGBA', lg.size, (10, 20, 50, 0))
    sh.putalpha(lg.getchannel('A').point(lambda a: a * 0.45))
    sh = sh.filter(ImageFilter.GaussianBlur(lw / 60))
    bg.alpha_composite(sh, (x, top + lw // 50))
    bg.alpha_composite(lg, (x, top))
    bg.convert('RGB').save(out, quality=92)
    print(out, bg.size)

# 2.0 (2026-12-16): чисті кадри гри з новими моделями (scripts/cover_shot.mjs, аргументи — у його шапці), без AI-обробки.
# Обкладинки 1.x (FLUX-«полірований» кадр) — з art/raw/cover9_*.png, див. історію git.
make('art/v2/shots/16x9/s02_t5.6.png', 1920, 1080, 700, 16, 'art/covers/cover_1920x1080.jpg')
make('art/v2/shots/2x3/s00_t5.2.png', 800, 1200, 680, 40, 'art/covers/cover_800x1200.jpg')
make('art/v2/shots/1x1/s01_t5.2.png', 800, 800, 560, 22, 'art/covers/cover_800x800.jpg')
