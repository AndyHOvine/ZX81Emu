// A program that draws the screen with a display driver of its own, as Hewco BASIC's programs
// will: the ROM's display routines (DISPLAY_1 to KEYBOARD) copied into the program's REM and
// IX pointed at the copy, which also counts its frames in a byte of its own. The ROM's NMI
// handler (the border's lines) and INT routine (the end of each line) stay in use. The picture
// must be the same as the ROM's own, steady, with the keyboard read.
import { booted, runFrames, savePng, check, done, cellBits, glyph, same, ROM, SYS } from './util.mjs';
import { makeP, asm, zx, CODE_AT, TEST_SCREEN } from './pfile.mjs';

const FROM = 0x0229, TO = 0x02e7; // DISPLAY_1 ... the end of KEYBOARD
const R_IX_1 = 0x0281, R_IX_2 = 0x028f;
// the CALLs and JPs inside the routines (their operands are moved with the copy)
const ABSOLUTE = [0x023e, 0x027e, 0x0288, 0x028c, 0x028f, 0x02ad];

let driverAt = 0;
const code = asm(CODE_AT, (a) => {
  // IX: the copy's place for where the ROM's display is now (the top or bottom border)
  a.b(0xdd, 0xe5, 0xe1); // PUSH IX / POP HL
  a.b(0x11); a.w(a.addr('driver') + 4 - FROM); // LD DE,driver + 4 - DISPLAY_1
  a.b(0x19, 0xe5, 0xdd, 0xe1); // ADD HL,DE / PUSH HL / POP IX
  // HELLO on the top line
  a.b(0x2a, 0x0c, 0x40, 0x23, 0x11); a.w(a.addr('text')); a.b(0x06, 5);
  a.label('loop'); a.b(0x1a, 0x77, 0x23, 0x13, 0x10); a.rel('loop');
  // the last key the driver read (LAST_K) shown as its low byte's bits on the second line
  a.label('spin');
  a.b(0x3a, 0x25, 0x40); // LD A,(LAST_K)
  a.b(0x32); a.w(a.addr('lastk')); // LD (lastk),A
  a.b(0x18); a.rel('spin');
  a.label('lastk'); a.b(0);
  a.label('text'); a.b(...zx('HELLO'));
  a.label('frames'); a.b(0);
  a.label('driver');
  driverAt = a.pc;
  a.b(0x21); a.w(a.addr('frames')); a.b(0x34); // LD HL,frames / INC (HL)
  for (let addr = FROM; addr < TO; addr++) a.b(ROM[addr]);
});
// move the copy's CALL and JP operands
const base = driverAt - CODE_AT + 4;
for (const at of ABSOLUTE) {
  const o = base + (at - FROM) + 1;
  const target = code[o] | (code[o + 1] << 8);
  const moved = target === FROM ? driverAt : driverAt + 4 + (target - FROM);
  code[o] = moved & 0xff;
  code[o + 1] = moved >> 8;
}
const FRAMES_AT = driverAt - 1;
const LASTK_AT = FRAMES_AT - 6;

const m = booted();
// count the ROM's display routine running (it shouldn't, once the program has started)
let romDisplay = 0;
m.cpu.trapFlags[FROM] = 1;
const theirs = m.cpu.onTrap;
m.cpu.onTrap = (pc) => { if (pc === FROM) romDisplay++; return theirs(pc); };
m.injectP(makeP(code, TEST_SCREEN));
runFrames(m, 30);
check('IX points at the program\'s own driver', m.cpu.ix === driverAt + 4 + (R_IX_1 - FROM) || m.cpu.ix === driverAt + 4 + (R_IX_2 - FROM), m.cpu.ix.toString(16));
romDisplay = 0;
const f0 = m.peek(FRAMES_AT), r0 = m.peek16(SYS.FRAMES), v0 = m.vsyncs;
runFrames(m, 100);
check('the ROM\'s display routine no longer runs', romDisplay === 0, `${romDisplay}`);
check('the driver counts its frames (100 frames: 100 or so)', Math.abs(((m.peek(FRAMES_AT) - f0) & 0xff) - 100) <= 2, `${(m.peek(FRAMES_AT) - f0) & 0xff}`);
check('FRAMES counts with it', Math.abs(((r0 - m.peek16(SYS.FRAMES)) & 0x7fff) - (m.vsyncs - v0)) <= 1);
check('a picture each frame', Math.abs(m.vsyncs - v0 - 100) <= 2, `${m.vsyncs - v0}`);
savePng(m, 'driver.png');
check('HELLO in the picture, each line of each character right', [0x2d, 0x2a, 0x31, 0x31, 0x34].every((c, i) => same(cellBits(m, i, 0), glyph(c))));
let bad = 0;
for (let r = 1; r < 24; r++) for (let c = 0; c < 32; c++) if (!same(cellBits(m, c, r), glyph(TEST_SCREEN(r, c)))) bad++;
check('every character of the full screen right (64 and their inverses)', bad === 0, `${bad} cells wrong`);
const before = m.video.fb.slice();
runFrames(m, 9);
check('the picture is steady', same(Array.from(before), Array.from(m.video.fb)));
// keys through the driver's KEYBOARD: A held shows in LAST_K
m.key('A', true);
runFrames(m, 3);
check('the driver reads the keyboard (A held: LAST_K $FDBF... low byte not $FF)', m.peek(LASTK_AT) !== 0xff, m.peek(LASTK_AT).toString(16));
m.key('A', false);
runFrames(m, 3);
check('and the key let go', m.peek(LASTK_AT) === 0xff, m.peek(LASTK_AT).toString(16));
done();
