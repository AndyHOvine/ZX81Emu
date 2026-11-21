// The ROM starting up to the K cursor (the display file and the picture), its picture steady
// and the frame count at 50 a second, keys reaching BASIC (PRINT "HELLO" typed and run).
import { booted, makeMachine, type, runFrames, savePng, check, done, cellBits, glyph, same, hex, displayPixel, pixel, SYS, FB_WIDTH, FB_HEIGHT } from './util.mjs';

console.log('boot');
const m = booted();
const text = m.screenText();
check('ready at the K cursor in under 5 seconds', m.frames < 250, `${m.frames} frames`);
check('the display file is full size (24 x 32 and 25 HALTs)', m.peek16(SYS.VARS) - m.peek16(SYS.D_FILE) === 793);
check('the K cursor (inverse K) on the bottom row', text[23] === 'k' && text.slice(0, 23).every((l) => l === ''), JSON.stringify(text));
runFrames(m, 2);
savePng(m, 'boot.png');
check('the K cursor in the picture, line by line as the ROM draws it', same(cellBits(m, 0, 23), glyph(0xb0)), hex(cellBits(m, 0, 23)));
let others = 0;
for (let y = 0; y < FB_HEIGHT; y++) for (let x = 0; x < FB_WIDTH; x++) if (pixel(m, x, y) !== 0xffffff) others++;
const inked = glyph(0xb0).reduce((n, v) => n + [...v.toString(2)].filter((b) => b === '1').length, 0);
check('nothing else on the screen (white, border too)', others === inked * 2, `${others} pixels not white`);
check('the screen has the MARGIN of a 50 Hz machine (55)', m.peek(SYS.MARGIN) === 55);

// the picture stays still: the same frame buffer after more frames
const before = m.video.fb.slice();
runFrames(m, 7);
check('the picture is steady', same(Array.from(before), Array.from(m.video.fb)));

console.log('frames');
{
  const f0 = m.peek16(SYS.FRAMES) & 0x7fff, v0 = m.vsyncs;
  runFrames(m, 500); // 500 PAL frames
  const f1 = m.peek16(SYS.FRAMES) & 0x7fff;
  const counted = (f0 - f1 + 0x8000) % 0x8000;
  // (the ROM's frame is 310 lines, not quite 312: 50.66 pictures a second)
  console.log(`  (FRAMES counted ${counted} in 500 frames, 9.94 seconds)`);
  check('FRAMES counts 50 a second (500 in 500 frames, to 1%)', Math.abs(counted - 500) <= 8, `${counted}`);
  check('a picture for each count', m.vsyncs - v0 === counted, `${m.vsyncs - v0}`);
}

console.log('keys');
{
  // P is PRINT in K mode, SHIFT + P is "
  type(m, [['P'], ['SHIFT', 'P'], ['H'], ['E'], ['L'], ['L'], ['O'], ['SHIFT', 'P']]);
  check('PRINT "HELLO" typed into the edit line', m.screenText()[23] === 'PRINT "HELLO"l', JSON.stringify(m.screenText()[23]));
  type(m, [['NEWLINE']], 40);
  const t = m.screenText();
  check('run: HELLO at the top, report 0/0 at the bottom', t[0] === 'HELLO' && t[23] === '0/0', JSON.stringify(t));
  savePng(m, 'hello.png');
  const want = [0x2d, 0x2a, 0x31, 0x31, 0x34]; // H E L L O
  check('HELLO in the picture', want.every((c, i) => same(cellBits(m, i, 0), glyph(c))));
  // the keyboard straight: the half-row of A-G read with A held
  const k = makeMachine();
  k.key('A', true);
  check('a key down reads 0 in its half-row ($FD: A S D F G)', (k.ioRead(0xfdfe) & 0x1f) === 0x1e);
  k.key('A', false);
  k.key('SHIFT', true);
  check('SHIFT is in the CAPS SHIFT place ($FE, bit 0)', (k.ioRead(0xfefe) & 0x1f) === 0x1e);
  k.key('SHIFT', false);
  k.key('.', true);
  check('. is in the SYMBOL SHIFT place ($7F, bit 1)', (k.ioRead(0x7ffe) & 0x1f) === 0x1d);
  check('bit 6 high (50 Hz), bit 7 low (no tape)', (k.ioRead(0xfffe) & 0xc0) === 0x40);
}

done();
