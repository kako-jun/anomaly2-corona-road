#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow", "numpy", "scipy", "scikit-image", "pyyaml"]
# ///
"""Monitor frame picture (public/ui/bezel_mon.webp): measure its transparent opening, trace the clip-path, check CSS (#283).

The frame is ONE picture used as `.bezel` background at `background-size: 100% 100%`. Three things must agree, and this
tool is what ties them to the picture's real alpha instead of to hand-copied numbers:

  1. the picture's pixel aspect (W/H) == the `aspect-ratio` that `.bezel` declares (so 100% 100% is an exact, unstretched fit)
  2. the numeric group on `.glass` (--img-w/h, --open-l/t/r/b) == the opening measured from the alpha channel
  3. the `.glass` clip-path polygon == the opening outline (area difference and maximum deviation within 1 picture px)

  measure           print the opening group and its outer bands
  trace             print the polygon (percent of the glass box) traced from the alpha
  apply             rewrite the group and the polygon in src/styles/retro.css from the picture
  check             verify 1-3 against src/styles/retro.css (exit 1 on a mismatch); wired to `npm run check:bezel`, CI, and vitest
  stretch           resample a picture to --height with the same width (premultiplied Lanczos, rim and grain untouched) and save it
  overlays          check that no image anomaly's overlay (alpha > 24) falls on the part of the photo the frame hides (#457); wired to `npm run check:bezel-overlays`
  smooth-corners    smooth the two lower corners of the picture (see cmd_smooth_corners); needs --ref (the original main picture)

Cautions: `apply` REWRITES the tracked src/styles/retro.css, and `stretch --out` / `smooth-corners --out` can overwrite
public/ui/bezel_mon.webp when pointed at it. Work on a copy first, then `apply` and `check`.

Run: `uv run --script scripts/bezel-frame.py check`
"""
import argparse
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage import measure

from stage_dir import STAGE_DIR, pack_path

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "public/ui/bezel_mon.webp"
CSS = ROOT / "src/styles/retro.css"
ALPHA_EDGE = 128
MAX_DEV_PX = 1.0  # polygon vs opening, in picture px
TOLERANCE_PX = 0.6  # Douglas-Peucker simplification of the sub-pixel contour


def load_alpha(path: Path = IMG) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGBA"))[:, :, 3]


def opening_mask(a: np.ndarray) -> np.ndarray:
    """The transparent region connected to the picture centre (the outer rounded corners are transparent too)."""
    lab, _ = ndimage.label(a < ALPHA_EDGE)
    h, w = a.shape
    return lab == lab[h // 2, w // 2]


def opening_box(a: np.ndarray) -> dict:
    ys, xs = np.where(opening_mask(a))
    h, w = a.shape
    # r / b are exclusive edges, so the bands are l, t, w - r, h - b
    return dict(w=w, h=h, l=int(xs.min()), t=int(ys.min()), r=int(xs.max()) + 1, b=int(ys.max()) + 1)


def trace(a: np.ndarray, pad: int) -> list[tuple[float, float]]:
    """Sub-pixel outline of the opening (alpha == 128 level), simplified, in px relative to the glass box (box = opening + pad)."""
    box = opening_box(a)
    field = np.where(ndimage.binary_dilation(opening_mask(a), iterations=3), a, 255).astype(float)
    cs = measure.find_contours(field, ALPHA_EDGE)
    c = max(cs, key=len)
    c = measure.approximate_polygon(c, TOLERANCE_PX)[:-1]
    # contour rows/cols are pixel-centre coordinates: +0.5 gives picture px edges
    pts = [(x + 0.5 - (box["l"] - pad), y + 0.5 - (box["t"] - pad)) for y, x in c]
    # start at the bottom centre and walk the same way the CSS always did (to the left first)
    area = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]))
    gw = box["r"] - box["l"] + 2 * pad
    gh = box["b"] - box["t"] + 2 * pad
    i0 = min(range(len(pts)), key=lambda i: (abs(pts[i][0] - gw / 2) + (gh - pts[i][1]) * 10))
    pts = pts[i0:] + pts[:i0]
    if area > 0:  # make it deterministic: bottom -> left side -> top -> right side (clockwise on screen is area > 0)
        pts = [pts[0]] + pts[1:][::-1]
    return pts


def polygon_css(pts: list[tuple[float, float]], gw: float, gh: float) -> str:
    num = lambda v: f"{v:.3f}".rstrip("0").rstrip(".")  # same text prettier would keep
    rows = [f"{num(x / gw * 100)}% {num(y / gh * 100)}%" for x, y in pts]
    return "polygon(\n    " + ",\n    ".join(rows) + "\n  )"


def parse_css(text: str) -> dict:
    """The LAST `.glass` rule that declares --img-w carries the group and the clip-path; `.bezel` aspect-ratio too."""
    rules = [m for m in re.finditer(r"\.glass\s*\{([^{}]*?--img-w[^{}]*?)\}", text, re.S)]
    if not rules:
        raise SystemExit("no .glass rule with --img-w in retro.css")
    body = rules[-1].group(1)
    out = {}
    for k in ("img-w", "img-h", "open-l", "open-t", "open-r", "open-b", "open-pad"):
        m = re.search(rf"--{k}:\s*([\d.]+)\s*;", body)
        if not m:
            raise SystemExit(f"--{k} missing")
        out[k] = float(m.group(1))
    m = re.search(r"clip-path:\s*polygon\(([^)]*)\)", body)
    if not m:
        raise SystemExit("clip-path polygon missing")
    out["poly"] = [tuple(float(v.strip().rstrip("%")) for v in p.split()) for p in m.group(1).split(",")]
    ratios = re.findall(r"\.bezel\s*\{[^{}]*?aspect-ratio:\s*([\d.]+)\s*/\s*([\d.]+)\s*;", text, re.S)
    out["aspect"] = [(float(a), float(b)) for a, b in ratios]
    return out


def cmd_measure(_):
    a = load_alpha()
    b = opening_box(a)
    print(b)
    print(f"bands (picture px): left {b['l']}, top {b['t']}, right {b['w'] - b['r']}, bottom {b['h'] - b['b']}")
    print(f"picture aspect {b['w']}/{b['h']} = {b['w'] / b['h']:.5f}")


def cmd_trace(_):
    a = load_alpha()
    b = opening_box(a)
    pad = int(parse_css(CSS.read_text())["open-pad"])
    gw, gh = b["r"] - b["l"] + 2 * pad, b["b"] - b["t"] + 2 * pad
    pts = trace(a, pad)
    print(len(pts), "points")
    print(polygon_css(pts, gw, gh))


def cmd_apply(_):
    a = load_alpha()
    b = opening_box(a)
    text = CSS.read_text()
    pad = int(parse_css(text)["open-pad"])
    gw, gh = b["r"] - b["l"] + 2 * pad, b["b"] - b["t"] + 2 * pad
    poly = polygon_css(trace(a, pad), gw, gh)
    m = list(re.finditer(r"\.glass\s*\{([^{}]*?--img-w[^{}]*?)\}", text, re.S))[-1]
    body = m.group(1)
    for k, v in (("img-w", b["w"]), ("img-h", b["h"]), ("open-l", b["l"]), ("open-t", b["t"]), ("open-r", b["r"]), ("open-b", b["b"])):
        body = re.sub(rf"(--{k}:\s*)[\d.]+", rf"\g<1>{v}", body)
    body = re.sub(r"clip-path:\s*polygon\([^)]*\)", lambda _m: "clip-path: " + poly, body)
    CSS.write_text(text[: m.start(1)] + body + text[m.end(1):])
    print("retro.css updated", b)


def cmd_check(_):
    a = load_alpha()
    b = opening_box(a)
    css = parse_css(CSS.read_text())
    errs = []
    for k in ("w", "h", "l", "t", "r", "b"):
        key = {"w": "img-w", "h": "img-h", "l": "open-l", "t": "open-t", "r": "open-r", "b": "open-b"}[k]
        if css[key] != b[k]:
            errs.append(f"--{key} is {css[key]:g} but the picture's alpha gives {b[k]}")
    if not css["aspect"]:
        errs.append(".bezel declares no aspect-ratio")
    for n, d in css["aspect"]:
        if abs(n / d - b["w"] / b["h"]) > 0.001 * (b["w"] / b["h"]):
            errs.append(f".bezel aspect-ratio {n:g}/{d:g} != picture {b['w']}x{b['h']} ({b['w'] / b['h']:.4f})")
    pad = css["open-pad"]
    gw, gh = b["r"] - b["l"] + 2 * pad, b["b"] - b["t"] + 2 * pad
    # rasterise the CSS polygon in picture px (8x supersampled) and compare with the opening
    ss = 8
    img = Image.new("L", (b["w"] * ss, b["h"] * ss), 0)
    ox, oy = b["l"] - pad, b["t"] - pad
    ImageDraw.Draw(img).polygon([((ox + x / 100 * gw) * ss, (oy + y / 100 * gh) * ss) for x, y in css["poly"]], fill=255)
    poly = np.asarray(img.resize((b["w"], b["h"]), Image.BOX)).astype(float) / 255
    op = opening_mask(a).astype(float)
    area_diff = float(np.abs(poly - op).sum())
    edge_len = float((np.hypot(*np.gradient(op))).sum())  # perimeter estimate
    mean_dev = area_diff / max(edge_len, 1)
    # max deviation: distance of any clearly differing pixel to the opening's own edge
    dist_in = ndimage.distance_transform_edt(op > 0.5)
    dist_out = ndimage.distance_transform_edt(op <= 0.5)
    edge_dist = np.where(op > 0.5, dist_in, dist_out)  # px to the nearest pixel of the other side
    wrong = np.abs(poly - op) > 0.5
    max_dev = float(edge_dist[wrong].max()) if wrong.any() else 0.0
    print(f"polygon points {len(css['poly'])}; area diff {area_diff:.0f}px ({area_diff / op.sum() * 100:.4f}% of the opening); "
          f"mean deviation {mean_dev:.3f}px; max deviation {max_dev:.2f}px")
    if max_dev > MAX_DEV_PX:
        errs.append(f"max deviation {max_dev:.2f}px > {MAX_DEV_PX}px")
    if mean_dev > 0.5:
        errs.append(f"mean deviation {mean_dev:.3f}px > 0.5px")
    if errs:
        print("FAIL")
        for e in errs:
            print(" -", e)
        sys.exit(1)
    print("ok")


def cmd_stretch(args):
    im = Image.open(args.src).convert("RGBA")
    a = np.asarray(im).astype(np.float32)
    a[..., :3] *= a[..., 3:4] / 255  # premultiply: no dark/bright fringes at the transparent edges
    w = im.width
    chans = [np.asarray(Image.fromarray(a[..., i], "F").resize((w, args.height), Image.LANCZOS)) for i in range(4)]
    o = np.stack(chans, -1)
    al = np.clip(o[..., 3], 0, 255)
    rgb = np.where(al[..., None] > 0.5, o[..., :3] / np.maximum(al[..., None], 1) * 255, 0)
    out = np.dstack([np.clip(rgb, 0, 255), al]).round().astype(np.uint8)
    Image.fromarray(out, "RGBA").save(args.out, quality=90, alpha_quality=100, method=6)
    print("saved", args.out, w, "x", args.height)


def _ramp(v, a, b):
    return np.clip((v - a) / (b - a), 0, 1)


def cmd_smooth_corners(args):
    """Smooth the two LOWER corners (the opening, the outer silhouette and the visible band widths are not touched; only RGB).

    Two seams were there (#283): (1) the lower inner corners of the recess ("dent") are sharp, because adding the side rims
    overwrote the original rounded corner; the original corner is transplanted from the ORIGINAL main picture (--ref),
    shifted by the rim that was added on each side and by the recess bottom ridge position, blended with a soft mask;
    (2) where the lighter outer side band meets the rounded outer corner there is a hard horizontal step (it is in the
    original picture too); the band is cross-faded into the corner colour over ~18 rows, grain kept.
    """
    cur = np.asarray(Image.open(args.src).convert("RGBA")).astype(np.float32)
    ref = np.asarray(Image.open(args.ref).convert("RGBA")).astype(np.float32)
    H, W = cur.shape[:2]
    Hm, Wm = ref.shape[:2]
    dx = (W - Wm) // 2  # rim added on each side
    ridge_cur, ridge_ref = 82, 78  # px from the bottom edge to the bright ridge line at the recess bottom (cur / ref)
    dy = H - Hm - (ridge_cur - ridge_ref)  # cur y = ref y + dy (bottoms aligned, then the ridge difference)
    yy, xx = np.mgrid[0:H, 0:W]
    sh = ref[np.clip(yy - dy, 0, Hm - 1), np.clip(xx - dx, 0, Wm - 1)]
    ridge = H - ridge_cur
    out = cur.copy()
    for side in "LR":
        d = xx if side == "L" else W - 1 - xx  # distance from this side's outer edge
        m = _ramp(d, 62, 70) * (1 - _ramp(d, 100, 140)) * (1 - _ramp(yy, ridge - 6, ridge + 6)) * _ramp(yy, ridge - 62, ridge - 30)
        m = m * (sh[..., 3] > 200) * (cur[..., 3] > 200)
        # the original recess wall is a little brighter than the re-built one: correct dark recess pixels only
        win = (slice(H - 200, H - 150), slice(90, 130) if side == "L" else slice(W - 130, W - 90))
        off = cur[..., :3][win].mean((0, 1)) - sh[..., :3][win].mean((0, 1))
        lum = ndimage.gaussian_filter(sh[..., :3].mean(2), 3)
        k = np.clip((165 - lum) / 30, 0, 1)[..., None]
        out[..., :3] = out[..., :3] * (1 - m[..., None]) + (sh[..., :3] + off * k) * m[..., None]
    y0 = H - 42  # last row of the straight outer band (the step)
    for side in "LR":
        xs = slice(0, 38) if side == "L" else slice(W - 38, W)
        blk = out[:, xs, :3]
        top, bot = blk[y0 - 6 : y0 - 3].mean(0), blk[y0 + 2 : y0 + 4].mean(0)
        for i, y in enumerate(range(y0 - 3, y0 + 2)):  # drop the bright step line itself
            blk[y] = (1 - (i + 1) / 6) * top + (i + 1) / 6 * bot
        target = blk[y0 + 1 : y0 + 5].mean(0)
        rows = slice(y0 - 30, y0 + 1)
        hf = blk[rows] - ndimage.gaussian_filter(blk[rows], (0, 1.5, 0))
        w = _ramp(np.arange(y0 - 30, y0 + 1), y0 - 18, y0 + 1)
        w = (w * w * (3 - 2 * w))[:, None, None]
        new = (1 - w) * blk[rows] + w * (target[None] + hf)
        vis = out[rows, xs, 3][..., None] > 0
        out[rows, xs, :3] = np.where(vis, new, blk[rows])
    out[..., 3] = cur[..., 3]
    Image.fromarray(np.clip(out, 0, 255).round().astype(np.uint8), "RGBA").save(args.out, quality=90, alpha_quality=100, method=6)
    print("saved", args.out)


# --- #457: anomalies must stay inside the visible opening ---------------------------------------------------------------------
LEDGER = ROOT / f"{STAGE_DIR}/anomalies.yaml"
ALPHA_SOLID = 24          # same threshold as the #457 survey and docs/engine/anomaly-ledger.md
TOLERANCE = 0.0           # % of the overlay's solid pixels allowed under the frame; new anomalies get none (docs/engine/anomaly-ledger.md)
BIG_FRACTION = 1 / 8      # large-area anomalies (a whole wall / floor / ceiling) may run under the frame (docs/engine/anomaly-ledger.md)
# Decided exceptions: the frame covers only an edge of the overlay and the clue stays visible (criteria in the #457 comments). Value = (hidden % at the
# survey, reason); the check only stops them getting worse.
ALLOWED = {
    "AR-01-noren": (22.0, "#457: 縁がかかるだけ（差分で重み付けした隠れ 20%・暗さ 0.25）。主要部は見える"),
    "AR-02-wall-bird-gone": (30.0, "#457: 縁がかかるだけ（重み付け 22%・暗さ 0.43）。主要部は見える"),
    "AR-04-tote-bag": (27.5, "#457: 縁がかかるだけ（重み付け 31%・暗さ 0.31）。主要部は見える"),
    "AR-04-randoseru-red": (25.0, "#457: 縁がかかるだけ（重み付け 23%・暗さ 0.52）。主要部は見える"),
}
# The 25 anomalies #457 moved (and any new one whose author adds its id here after `scripts/bezel-relocate.py stats` passes) must also keep
# 8 px clearance to the hidden area and a mean vignette darkness under 0.55 on the visible part. Other entries are checked for hidden % only.
MIN_CLEARANCE = 8.0
MAX_DARK = 0.55
STRICT = {
    "AR-01-container-origami", "AR-01-floor-light-orphan", "AR-01-milk-bottle-crate", "AR-02-flower-ornament",
    "AR-02-tanabata-paper-chain", "AR-02-tricycle", "AR-03-shutter-raised", "AR-03-shutter-faded-poster", "AR-03-tube-light-bent",
    "AR-04-left-edge-eyes", "AR-04-wall-small-door", "AR-04-wall-plaster-peel", "AR-04-thermos", "AR-05-green-lamp-rim",
    "AR-05-floor-glare-backside", "AR-06-blue-pinwheel", "AR-06-ceiling-balloons", "AR-06-leaf-shadows-aligned",
    "AR-06-wall-gecko", "AR-07-paper-airplane-ceiling", "AR-07-glass-crack", "AR-08-ceiling-light-inverse", "AR-08-vent-paper-plug",
}

# Entries made before #457 whose overlay already touches the hidden edge by a little (the survey's "縁がかかる(識別可)" and "5%未満" rows: the clue stays
# visible, so they were not moved). Each value is its hidden % at the survey; the check only stops them getting worse. Do NOT add new anomalies here.
LEGACY: dict[str, float] = {
    "AR-01-ceiling-fan-showa": 2.6,
    "AR-01-door-ajar": 18.8,
    "AR-01-power-bank": 1.9,
    "AR-01-red-rubber-ball": 2.9,
    "AR-02-fluorescent-half-off": 18.0,
    "AR-02-maroon-cushion": 3.7,
    "AR-02-shop-reopens": 10.6,
    "AR-03-amber-lamp-glow": 7.3,
    "AR-03-insect-cage": 16.7,
    "AR-03-kerosene-heater": 12.4,
    "AR-03-shutter-wave": 2.9,
    "AR-03-wash-tub": 14.7,
    "AR-04-ceiling-balloon": 0.2,
    "AR-04-red-telephone": 0.7,
    "AR-04-shadow-behind-camera": 19.5,
    "AR-05-aisle-light-streak": 15.5,
    "AR-05-baseball-glove": 9.5,
    "AR-05-ceiling-shirt": 0.5,
    "AR-05-duplicate-light": 9.5,
    "AR-05-floor-child-shadow": 3.2,
    "AR-05-paper-streamers": 0.2,
    "AR-05-sign-digit-missing": 2.5,
    "AR-06-feet-at-edge": 8.4,
    "AR-06-fluorescent-tag": 5.1,
    "AR-06-red-bucket": 0.2,
    "AR-06-teru-teru-bozu": 0.2,
    "AR-06-tin-planter": 13.4,
    "AR-07-crane": 0.4,
    "AR-07-tile-mirror": 2.5,
    "AR-08-bag": 19.1,
    "AR-08-ceiling-hole-upside-corridor": 17.8,
    "AR-08-hanten-floor": 13.0,
    "AR-08-n1": 0.1,
    "AR-08-n2": 7.7,
    "AR-08-n3": 3.6,
    "AR-08-n6": 0.6,
}


def visible_mask(w: int, h: int) -> np.ndarray:
    """1 where the photo (w x h px, `object-fit: cover` in the frame's glass) shows through the clip-path opening, 0 where the frame hides it."""
    css = parse_css(CSS.read_text())
    pad = css["open-pad"]
    gw, gh = css["open-r"] - css["open-l"] + 2 * pad, css["open-b"] - css["open-t"] + 2 * pad
    s = max(gw / w, gh / h)
    ss = 4
    img = Image.new("L", (w * ss, h * ss), 0)
    pts = [(((x / 100 * gw - gw / 2) / s + w / 2) * ss, ((y / 100 * gh - gh / 2) / s + h / 2) * ss) for x, y in css["poly"]]
    ImageDraw.Draw(img).polygon(pts, fill=255)
    return np.asarray(img.resize((w, h), Image.BOX)).astype(float) / 255


def dark_map(w: int, h: int) -> np.ndarray:
    """0..1 darkening of the glass by `.vignette` (radial 45%->100%, black 0.55) and `.glass::before` (ellipse 72% 68%, 52%->82%->100% = 0/0.3/0.6)."""
    css = parse_css(CSS.read_text())
    pad = css["open-pad"]
    gw, gh = css["open-r"] - css["open-l"] + 2 * pad, css["open-b"] - css["open-t"] + 2 * pad
    s = max(gw / w, gh / h)
    yy, xx = np.mgrid[0:h, 0:w]
    fx = ((xx + .5 - w / 2) * s + gw / 2) / gw
    fy = ((yy + .5 - h / 2) * s + gh / 2) / gh
    r1 = np.sqrt(((fx - .5) / .5) ** 2 + ((fy - .5) / .5) ** 2) / np.sqrt(2)
    d1 = 0.55 * np.clip((r1 - .45) / .55, 0, 1)
    r2 = np.sqrt(((fx - .5) / .72) ** 2 + ((fy - .5) / .68) ** 2)
    d2 = np.interp(r2, [.52, .82, 1.0], [0, .3, .6])
    return 1 - (1 - d1) * (1 - d2)


def cmd_overlays(_):
    import yaml
    from PIL import Image as _I

    entries = yaml.safe_load(LEDGER.read_text())["anomalies"]
    masks, dists, bad, rows, seen = {}, {}, [], 0, set()
    for e in entries:
        if e.get("kind", "image") != "image" or e.get("status", "produced") != "produced" or not e.get("overlay"):
            continue
        base = _I.open(ROOT / pack_path(e["base_photo"]))
        w, h = base.size
        if (w, h) not in masks:
            masks[(w, h)] = visible_mask(w, h)
        ox, oy = [int(v) for v in re.findall(r"-?\d+", e["overlay_origin"])[:2]]
        a = np.asarray(_I.open(ROOT / pack_path(e["overlay"])).convert("RGBA"))[:, :, 3] > ALPHA_SOLID
        full = np.zeros((h, w), bool)
        x0, y0, x1, y1 = max(ox, 0), max(oy, 0), min(ox + a.shape[1], w), min(oy + a.shape[0], h)
        if x1 > x0 and y1 > y0:
            full[y0:y1, x0:x1] = a[y0 - oy : y1 - oy, x0 - ox : x1 - ox]
        n = int(full.sum())
        if not n:
            continue
        rows += 1
        seen.add(e["id"])
        ys, xs = np.where(full)
        big = (xs.max() + 1 - xs.min()) * (ys.max() + 1 - ys.min()) >= w * h * BIG_FRACTION
        hidden = 100 * float((full & (masks[(w, h)] < 0.5)).sum()) / n
        if e["id"] in STRICT:
            if (w, h) not in dists:
                dists[(w, h)] = (ndimage.distance_transform_edt(masks[(w, h)] >= 0.5), dark_map(w, h))
            dist, dark = dists[(w, h)]
            vis = full & (masks[(w, h)] >= 0.5)
            clr = float(dist[full].min())
            dk = float(dark[vis].mean()) if vis.any() else 1.0
            if hidden > 0 or clr < MIN_CLEARANCE or dk >= MAX_DARK:
                bad.append((e["id"], hidden, f"strict (moved in #457): hidden {hidden:.1f}% (must be 0), clearance {clr:.1f}px (>= {MIN_CLEARANCE:g}), mean vignette darkness {dk:.3f} (< {MAX_DARK})"))
            continue
        if big:
            if "大面積" not in (e.get("note") or ""):
                bad.append((e["id"], hidden, "its bbox is a large-area size (>= 1/8 of the photo) but the note does not say 大面積: write it, or move the anomaly inside the opening"))
            continue
        if e["id"] in ALLOWED:
            cap, _why = ALLOWED[e["id"]]
            if hidden > cap + 0.5:
                bad.append((e["id"], hidden, f"decided exception, frozen at {cap}% (it must not get worse)"))
            continue
        if e["id"] in LEGACY:
            if hidden > LEGACY[e["id"]] + 0.5:
                bad.append((e["id"], hidden, f"older entry, frozen at {LEGACY[e['id']]}% (it must not get worse)"))
        elif hidden > TOLERANCE:
            bad.append((e["id"], hidden, "new/moved entry: no pixel may fall under the frame"))
    print(f"{rows} image anomalies checked: {len(seen & set(STRICT))} moved in #457 (strict), large-area ones (note must say 大面積), {len(seen & set(ALLOWED))} decided exceptions and {len(seen & set(LEGACY))} older entries (both frozen at their #457 survey value), the rest hidden 0%")
    if bad:
        print("FAIL: overlay pixels fall on the area the monitor frame hides (move them inside the opening; docs/engine/anomaly-ledger.md 'モニター枠の隠れ領域に置かない'):")
        for i, hpc, why in bad:
            print(f" - {i}: {hpc:.1f}% hidden ({why})")
        sys.exit(1)
    print("ok")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    for n, f in (("measure", cmd_measure), ("trace", cmd_trace), ("apply", cmd_apply), ("check", cmd_check), ("overlays", cmd_overlays)):
        sub.add_parser(n).set_defaults(fn=f)
    s = sub.add_parser("stretch")
    s.add_argument("--src", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--height", type=int, required=True)
    s.set_defaults(fn=cmd_stretch)
    c = sub.add_parser("smooth-corners")
    c.add_argument("--src", required=True)
    c.add_argument("--ref", required=True, help="the ORIGINAL main picture (git show origin/main:public/ui/bezel_mon.webp)")
    c.add_argument("--out", required=True)
    c.set_defaults(fn=cmd_smooth_corners)
    args = p.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
