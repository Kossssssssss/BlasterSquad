# Обкладинки CrazyGames: фон з art/raw + логотип art/final/logo.png -> art/covers/
from PIL import Image, ImageFilter
logo = Image.open('art/final/logo.png').convert('RGBA')

def fit(im, w, h):
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    l, t = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((l, t, l + w, t + h))

def make(src, w, h, lw, top, out):
    bg = fit(Image.open(src).convert('RGBA'), w, h)
    lg = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    x = (w - lw) // 2
    sh = Image.new('RGBA', lg.size, (10, 20, 50, 0))
    sh.putalpha(lg.getchannel('A').point(lambda a: a * 0.45))
    sh = sh.filter(ImageFilter.GaussianBlur(lw / 60))
    bg.alpha_composite(sh, (x, top + lw // 50))
    bg.alpha_composite(lg, (x, top))
    bg.convert('RGB').save(out, quality=92)
    print(out, bg.size)

make('art/raw/cover_land_a.png', 1920, 1080, 860, 20, 'art/covers/cover_1920x1080.jpg')
make('art/raw/cover_port_back_23.png', 800, 1200, 700, 40, 'art/covers/cover_800x1200.jpg')
make('art/raw/cover_sq_a.png', 800, 800, 560, 10, 'art/covers/cover_800x800.jpg')
