// Programs (.p): loaded by the ROM's own LOAD "" (typed, the .p going in at once when LOAD
// starts) and by injectP (straight into memory, as the harness and the page do). Both must
// leave the machine the same when the program starts at 16514, and the program prints and runs.
import { booted, type, runFrames, savePng, check, done, cellBits, glyph, same, SYS } from './util.mjs';
import { makeP, helloCode, CODE_AT, COUNT_AT, TEST_SCREEN } from './pfile.mjs';

const p = makeP(helloCode(), TEST_SCREEN);

// the machine as the program's first instruction finds it
function stateAtStart(m) {
  let got = null;
  m.cpu.trapFlags[CODE_AT] = 1;
  const theirs = m.cpu.onTrap;
  m.cpu.onTrap = (pc) => {
    if (pc === CODE_AT && !got) {
      const c = m.cpu;
      got = { regs: {}, stack: [], sys: [], mem: [] };
      for (const k of ['a', 'f', 'b', 'c', 'd', 'e', 'h', 'l', 'a_', 'f_', 'b_', 'c_', 'd_', 'e_', 'h_', 'l_', 'ix', 'iy', 'sp', 'i', 'im', 'iff1', 'iff2']) got.regs[k] = c[k];
      for (let a = c.sp; a < 0x8000; a++) got.stack.push(m.peek(a));
      for (let a = 0x4000; a < 0x4009; a++) got.sys.push(m.peek(a));
      for (let a = 0x4009; a < m.peek16(SYS.E_LINE); a++) got.mem.push(m.peek(a));
      got.nmiGen = m.nmiGen;
    }
    return theirs(pc);
  };
  return () => got;
}

console.log('LOAD ""');
const a = booted();
a.insertP(p);
const gotA = stateAtStart(a);
type(a, [['J'], ['SHIFT', 'P'], ['SHIFT', 'P'], ['NEWLINE']], 60); // LOAD ""
check('the ROM\'s LOAD "" ran the program (it got to 16514)', !!gotA());
check('HELLO printed', a.screenText()[0] === 'HELLO', JSON.stringify(a.screenText()[0]));
const c0 = a.peek(COUNT_AT);
runFrames(a, 5);
check('the program runs on (its count goes up)', a.peek(COUNT_AT) !== c0);
check('in SLOW mode: the picture goes on (VSYNCs)', a.vsyncs > 0 && a.peek(SYS.CDFLAG) & 0x80);
savePng(a, 'load.png');
check('HELLO in the picture', [0x2d, 0x2a, 0x31, 0x31, 0x34].every((code, i) => same(cellBits(a, i, 0), glyph(code))));

console.log('injectP');
const b = booted();
const gotB = stateAtStart(b);
b.injectP(p);
runFrames(b, 20);
check('injectP ran the program', !!gotB());
check('HELLO printed', b.screenText()[0] === 'HELLO');
const A = gotA(), B = gotB();
if (A && B) {
  const diff = Object.keys(A.regs).filter((k) => A.regs[k] !== B.regs[k]);
  check('the registers as LOAD "" leaves them', diff.length === 0, diff.map((k) => `${k} ${A.regs[k].toString(16)}/${B.regs[k].toString(16)}`).join(', '));
  check('the stack the same', same(A.stack, B.stack), `${A.stack.length} / ${B.stack.length} bytes`);
  check('the system variables below $4009 the same', same(A.sys, B.sys), `${A.sys} / ${B.sys}`);
  check('memory from $4009 to E_LINE the same', same(A.mem, B.mem));
}
savePng(b, 'injectp.png');
{
  let bad = 0;
  for (let r = 1; r < 24; r++) for (let c = 0; c < 32; c++) if (!same(cellBits(b, c, r), glyph(TEST_SCREEN(r, c)))) bad++;
  check('every character of the full screen right, as the ROM draws it', bad === 0, `${bad} cells wrong`);
}

console.log('FAST');
{
  // a program that turns the NMI generator off (FAST mode, as the ROM's FAST does) and loops:
  // no VSYNC, a blank screen
  const code = [0xd3, 0xfd, 0x21, 0x00, 0x00, 0x23, 0x18, 0xfd]; // OUT ($FD),A / LD HL,0 / INC HL / JR -3
  const m = booted();
  m.injectP(makeP(code));
  runFrames(m, 30);
  const v0 = m.vsyncs;
  runFrames(m, 10);
  check('no VSYNC in FAST mode', m.vsyncs === v0 && m.nmiGen === 0);
  check('the screen blank (white)', m.video.fb.every((c) => (c & 0xffffff) === 0xffffff));
  savePng(m, 'fast.png');
}
done();
