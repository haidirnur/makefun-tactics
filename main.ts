// Ember Banner Tactics — hand-in program (Node 22, standard library only).
//
// Copies game/ and screenshots/ from beside this file into the output
// directory (/output in the grader, MAKEFUN_OUTPUT_DIR locally) and writes
// dossier.json with buildDossier from the vendored kit library. The copy is
// sorted and timestamp-free, so two runs write byte-identical output.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The bounty's gate caps: game/ at most 993 entries and 48 MiB, paths at most
// 1,000 UTF-8 bytes, 3–4 screenshots of at most 256 KiB, dossier at most
// 1.5 MiB. The dossier text cap leaves room for the images inside that total.
const caps: DossierCaps = {
  text_max_bytes: 900_000,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

for (const required of ['game/index.html', 'screenshots']) {
  if (!existsSync(join(here, required))) fail(`missing ${required} beside main.ts`);
}

const shots = readdirSync(join(here, 'screenshots'))
  .filter((name) => !name.startsWith('.'))
  .sort();
if (shots.length < 3 || shots.length > 4) {
  fail(`screenshots/ holds ${shots.length} images, the bounty wants 3 or 4`);
}
for (const name of shots) {
  const size = statSync(join(here, 'screenshots', name)).size;
  if (size > 256 * 1024) fail(`screenshots/${name} is ${size} bytes, over the 256 KiB cap`);
  // The gate wants whole PNG/JPEG files; sniff the magic bytes so a stray
  // text file renamed .jpg fails here, loudly, instead of at the gate.
  const head = readFileSync(join(here, 'screenshots', name)).subarray(0, 8);
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  if (!isJpeg && !isPng) fail(`screenshots/${name} is neither a JPEG nor a PNG`);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
for (const name of shots) {
  cpSync(join(here, 'screenshots', name), join(out, 'screenshots', name));
}

let dossier: Uint8Array;
try {
  dossier = buildDossier(out, caps);
} catch (err) {
  if (err instanceof DossierError) fail(`buildDossier refuses this entry (${err.message})`);
  throw err;
}
if (dossier.length > 1.5 * 1024 * 1024) {
  fail(`dossier.json would be ${dossier.length} bytes, over the 1.5 MiB cap`);
}
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(
  `Ember Banner Tactics handed in: game/ + ${shots.length} screenshots (${shots.join(', ')})`
  + ` + dossier.json (${dossier.length} bytes) -> ${out}`,
);
