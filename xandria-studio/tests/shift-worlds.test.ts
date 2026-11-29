/**
 * SHIFTWORLDS (Game Off 2026) — assignment invariants for the two-world
 * platform course. These are the solvability guarantees the shift mechanic
 * rests on, so they are pinned here, not just in a comment.
 */
import { describe, it, expect } from 'vitest';
import {
  assignPlatformWorlds,
  isPlatformSolid,
  otherWorld,
  worldLabel,
  SHIFT_SPAN_START,
  SHIFT_SPAN_LENGTH,
} from '../src/blueprints/shiftWorlds';

const COUNT = 26;

describe('assignPlatformWorlds (26-platform course)', () => {
  it('starts on a both-worlds pad', () => {
    expect(assignPlatformWorlds(COUNT)[0]).toBe('both');
  });

  it('ends on a Void-only goal platform: finishing requires shifting', () => {
    expect(assignPlatformWorlds(COUNT)[COUNT - 1]).toBe('void');
  });

  it('has a four-platform Shift Span alternating amber/void', () => {
    const w = assignPlatformWorlds(COUNT);
    expect(w.slice(SHIFT_SPAN_START, SHIFT_SPAN_START + SHIFT_SPAN_LENGTH)).toEqual([
      'amber', 'void', 'amber', 'void',
    ]);
    // flanked by both-worlds platforms on both sides
    expect(w[SHIFT_SPAN_START - 1]).toBe('both');
    expect(w[SHIFT_SPAN_START + SHIFT_SPAN_LENGTH]).toBe('both');
  });

  it('every exclusive platform outside the span is a lone detour flanked by both', () => {
    const w = assignPlatformWorlds(COUNT);
    for (let i = 1; i < COUNT - 1; i++) {
      if (w[i] === 'both') continue;
      if (i >= SHIFT_SPAN_START && i < SHIFT_SPAN_START + SHIFT_SPAN_LENGTH) continue;
      expect(w[i - 1]).toBe('both');
      expect(w[i + 1]).toBe('both');
    }
  });

  it('is deterministic: same count, same assignment, every call', () => {
    expect(assignPlatformWorlds(COUNT)).toEqual(assignPlatformWorlds(COUNT));
  });

  it('every platform is solid in at least one world, and both-worlds platforms in both', () => {
    const w = assignPlatformWorlds(COUNT);
    for (const world of w) {
      expect(isPlatformSolid(world, 'amber') || isPlatformSolid(world, 'void')).toBe(true);
    }
    expect(w.filter((x) => x === 'both').length).toBeGreaterThan(COUNT / 2);
  });
});

describe('shift helpers', () => {
  it('otherWorld flips and flips back', () => {
    expect(otherWorld('amber')).toBe('void');
    expect(otherWorld('void')).toBe('amber');
  });

  it('labels are the HUD strings', () => {
    expect(worldLabel('amber')).toBe('AMBER');
    expect(worldLabel('void')).toBe('VOID');
  });

  it('isPlatformSolid matches the world rules', () => {
    expect(isPlatformSolid('both', 'amber')).toBe(true);
    expect(isPlatformSolid('both', 'void')).toBe(true);
    expect(isPlatformSolid('amber', 'amber')).toBe(true);
    expect(isPlatformSolid('amber', 'void')).toBe(false);
    expect(isPlatformSolid('void', 'amber')).toBe(false);
    expect(isPlatformSolid('void', 'void')).toBe(true);
  });
});
