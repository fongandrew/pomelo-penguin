"""Turn the hand-drawn Rabbit Race art into game sprites.

The originals (in this directory) are 978x1288 opaque PNGs on white, drawn as
aligned layers: every outfit sits on the same canvas as the bunnies, so a
bunny + outfit composite lines up with no per-item offsets. This script:

- cuts the white background out of each bunny by flood-filling from the
  border (a plain white key would erase the white bunny's fur);
- keys every near-white pixel out of the outfits, which also clears the white
  arm drawn inside each shirt so each bunny's own fur shows through, except
  inside the hats (top of the canvas), whose white spots stay painted;
- drops stray specks (small blobs that aren't part of a bigger piece);
- crops all layers to one shared box and shrinks them by SCALE.

Prints the sprite metrics src/sprites.js needs. Run from the repo root:

    python3 docs/rabbit-race/art/process.py

Needs Pillow, numpy and scipy.
"""

from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

SRC = Path(__file__).parent
OUT = Path('public/rabbit-race/assets')
SCALE = 0.3
RABBITS = {'white': 'rabbit-white', 'brown': 'rabbit-brown', 'patches': 'rabbit-brown-white'}
OUTFITS = {f'outfit{i}': f'outfit-{i}' for i in range(1, 7)}

# Pixels whose darkest channel is above SOFT_LO fade toward transparent;
# above SOFT_HI they're fully gone.
SOFT_LO, SOFT_HI = 200, 248


def soft_alpha(rgb):
    w = rgb.min(axis=2).astype(float)
    return np.clip((SOFT_HI - w) / (SOFT_HI - SOFT_LO), 0, 1)


def unwhiten(rgb, a):
    """Undo blending against white for semi-transparent edge pixels."""
    a3 = np.maximum(a, 1e-3)[..., None]
    return np.clip(255 - (255 - rgb.astype(float)) / a3, 0, 255)


def despeckle(alpha, keep=1000, pad=12):
    mask = alpha > 0.3
    lab, n = nd.label(mask, structure=np.ones((3, 3)))
    if n == 0:
        return alpha
    sizes = nd.sum(mask, lab, range(1, n + 1))
    objs = nd.find_objects(lab)
    big = [o for s, o in zip(sizes, objs) if s >= keep]
    out = alpha.copy()
    for i, (s, o) in enumerate(zip(sizes, objs), start=1):
        if s >= keep:
            continue
        inside = any(
            o[0].start >= b[0].start - pad
            and o[0].stop <= b[0].stop + pad
            and o[1].start >= b[1].start - pad
            and o[1].stop <= b[1].stop + pad
            for b in big
        )
        if not inside:
            out[lab == i] = 0
    # Faint fringe left around a removed blob.
    return out


def rabbit_layer(path):
    rgb = np.asarray(Image.open(path).convert('RGB'))
    lo, hi = rgb.min(axis=2), rgb.max(axis=2)
    # Paper is neutral white; very pale tinted fills (a light-pink inner ear)
    # would pass a brightness-only test, so require near-grey too.
    near_white = (lo > 225) & (hi.astype(int) - lo < 12)
    # The white bunny's pencil outline has gaps (its back ear especially);
    # seal them so the background fill can't leak inside the fur.
    ink = nd.binary_closing(~near_white, structure=np.ones((3, 3)), iterations=7)
    lab, _ = nd.label(near_white & ~ink)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    # Sealing also filled near-white pockets just outside the outline (and the
    # gaps themselves); hand those back to the background, but only by
    # spreading through what the seal added, so it can't reach the fur.
    added = ink & near_white
    bg = nd.binary_propagation(bg, mask=bg | added)
    # Soften only the rim next to the background; the fur inside stays opaque.
    rim = nd.binary_dilation(bg, iterations=2) & ~bg
    alpha = np.ones(bg.shape)
    alpha[bg] = 0
    alpha[rim] = soft_alpha(rgb)[rim]
    alpha = despeckle(alpha)
    return rgb, alpha


HAT_ROWS = 0.4


def outfit_layer(path):
    rgb = np.asarray(Image.open(path).convert('RGB'))
    alpha = soft_alpha(rgb)
    # Hats keep their white bits (the mushroom's spots): fill holes in
    # anything that sits in the top of the canvas.
    top = round(alpha.shape[0] * HAT_ROWS)
    hat = nd.binary_fill_holes(alpha[:top] > 0.3)
    alpha[:top][hat] = 1
    alpha = despeckle(alpha)
    return rgb, alpha


def to_image(rgb, alpha):
    col = unwhiten(rgb, alpha)
    arr = np.dstack([col, alpha * 255]).round().astype(np.uint8)
    return Image.fromarray(arr, 'RGBA')


def main():
    layers = {}
    for key, name in RABBITS.items():
        layers[f'rabbit-{key}'] = rabbit_layer(SRC / f'{name}.png')
    for key, name in OUTFITS.items():
        layers[key] = outfit_layer(SRC / f'{name}.png')

    union = np.zeros_like(next(iter(layers.values()))[1], dtype=bool)
    for _, a in layers.values():
        union |= a > 0.02
    ys, xs = np.nonzero(union)
    pad = 6
    box = (xs.min() - pad, ys.min() - pad, xs.max() + pad + 1, ys.max() + pad + 1)
    size = (round((box[2] - box[0]) * SCALE), round((box[3] - box[1]) * SCALE))

    OUT.mkdir(parents=True, exist_ok=True)
    for name, (rgb, a) in layers.items():
        im = to_image(rgb, a).crop(box)
        im = im.convert('RGBa').resize(size, Image.LANCZOS).convert('RGBA')
        im.save(OUT / f'{name}.png', optimize=True)

    # Anchor = the point between the feet on the ground, from the brown bunny
    # (all three share one silhouette).
    a = np.asarray(Image.open(OUT / 'rabbit-brown.png'))[..., 3] > 128
    rows = np.nonzero(a.any(axis=1))[0]
    feet = rows.max()
    top = rows.min()
    low = a[feet - round((feet - top) * 0.12) : feet + 1]
    cols = np.nonzero(low.any(axis=0))[0]
    print(f'size {size[0]}x{size[1]}  feetY {feet}  topY {top}  footSpan {cols.min()}-{cols.max()}')


if __name__ == '__main__':
    main()
