/**
 * GAME-OFF-2026-SHIFT: post-export seed patch for the standalone HTML.
 *
 * The exported game embeds its spec as window.__XANDRIA_SPEC__ in <head>,
 * and the player bundle is a deferred module, so any classic script in the
 * document runs before boot. This script inserts one such classic script
 * just before </body> that lets a player pick a different deterministic
 * world with ?seed=<uint32> — same seed = same world, different seed =
 * a different generated course, same shift rules. The shipped default
 * (20261101) is untouched when no ?seed= is present.
 *
 * Usage: node scripts/gameoff-seed-patch.mjs <exported.html>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/gameoff-seed-patch.mjs <exported.html>');
  process.exit(1);
}

const snippet = `<script>(function(){try{var s=new URLSearchParams(location.search).get('seed');if(s&&window.__XANDRIA_SPEC__){var n=parseInt(s,10);if(isFinite(n)&&n>=0&&n<=4294967295)window.__XANDRIA_SPEC__.meta.seed=n>>>0;}}catch(e){}})();</script>`;

let html = readFileSync(file, 'utf8');
if (html.includes('URLSearchParams(location.search).get(\'seed\')')) {
  console.log('seed patch already present, skipping');
  process.exit(0);
}
const at = html.lastIndexOf('</body>');
if (at < 0) {
  console.error('no </body> tag found, seed patch not applied');
  process.exit(1);
}
html = html.slice(0, at) + snippet + html.slice(at);
writeFileSync(file, html);
console.log(`seed patch applied to ${file}`);
