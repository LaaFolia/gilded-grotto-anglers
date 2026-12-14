// Gilded Grotto Anglers — make.fun entry point (Node 22, standard library only).
//
// The game itself is the static site in game/ beside this file: game/index.html plus its
// ES modules under game/src/, no libraries and no network requests, so a desktop browser
// can play it offline. This program hands the entry in: it copies game/ and screenshots/
// to /output (or MAKEFUN_OUTPUT_DIR outside the grader) and writes dossier.json there
// with the vendored make.fun library in vendor/makefun-game.ts.
//
// Play it locally with `node serve.ts`, then open http://localhost:8080.
// Build the dossier locally with:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The bounty's scorer caps: text_max_bytes shapes the dossier text; the rest make this
// program refuse exactly what the scorer would refuse (over 4 screenshots or one over
// 256 KiB, over 993 entries in game/, over 48 MiB of game files, a game path over
// 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`Gilded Grotto Anglers: dossier written to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of refusalHints(out, caps)) console.error(`  ${line}`);
  process.exitCode = 1;
}

/**
 * Plain-language hints for the usual refusal causes, so a local run says what to fix:
 * missing index.html, too many or oversized screenshots, an oversized game tree.
 * Only directory listings and file sizes are read.
 */
function refusalHints(dir: string, caps: DossierCaps): string[] {
  const hints: string[] = [];
  const isDir = (p: string): boolean => {
    try { return lstatSync(p).isDirectory(); } catch { return false; }
  };
  const gameDir = join(dir, 'game');
  if (!isDir(gameDir)) {
    hints.push('game/ is missing: the entry needs a game/ folder of static files.');
  } else {
    let entries = 0;
    let bytes = 0;
    let indexBytes: number | null = null;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      let listing;
      try { listing = readdirSync(join(gameDir, rel), { withFileTypes: true }); }
      catch { continue; }
      for (const e of listing) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        entries++;
        if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
          hints.push(`game/${path}: path over ${caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES} bytes.`);
        }
        const st = lstatSync(join(gameDir, path));
        if (st.isDirectory()) stack.push(path);
        else if (st.isFile()) {
          bytes += st.size;
          if (path === 'index.html') indexBytes = st.size;
        } else {
          hints.push(`game/${path}: links and special files are not allowed in game/.`);
        }
      }
    }
    if (indexBytes === null) hints.push('game/index.html is missing: it is the page the browser opens.');
    else if (indexBytes > INDEX_HTML_MAX_BYTES) hints.push(`game/index.html is ${indexBytes} bytes (max ${INDEX_HTML_MAX_BYTES}).`);
    if (caps.game_max_files !== undefined && entries > caps.game_max_files) {
      hints.push(`game/ holds ${entries} files and directories (max ${caps.game_max_files}).`);
    }
    if (caps.game_max_bytes !== undefined && bytes > caps.game_max_bytes) {
      hints.push(`game/ files total ${bytes} bytes (max ${caps.game_max_bytes}).`);
    }
  }
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    hints.push('screenshots/ is missing: it holds the PNG or JPEG screenshots, first by name is the cover.');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) hints.push('screenshots/ holds no image.');
    if (shots.length > maxShots) hints.push(`screenshots/ has ${shots.length} files (max ${maxShots}): ${shots.join(', ')}`);
    for (const name of shots) {
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > maxShotBytes) hints.push(`screenshots/${name} is ${size} bytes (max ${maxShotBytes}).`);
    }
  }
  return hints;
}
