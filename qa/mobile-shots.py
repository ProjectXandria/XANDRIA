#!/usr/bin/env python3
"""Before/after mobile screenshots + geometry probes for XANDRIA Studio.

Usage: mobile-shots.py <tag> [port]
  tag: 'before' or 'after'
  port: dev server port (default 5180)
Saves PNGs + a JSON geometry report under qa/shots/<tag>/.
"""
import json
import os
import sys
import time

sys.path.insert(0, "/home/hatch/workspace/venvs/ml-stack/lib/python3.12/site-packages")
from playwright.sync_api import sync_playwright

TAG = sys.argv[1] if len(sys.argv) > 1 else "before"
PORT = sys.argv[2] if len(sys.argv) > 2 else "5180"
BASE = f"http://localhost:{PORT}/"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots", TAG)
os.makedirs(OUT, exist_ok=True)

PROBE_JS = """
() => {
  const r = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return { x: b.x, y: b.y, w: b.width, h: b.height,
             top: b.top, bottom: b.bottom, left: b.left, right: b.right,
             display: cs.display, position: cs.position,
             maxHeight: cs.maxHeight, transform: cs.transform };
  };
  const insp = document.querySelector('xandria-spec-inspector');
  let inspShadow = null;
  if (insp && insp.shadowRoot) {
    const p = insp.shadowRoot.querySelector('.panel');
    if (p) { const b = p.getBoundingClientRect();
      inspShadow = { x: b.x, y: b.y, w: b.width, h: b.height, text: p.textContent.slice(0, 80) }; }
  }
  const gen = document.querySelector('#generate');
  const side = document.querySelector('#side');
  return {
    innerWidth: window.innerWidth, innerHeight: window.innerHeight,
    visualViewport: window.visualViewport ? { w: window.visualViewport.width, h: window.visualViewport.height } : null,
    docScrollW: document.documentElement.scrollWidth,
    bodyScrollW: document.body.scrollWidth,
    hOverflow: document.documentElement.scrollWidth > window.innerWidth,
    side: r('#side'), sideScrollH: side ? side.scrollHeight : null,
    sideClientH: side ? side.clientHeight : null,
    sideScrollTop: side ? side.scrollTop : null,
    sideOpen: side ? side.classList.contains('open') : null,
    generate: r('#generate'),
    genVisible: gen ? (() => { const b = gen.getBoundingClientRect();
      return b.bottom <= window.innerHeight && b.top >= 0 && b.height > 0; })() : null,
    genFullyVisible: gen ? (() => { const b = gen.getBoundingClientRect();
      return b.top >= 0 && b.bottom <= window.innerHeight; })() : null,
    inspectorHost: r('xandria-spec-inspector'),
    inspectorPanel: inspShadow,
    inspectorCollapsed: insp ? (insp.shadowRoot && insp.shadowRoot.querySelector('.panel.collapsed') ? true : false) : null,
    topbar: r('#topbar'),
    sidenav: r('#sidenav'),
    sidenavScrollW: (() => { const e = document.querySelector('#sidenav'); return e ? e.scrollWidth : null; })(),
    fab: r('#drawer-fab'),
    fabDisplay: (() => { const e = document.querySelector('#drawer-fab'); return e ? getComputedStyle(e).display : null; })(),
    dvh: (() => { const d = document.createElement('div'); d.style.height = '100dvh';
      document.body.appendChild(d); const h = d.getBoundingClientRect().height; d.remove(); return h; })(),
    vh: (() => { const d = document.createElement('div'); d.style.height = '100vh';
      document.body.appendChild(d); const h = d.getBoundingClientRect().height; d.remove(); return h; })(),
  }
}
"""

VIEWPORTS = [
    ("390x844", 390, 844, True),
    ("360x740", 360, 740, True),
    ("1280x800", 1280, 800, False),
]

def run_mobile(p, name, w, h, mobile):
    ctx = p.chromium.launch(
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader",
              "--disable-gpu-sandbox", "--no-sandbox"]
    ).new_context(
        viewport={"width": w, "height": h},
        is_mobile=mobile, has_touch=mobile,
        device_scale_factor=2 if mobile else 1,
        user_agent=("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36") if mobile else None,
    )
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE)
    page.wait_for_selector("#generate", timeout=30000)
    page.wait_for_timeout(800)
    page.screenshot(path=os.path.join(OUT, f"{name}-collapsed.png"))
    probe_collapsed = page.evaluate(PROBE_JS)
    if not mobile:
        # desktop: no drawer/FAB; just record the static layout + fill a prompt
        page.fill("#prompt", "neon cyberpunk fps arena at night, brutal difficulty")
        page.wait_for_timeout(300)
        gen = page.query_selector("#generate")
        gen_box = gen.bounding_box() if gen else None
        clickable = bool(gen_box and gen_box["y"] >= 0 and gen_box["y"] + gen_box["height"] <= h)
        report = {
            "viewport": name, "errors": errors,
            "collapsed": probe_collapsed, "open": None, "scrolled": None,
            "generate_box_after_fill": gen_box, "generate_clickable_in_viewport": clickable,
        }
        ctx.close()
        return report
    # open the drawer via the FAB, then screenshot
    page.click("#drawer-fab")
    page.wait_for_timeout(600)
    page.screenshot(path=os.path.join(OUT, f"{name}-drawer-open.png"))
    probe_open = page.evaluate(PROBE_JS)
    # scroll the drawer to its bottom, then check GENERATE reachability
    page.evaluate("() => { const s = document.querySelector('#side'); s.scrollTop = s.scrollHeight; }")
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(OUT, f"{name}-drawer-open-scrolled.png"))
    probe_scrolled = page.evaluate(PROBE_JS)
    # type a prompt and confirm GENERATE is tappable (click it, then check play mode / meta)
    page.evaluate("() => { const s = document.querySelector('#side'); s.scrollTop = 0; }")
    page.wait_for_timeout(300)
    page.fill("#prompt", "neon cyberpunk fps arena at night, brutal difficulty")
    page.evaluate("() => { const s = document.querySelector('#side'); s.scrollTop = s.scrollHeight; }")
    page.wait_for_timeout(400)
    gen = page.query_selector("#generate")
    gen_box = gen.bounding_box() if gen else None
    clickable = False
    if gen_box:
        clickable = (gen_box["y"] >= 0 and gen_box["y"] + gen_box["height"] <= h)
    report = {
        "viewport": name, "errors": errors,
        "collapsed": probe_collapsed, "open": probe_open, "scrolled": probe_scrolled,
        "generate_box_after_fill": gen_box, "generate_clickable_in_viewport": clickable,
    }
    ctx.close()
    return report

def main():
    reports = {}
    with sync_playwright() as p:
        for name, w, h, mobile in VIEWPORTS:
            print(f"== {name} ==", flush=True)
            try:
                reports[name] = run_mobile(p, name, w, h, mobile)
            except Exception as e:
                reports[name] = {"error": str(e)}
                print(f"   FAILED: {e}", flush=True)
    with open(os.path.join(OUT, "geometry.json"), "w") as f:
        json.dump(reports, f, indent=2)
    print(f"wrote {OUT}/geometry.json")
    for name, r in reports.items():
        if "error" in r:
            print(name, "ERROR", r["error"])
            continue
        c, o, s = r["collapsed"], r["open"], r["scrolled"]
        print(f"{name}: hOverflow={c['hOverflow']} docScrollW={c['docScrollW']} innerW={c['innerWidth']}")
        print(f"  inspector: host={c['inspectorHost']} panel={c['inspectorPanel']} collapsed={c['inspectorCollapsed']}")
        print(f"  drawer open: side={o['side']} genVisible={o['genVisible']} genFully={o['genFullyVisible']}")
        print(f"  drawer scrolled: sideScrollTop={s['sideScrollTop']} genVisible={s['genVisible']} genFully={s['genFullyVisible']}")
        print(f"  generate clickable after fill: {r['generate_clickable_in_viewport']} box={r['generate_box_after_fill']}")
        print(f"  errors: {r['errors']}")

if __name__ == "__main__":
    main()
