/**
 * SHIFTWORLDS (Game Off 2026) — playthrough verification for the two-worlds
 * mechanic, against the real Engine in headless Chromium (SwiftShader).
 *
 * The spec under test is the jam entry spec in
 * ~/workspace/goals/game-off-2026-entry/files/shiftworlds-spec.json, passed
 * via the ?spec= param the runtime already supports. Runs against the
 * player bundle built from this tree (npm run build:player first).
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SPEC = JSON.parse(
  readFileSync(
    join(process.cwd(), '..', '..', '..', 'goals', 'game-off-2026-entry', 'files', 'shiftworlds-spec.json'),
    'utf8',
  ),
);
const b64url = (s: string) =>
  Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const URL = `/player.html?autostart=1&spec=${b64url(JSON.stringify(SPEC))}`;

const X = () => (window as any).__XANDRIA__;
const shiftOf = () => X().blueprint.shift;
const plat = (i: number) => shiftOf().platforms[i];
const platState = (i: number) => ({
  opacity: (plat(i).mesh.material as any).opacity as number,
  solid: plat(i).body.collisionResponse as boolean,
});
const dismissModal = async (page: any) => {
  const btn = page.locator('.lvlopt').first();
  if (await btn.count()) await btn.click({ timeout: 2000 }).catch(() => {});
};
// Load-independent frame wait: SwiftShader on a loaded box renders slowly,
// so waits count ENGINE frames, not wall-clock seconds. Each poll also
// dismisses a level-up modal, which pauses the engine until picked.
const waitFrames = async (page: any, n: number, timeoutMs = 300000) => {
  const start = await page.evaluate(() => (window as any).__XANDRIA__.engine.frame as number);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await dismissModal(page);
    const f = await page.evaluate(() => (window as any).__XANDRIA__.engine.frame as number);
    if (f >= start + n) return;
    await page.waitForTimeout(500);
  }
  throw new Error(`engine did not advance ${n} frames within ${timeoutMs}ms`);
};

// Small viewport: SwiftShader render cost scales with pixels, and 844x390
// is the phone-landscape size the game must also serve.
test.use({ viewport: { width: 844, height: 390 } });

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => (window as any).__XANDRIA__?.engine?.state === 'playing', null, {
    timeout: 180000,
  });
});

test('boots in the Amber world with the seed on screen', async ({ page }) => {
  const info = await page.evaluate(() => {
    const s = (window as any).__XANDRIA__.blueprint.shift;
    return {
      world: s.world,
      worlds: s.worlds,
      seed: (window as any).__XANDRIA__.spec.meta.seed,
      hint: document.querySelector('.xhud .hint')?.textContent ?? '',
      errors: (window as any).__XANDRIA__.errors as string[],
    };
  });
  expect(info.world).toBe('amber');
  expect(info.seed).toBe(20261101);
  expect(info.worlds[0]).toBe('both');
  expect(info.worlds[25]).toBe('void');
  expect(info.worlds.slice(11, 15)).toEqual(['amber', 'void', 'amber', 'void']);
  expect(info.hint).toContain('20261101');
  expect(info.hint).toContain('AMBER');
  expect(info.errors).toEqual([]);
});

test('F shifts worlds: ghost platforms go solid and solid ones go ghost', async ({ page }) => {
  // platform 11 is amber-only, 12 is void-only
  let before = await page.evaluate(() => ({
    p11: { opacity: (window as any).__XANDRIA__.blueprint.shift.platforms[11].mesh.material.opacity, solid: (window as any).__XANDRIA__.blueprint.shift.platforms[11].body.collisionResponse },
    p12: { opacity: (window as any).__XANDRIA__.blueprint.shift.platforms[12].mesh.material.opacity, solid: (window as any).__XANDRIA__.blueprint.shift.platforms[12].body.collisionResponse },
  }));
  expect(before.p11.solid).toBe(true);
  expect(before.p12.solid).toBe(false);
  expect(before.p12.opacity).toBeCloseTo(0.22, 2);

  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => (window as any).__XANDRIA__.blueprint.shift.world === 'void', null, {
    timeout: 5000,
  });
  const after = await page.evaluate(() => ({
    hint: document.querySelector('.xhud .hint')?.textContent ?? '',
    p11: { opacity: (window as any).__XANDRIA__.blueprint.shift.platforms[11].mesh.material.opacity, solid: (window as any).__XANDRIA__.blueprint.shift.platforms[11].body.collisionResponse },
    p12: { opacity: (window as any).__XANDRIA__.blueprint.shift.platforms[12].mesh.material.opacity, solid: (window as any).__XANDRIA__.blueprint.shift.platforms[12].body.collisionResponse },
  }));
  expect(after.p11.solid).toBe(false);
  expect(after.p11.opacity).toBeCloseTo(0.22, 2);
  expect(after.p12.solid).toBe(true);
  expect(after.p12.opacity).toBe(1);
  expect(after.hint).toContain('VOID');
  void before;
  void platState;
  void plat;
});

test('standing on a ghost platform drops the player (no invisible floor)', async ({ page }) => {
  // platform 12 is Void-only; the run starts in Amber, so it is a ghost.
  // Teleport above its TOP surface (pos is the box centre), then require
  // the body to fall below that surface: a solid-but-invisible platform
  // would hold the player at the top instead.
  const top = await page.evaluate(() => {
    const bp = (window as any).__XANDRIA__.blueprint;
    const p = bp.shift.platforms[12];
    const topY = p.pos.y + p.size.y / 2;
    bp.avatar.ctrl.teleport({ x: p.pos.x, y: topY + 2, z: p.pos.z });
    return topY;
  });
  await page.waitForFunction(
    (topY: number) => {
      const p = (window as any).__XANDRIA__.blueprint.avatar.ctrl.position;
      return p.y < topY - 1.5;
    },
    top,
    { timeout: 120000 },
  );
});

test('organic movement: run right and jump move the avatar', async ({ page }) => {
  const pos = () =>
    page.evaluate(() => {
      const p = (window as any).__XANDRIA__.blueprint.avatar.ctrl.position;
      return { x: p.x, y: p.y, z: p.z };
    });
  const before = await pos();
  await page.keyboard.down('KeyD');
  await waitFrames(page, 30);
  await page.keyboard.up('KeyD');
  const afterRun = await pos();
  const moved = Math.hypot(afterRun.x - before.x, afterRun.z - before.z);
  expect(moved).toBeGreaterThan(1.5);

  await page.keyboard.press('Space');
  await waitFrames(page, 10);
  const midJump = await pos();
  expect(midJump.y).toBeGreaterThan(afterRun.y + 0.3);
});

test('restart rebuilds the identical world for the same seed', async ({ page }) => {
  const before = await page.evaluate(() => {
    const bp = (window as any).__XANDRIA__.blueprint;
    return {
      frame: (window as any).__XANDRIA__.engine.frame as number,
      plats: bp.shift.platforms.map((p: any) => [p.pos.x, p.pos.y, p.pos.z]),
    };
  });
  await page.evaluate(() => (window as any).__XANDRIA__.engine.restart());
  await page.waitForFunction(
    (f: number) => {
      const e = (window as any).__XANDRIA__.engine;
      return e.frame >= f && e.state === 'playing';
    },
    before.frame,
    { timeout: 300000 },
  );
  const after = await page.evaluate(() => {
    const bp = (window as any).__XANDRIA__.blueprint;
    return { plats: bp.shift.platforms.map((p: any) => [p.pos.x, p.pos.y, p.pos.z]) };
  });
  expect(after.plats).toEqual(before.plats);
});

test('full core loop: collect, survive, shift to the Void goal and win', async ({ page }) => {
  test.setTimeout(900000);
  // Collect 20 coins by visiting LIVE mesh positions (locomotion assistance
  // only — the pickup, stage and win logic all run in-engine). Positions
  // must be re-read every iteration: the magnet drags nearby coins toward
  // the player, so a snapshot taken up front goes stale after a few coins.
  for (let i = 0; i < 20; i++) {
    const c = await page.evaluate(() => {
      const bp = (window as any).__XANDRIA__.blueprint;
      const coins = bp.pickups.list.filter((p: any) => p.kind === 'coin');
      if (!coins.length) return null;
      const m = coins[0].mesh.position;
      return [m.x, m.y, m.z];
    });
    expect(c, `coin ${i} should exist`).not.toBeNull();
    await page.evaluate(
      ([cx, cy, cz]: number[]) => {
        (window as any).__XANDRIA__.blueprint.avatar.ctrl.teleport({ x: cx, y: cy, z: cz });
      },
      c as number[],
    );
    await waitFrames(page, 3);
  }
  await dismissModal(page);
  // Park on platform 2 for the survive stage: walkers only patrol indices
  // 3-23, so standing here cannot die mid-countdown and reset the run.
  const park = () =>
    page.evaluate(() => {
      const bp = (window as any).__XANDRIA__.blueprint;
      const p = bp.shift.platforms[2];
      bp.avatar.ctrl.teleport({ x: p.pos.x, y: p.pos.y + p.size.y / 2 + 1, z: p.pos.z });
    });
  await park();
  const deadline = Date.now() + 600000;
  let stage = 0;
  while (Date.now() < deadline) {
    await park();
    await page.waitForTimeout(5000);
    await dismissModal(page);
    stage = await page.evaluate(() => (window as any).__XANDRIA__.blueprint.objectives.currentStageIndex as number);
    if (stage === 2) break;
  }
  expect(stage).toBe(2);
  // shift to the Void world (the goal platform only exists there) and step on it
  await page.evaluate(() => {
    const bp = (window as any).__XANDRIA__.blueprint;
    if (bp.shift.world !== 'void') bp.shift.toggle();
  });
  await waitFrames(page, 2);
  await page.evaluate(() => {
    const bp = (window as any).__XANDRIA__.blueprint;
    const g = bp.shift.platforms[25];
    bp.avatar.ctrl.teleport({ x: g.pos.x, y: g.pos.y + g.size.y / 2 + 1, z: g.pos.z });
  });
  await page.waitForFunction(() => (window as any).__XANDRIA__.engine.state === 'won', null, {
    timeout: 300000,
  });
  const errors = await page.evaluate(() => (window as any).__XANDRIA__.errors as string[]);
  expect(errors).toEqual([]);
});
