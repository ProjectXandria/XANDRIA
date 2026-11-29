/**
 * SHIFTWORLDS (Game Off 2026, theme SHIFT) — the two-world platform assignment.
 *
 * The course is one linear chain of platforms. Each platform belongs to one
 * world:
 *   'both'  — solid in the Amber world and the Void world (the safe path)
 *   'amber' — solid only in the Amber world, a translucent ghost in the Void
 *   'void'  — solid only in the Void world, a translucent ghost in Amber
 *
 * Solvability is structural, not distance-based (a double-jump + dash can
 * clear a single platform, so "just make the gap big" is not a guarantee):
 *   - Platform 0 (start pad) is 'both'.
 *   - The final platform (the goal) is 'void': nothing lies beyond it, so
 *     the player MUST be in the Void world to finish. No skip is possible.
 *   - The Shift Span (indices 11-14, amber/void/amber/void) is four
 *     consecutive world-exclusive platforms flanked by 'both' platforms.
 *     Crossing it requires shifting, and skipping the whole span means
 *     clearing four gaps plus four platform widths in one jump, which the
 *     moveset cannot do. Landing on a platform of the wrong world mid-span
 *     drops the player through its ghost.
 *   - Every other exclusive platform is a lone detour flanked by 'both'
 *     platforms: optional, coin-bearing, never on the critical path.
 *
 * The assignment is a fixed pattern over the platform index (not RNG), so
 * it is identical for every seed — only the platform positions change with
 * the seed. Same seed = same world, same span, same goal.
 */

export type ShiftWorld = 'amber' | 'void';
export type PlatformWorld = 'both' | ShiftWorld;

/** First index of the Shift Span; the span is SPAN_LENGTH platforms long. */
export const SHIFT_SPAN_START = 11;
export const SHIFT_SPAN_LENGTH = 4;

/** Lone detour platforms (index -> world), each flanked by 'both' platforms. */
export const SHIFT_DETOURS: Readonly<Record<number, ShiftWorld>> = {
  5: 'amber',
  8: 'void',
  18: 'amber',
  21: 'void',
};

export function assignPlatformWorlds(count: number): PlatformWorld[] {
  const worlds: PlatformWorld[] = [];
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      worlds.push('both');
    } else if (i === count - 1) {
      // The goal platform exists only in the Void world: finishing the
      // level requires shifting, and there is nothing beyond it to skip to.
      worlds.push('void');
    } else if (i >= SHIFT_SPAN_START && i < SHIFT_SPAN_START + SHIFT_SPAN_LENGTH) {
      worlds.push((i - SHIFT_SPAN_START) % 2 === 0 ? 'amber' : 'void');
    } else if (Object.prototype.hasOwnProperty.call(SHIFT_DETOURS, i)) {
      worlds.push(SHIFT_DETOURS[i]);
    } else {
      worlds.push('both');
    }
  }
  return worlds;
}

/** True when a platform of `world` is solid while the player is in `at`. */
export function isPlatformSolid(world: PlatformWorld, at: ShiftWorld): boolean {
  return world === 'both' || world === at;
}

/** World label for HUD/toasts. */
export function worldLabel(world: ShiftWorld): string {
  return world === 'amber' ? 'AMBER' : 'VOID';
}

export function otherWorld(world: ShiftWorld): ShiftWorld {
  return world === 'amber' ? 'void' : 'amber';
}
