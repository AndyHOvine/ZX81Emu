// Packaging: build.bat / build.sh with a program makes dist/<name>/ and dist/<name>-itch.zip
// with the page, the ROM and the program, set up to start it.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeP, helloCode } from './pfile.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${detail ? ': ' + detail : ''}`); }
};

const tmp = fs.mkdtempSync(path.join(root, 'test-output', 'pkg-'));
const game = path.join(tmp, 'My Game.p');
fs.writeFileSync(game, makeP(helloCode()));
const r = spawnSync(process.execPath, [path.join(root, 'tools/build.mjs'), game, '--name', 'pkgtest', 'title=My Game', 'joystick=cursor', 'chroma=0', 'touchkeys=NEWLINE,SPACE,DOT'], { encoding: 'utf8' });
check('the build runs', r.status === 0, r.stderr);
const out = path.join(root, 'dist', 'pkgtest');
for (const f of ['index.html', 'config.js', 'config.base.js', 'roms/zx81.rom', 'games/pkgtest.p', 'js/zx81emu.js', 'js/emu/zx81.js', 'js/emu/z80.js', 'css/zx81emu.css']) {
  check(`the package has ${f}`, fs.existsSync(path.join(out, f)));
}
const cfg = (await import(pathToFileURL(path.join(out, 'config.js')).href)).default;
check('its config starts the program', cfg.media && cfg.media.file === 'games/pkgtest.p');
check('with the settings given', cfg.ui.title === 'My Game' && cfg.joystick.type === 'cursor' && cfg.chroma === false && cfg.ui.touchKeys.join() === 'NEWLINE,SPACE,DOT' && cfg.joystick.keyboard === true);
const zip = fs.readFileSync(path.join(root, 'dist', 'pkgtest-itch.zip'));
check('the itch.io ZIP holds the page at its top', zip.includes(Buffer.from('index.html')) && zip.includes(Buffer.from('roms/zx81.rom')) && zip.includes(Buffer.from('games/pkgtest.p')));
const bad = spawnSync(process.execPath, [path.join(root, 'tools/build.mjs'), path.join(root, 'package.json'), '--name', 'pkgbad'], { encoding: 'utf8' });
check('a file that isn\'t a ZX81 program is refused', bad.status !== 0 && /not a ZX81 program/.test(bad.stderr), bad.stderr);
fs.rmSync(path.join(root, 'dist', 'pkgtest'), { recursive: true, force: true });
fs.rmSync(path.join(root, 'dist', 'pkgtest-itch.zip'), { force: true });
fs.rmSync(path.join(root, 'dist', 'pkgbad'), { recursive: true, force: true });
fs.rmSync(path.join(root, 'dist', 'pkgbad-itch.zip'), { force: true });
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
