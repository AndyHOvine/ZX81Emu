// Opens ZX81Emu in a headless Chrome or Edge with a program, and checks the page: no script
// errors, the ZX81 starts and runs the program, the cursor keys and Ctrl are the joystick, F9
// gives the keys back to the keyboard, it draws, a save state works, and the Chroma 81 can be
// turned off. Skipped when no browser is found (set BROWSER to one).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, serve, openPage, sleep } from './cdp.mjs';
import { makeP, helloCode, TEST_SCREEN } from './pfile.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const browser = findBrowser();
if (!browser) {
  console.log('No Chrome or Edge found: browser test skipped (set BROWSER)');
  process.exit(0);
}

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${detail ? ': ' + detail : ''}`); }
};

const TEXT = '(window.zx81emu.machine.ready ? window.zx81emu.machine.screenText().join("|") : "")';
const program = Buffer.from(makeP(helloCode(), TEST_SCREEN));
const server = serve(path.join(root, 'web'), { '/test.p': program });
let close = () => {};
try {
  const opened = await openPage(browser, `http://127.0.0.1:${server.port}/?file=test.p`);
  const p = opened.page;
  close = opened.close;
  let started = false;
  for (let i = 0; i < 50 && !started; i++) { await sleep(200); started = await p.eval('!!(window.zx81emu && window.zx81emu.machine)').catch(() => false); }
  check('the page makes a ZX81', started);
  await p.eval('window.zx81emu.start(), true');
  let text = '';
  for (let i = 0; i < 80; i++) { await sleep(250); text = await p.eval(TEXT); if (text.startsWith('HELLO')) break; }
  check('the program loaded and ran (the ROM\'s start-up at warp speed)', text.startsWith('HELLO'), text.slice(0, 80));

  // the keyboard joystick (on by default): cursor left and Ctrl are left and fire
  await p.eval('document.querySelector("canvas").focus(), true');
  await p.key('ArrowLeft', 'ArrowLeft', true);
  await p.key('ControlLeft', 'Control', true);
  await sleep(300);
  const joy = await p.eval('[window.zx81emu.machine.joy, window.zx81emu.machine.ioRead(0x1f)]');
  check('cursor keys and Ctrl are the joystick (the Kempston port reads left and fire)', joy[0] === (4 | 16) && joy[1] === 0x12, JSON.stringify(joy));
  await p.key('ArrowLeft', 'ArrowLeft', false);
  await p.key('ControlLeft', 'Control', false);
  // F9 gives the cursor keys back: then cursor left is SHIFT + 5
  await p.key('F9', 'F9', true);
  await p.key('F9', 'F9', false);
  await p.key('ArrowLeft', 'ArrowLeft', true);
  await sleep(200);
  const rows = await p.eval('[window.zx81emu.machine.matrix[0], window.zx81emu.machine.matrix[3]]');
  check('with the keyboard joystick off, cursor left is SHIFT + 5', (rows[0] & 1) === 1 && (rows[1] & 0x10) === 0x10, JSON.stringify(rows));
  await p.key('ArrowLeft', 'ArrowLeft', false);
  await sleep(200);
  await p.key('KeyA', 'a', true);
  await sleep(150);
  const a = await p.eval('window.zx81emu.machine.matrix[1]');
  check('A reaches the keyboard', (a & 1) === 1, String(a));
  await p.key('KeyA', 'a', false);

  // it draws: a screenshot of the page
  await sleep(300);
  const shot = await p.call('Page.captureScreenshot', { format: 'png' });
  const png = Buffer.from(shot.result.data, 'base64');
  fs.mkdirSync(path.join(root, 'test-output'), { recursive: true });
  fs.writeFileSync(path.join(root, 'test-output', 'browser.png'), png);
  check('a screenshot was taken (test-output/browser.png)', png.length > 5000);

  // a save state into slot 1 and back
  const saved = await p.eval('window.zx81emu.saveState(1).then(() => window.zx81emu.listStates()).then((l) => !!l[0])');
  check('save state slot 1', saved);
  await p.eval('window.zx81emu.machine.poke(window.zx81emu.machine.peek16(0x400c) + 1, 0), true');
  const loaded = await p.eval('window.zx81emu.loadState(1)');
  check('load state slot 1', loaded === true);
  await sleep(300);
  text = await p.eval(TEXT);
  check('the restored machine shows HELLO again', text.startsWith('HELLO'), text.slice(0, 80));

  // the Chroma 81 off: the machine starts again without it
  await p.eval('window.zx81emu.setChroma(false).then(() => true)');
  for (let i = 0; i < 40; i++) { await sleep(250); text = await p.eval(TEXT); if (text.startsWith('HELLO')) break; }
  const chroma = await p.eval('window.zx81emu.machine.chroma');
  check('Chroma 81 off: a new machine without it runs the program', chroma === false && text.startsWith('HELLO'), `${chroma} ${text.slice(0, 40)}`);
  await p.eval('window.zx81emu.setChroma(true).then(() => true)');
  const errors = p.errors();
  check('no script errors', !errors.length, JSON.stringify(errors).slice(0, 500));
} catch (e) {
  check('the browser test ran', false, String(e.stack || e));
} finally {
  close();
  server.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
