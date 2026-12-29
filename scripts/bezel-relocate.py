#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow", "numpy", "scipy", "pyyaml"]
# ///
"""Helpers used by #457 to re-place anomaly overlays that the monitor frame hides. Every recipe writes a lossless WebP overlay and
prints the ledger strings (overlay_origin / dimensions). Coordinates are baseline-photo px. Reproducible: same inputs, same output.

  stats      hidden % / clearance / vignette darkness of an overlay at an origin (the measurement the #457 table used)
  cutout     generated full frame + baseline -> tight overlay: diff mask (largest blob) + closing + shadow dilation + feather,
             then optional --scale (Lanczos, grain re-added) and --origin placement. For props whose generated frame re-grained the floor.
  retight    an overlay that was moved from an old origin: alpha := how much the pixels differ from the OLD baseline there, so the old
             background patch (a bright smudge, a dark halo) does not travel with the object
  relight    reflection / light pool moved to a new floor spot: multiply the NEW baseline by the old overlay/old-baseline ratio, so the
             new floor's grain and tile joints stay and only the modulation moves (soft alpha from the ratio)
  tape       paper-chain ends: cover a flat-cut end with a small piece of tape + shadow so it hangs from the ceiling
  crack      draw a thin, bright, branching crack (seeded) on glass
  dot        draw a soft dark dot (disc + falloff) at a position
  rimtint    tint the bright pixels of a ring region toward a pale green, keeping luminance

Usage: uv run scripts/bezel-relocate.py <cmd> --help
"""
import argparse, io, json, subprocess, sys
from pathlib import Path
import numpy as np
import yaml
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

from stage_dir import STAGE_DIR

ROOT = Path(__file__).resolve().parent.parent
PRE_451 = "8c69428"  # origin/main just before #457 (RT-UI-30 #454): the old overlays and ledger rows that retight / relight start from
GW, GH = 1051, 1485  # glass box in frame-picture px; the polygon is read from retro.css so the CSS stays the single source


def _css_poly():
    import re
    css = (ROOT / "src/styles/retro.css").read_text()
    i = css.index("clip-path: polygon(", css.index("--open-pad: 2"))
    blk = css[i : css.index(");", i)]
    return [(float(a) / 100, float(b) / 100) for a, b in re.findall(r"([\d.]+)%\s+([\d.]+)%", blk)]


def vis_mask(W, H=900, ss=4):
    s = max(GW / W, GH / H)
    m = Image.new("L", (W * ss, H * ss), 0)
    pts = [(((fx * GW - GW / 2) / s + W / 2) * ss, ((fy * GH - GH / 2) / s + H / 2) * ss) for fx, fy in _css_poly()]
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return np.asarray(m.resize((W, H), Image.BOX)).astype(float) / 255


def dark_map(W, H=900):
    s = max(GW / W, GH / H)
    yy, xx = np.mgrid[0:H, 0:W]
    fx = ((xx + .5 - W / 2) * s + GW / 2) / GW
    fy = ((yy + .5 - H / 2) * s + GH / 2) / GH
    r1 = np.sqrt(((fx - .5) / .5) ** 2 + ((fy - .5) / .5) ** 2) / np.sqrt(2)
    d1 = 0.55 * np.clip((r1 - .45) / .55, 0, 1)
    r2 = np.sqrt(((fx - .5) / .72) ** 2 + ((fy - .5) / .68) ** 2)
    d2 = np.interp(r2, [.52, .82, 1.0], [0, .3, .6])
    return 1 - (1 - d1) * (1 - d2)


def place_alpha(ov, origin, W, H):
    a = np.zeros((H, W))
    ox, oy = origin
    arr = np.asarray(ov)[:, :, 3].astype(float)
    x0, y0, x1, y1 = max(ox, 0), max(oy, 0), min(ox + ov.width, W), min(oy + ov.height, H)
    if x1 > x0 and y1 > y0:
        a[y0:y1, x0:x1] = arr[y0 - oy : y1 - oy, x0 - ox : x1 - ox]
    return a


def measure(ov, origin, W, H=900, thr=24):
    solid = place_alpha(ov, origin, W, H) > thr
    v = vis_mask(W, H)
    n = int(solid.sum())
    hidden = 100 * float((solid & (v < .5)).sum()) / n if n else 0.0
    dist = ndimage.distance_transform_edt(v >= .5)
    clear = float(dist[solid].min()) if n else 0.0
    vis = solid & (v >= .5)
    dark = float(dark_map(W, H)[vis].mean()) if vis.any() else 1.0
    return dict(solid=n, hidden=round(hidden, 1), clearance=round(clear, 1), dark=round(dark, 3))


def load_base(cam):
    return Image.open(ROOT / f"{STAGE_DIR}/public/images/cam{int(cam)}.webp").convert("RGB")


def git_show(ref_path):
    return subprocess.run(["git", "-C", str(ROOT), "show", ref_path], capture_output=True, check=True).stdout


def ledger(ref=None):
    if not ref:
        raw = (ROOT / f"{STAGE_DIR}/anomalies.yaml").read_bytes()
    else:
        if subprocess.run(["git", "-C", str(ROOT), "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}"],
                          capture_output=True).returncode != 0:
            sys.exit(f"bezel-relocate: git ref {ref!r} does not exist in this repository (check --old-ref; a shallow clone may lack it)")
        try:
            raw = git_show(f"{ref}:{STAGE_DIR}/anomalies.yaml")
        except subprocess.CalledProcessError:
            try:
                # a ref from before #501 P3: the ledger was prompts/anomalies.yaml (its overlay paths are that ref's own)
                raw = git_show(f"{ref}:prompts/anomalies.yaml")
            except subprocess.CalledProcessError:
                sys.exit(f"bezel-relocate: git ref {ref!r} has no ledger (neither stage/anomalies.yaml nor prompts/anomalies.yaml)")
    return {e["id"]: e for e in yaml.safe_load(raw)["anomalies"]}


def parse_xy(s):
    import re
    return tuple(int(v) for v in re.findall(r"-?\d+", s)[:2])


def finish(rgb, alpha, origin, out):
    """rgb HxWx3 uint8, alpha HxW 0..255 full-frame arrays -> crop to the alpha bbox (alpha>2), save, print the ledger strings."""
    ys, xs = np.where(alpha > 2)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    im = Image.fromarray(np.dstack([rgb, alpha.astype("uint8")])[y0:y1, x0:x1], "RGBA")
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    im.save(out, lossless=True, quality=100, method=6)
    o = (origin[0] + int(x0), origin[1] + int(y0))
    print(json.dumps(dict(overlay_origin=f"({o[0]},{o[1]})", dimensions=f"{im.width}x{im.height}", out=str(out))))
    return o, im


def cmd_stats(a):
    ov = Image.open(a.overlay).convert("RGBA")
    b = load_base(a.cam)
    print(json.dumps(measure(ov, parse_xy(a.origin), *b.size)))


def cmd_cutout(a):
    base = np.asarray(load_base(a.cam)).astype(float)
    gen = np.asarray(Image.open(a.gen).convert("RGB")).astype(float)
    x1, y1, x2, y2 = [int(v) for v in a.box.split(",")]
    d = np.abs(gen - base).max(axis=2)
    m = np.zeros(d.shape, bool)
    m[y1:y2, x1:x2] = d[y1:y2, x1:x2] > a.threshold
    m = ndimage.binary_opening(m, iterations=1)
    lab, n = ndimage.label(ndimage.binary_closing(m, iterations=a.close))
    if n == 0:
        sys.exit("fail: nothing changed in --box")
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    m = lab == (1 + int(np.argmax(sizes)))
    m = ndimage.binary_fill_holes(ndimage.binary_closing(m, iterations=a.close))
    m = ndimage.binary_dilation(m, iterations=a.dilate)
    alpha = ndimage.gaussian_filter(m.astype(float), a.feather) * 255
    alpha[~ndimage.binary_dilation(m, iterations=int(3 * a.feather) + 1)] = 0
    rgb = gen.copy()
    im = Image.fromarray(np.dstack([rgb.astype("uint8"), alpha.astype("uint8")]), "RGBA")
    ys, xs = np.where(alpha > 2)
    im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    ox, oy = int(xs.min()), int(ys.min())
    if a.scale != 1:
        w, h = max(1, round(im.width * a.scale)), max(1, round(im.height * a.scale))
        im = im.resize((w, h), Image.LANCZOS)
        rng = np.random.default_rng(a.seed)
        arr = np.asarray(im).astype(float)
        arr[:, :, :3] += rng.normal(0, a.grain, arr.shape[:2])[:, :, None]
        im = Image.fromarray(np.clip(arr, 0, 255).astype("uint8"), "RGBA")
    if a.origin:
        ox, oy = parse_xy(a.origin)
    im.save(a.out, lossless=True, quality=100, method=6)
    ov = im
    print(json.dumps(dict(overlay_origin=f"({ox},{oy})", dimensions=f"{im.width}x{im.height}", **measure(ov, (ox, oy), *load_base(a.cam).size))))


def _old(a):
    led = ledger(a.old_ref)[a.id]
    ov = Image.open(io.BytesIO(git_show(f"{a.old_ref}:{led['overlay']}"))).convert("RGBA")
    return led, ov, parse_xy(led["overlay_origin"])


def cmd_retight(a):
    led, ov, oo = _old(a)
    cam = int(led["camera_id"][3:])
    base = load_base(cam)
    W, H = base.size
    full = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    full.paste(ov, oo)
    ova = np.asarray(full).astype(float)
    b = np.asarray(base).astype(float)
    diff = ndimage.gaussian_filter(np.abs(ova[:, :, :3] - b).max(axis=2), a.blur)
    t = np.clip((diff - a.lo) / (a.hi - a.lo), 0, 1)
    t = t * t * (3 - 2 * t)
    alpha = ova[:, :, 3] * t
    alpha = ndimage.gaussian_filter(alpha, 0.7)
    alpha[ova[:, :, 3] == 0] = 0
    ys, xs = np.where(alpha > 2)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rgb = ova[:, :, :3].astype("uint8")
    im = Image.fromarray(np.dstack([rgb, alpha.astype("uint8")])[y0:y1, x0:x1], "RGBA")
    if a.scale != 1:
        im = im.resize((max(1, round(im.width * a.scale)), max(1, round(im.height * a.scale))), Image.LANCZOS)
        arr = np.asarray(im).astype(float)
        arr[:, :, :3] += np.random.default_rng(1).normal(0, a.grain, arr.shape[:2])[:, :, None]
        im = Image.fromarray(np.clip(arr, 0, 255).astype("uint8"), "RGBA")
    if a.center:
        cx, cy = [int(v) for v in a.center.split(",")]
        shift = (cx - im.width // 2, cy - im.height // 2)
    else:
        shift = parse_xy(a.origin)
    im.save(a.out, lossless=True, quality=100, method=6)
    print(json.dumps(dict(overlay_origin=f"({shift[0]},{shift[1]})", dimensions=f"{im.width}x{im.height}", old_bbox=[int(x0), int(y0), int(x1), int(y1)],
                          **measure(im, shift, W, H))))


def cmd_relight(a):
    led, ov, oo = _old(a)
    cam = int(led["camera_id"][3:])
    base = np.asarray(load_base(cam)).astype(float)
    H, W = base.shape[:2]
    old_rgb = base[oo[1] : oo[1] + ov.height, oo[0] : oo[0] + ov.width]
    ova = np.asarray(ov).astype(float)
    if a.scale != 1:
        w, h = round(ov.width * a.scale), round(ov.height * a.scale)
        old_rgb = np.asarray(Image.fromarray(old_rgb.astype("uint8")).resize((w, h), Image.LANCZOS)).astype(float)
        ov = ov.resize((w, h), Image.LANCZOS)
        ova = np.asarray(ov).astype(float)
    g = lambda x: ndimage.gaussian_filter(x, (a.blur, a.blur, 0))
    ratio = np.clip(g(ova[:, :, :3]) / np.maximum(g(old_rgb), 8), 0.2, 2.5)
    ratio = np.clip(ratio, 0, 2.5)
    amount = np.clip(np.abs(np.log(ratio)).max(axis=2) / a.full, 0, 1) ** 0.8  # how strongly the pixel is modulated
    amount = ndimage.gaussian_filter(amount, a.feather) * (ova[:, :, 3] > 0)
    nx, ny = parse_xy(a.origin)
    new_base = base[ny : ny + ov.height, nx : nx + ov.width]
    out_rgb = np.clip(new_base * ratio, 0, 255)
    alpha = np.clip(amount * a.strength, 0, 1)
    hh, ww = alpha.shape
    yy, xx = np.mgrid[0:hh, 0:ww]
    if a.window == "vertical":  # a soft vertical streak along a white reflection band: gaussian across, long smooth ramps along
        gx = np.exp(-(((xx + .5 - ww / 2) / (ww * a.edge)) ** 2))
        t = (yy + .5) / hh
        gy = np.clip(np.minimum(t, 1 - t) / 0.35, 0, 1)
        gy = gy * gy * (3 - 2 * gy)
        alpha = alpha * gx * gy
    elif a.edge:  # soft elliptical window: a reflection fades out instead of ending on a straight cut
        r = np.sqrt(((xx + .5 - ww / 2) / (ww / 2)) ** 2 + ((yy + .5 - hh / 2) / (hh / 2)) ** 2)
        alpha = alpha * np.clip((1.0 - r) / a.edge, 0, 1) ** 1.5
    alpha = alpha * 255
    im = Image.fromarray(np.dstack([out_rgb.astype("uint8"), alpha.astype("uint8")]), "RGBA")
    im.save(a.out, lossless=True, quality=100, method=6)
    print(json.dumps(dict(overlay_origin=f"({nx},{ny})", dimensions=f"{im.width}x{im.height}", **measure(im, (nx, ny), W, H))))


def cmd_tape(a):
    """Add tape pieces over the flat top ends of a hanging chain overlay: --ends 'x,y;x,y' in overlay-local px (centre of each tape)."""
    ov = Image.open(a.overlay).convert("RGBA")
    if a.taper:  # soften the flat cut: alpha ramps in over the first rows
        arr = np.asarray(ov).copy().astype(float)
        arr[: a.taper, :, 3] *= np.linspace(0.15, 1, a.taper)[:, None]
        ov = Image.fromarray(arr.astype("uint8"), "RGBA")
    if a.clear:  # erase a stray fragment: x0,y0,x1,y1 in overlay-local px
        cx0, cy0, cx1, cy1 = [int(v) for v in a.clear.split(",")]
        arr = np.asarray(ov).copy()
        arr[cy0:cy1, cx0:cx1, 3] = 0
        ov = Image.fromarray(arr, "RGBA")
    pad = 6
    im = Image.new("RGBA", (ov.width + 2 * pad, ov.height + 2 * pad), (0, 0, 0, 0))
    im.alpha_composite(ov, (pad, pad))
    sh = Image.new("L", im.size, 0)
    tp = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(tp)
    s = ImageDraw.Draw(sh)
    for e in a.ends.split(";"):
        cx, cy = [float(v) for v in e.split(",")]
        cx += pad; cy += pad
        w, h = a.tape_w, a.tape_h
        s.rectangle([cx - w / 2 + 1, cy - h / 2 + 1, cx + w / 2 + 1, cy + h / 2 + 2], fill=170)
        d.rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], fill=(*a.tape_rgb, 215))
    sh = sh.filter(ImageFilter.GaussianBlur(1.0))
    shadow = Image.new("RGBA", im.size, (0, 0, 0, 0))
    shadow.putalpha(sh)
    out = Image.alpha_composite(Image.alpha_composite(im, shadow), tp)
    out.save(a.out, lossless=True, quality=100, method=6)
    print(json.dumps(dict(pad=pad, dimensions=f"{out.width}x{out.height}", origin_shift=[-pad, -pad])))  # the output is padded: subtract the pad from the overlay_origin you used


def cmd_crack(a):
    rng = np.random.default_rng(a.seed)
    w, h = a.size
    ss = 4
    im = Image.new("L", (w * ss, h * ss), 0)
    d = ImageDraw.Draw(im)

    def branch(x, y, ang, length, width, depth):
        target = ang
        pts = [(x, y)]
        n = int(length / 1.6)
        for _ in range(n):
            ang += rng.normal(0, 0.16) + 0.3 * (target - ang)  # jitter around the heading, so the crack stays a long line
            x += np.cos(ang) * 1.6
            y += np.sin(ang) * 1.6
            if not (1 <= x <= w - 2 and 0 <= y <= h - 1):  # stop at the canvas edge: no detached stub beyond it
                break
            pts.append((x, y))
            if depth < 2 and rng.random() < 0.05:
                branch(x, y, ang + rng.choice([-1, 1]) * rng.uniform(0.45, 0.9), length * 0.3, max(0.8, width - 0.5), depth + 1)
        for k in range(len(pts) - 1):  # the line thins toward its tip (like a real crack), not one uniform width
            f = 1 - 0.65 * k / max(len(pts) - 1, 1)
            d.line([(pts[k][0] * ss, pts[k][1] * ss), (pts[k + 1][0] * ss, pts[k + 1][1] * ss)], fill=255, width=max(1, int(width * f * ss)))

    x0 = w * a.x0
    branch(x0, 0, np.pi / 2 + rng.normal(0, 0.08), h * 1.0, 1.4, 0)
    branch(x0, h * 0.35, np.pi / 2 + 0.5, h * 0.4, 1.0, 1)
    m = np.asarray(im.resize((w, h), Image.LANCZOS)).astype(float) / 255
    glow = ndimage.gaussian_filter(m, 1.3)
    alpha = np.clip(m + 0.5 * glow, 0, 1)
    dark = ndimage.gaussian_filter(m, 0.7)
    rgb = np.zeros((h, w, 3))
    rgb[:] = np.array(a.line_rgb)
    shade = np.clip(ndimage.shift(dark, (1, 1)) - m, 0, 1)  # dark offset edge, gives the crack depth
    out = np.dstack([rgb, alpha * 255])
    sh = np.dstack([np.zeros((h, w, 3)), shade * 120])
    base = Image.fromarray(sh.astype("uint8"), "RGBA")
    base.alpha_composite(Image.fromarray(out.astype("uint8"), "RGBA"))
    base.save(a.out, lossless=True, quality=100, method=6)
    print(json.dumps(dict(dimensions=f"{w}x{h}")))


def cmd_dot(a):
    cam = int(a.cam)
    base = np.asarray(load_base(cam)).astype(float)
    H, W = base.shape[:2]
    cx, cy = [float(v) for v in a.center.split(",")]
    yy, xx = np.mgrid[0:H, 0:W]
    r = np.hypot(xx + .5 - cx, yy + .5 - cy)
    k = np.clip((a.radius + 1 - r) / 1.5, 0, 1)
    k = np.clip(k + 0.5 * np.exp(-(r / (a.radius * 1.8)) ** 2), 0, 1)
    rgb = base * (1 - k[:, :, None]) + np.array(a.rgb) * k[:, :, None]
    alpha = np.clip(k * 255 * a.strength, 0, 255)
    finish(rgb.astype("uint8"), alpha, (0, 0), a.out)


def cmd_rimtint(a):
    base = np.asarray(load_base(a.cam)).astype(float)
    x1, y1, x2, y2 = [int(v) for v in a.box.split(",")]
    sub = base[y1:y2, x1:x2]
    lum = sub.mean(axis=2)
    m = ndimage.gaussian_filter((lum > a.lum).astype(float), 0.8)
    tint = np.array(a.rgb, float)
    scale = np.clip(lum / 255 * a.gain, 0, 1.4)[:, :, None]
    new = np.clip(tint * scale + sub * 0.0, 0, 255)
    rgb = sub * (1 - m[:, :, None]) + new * m[:, :, None]
    full = np.zeros_like(base)
    full[y1:y2, x1:x2] = rgb
    al = np.zeros(base.shape[:2])
    al[y1:y2, x1:x2] = m * 255
    finish(full.astype("uint8"), al, (0, 0), a.out)


def cmd_trim(a):
    """Fade out overlay pixels that come closer than --margin px to the hidden region, and optionally fade a side that ends in a straight cut."""
    ov = Image.open(a.inp).convert("RGBA")
    base = load_base(a.cam)
    W, H = base.size
    ox, oy = parse_xy(a.origin)
    dist = ndimage.distance_transform_edt(vis_mask(W, H) >= .5)
    arr = np.asarray(ov).copy().astype(float)
    sub = np.full((ov.height, ov.width), 1e3)
    x0, y0, x1, y1 = max(ox, 0), max(oy, 0), min(ox + ov.width, W), min(oy + ov.height, H)
    sub[y0 - oy : y1 - oy, x0 - ox : x1 - ox] = dist[y0:y1, x0:x1]
    arr[:, :, 3] *= np.clip((sub - (a.margin - 4)) / 4, 0, 1)
    for side in a.fade.split(",") if a.fade else []:
        n = a.fade_px
        ramp = np.clip(np.arange(n) / n, 0, 1)
        if side == "r": arr[:, ov.width - n :, 3] *= ramp[::-1][None, :]
        if side == "l": arr[:, :n, 3] *= ramp[None, :]
        if side == "t": arr[:n, :, 3] *= ramp[:, None]
        if side == "b": arr[ov.height - n :, :, 3] *= ramp[::-1][:, None]
    arr = arr.astype("uint8")
    ys, xs = np.where(arr[:, :, 3] > 2)
    im = Image.fromarray(arr[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1], "RGBA")
    o = (ox + int(xs.min()), oy + int(ys.min()))
    im.save(a.out, lossless=True, quality=100, method=6)
    print(json.dumps(dict(overlay_origin=f"({o[0]},{o[1]})", dimensions=f"{im.width}x{im.height}", **measure(im, o, W, H))))


def cmd_extend(a):
    """Widen a shape along a direction: union (max alpha, upper copy on top) of the overlay and copies shifted by multiples of --step dx,dy."""
    ov = Image.open(a.inp).convert("RGBA")
    dx, dy = [int(v) for v in a.step.split(",")]
    n = a.copies
    w, h = ov.width + abs(dx) * n, ov.height + abs(dy) * n
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ox0 = abs(dx) * n if dx < 0 else 0
    oy0 = abs(dy) * n if dy < 0 else 0
    for i in range(n, -1, -1):  # farthest copy first, the original last (on top)
        out.alpha_composite(ov, (ox0 + dx * i, oy0 + dy * i))
    out.save(a.out, lossless=True, quality=100, method=6)
    print(json.dumps(dict(dimensions=f"{w}x{h}", origin_shift=[-ox0, -oy0])))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("stats"); s.add_argument("--overlay", required=True); s.add_argument("--cam", type=int, required=True); s.add_argument("--origin", required=True); s.set_defaults(fn=cmd_stats)
    s = sub.add_parser("cutout")
    for k, d in (("--cam", None), ("--gen", None), ("--box", None), ("--out", None)):
        s.add_argument(k, required=True)
    s.add_argument("--threshold", type=float, default=30); s.add_argument("--close", type=int, default=3); s.add_argument("--dilate", type=int, default=2)
    s.add_argument("--feather", type=float, default=1.5); s.add_argument("--scale", type=float, default=1.0); s.add_argument("--grain", type=float, default=3.0)
    s.add_argument("--seed", type=int, default=1); s.add_argument("--origin"); s.set_defaults(fn=cmd_cutout)
    for name, fn in (("retight", cmd_retight), ("relight", cmd_relight)):
        s = sub.add_parser(name); s.add_argument("--id", required=True); s.add_argument("--origin", help="new top-left of the output image on the photo (relight: the output is the old overlay scaled by --scale)"); s.add_argument("--center", help="retight: centre of the output instead of --origin")
        s.add_argument("--out", required=True); s.add_argument("--old-ref", default=PRE_451, help="git ref holding the overlay and ledger from BEFORE #457 moved it (default: the commit just before #457, so the recipe still reproduces after merge)"); s.set_defaults(fn=fn)
        if name == "retight":
            s.add_argument("--scale", type=float, default=1.0); s.add_argument("--grain", type=float, default=2.0); s.add_argument("--lo", type=float, default=10); s.add_argument("--hi", type=float, default=40); s.add_argument("--blur", type=float, default=0.8)
        else:
            s.add_argument("--blur", type=float, default=1.5); s.add_argument("--full", type=float, default=0.6); s.add_argument("--feather", type=float, default=1.5)
            s.add_argument("--strength", type=float, default=1.0); s.add_argument("--scale", type=float, default=1.0); s.add_argument("--edge", type=float, default=0.0); s.add_argument("--window", choices=["ellipse", "vertical"], default="ellipse", help="shape of the soft alpha window; for vertical, --edge is the gaussian sigma as a fraction of the width")
    s = sub.add_parser("tape"); s.add_argument("--overlay", required=True); s.add_argument("--ends", required=True); s.add_argument("--out", required=True)
    s.add_argument("--taper", type=int, default=0); s.add_argument("--clear"); s.add_argument("--tape-w", type=float, default=9); s.add_argument("--tape-h", type=float, default=5); s.add_argument("--tape-rgb", type=lambda v: tuple(int(x) for x in v.split(",")), default=(196, 190, 170)); s.set_defaults(fn=cmd_tape)
    s = sub.add_parser("crack"); s.add_argument("--out", required=True); s.add_argument("--size", type=lambda v: tuple(int(x) for x in v.split("x")), required=True)
    s.add_argument("--seed", type=int, default=7); s.add_argument("--x0", type=float, default=0.5); s.add_argument("--line-rgb", type=lambda v: tuple(int(x) for x in v.split(",")), default=(235, 240, 245)); s.set_defaults(fn=cmd_crack)
    s = sub.add_parser("dot"); s.add_argument("--cam", type=int, required=True); s.add_argument("--center", required=True); s.add_argument("--radius", type=float, default=2.5)
    s.add_argument("--rgb", type=lambda v: tuple(int(x) for x in v.split(",")), default=(8, 8, 10)); s.add_argument("--strength", type=float, default=1.0); s.add_argument("--out", required=True); s.set_defaults(fn=cmd_dot)
    s = sub.add_parser("rimtint"); s.add_argument("--cam", type=int, required=True); s.add_argument("--box", required=True); s.add_argument("--lum", type=float, default=150)
    s.add_argument("--rgb", type=lambda v: tuple(int(x) for x in v.split(",")), default=(150, 225, 160)); s.add_argument("--gain", type=float, default=1.0); s.add_argument("--out", required=True); s.set_defaults(fn=cmd_rimtint)
    s = sub.add_parser("trim"); s.add_argument("--in", dest="inp", required=True); s.add_argument("--cam", type=int, required=True); s.add_argument("--origin", required=True)
    s.add_argument("--margin", type=float, required=True); s.add_argument("--fade", default=""); s.add_argument("--fade-px", type=int, default=10); s.add_argument("--out", required=True); s.set_defaults(fn=cmd_trim)
    s = sub.add_parser("extend"); s.add_argument("--in", dest="inp", required=True); s.add_argument("--step", required=True); s.add_argument("--copies", type=int, default=1); s.add_argument("--out", required=True); s.set_defaults(fn=cmd_extend)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
