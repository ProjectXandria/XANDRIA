#!/usr/bin/env python3
"""Flow test: generate a game on mobile viewport, exit play mode, verify the
inspector reappears bottom-docked; plus a billing-on layout probe.
Resilient: each viewport is isolated, partial results are saved.
Usage: flow-test.py <port> <tag> [billing]
"""
import json
import os
import sys

sys.path.insert(0, "/home/hatch/workspace/venvs/ml-stack/lib/python3.12/site-packages")
from playwright.sync_api import sync_playwright

PORT = sys.argv[1]
TAG = sys.argv[2]
BILLING = len(sys.argv) > 3 and sys.argv[3] == "billing"
BASE = f"http://localhost:{PORT}/"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots", TAG)
os.makedirs(OUT, exist_ok=True)
LAUNCH_ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader",
               "--disable-gpu-sandbox", "--no-sandbox"]
UA = ("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36")


def probe(page):
    return page.evaluate("""() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e) return null;
        const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height,
          top: b.top, bottom: b.bottom, right: b.right }; };
      const insp = document.querySelector('xandria-spec-inspector');
      const tb = document.querySelector('#topbar');
      const sn = document.querySelector('#sidenav');
      return {
        playing: document.body.classList.contains('playing'),
        iframeVisible: (() => { const f = document.querySelector('#game');
          return f ? getComputedStyle(f).display !== 'none' : null; })(),
        iframeSrcLen: (() => { const f = document.querySelector('#game'); return f ? f.src.length : 0; })(),
        inspector: r('xandria-spec-inspector'),
        inspectorDisplay: insp ? getComputedStyle(insp).display : null,
        inspectorPanel: (() => { if (!insp || !insp.shadowRoot) return null;
          const p = insp.shadowRoot.querySelector('.panel'); if (!p) return null;
          const b = p.getBoundingClientRect();
          return { w: b.width, h: b.height, top: b.top, bottom: b.bottom, collapsed: p.classList.contains('collapsed') }; })(),
        inspectorText: (() => { if (!insp || !insp.shadowRoot) return null;
          return insp.shadowRoot.textContent.slice(0, 120); })(),
        topbar: r('#topbar'),
        topbarScrollW: tb ? tb.scrollWidth : null, topbarClientW: tb ? tb.clientWidth : null,
        sidenavScrollW: sn ? sn.scrollWidth : null, sidenavClientW: sn ? sn.clientWidth : null,
        hOverflow: document.documentElement.scrollWidth > window.innerWidth,
        generate: r('#generate'),
        meta: (document.querySelector('#meta') || {}).textContent?.slice(0, 200) || null,
      };
    }""")


def shot(page, path):
    try:
        page.screenshot(path=path)
        return None
    except Exception as e:
        return str(e)


def run_one(browser, name, w, h):
    res = {}
    ctx = browser.new_context(viewport={"width": w, "height": h}, is_mobile=True,
                              has_touch=True, device_scale_factor=2, user_agent=UA)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    res["errors"] = errors
    try:
        page.goto(BASE)
        page.wait_for_selector("#generate", timeout=30000)
        page.wait_for_timeout(800)
        res["before"] = probe(page)
        res["shot_collapsed"] = shot(page, os.path.join(OUT, f"{name}-flow-collapsed.png"))
        page.click("#drawer-fab")
        page.wait_for_timeout(600)
        if BILLING:
            res["drawer_open"] = probe(page)
            res["shot_open"] = shot(page, os.path.join(OUT, f"{name}-flow-drawer-open.png"))
            return res
        page.fill("#prompt", "neon cyberpunk fps arena at night, brutal difficulty")
        page.click("#generate")
        page.wait_for_timeout(4000)
        res["after_generate"] = probe(page)
        res["shot_generate"] = shot(page, os.path.join(OUT, f"{name}-after-generate.png"))
        try:
            page.click("#play-exit", timeout=5000)
            page.wait_for_timeout(800)
        except Exception as e:
            res["play_exit_error"] = str(e)
        res["after_exit_play"] = probe(page)
        res["shot_exit"] = shot(page, os.path.join(OUT, f"{name}-after-exit-play.png"))
    except Exception as e:
        res["fatal"] = str(e)
    finally:
        try:
            ctx.close()
        except Exception:
            pass
    return res


def main():
    results = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(args=LAUNCH_ARGS)
        for name, w, h in [("390x844", 390, 844), ("360x740", 360, 740)]:
            print(f"== {name} ==", flush=True)
            try:
                results[name] = run_one(browser, name, w, h)
            except Exception as e:
                results[name] = {"fatal": str(e)}
        browser.close()
    with open(os.path.join(OUT, f"flow-{TAG}.json"), "w") as f:
        json.dump(results, f, indent=2)
    for name, r in results.items():
        print(f"== {name} billing={BILLING} errors={r.get('errors')} fatal={r.get('fatal')}")
        for k, v in r.items():
            if k in ("errors", "fatal") or not isinstance(v, dict):
                continue
            print(f"  {k}: playing={v.get('playing')} hOverflow={v.get('hOverflow')} "
                  f"topbar={v.get('topbarScrollW')}/{v.get('topbarClientW')} "
                  f"sidenav={v.get('sidenavScrollW')}/{v.get('sidenavClientW')}")
            print(f"    inspector display={v.get('inspectorDisplay')} host={v.get('inspector')} "
                  f"panel={v.get('inspectorPanel')} text={str(v.get('inspectorText'))[:60]!r}")
            print(f"    generate={v.get('generate')} iframeVisible={v.get('iframeVisible')} "
                  f"srcLen={v.get('iframeSrcLen')} meta={str(v.get('meta'))[:100]!r}")


if __name__ == "__main__":
    main()
