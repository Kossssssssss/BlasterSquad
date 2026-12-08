# Сира генерація -> прозора іконка + аркуш для апруву.
# python scripts/icons.py <суфікс> id1 id2 ...   (бере art/raw/<id>_<суфікс>.png)
# Тло вирізає ../image-mcp/remove-bg.mjs (заливка від країв), далі обрізка, квадрат з відступом, 256 px у art/final/<id>.png.
# Аркуш: art/raw/sheet_<суфікс>.jpg на кольорі ігрової панелі.
import sys, subprocess
from PIL import Image, ImageDraw

SIZE, PAD = 256, 0.06
suffix, ids = sys.argv[1], sys.argv[2:]

def cut(k):
    src, tmp = f'art/raw/{k}_{suffix}.png', f'art/raw/_cut_{k}.png'
    subprocess.run(['node', '../image-mcp/remove-bg.mjs', src, tmp], check=True, stdout=subprocess.DEVNULL)
    im = Image.open(tmp).convert('RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())
    side = int(max(im.size) * (1 + 2 * PAD))
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    sq = sq.resize((SIZE, SIZE), Image.LANCZOS)
    sq.save(f'art/final/{k}.png')
    return sq

c, cols = 150, 6
rows = (len(ids) + cols - 1) // cols
sheet = Image.new('RGBA', (c * cols, c * rows), (58, 66, 92, 255))
d = ImageDraw.Draw(sheet)
for i, k in enumerate(ids):
    x, y = (i % cols) * c, (i // cols) * c
    d.rounded_rectangle((x + 10, y + 8, x + c - 10, y + c - 28), 16, fill=(36, 44, 68, 255))
    sheet.alpha_composite(cut(k).resize((96, 96), Image.LANCZOS), (x + 27, y + 14))
    d.text((x + 12, y + c - 22), f'{i + 1}. {k}', fill=(230, 235, 245, 255))
sheet.convert('RGB').save(f'art/raw/sheet_{suffix}.jpg', quality=92)
print(f'art/raw/sheet_{suffix}.jpg')
