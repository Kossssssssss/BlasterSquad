# Сира генерація плашки/кнопки -> прозорий PNG без квадратування + аркуш для апруву.
# python scripts/plates.py <суфікс> id1 id2 ...   (бере art/raw/<id>_<суфікс>.png, пише art/final/ui/<id>.png)
import sys, subprocess, os
from PIL import Image, ImageDraw

suffix, ids = sys.argv[1], sys.argv[2:]
os.makedirs('art/final/ui', exist_ok=True)

def cut(k):
    src, tmp = f'art/raw/{k}_{suffix}.png', f'art/raw/_cut_{k}.png'
    subprocess.run(['node', '../image-mcp/remove-bg.mjs', src, tmp], check=True, stdout=subprocess.DEVNULL)
    im = Image.open(tmp).convert('RGBA')
    os.remove(tmp)
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())
    im.save(f'art/final/ui/{k}.png')
    return im

c, cols = 220, 5
rows = (len(ids) + cols - 1) // cols
sheet = Image.new('RGBA', (c * cols, c * rows), (110, 170, 90, 255))
d = ImageDraw.Draw(sheet)
for i, k in enumerate(ids):
    x, y = (i % cols) * c, (i // cols) * c
    im = cut(k)
    im.thumbnail((c - 30, c - 50), Image.LANCZOS)
    sheet.alpha_composite(im, (x + (c - im.width) // 2, y + 10 + (c - 50 - im.height) // 2))
    d.text((x + 10, y + c - 22), f'{i + 1}. {k}', fill=(20, 30, 40, 255))
sheet.convert('RGB').save(f'art/raw/sheet_ui_{suffix}.jpg', quality=92)
print(f'art/raw/sheet_ui_{suffix}.jpg')
