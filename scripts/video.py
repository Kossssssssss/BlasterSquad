# Прев'ю-відео CrazyGames: обкладинка (1 с) -> переходом у вибрані відрізки кадрів з record.mjs. Без звуку.
# python scripts/video.py <тека кадрів> <обкладинка> <out.mp4> <W> <H> <від-до> [<від-до> ...]
import os, shutil, subprocess, sys, tempfile
import imageio_ffmpeg

src, cover, out, W, H = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
spans = [tuple(map(int, s.split('-'))) for s in sys.argv[6:]]
FPS, COVER, FADE = 30, 1.0, 0.4
ff = imageio_ffmpeg.get_ffmpeg_exe()

tmp = tempfile.mkdtemp()
n = 0
for a, b in spans:
    for f in range(a, b):
        shutil.copy(os.path.join(src, f'f{f:05d}.jpg'), os.path.join(tmp, f'g{n:05d}.jpg'))
        n += 1
scale = f'scale={W}:{H}:flags=lanczos:in_range=pc:out_range=tv:out_color_matrix=bt709,setsar=1,fps={FPS},format=yuv420p'
subprocess.run([ff, '-y', '-loglevel', 'error',
    '-loop', '1', '-t', str(COVER + FADE), '-framerate', str(FPS), '-i', cover,
    '-framerate', str(FPS), '-i', os.path.join(tmp, 'g%05d.jpg'),
    '-filter_complex', f'[0]{scale}[c];[1]{scale}[g];[c][g]xfade=transition=fade:duration={FADE}:offset={COVER}[v]',
    '-map', '[v]', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-preset', 'slow', '-crf', '18', '-movflags', '+faststart', out], check=True)
shutil.rmtree(tmp)
print(out, f'{COVER + n / FPS:.1f} s', f'{os.path.getsize(out) / 1e6:.1f} MB')
