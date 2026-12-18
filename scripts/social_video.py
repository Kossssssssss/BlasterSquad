# Ролик для YouTube / TikTok: відрізки кадрів record.mjs з підписами, лого на старті, заставка-обкладинка в кінці, музика гри.
# python scripts/social_video.py <land|port> <тека записів> <out.mp4>
# Записи: <тека>/<L|P><1..4>/fNNNNN.jpg (record.mjs --scale 1.5: 1920×1080 або 1080×1920)
import os, shutil, subprocess, sys, tempfile
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont, ImageFilter

mode, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
LAND = mode == 'land'
W, H = (1920, 1080) if LAND else (1080, 1920)
T = 'L' if LAND else 'P'
FPS, XF = 30, 6  # XF — кадрів перехресного переходу між відрізками
ff = imageio_ffmpeg.get_ffmpeg_exe()
FONT = 'C:/Windows/Fonts/seguibl.ttf'

# (запис, перший кадр, останній кадр, підпис)
# Записи 2026-12-18: 1 — етап 3 (луг), 2 — етап 10 (бос пустелі), 3 — етап 13 (тундра), 4 — етап 20 (лава, орда накриває загін).
# Без підпису (None) — відрізок з вікном LEVEL UP, щоб не перекривати його банер.
CAPS = ['LEAD YOUR SQUAD', None, 'BEAT 20 BOSSES', '4 WILD WORLDS', 'CAN YOU SURVIVE?']
SEGS = [(3, 178, 276), (1, 80, 163), (2, 300, 452), (1, 180, 300), (4, 60, 210)]
if len(sys.argv) > 4:  # інші відрізки: 3:178-276,1:80-163,...
    SEGS = [tuple(map(int, s.replace(':', '-').split('-'))) for s in sys.argv[4].split(',')]
SEGS = [(*s, c) for s, c in zip(SEGS, CAPS)]
END = 2.6  # с заставки
COVER = f'art/playgama/cover-{W}x{H}.jpg'
logo = Image.open('art/final/logo.png').convert('RGBA')


def text_layer(txt, size, cy, fill=(255, 255, 255), stroke=(18, 32, 78)):
    """Повнокадровий прозорий шар з підписом по центру на висоті cy (частка H); \n — новий рядок"""
    kw = dict(align='center', spacing=size // 8)
    lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    f = ImageFont.truetype(FONT, size)
    d = ImageDraw.Draw(lay)
    sw = max(4, size // 9)
    l, t, r, b = d.multiline_textbbox((0, 0), txt, font=f, stroke_width=sw, **kw)
    while r - l > W * 0.9:
        size = int(size * 0.92)
        f = ImageFont.truetype(FONT, size)
        sw = max(4, size // 9)
        l, t, r, b = d.multiline_textbbox((0, 0), txt, font=f, stroke_width=sw, **kw)
    x, y = (W - (r - l)) // 2 - l, int(H * cy - (b - t) / 2) - t
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).multiline_text((x, y + size // 14), txt, font=f, fill=(0, 0, 0, 150), stroke_width=sw, stroke_fill=(0, 0, 0, 150), **kw)
    lay.alpha_composite(sh.filter(ImageFilter.GaussianBlur(size / 18)))
    d.multiline_text((x, y), txt, font=f, fill=fill, stroke_width=sw, stroke_fill=stroke, **kw)
    return lay


def logo_layer(lw, cy):
    lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    lg = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    x, y = (W - lw) // 2, int(H * cy - lg.height / 2)
    sh = Image.new('RGBA', lg.size, (10, 20, 50, 0))
    sh.putalpha(lg.getchannel('A').point(lambda a: a * 0.5))
    lay.alpha_composite(sh.filter(ImageFilter.GaussianBlur(lw / 50)), (x, y + lw // 50))
    lay.alpha_composite(lg, (x, y))
    return lay


def pop(layer, k):
    """Поява підпису: масштаб 1.25→1 і прозорість за k∈[0,1]"""
    if k >= 1:
        return layer
    s = 1.25 - 0.25 * k
    bb = layer.getbbox()
    if not bb:
        return layer
    part = layer.crop(bb)
    part = part.resize((round(part.width * s), round(part.height * s)), Image.BILINEAR)
    part.putalpha(part.getchannel('A').point(lambda a: int(a * k)))
    lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    cx, cy = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
    lay.alpha_composite(part, (round(cx - part.width / 2), round(cy - part.height / 2)))
    return lay


CAP_Y = 0.2 if LAND else 0.32
CAP_SIZE = 120 if LAND else 150


def two_lines(c):
    """Вертикальний кадр вузький: підпис у 2 рядки, розрив на пробілі ближче до середини"""
    sp = [i for i, ch in enumerate(c) if ch == ' ']
    if LAND or not sp:
        return c
    i = min(sp, key=lambda i: abs(i - len(c) / 2))
    return c[:i] + '\n' + c[i + 1:]


caps = [c and text_layer(two_lines(c), CAP_SIZE, CAP_Y) for *_, c in SEGS]
intro = logo_layer(760 if LAND else 900, 0.5 if LAND else 0.42)
end_txt = [text_layer('PLAY FREE', 150 if LAND else 140, 0.16 if LAND else 0.2, fill=(255, 214, 40)),
           text_layer('ON PLAYGAMA', 96 if LAND else 104, 0.3 if LAND else 0.28)]

tmp = tempfile.mkdtemp()
n = 0


def put(im):
    global n
    im.convert('RGB').save(os.path.join(tmp, f'g{n:05d}.jpg'), quality=94)
    n += 1


INTRO = (FPS * 1.2, FPS * 0.3)  # лого: скільки кадрів тримати, скільки зникати
prev_tail = []
for si, (rec, a, b, _) in enumerate(SEGS):
    frames = [os.path.join(src, f'{T}{rec}', f'f{f:05d}.jpg') for f in range(a, b)]
    for i, p in enumerate(frames):
        im = Image.open(p).convert('RGBA')
        if im.size != (W, H):
            im = im.resize((W, H), Image.LANCZOS)
        if si == 0 and i < sum(INTRO):  # лого поверх першого відрізка
            k = 1 if i < INTRO[0] else 1 - (i - INTRO[0]) / INTRO[1]
            dim = Image.new('RGBA', (W, H), (0, 0, 0, int(90 * k)))
            im.alpha_composite(dim)
            lay = intro
            if k < 1:
                lay = intro.copy()
                lay.putalpha(lay.getchannel('A').point(lambda v: int(v * k)))
            im.alpha_composite(lay)
        cap_start = sum(INTRO) - 6 if si == 0 else 2
        ci = i - cap_start
        if caps[si] and 0 <= ci and i < len(frames) - XF:
            im.alpha_composite(pop(caps[si], min(1, ci / 7)))
        if si > 0 and i < XF:  # перехресний перехід з хвостом попереднього відрізка
            im = Image.blend(prev_tail[i], im, (i + 1) / (XF + 1))
        if i >= len(frames) - XF and si < len(SEGS) - 1:
            prev_tail.append(im)
            continue
        put(im)
    if si < len(SEGS) - 1:
        prev_tail = prev_tail[-XF:]

# Заставка: останній кадр гри → обкладинка, далі підпис
last = Image.open(os.path.join(tmp, f'g{n - 1:05d}.jpg')).convert('RGBA')
cover = Image.open(COVER).convert('RGBA')
for i in range(int(END * FPS)):
    k = min(1, i / 9)
    im = Image.blend(last, cover, k) if k < 1 else cover.copy()
    zi = max(0, i - 6)
    im.alpha_composite(pop(end_txt[0], min(1, zi / 7)))
    if zi >= 5:
        im.alpha_composite(pop(end_txt[1], min(1, (zi - 5) / 7)))
    put(im)

dur = n / FPS
music = 'src/assets/audio/music_boss.mp3'
subprocess.run([ff, '-y', '-loglevel', 'error',
    '-framerate', str(FPS), '-i', os.path.join(tmp, 'g%05d.jpg'),
    '-stream_loop', '-1', '-i', music,
    '-filter_complex', f'[0]scale={W}:{H}:in_range=pc:out_range=tv:out_color_matrix=bt709,setsar=1,format=yuv420p[v];'
                       f'[1]atrim=0:{dur:.3f},afade=t=in:d=0.2,afade=t=out:st={dur - 1.4:.3f}:d=1.4,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]',
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out], check=True)
shutil.rmtree(tmp)
print(out, f'{dur:.1f} s', f'{os.path.getsize(out) / 1e6:.1f} MB')
