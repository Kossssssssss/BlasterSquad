"""Зведення звуків в одну «родину»: м'якше (без різкого верху), однакова гучність, гучність у грі — через SFX_VOL.

python scripts/master_sfx.py            # звіт: гучність, різкість, пік
python scripts/master_sfx.py --apply    # обробити src/assets/sfx/*.mp3

Оригінали до першої обробки лежать у art/raw/sfx/pre_master/ (беремо звідти при повторному запуску,
тож скрипт можна ганяти скільки завгодно — якість не падає з кожним разом).
"""
import glob, os, shutil, sys

import numpy as np
import soundfile as sf

SRC = 'src/assets/sfx'
KEEP = 'art/raw/sfx/pre_master'
TARGET = -14.0  # дБ, максимальна «короткочасна» гучність (вікно 0.3 с) кожного файлу до SFX_VOL
PEAK = 0.85
HARSH_OK = 0.22  # частка енергії 2.5–8 кГц, вище — зрізаємо верх сильніше


def kweight(f):
    """Наближення K-зважування (як у LUFS): прибираємо гул, трохи підсилюємо присутність."""
    hp = 1 / np.sqrt(1 + (60 / np.maximum(f, 1)) ** 4)
    shelf = 10 ** (4 / 20 * (1 / (1 + (1500 / np.maximum(f, 1)) ** 2)))
    return hp * shelf


def loud(x, sr):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / sr)
    y = np.fft.irfft(X * kweight(f), len(x))
    w = max(1, int(sr * 0.3))
    c = np.concatenate([[0], np.cumsum(y * y)])
    e = (c[w:] - c[:-w]) / w if len(y) > w else np.array([np.mean(y * y)])
    return 10 * np.log10(e.max() + 1e-12)


def harsh(x, sr):
    P = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / sr)
    return P[(f > 2500) & (f < 8000)].sum() / (P[f > 60].sum() + 1e-12)


def soften(x, sr, h):
    """Знімаємо різкість: полиця вниз від ~3 кГц (глибше для різких звуків) і м'який зріз >11 кГц."""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / sr)
    cut = -3 - min(6, max(0, (h - HARSH_OK) * 30))  # дБ
    shelf = 10 ** (cut / 20 * (1 / (1 + (3000 / np.maximum(f, 1)) ** 2)))
    lp = 1 / np.sqrt(1 + (f / 11000) ** 4)
    return np.fft.irfft(X * shelf * lp, len(x)), cut


def limit(x):
    """М'яке обмеження піків: до порогу звук не чіпаємо, вище — плавно притискаємо до PEAK."""
    t = PEAK * 0.7
    a = np.abs(x)
    over = a > t
    y = x.copy()
    y[over] = np.sign(x[over]) * (t + (PEAK - t) * np.tanh((a[over] - t) / (PEAK - t)))
    return y


def main():
    apply = '--apply' in sys.argv
    os.makedirs(KEEP, exist_ok=True)
    print(f'{"файл":14} {"сек":>5} {"гучн":>6} {"різк":>5} {"пік":>5}' + ('   -> зріз  гучн  пік' if apply else ''))
    for path in sorted(glob.glob(f'{SRC}/*.mp3')):
        name = os.path.basename(path)
        keep = f'{KEEP}/{name}'
        if apply and not os.path.exists(keep):
            shutil.copy(path, keep)
        src = keep if os.path.exists(keep) else path
        x, sr = sf.read(src, always_2d=True)
        x = x.mean(1)
        L, H, P = loud(x, sr), harsh(x, sr), np.abs(x).max()
        line = f'{name:14} {len(x) / sr:5.2f} {L:6.1f} {H:5.2f} {P:5.2f}'
        if apply:
            y, cut = soften(x, sr, H)
            # до цільової гучності, але не роздуваємо піки більш ніж на ~3 дБ над межею (інакше хрипить)
            g = min(10 ** ((TARGET - loud(y, sr)) / 20), PEAK / (np.abs(y).max() + 1e-9) * 1.4)
            y = limit(y * g)
            n = int(sr * 0.008)  # без клацань на краях
            y[:n] *= np.linspace(0, 1, n)
            y[-n:] *= np.linspace(1, 0, n)
            sf.write(path, y.astype(np.float32), sr, format='MP3')
            line += f'   {cut:5.1f} {loud(y, sr):5.1f} {np.abs(y).max():4.2f}'
        print(line)


if __name__ == '__main__':
    main()
