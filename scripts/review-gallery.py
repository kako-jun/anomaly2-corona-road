#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow", "numpy", "pyyaml"]
# ///
"""Build a static review gallery of every image anomaly composited onto its baseline photo (Issue #14).

Machine checks cannot judge seams or clipped shapes, so a human flips through the composited result and marks OK / NG.
Usage and the surrounding workflow: docs/engine/anomaly-ledger.md ("ワークフロー" > レビュー用ギャラリー).

    uv run scripts/review-gallery.py [--out review-gallery-out]   # then open <out>/index.html
    uv run scripts/review-gallery.py --sprite [--out DIR] [--quality 80]   # 1 anomaly = 1 WebP sprite (for artifact publishing)
    uv run scripts/review-gallery.py --selftest

Entries without an overlay (feed_glitch etc.) are skipped and counted; entries that declare an overlay but fail (missing or
unreadable file, bbox outside the frame) are skipped with a per-id warning and counted separately.
"""
import argparse
import html
import json
import os
import re
import sys
import time

import numpy as np
import yaml
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stage_dir import STAGE_DIR, pack_path  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
GALLERY_VERSION = "v1"
TARGET_LONG = 560  # long side of a card image, px
MAX_UPSCALE = 8.0
FULL_WIDTH = 480  # width of the whole-frame view (scale check against doors, tiles, ...)
_ORIGIN_RE = re.compile(r"\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)")


def composite(base, overlay, origin):
    """Plain alpha-over of an RGBA overlay on an RGB base at origin (x, y), clipped to the base. Returns RGB Image."""
    out = base.convert("RGBA")
    layer = Image.new("RGBA", out.size, (0, 0, 0, 0))
    layer.paste(overlay.convert("RGBA"), origin)
    return Image.alpha_composite(out, layer).convert("RGB")


def alpha_bbox(overlay, origin, size):
    """Bounding box (x1,y1,x2,y2) of alpha>0 in base coordinates, clipped to the base; falls back to the whole overlay."""
    a = np.asarray(overlay.convert("RGBA"))[:, :, 3]
    ys, xs = np.nonzero(a)
    if len(xs) == 0:
        box = (0, 0, overlay.width, overlay.height)
    else:
        box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    x1, y1 = max(0, box[0] + origin[0]), max(0, box[1] + origin[1])
    x2, y2 = min(size[0], box[2] + origin[0]), min(size[1], box[3] + origin[1])
    return (x1, y1, x2, y2) if x2 > x1 and y2 > y1 else None


def crop_box(bbox, size):
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    m = max(40, int(round(0.6 * max(w, h))))
    return (max(0, bbox[0] - m), max(0, bbox[1] - m), min(size[0], bbox[2] + m), min(size[1], bbox[3] + m))


def diff_image(base, comp, gain=8):
    d = np.abs(np.asarray(base.convert("RGB"), dtype=np.int16) - np.asarray(comp.convert("RGB"), dtype=np.int16))
    d = np.clip(d.max(axis=2) * gain, 0, 255).astype(np.uint8)
    return Image.fromarray(d, "L").convert("RGB")


def full_view(comp, bbox, width=FULL_WIDTH):
    """The whole camera frame (composited) scaled to `width`, with a thin frame around the overlay bbox: for judging scale."""
    k = width / comp.width
    img = scaled(comp, k)
    ImageDraw.Draw(img).rectangle([bbox[0] * k - 1, bbox[1] * k - 1, bbox[2] * k, bbox[3] * k], outline=(255, 40, 40), width=1)
    return img


def scaled(img, scale):
    if abs(scale - 1) < 1e-6:
        return img
    return img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)


SPRITE_GAP = 4  # dark gap between panels so lossy compression and fractional CSS sampling do not bleed neighbours


def pack_sprite(panels, gap=SPRITE_GAP):
    """Lay panels (dict key -> RGB Image) side by side, top-aligned. Returns (sheet, {key: [x, y, w, h]})."""
    W = sum(p.width for p in panels.values()) + gap * (len(panels) - 1)
    H = max(p.height for p in panels.values())
    sheet = Image.new("RGB", (W, H), (22, 22, 22))
    layout, x = {}, 0
    for k, img in panels.items():
        sheet.paste(img.convert("RGB"), (x, 0))
        layout[k] = [x, 0, img.width, img.height]
        x += img.width + gap
    return sheet, layout


def json_for_script(obj):
    """JSON safe to embed inside <script>: no raw "<" (so "</script>" and "<!--" cannot occur) and no U+2028/U+2029."""
    return json.dumps(obj, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def classify_skip(e):
    """Why an entry has no card before any image is read. Returns None when it looks buildable, "undeclared" (no overlay
    declared), or "declared-failed: <cause>" with the cause: origin undeclared / base_photo undeclared / overlay file missing /
    base_photo file missing."""
    if not e.get("overlay"):
        return "undeclared"
    if not _ORIGIN_RE.fullmatch(str(e.get("overlay_origin") or "").strip()):
        return "declared-failed: overlay_origin missing or malformed"
    bp = e.get("base_photo")
    if not bp:
        return "declared-failed: base_photo not declared"
    if not os.path.isfile(os.path.join(ROOT, pack_path(e["overlay"]))):
        return "declared-failed: overlay file not found"
    if not os.path.isfile(os.path.join(ROOT, pack_path(bp))):
        return "declared-failed: base_photo file not found"
    return None


def load_entries():
    with open(os.path.join(ROOT, STAGE_DIR, "anomalies.yaml"), encoding="utf-8") as f:
        return yaml.safe_load(f)["anomalies"]


def build(out_dir, sprite=False, quality=80):
    t0 = time.time()
    os.makedirs(os.path.join(out_dir, "img"), exist_ok=True)
    entries = load_entries()
    bases, cards = {}, []
    undeclared, failed = [], []  # failed: (id, reason) for entries that declare an overlay but cannot be built

    def fail(eid, why):
        failed.append((eid, why))
        print(f"WARNING: {eid}: overlay declared but skipped ({why})")

    for e in entries:
        eid, ov, org, bp = e.get("id"), e.get("overlay"), e.get("overlay_origin"), e.get("base_photo")
        why = classify_skip(e)
        if why == "undeclared":
            undeclared.append(eid)
            continue
        if why:
            fail(eid, why.split(": ", 1)[1])
            continue
        m = _ORIGIN_RE.fullmatch(str(org).strip())
        ovp = os.path.join(ROOT, pack_path(ov))
        bpp = os.path.join(ROOT, pack_path(bp))
        try:
            overlay = Image.open(ovp)
            overlay.load()
            if bpp not in bases:
                bases[bpp] = Image.open(bpp).convert("RGB")
        except Exception as ex:
            fail(eid, f"image unreadable: {ex}")
            continue
        base = bases[bpp]
        origin = (int(m.group(1)), int(m.group(2)))
        bbox = alpha_bbox(overlay, origin, base.size)
        if bbox is None:
            fail(eid, "bbox outside the frame")
            continue
        comp = composite(base, overlay, origin)
        cb = crop_box(bbox, base.size)
        scale = min(MAX_UPSCALE, TARGET_LONG / max(cb[2] - cb[0], cb[3] - cb[1]))
        n = len(cards) + 1
        files = {}
        panels = {"o": scaled(base.crop(cb), scale), "c": scaled(comp.crop(cb), scale),
                  "d": scaled(diff_image(base, comp).crop(cb), scale), "f": full_view(comp, bbox)}
        if sprite:
            sheet, layout = pack_sprite(panels)
            name = f"img/{n:03d}.webp"
            path = os.path.join(out_dir, name)
            sheet.save(path, "WEBP", quality=quality, method=4)
            with Image.open(path) as chk:
                assert chk.size == sheet.size, (path, chk.size, sheet.size)
            files = {"s": name, "sz": list(sheet.size), "p": layout}
        else:
            for key in ("o", "c", "d"):
                name = f"img/{n:03d}_{key}.webp"
                lossless = key == "d"  # tiny differences must not be polluted by compression noise
                panels[key].save(os.path.join(out_dir, name), "WEBP", **({"lossless": True} if lossless else {"quality": 88}))
                files[key] = name
            name = f"img/{n:03d}_f.webp"
            panels["f"].save(os.path.join(out_dir, name), "WEBP", quality=85)
            files["f"] = name
        cat = e.get("category")
        cam = re.search(r"\d+", str(e.get("camera_id", "")))
        cards.append({"n": n, "id": eid, "cam": int(cam.group()) if cam else 0,
                      "cat": ", ".join(cat) if isinstance(cat, list) else str(cat or ""),
                      "size": f"{bbox[2]-bbox[0]}x{bbox[3]-bbox[1]}", **({"s": files["s"], "sz": files["sz"], "p": files["p"]} if sprite else {"f": files})})
    with open(os.path.join(out_dir, "index.html"), "w", encoding="utf-8") as f:
        f.write((SPRITE_HTML if sprite else HTML).replace("__DATA__", json_for_script(cards)).replace("__VER__", GALLERY_VERSION)
                .replace("__STAGE__", html.escape(STAGE_DIR))
                .replace("__STAGEJS__", json_for_script(STAGE_DIR)))
    total = sum(os.path.getsize(os.path.join(dp, fn)) for dp, _, fns in os.walk(out_dir) for fn in fns)
    print(f"cards: {len(cards)} / entries: {len(entries)}; skipped: {len(undeclared)} no overlay declared, "
          f"{len(failed)} declared but failed")
    if undeclared:
        print("  no overlay declared: " + ", ".join(undeclared[:8]) + (" ..." if len(undeclared) > 8 else ""))
    for eid, why in failed:
        print(f"  declared but failed: {eid} ({why})")
    print(f"images: {len(cards) * (1 if sprite else 4)}; files: {sum(len(fns) for _, _, fns in os.walk(out_dir))}; size: {total / 1e6:.1f} MB; time: {time.time() - t0:.1f}s")
    print(f"open: {os.path.abspath(os.path.join(out_dir, 'index.html'))}")


def selftest():
    base = Image.new("RGB", (100, 80), (10, 20, 30))
    ov = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
    for x in range(2, 8):
        for y in range(2, 8):
            ov.putpixel((x, y), (200, 100, 50, 255))
    ov.putpixel((0, 0), (255, 255, 255, 128))
    comp = composite(base, ov, (20, 30))
    assert comp.getpixel((25, 35)) == (200, 100, 50), comp.getpixel((25, 35))
    assert comp.getpixel((50, 50)) == (10, 20, 30)
    assert comp.getpixel((20, 30)) == (133, 138, 143), comp.getpixel((20, 30))  # 50% white over base
    assert alpha_bbox(ov, (20, 30), base.size) == (20, 30, 28, 38)
    assert alpha_bbox(ov, (-50, -50), base.size) is None
    assert crop_box((20, 30, 28, 38), base.size) == (0, 0, 68, 78)  # margin 40 (> 60% of 8)
    assert diff_image(base, comp).getpixel((50, 50)) == (0, 0, 0)
    assert diff_image(base, comp).getpixel((25, 35))[0] == 255
    fv = full_view(comp, (20, 30, 28, 38), width=50)
    assert fv.size == (50, 40) and fv.getpixel((9, 14)) == (255, 40, 40) and fv.getpixel((40, 30)) == (10, 20, 30)
    js = json_for_script([{"id": "</script><!--\u2028x"}])
    assert "<" not in js and "\u2028" not in js and json.loads(js)[0]["id"] == "</script><!--\u2028x", js
    assert classify_skip({"id": "x"}) == "undeclared"
    assert "overlay_origin" in classify_skip({"id": "x", "overlay": "stage/nope.webp"})
    assert "base_photo not declared" in classify_skip({"id": "x", "overlay": "stage/nope.webp", "overlay_origin": "(1,2)"})
    assert "overlay file not found" in classify_skip({"id": "x", "overlay": "stage/nope.webp", "overlay_origin": "(1,2)", "base_photo": "stage/nope.webp"})
    assert "base_photo file not found" in classify_skip({"id": "x", "overlay": os.path.relpath(__file__, ROOT), "overlay_origin": "(1,2)", "base_photo": "stage/nope.webp"})
    import tempfile
    pans = {"o": Image.new("RGB", (30, 20), (200, 0, 0)), "c": Image.new("RGB", (30, 20), (0, 200, 0)),
            "d": Image.new("RGB", (30, 20), (0, 0, 200)), "f": Image.new("RGB", (48, 36), (250, 250, 0))}
    pans["c"].putpixel((3, 4), (1, 2, 3))
    sheet, lay = pack_sprite(pans)
    assert sheet.size == (30 * 3 + 48 + SPRITE_GAP * 3, 36), sheet.size
    with tempfile.TemporaryDirectory() as td:
        fp = os.path.join(td, "s.webp")
        sheet.save(fp, "WEBP", lossless=True)
        back = Image.open(fp).convert("RGB")
        assert back.size == sheet.size
        for k, (x, y, w, h) in lay.items():
            assert (w, h) == pans[k].size and x + w <= sheet.width and y + h <= sheet.height, (k, lay[k])
            assert back.crop((x, y, x + w, y + h)).tobytes() == pans[k].tobytes(), k
        assert lay["c"][0] == 30 + SPRITE_GAP and back.getpixel((lay["c"][0] + 3, 4)) == (1, 2, 3)
        assert back.getpixel((30, 5)) == (22, 22, 22)  # gap
    for ph in ("__DATA__", "__VER__", "__STAGE__", "__STAGEJS__"):
        assert ph in SPRITE_HTML, ph
    m = re.search(r'<meta name="claude:search" content="([^"]*)"', SPRITE_HTML)
    assert m and len(m.group(1)) < 600
    print("selftest ok")


HTML = r"""<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>anomaly review gallery (__STAGE__)</title>
<style>
body{margin:0;background:#161616;color:#ddd;font:14px/1.4 system-ui,sans-serif}
header{position:sticky;top:0;z-index:5;background:#222;padding:8px 12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-bottom:1px solid #444}
header button,header select,.card button{background:#333;color:#eee;border:1px solid #555;border-radius:4px;padding:5px 10px;font:inherit;cursor:pointer}
#counts b{margin-right:8px}
#grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,760px),1fr));gap:10px;padding:10px}
/* header is ~93px tall at 390px width; keep focused cards clear of it */
.card{scroll-margin-top:104px;background:#232323;border:2px solid #333;border-radius:6px;padding:8px}
.card[data-j=ok]{border-color:#3a8f3a}.card[data-j^=ng]{border-color:#c33}
.card[hidden]{display:none}
.meta{font-size:12px;color:#aaa;word-break:break-all}
.meta b{color:#fff}
.body{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:6px;flex:1 1 340px}.full{flex:1 1 300px;margin:0}.full img{width:100%;height:auto;display:block}
.pair figure{margin:0}.pair figcaption{font-size:11px;color:#999}
.stack{position:relative;line-height:0;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.stack img{width:100%;height:auto;display:block}
.stack img.alt{position:absolute;left:0;top:0;opacity:0}
.stack img.alt[hidden]{display:none}
.stack:hover img.alt.orig,.stack.hold img.alt.orig{opacity:1}
.card[data-edge="1"] .stack img.comp{opacity:0}
.card[data-edge="1"] img.diff{opacity:1}
.card[data-edge="1"] .stack:hover img.alt.orig{opacity:0}
.btns{display:flex;gap:6px}
.btns button{flex:1}
.btns .ok.on{background:#2d6b2d}.btns .ng.on{background:#8a2020}.btns button{flex:1 1 auto}
.card:focus{outline:2px solid #6af}
#help{color:#888;font-size:12px}#help summary{cursor:pointer}
</style></head><body>
<header>
<span id="counts"></span>
<select id="cam"><option value="">camera: all</option></select>
<select id="flt"><option value="">all</option><option value="ng">NG (any)</option><option value="ng:edge">NG: edge</option><option value="ng:size">NG: size</option><option value="ng:other">NG: other</option><option value="und">undecided only</option></select>
<button id="copy">copy NG ids + reason</button><span id="msg"></span>
<details id="help"><summary>keys</summary><span style="color:#888;font-size:12px">card focus: j=OK 1=NG:edge 2=NG:size 3=NG:other u=clear e=edge (hover/long-press the right image = original)</span></details>
</header>
<div id="grid"></div>
<script>
const DATA=__DATA__, KEY="anomaly-review-gallery-__VER__-"+__STAGEJS__;
let J={};try{J=JSON.parse(localStorage.getItem(KEY)||"{}")}catch(e){}
const grid=document.getElementById("grid");
function save(){try{localStorage.setItem(KEY,JSON.stringify(J))}catch(e){}}
function mk(t,c,x){const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function fig(cap,f,withAlt){const g=mk("figure");const s=mk("div","stack");
  if(withAlt){const a=mk("img","comp");a.src=f.c;a.loading="lazy";a.alt=cap;s.append(a);
    const o=mk("img","alt orig");o.src=f.o;o.loading="lazy";o.alt="original";s.append(o);
    const d=mk("img","alt diff");d.src=f.d;d.loading="lazy";d.alt="diff x8";s.append(d);
    let t=null;s.addEventListener("touchstart",()=>{t=setTimeout(()=>s.classList.add("hold"),350)},{passive:true});
    const end=()=>{clearTimeout(t);s.classList.remove("hold")};
    s.addEventListener("touchend",end);s.addEventListener("touchcancel",end);s.addEventListener("touchmove",end,{passive:true});
    s.addEventListener("contextmenu",e=>e.preventDefault());
  }else{const a=mk("img");a.src=f.o;a.loading="lazy";a.alt=cap;s.append(a)}
  g.append(s,mk("figcaption","",cap));return g}
const cards={};
DATA.forEach(d=>{
  const c=mk("div","card");c.tabIndex=0;c.dataset.n=d.n;c.dataset.cam=d.cam;
  const m=mk("div","meta");const b=mk("b","","#"+d.n+" "+d.id);m.append(b,document.createElement("br"),"CAM"+d.cam+" / "+d.cat+" / "+d.size+"px");
  const p=mk("div","pair");p.append(fig("original",d.f,false),fig("composited (hover = original)",d.f,true));
  const fl=mk("figure","full");const fi=mk("img");fi.src=d.f.f;fi.loading="lazy";fi.alt="whole frame, red box = overlay";
  fl.append(fi,mk("figcaption","","whole frame (scale check; red box = overlay)"));
  const body=mk("div","body");body.append(p,fl);
  const bt=mk("div","btns");
  const ok=mk("button","ok","OK (j)"),ed=mk("button","edge","edge view (e)");
  ok.onclick=()=>set(d.id,"ok");
  bt.append(ok);
  [["ng:edge","NG:縁 (1)"],["ng:size","NG:サイズ (2)"],["ng:other","NG:その他 (3)"]].forEach(([v,l])=>{
    const b=mk("button","ng",l);b.dataset.v=v;b.onclick=()=>set(d.id,v);bt.append(b)});
  bt.append(ed);
  ed.onclick=()=>{c.dataset.edge=c.dataset.edge==="1"?"":"1"};
  c.append(m,body,bt);
  c.addEventListener("keydown",e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const k={j:"ok",1:"ng:edge",2:"ng:size",3:"ng:other",u:""}[e.key];
    if(k!==undefined)set(d.id,k);else if(e.key==="e")ed.click()});
  cards[d.id]=c;grid.append(c)});
function set(id,v){if(v)J[id]=v;else delete J[id];save();
  const c=cards[id],vis=DATA.map(d=>cards[d.id]).filter(x=>!x.hidden),i=vis.indexOf(c);
  render();
  if(c.hidden){const nx=vis.slice(i+1).concat(vis.slice(0,i)).find(x=>!x.hidden);if(nx){nx.focus();nx.scrollIntoView({block:"nearest"})}else flt.focus()}}  // no visible card left: keys are bound per card, so park focus on the filter bar
const camSel=document.getElementById("cam"),flt=document.getElementById("flt");
[...new Set(DATA.map(d=>d.cam))].sort((a,b)=>a-b).forEach(n=>{const o=mk("option","","CAM"+n);o.value=n;camSel.append(o)});
function render(){let ok=0,ng=0;
  DATA.forEach(d=>{const c=cards[d.id],j=J[d.id]||"";if(j==="ok")ok++;if(j.startsWith("ng"))ng++;
    c.dataset.j=j;c.querySelector(".ok").classList.toggle("on",j==="ok");c.querySelectorAll(".ng").forEach(b=>b.classList.toggle("on",b.dataset.v===j));
    const f=flt.value;c.hidden=!((!camSel.value||camSel.value==d.cam)&&(!f||(f==="ng"&&j.startsWith("ng"))||f===j||(f==="und"&&!j)))});
  document.getElementById("counts").innerHTML="<b>OK "+ok+"</b><b>NG "+ng+"</b><b>undecided "+(DATA.length-ok-ng)+"</b>/ "+DATA.length}
camSel.onchange=flt.onchange=render;
document.getElementById("copy").onclick=async()=>{
  const R={"ng:edge":"縁","ng:size":"サイズ","ng:other":"その他"};
  const t=DATA.filter(d=>(J[d.id]||"").startsWith("ng")).map(d=>d.id+"\t"+(R[J[d.id]]||"その他")).join("\n");const msg=document.getElementById("msg");
  try{await navigator.clipboard.writeText(t)}catch(e){const a=document.createElement("textarea");a.value=t;document.body.append(a);a.select();document.execCommand("copy");a.remove()}
  msg.textContent=" copied "+(t?t.split("\n").length:0)+" ids";setTimeout(()=>msg.textContent="",2500)};
render();
</script></body></html>
"""

SPRITE_HTML = r"""<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>異変レビューギャラリー (__STAGE__)</title>
<meta name="claude:search" content="ゲームの「異変」画像を元写真に合成した見た目を、スマホで1枚ずつめくって OK / NG（縁・サイズ・その他）に仕分けする確認用ページ。タップで元写真と合成後を切り替え、NG にはひとことを添えられる。最後に NG だけの報告用テキストをコピーして会話に貼れる。別名: 異変レビュー、仕分けギャラリー、anomaly review gallery。">
<style>
*{box-sizing:border-box}
body{margin:0;background:#141414;color:#e4e4e4;font:15px/1.4 system-ui,sans-serif;padding-bottom:84px;-webkit-tap-highlight-color:transparent}
button,select,input,textarea{font:inherit;color:#eee}
button{background:#333;border:1px solid #555;border-radius:8px;cursor:pointer}
header{position:sticky;top:0;z-index:5;background:#1f1f1f;padding:6px 10px;border-bottom:1px solid #444}
.top{display:flex;align-items:center;gap:8px}
.big{font-size:22px;font-weight:700}
.top .sp{flex:1}
#viewbtn{min-height:36px;padding:0 12px}
#idl{font-size:18px;font-weight:700;color:#fff;word-break:break-all}
#meta,#prog{font-size:13px;color:#aaa}
#prog b{margin-right:10px;color:#ddd}
#hint{background:#264a73;color:#fff;padding:8px 10px;margin:8px 10px 0;border-radius:8px;display:flex;gap:8px;align-items:center}
#hint span{flex:1}
#hint button{min-height:34px;padding:0 10px}
#hint[hidden],#cardview[hidden],#gridview[hidden],#toast[hidden],.gcell[hidden],.cardonly[hidden]{display:none}
.cut{background-repeat:no-repeat;background-color:#000;aspect-ratio:var(--ar);width:min(100%,calc(44vh * var(--ar)));margin:0 auto;display:block}
#cardview{padding:8px 10px}
#viewer{position:relative;user-select:none;-webkit-user-select:none;touch-action:manipulation;cursor:pointer;border:3px solid #333;border-radius:4px}
#viewer[data-m=o]{border-color:#c90}#viewer[data-m=d]{border-color:#69f}
#badge{position:absolute;left:6px;top:6px;background:rgba(0,0,0,.7);padding:2px 8px;border-radius:6px;font-size:14px;font-weight:700;pointer-events:none}
.sub{display:flex;gap:8px;margin:6px 0;align-items:center;font-size:13px;color:#999}
.sub button{min-height:36px;padding:0 12px}
#fullp{border:1px solid #444}
.sub .sp2{flex:1}
.cap{font-size:12px;color:#888;margin:2px 0 8px}
#note{width:100%;min-height:44px;padding:8px 10px;background:#222;border:1px solid #555;border-radius:8px;margin:6px 0}
.judge{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0}
.judge button{min-height:52px;font-size:17px;font-weight:700}
.judge .ok{background:#245c24;border-color:#3a8f3a}.judge .ng{background:#5c2424;border-color:#a33}
.judge button.on{outline:3px solid #fff}
nav{position:fixed;left:0;right:0;bottom:0;z-index:6;display:flex;gap:8px;padding:8px 10px;background:#1f1f1f;border-top:1px solid #444}
nav button{flex:1;min-height:56px;font-size:18px;font-weight:700}
#gridview{padding:8px 10px}
#gtools{margin-bottom:8px}#gtools select{min-height:40px;background:#333;border:1px solid #555;border-radius:8px;padding:0 8px;margin-right:6px}
#ggrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.gcell{border:3px solid #333;border-radius:6px;background:#1c1c1c;padding:3px;cursor:pointer;color:#ddd;text-align:left}
.gcell[data-j=ok]{border-color:#3a8f3a}.gcell[data-j^=ng]{border-color:#c33}
.gcell .cut{width:100%}.gcell small{display:block;font-size:11px;word-break:break-all}
#report{padding:12px 10px;border-top:2px solid #444;margin-top:12px}
#report h2{font-size:17px;margin:0 0 6px}
#rta{width:100%;height:160px;background:#101010;border:1px solid #555;border-radius:8px;padding:8px;font:12px/1.4 ui-monospace,monospace;white-space:pre}
#copy{min-height:48px;padding:0 18px;font-weight:700;background:#245c24;margin:6px 0}
#toast{position:fixed;left:50%;transform:translateX(-50%);bottom:90px;background:rgba(0,0,0,.85);padding:8px 14px;border-radius:8px;z-index:9}
</style></head><body>
<header>
<div class="top"><span class="big" id="pos"></span><span class="sp"></span><button id="viewbtn">一覧</button></div>
<div id="idl" class="cardonly"></div><div id="meta" class="cardonly"></div>
<div id="prog"></div>
</header>
<div id="hint" hidden><span>タップで元写真と切替／NGなら理由を選ぶ（ひとことは判定の前に入力）</span><button id="hintx">閉じる</button></div>
<div id="cardview">
<div id="viewer" data-m="c"><div class="cut" id="vcut"></div><span id="badge">合成後</span></div>
<input id="note" type="text" placeholder="NGのひとこと（任意）例: 丸がCに見える" autocomplete="off">
<div class="judge">
<button class="ok" data-v="ok">OK</button><button class="ng" data-v="ng:edge">NG:縁</button>
<button class="ng" data-v="ng:size">NG:サイズ</button><button class="ng" data-v="ng:other">NG:その他</button>
</div>
<div class="sub"><button id="diffbtn">差分 x8</button><button id="clear">未判定に戻す</button><span>タップ: 元写真 ⇄ 合成後</span></div>
<div class="cut" id="fullp"></div><div class="cap">全体図（赤枠 = 異変の位置・縮尺確認）</div>
</div>
<div id="gridview" hidden>
<div id="gtools"><select id="cam"><option value="">camera: 全部</option></select><select id="flt"><option value="">全部</option><option value="ng">NG</option><option value="und">未判定</option><option value="ok">OK</option></select></div>
<div id="ggrid"></div>
</div>
<section id="report"><h2>報告用テキスト（NGだけ・<span id="rn">0</span>件）</h2>
<textarea id="rta" readonly></textarea>
<div><button id="copy">コピー</button> <span id="cmsg"></span></div>
<div class="cap">書式: 番号 id [タブ] 理由 [タブ] ひとこと（1行1件）。これを会話に貼ってください。</div></section>
<div id="toast" hidden></div>
<nav><button id="prev">◀ 前へ</button><button id="next">次へ ▶</button></nav>
<script>
const DATA=__DATA__, KEY="anomaly-review-sprite-__VER__-"+__STAGEJS__;
const R={"ng:edge":"縁","ng:size":"サイズ","ng:other":"その他"};
let S={j:{},n:{},pos:0,seen:0};
try{const x=JSON.parse(localStorage.getItem(KEY)||"{}");if(x&&typeof x==="object")S=Object.assign(S,x)}catch(e){}
const $=id=>document.getElementById(id);
let idx=Math.min(Math.max(+S.pos||0,0),DATA.length-1),mode="c",view="card";
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
function cut(el,d,k){const [x,y,w,h]=d.p[k],[W,H]=d.sz;
  el.style.setProperty("--ar",w/h);
  el.style.backgroundImage="url("+d.s+")";
  el.style.backgroundSize=(W/w*100)+"% auto";
  el.style.backgroundPosition=(W>w?x/(W-w)*100:0)+"% "+(H>h?y/(H-h)*100:0)+"%"}
function setMode(m){mode=m;$("viewer").dataset.m=m;cut($("vcut"),DATA[idx],m);$("badge").textContent={c:"合成後",o:"元写真",d:"差分 x8"}[m]}
function counts(){let ok=0,ng=0;DATA.forEach(d=>{const j=S.j[d.id]||"";if(j==="ok")ok++;else if(j)ng++});
  $("prog").innerHTML="<b>OK "+ok+"</b><b>NG "+ng+"</b><b>未判定 "+(DATA.length-ok-ng)+"</b>";return ng}
function report(){const t=DATA.filter(d=>(S.j[d.id]||"").startsWith("ng")).map(d=>d.n+" "+d.id+"\t"+(R[S.j[d.id]]||"その他")+"\t"+String(S.n[d.id]||"").replace(/[\t\r\n]+/g," ").trim());
  $("rta").value=t.join("\n");$("rn").textContent=t.length;return t.length}
function paint(){const d=DATA[idx],j=S.j[d.id]||"";
  $("pos").textContent="#"+d.n+" / "+DATA.length;
  $("idl").textContent=d.id;$("meta").textContent="CAM"+d.cam+" / "+d.cat+" / "+d.size+"px"+(j?"  ["+(j==="ok"?"OK":"NG:"+(R[j]||"その他"))+"]":"");
  document.querySelectorAll(".judge button").forEach(b=>b.classList.toggle("on",b.dataset.v===j));
  $("note").value=S.n[d.id]||"";
  setMode("c");cut($("fullp"),d,"f");
  [DATA[idx+1],DATA[idx-1]].forEach(x=>{if(x){const i=new Image();i.src=x.s}});
  counts();report()}
function show(i){idx=Math.min(Math.max(i,0),DATA.length-1);S.pos=idx;save();paint();window.scrollTo(0,0)}
function toast(t){const e=$("toast");e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,1400)}
function judge(v){const d=DATA[idx];if(v)S.j[d.id]=v;else delete S.j[d.id];save();
  toast("#"+d.n+" "+(v?(v==="ok"?"OK":"NG:"+R[v]):"未判定に戻した"));
  if(v&&idx<DATA.length-1)show(idx+1);else{paint();if(v)$("report").scrollIntoView()}}
document.querySelectorAll(".judge button").forEach(b=>b.onclick=()=>judge(b.dataset.v));
$("clear").onclick=()=>judge("");
$("note").oninput=e=>{const d=DATA[idx],v=e.target.value;if(v)S.n[d.id]=v;else delete S.n[d.id];save();report()};
$("viewer").onclick=()=>setMode(mode==="c"?"o":"c");
$("diffbtn").onclick=()=>setMode(mode==="d"?"c":"d");
$("prev").onclick=()=>show(idx-1);$("next").onclick=()=>show(idx+1);
document.addEventListener("keydown",e=>{if(e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==="INPUT"||e.target.tagName==="TEXTAREA"||view!=="card")return;
  if(e.key==="ArrowLeft")show(idx-1);else if(e.key==="ArrowRight")show(idx+1);
  else if(e.key==="j")judge("ok");else if(e.key==="1")judge("ng:edge");else if(e.key==="2")judge("ng:size");else if(e.key==="3")judge("ng:other");
  else if(e.key===" "){e.preventDefault();$("viewer").click()}});
// grid view (sheets are loaded lazily when a cell scrolls into view)
const io="IntersectionObserver" in window?new IntersectionObserver(es=>es.forEach(en=>{if(en.isIntersecting){const c=en.target.firstChild;cut(c,DATA[+en.target.dataset.i],"c");io.unobserve(en.target)}}),{rootMargin:"300px"}):null;
const cells=DATA.map((d,i)=>{const b=document.createElement("button");b.className="gcell";b.dataset.i=i;
  const c=document.createElement("div");c.className="cut";c.style.setProperty("--ar",d.p.c[2]/d.p.c[3]);
  const s=document.createElement("small");s.textContent="#"+d.n+" "+d.id;b.append(c,s);
  b.onclick=()=>{setView("card");show(i)};$("ggrid").append(b);io?io.observe(b):cut(c,d,"c");return b});
[...new Set(DATA.map(d=>d.cam))].sort((a,b)=>a-b).forEach(n=>{const o=document.createElement("option");o.value=n;o.textContent="CAM"+n;$("cam").append(o)});
function gridRender(){const f=$("flt").value,cm=$("cam").value;
  DATA.forEach((d,i)=>{const j=S.j[d.id]||"",c=cells[i];c.dataset.j=j;
    c.hidden=!((!cm||cm==d.cam)&&(!f||(f==="ng"&&j.startsWith("ng"))||(f==="ok"&&j==="ok")||(f==="und"&&!j)))})}
$("cam").onchange=$("flt").onchange=gridRender;
function setView(v){view=v;$("cardview").hidden=v!=="card";$("gridview").hidden=v!=="grid";
  document.querySelectorAll(".cardonly").forEach(e=>e.hidden=v!=="card");$("viewbtn").textContent=v==="card"?"一覧":"1枚ずつ";
  $("prev").hidden=$("next").hidden=v!=="card";if(v==="grid")gridRender();window.scrollTo(0,0)}
$("viewbtn").onclick=()=>setView(view==="card"?"grid":"card");
$("copy").onclick=()=>{const t=$("rta").value,n=report(),m=$("cmsg"),ta=$("rta");
  const fb=()=>{ta.focus();ta.select();ta.setSelectionRange(0,t.length);let ok=false;try{ok=document.execCommand("copy")}catch(e){}
    m.textContent=ok?"コピーしました（"+n+"件）":"自動コピーできませんでした。選択済みなので長押しでコピーしてください"};
  try{navigator.clipboard.writeText(t).then(()=>{m.textContent="コピーしました（"+n+"件）"},fb)}catch(e){fb()}};
if(!S.seen){$("hint").hidden=false}
$("hintx").onclick=()=>{$("hint").hidden=true;S.seen=1;save()};
paint();
</script></body></html>
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="review-gallery-out", help="output directory (default: review-gallery-out/, gitignored)")
    ap.add_argument("--sprite", action="store_true", help="1 anomaly = 1 WebP sprite (original/composited/diff/whole side by side) + phone-first one-at-a-time UI")
    ap.add_argument("--quality", type=int, default=80, help="WebP quality of the sprites (--sprite only)")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        selftest()
    else:
        build(a.out, sprite=a.sprite, quality=a.quality)


if __name__ == "__main__":
    main()
