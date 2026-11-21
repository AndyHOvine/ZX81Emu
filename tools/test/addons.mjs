// The add-ons: the Chroma 81 (colour: its attribute file and character-code modes), the
// ZON X-81 (an AY written through ports $DF and $1F) and the Kempston-style joystick (port
// $1F read), each on by default and able to be left off.
import { booted, makeMachine, runFrames, savePng, check, done, glyph, same, displayPixel, pixel, SYS } from './util.mjs';
import { makeP, asm, CODE_AT, TEST_SCREEN } from './pfile.mjs';
import { chromaColours } from '../../web/js/emu/zx81.js';

const COL = Array.from(chromaColours(), (c) => c & 0xffffff);

// the colours a cell is drawn in, as the frame buffer has them: { ink: [...], paper: [...] }
function cellColours(m, col, row) {
  const ink = new Set(), paper = new Set();
  const g = glyph(m.peek(m.peek16(SYS.D_FILE) + 1 + row * 33 + col));
  for (let l = 0; l < 8; l++) for (let x = 0; x < 8; x++) (g[l] & (0x80 >> x) ? ink : paper).add(displayPixel(m, col * 8 + x, row * 8 + l));
  return { ink: [...ink], paper: [...paper] };
}

console.log('Chroma 81');
{
  // reads the Chroma's port, turns on the attribute file (border bright red), and fills the
  // attribute file (the display file's addresses | $C000) with each address's low byte
  let resAt = 0;
  const code = asm(CODE_AT, (a) => {
    a.b(0x01, 0xef, 0x7f, 0xed, 0x78); // LD BC,$7FEF / IN A,(C)
    a.b(0x32); a.w(a.addr('res')); // LD (res),A
    a.b(0x3e, 0x3a, 0xed, 0x79); // LD A,%00111010 / OUT (C),A
    a.b(0x2a, 0x0c, 0x40, 0x7c, 0xf6, 0xc0, 0x67); // LD HL,(D_FILE) / LD A,H / OR $C0 / LD H,A
    a.b(0x01, 0x19, 0x03); // LD BC,793
    a.label('fill'); a.b(0x75, 0x23, 0x0b, 0x78, 0xb1, 0x20); a.rel('fill'); // LD (HL),L / INC HL / DEC BC / LD A,B / OR C / JR NZ
    a.label('spin'); a.b(0x18); a.rel('spin');
    a.label('res'); resAt = a.pc; a.b(0xff);
  });
  const m = booted();
  m.injectP(makeP(code, TEST_SCREEN));
  runFrames(m, 20);
  const dfile = m.peek16(SYS.D_FILE);
  check('reading $7FEF: bit 5 clear (colour is there)', (m.peek(resAt) & 0x20) === 0, m.peek(resAt).toString(16));
  check('the attribute file is in the Chroma\'s RAM', m.chromaRam[(dfile + 5) & 0x3fff] === ((dfile + 5) & 0xff));
  check('the display file is untouched, and the display\'s fetches at $C000+ read the RAM pack', m.ram[(dfile + 34) & 0x3fff] === TEST_SCREEN(1, 0) && m.screenText()[1].length > 0);
  savePng(m, 'chroma-attr.png');
  let bad = 0;
  for (let r = 1; r < 24; r++) {
    for (let c = 0; c < 32; c++) {
      const attr = (dfile + 1 + r * 33 + c) & 0xff;
      const g = glyph(TEST_SCREEN(r, c));
      const { ink, paper } = cellColours(m, c, r);
      const wantInk = g.some((v) => v) ? [COL[attr & 15]] : [];
      const wantPaper = g.some((v) => v !== 0xff) ? [COL[attr >> 4]] : [];
      if (!same(ink, wantInk) || !same(paper, wantPaper)) bad++;
    }
  }
  check('every cell in its ink and paper (attribute file)', bad === 0, `${bad} cells wrong`);
  check('the border bright red', pixel(m, 4, 4) === COL[10] && pixel(m, 700, 280) === COL[10], pixel(m, 4, 4).toString(16));
  check('dull is 69% (176), bright white 255, bright black black', COL[2] === 0x0000b0 && COL[15] === 0xffffff && COL[8] === 0);

  // character-code mode: each code's line has its colour at $C000 + code * 8 + line, the
  // inverse codes' at $C200 on
  m.ioWrite(0x7fef, 0x29); // colour on, character-code mode, border bright blue
  for (let i = 0; i < 0x400; i++) m.poke(0xc000 + i, i < 0x200 ? 0x72 : 0x4e); // paper 7 ink 2 / paper 4 ink 14
  runFrames(m, 3);
  savePng(m, 'chroma-code.png');
  const nrm = cellColours(m, 6, 2), inv = cellColours(m, 6, 1); // row 2 normal, row 1 inverse
  check('character-code mode: a normal character from the table\'s first half', same(nrm.ink, [COL[2]]) && same(nrm.paper, [COL[7]]), JSON.stringify(nrm));
  check('an inverse one from the second half', same(inv.ink, [COL[14]]) && same(inv.paper, [COL[4]]), JSON.stringify(inv));
  check('the border bright blue', pixel(m, 4, 4) === COL[9]);

  // colour off: black on white, border white
  m.ioWrite(0x7fef, 0x0a);
  runFrames(m, 3);
  check('colour off: black on white again', same(cellColours(m, 6, 2).ink, [0]) && pixel(m, 4, 4) === 0xffffff);
}
{
  const m = makeMachine({ chroma: false });
  check('no Chroma 81: $7FEF reads with bit 5 set', (m.ioRead(0x7fef) & 0x20) !== 0);
  m.ioWrite(0x7fef, 0x3a);
  check('and colour can\'t be turned on', !m.colourOn);
  m.poke(0xc123, 0x55);
  check('$C000 on is the RAM pack again', m.peek(0x4123) === 0x55);
}

console.log('ZON X-81');
{
  // a tone on A: period 254, volume 15, the mixer tone A only, through OUT ($DF) and OUT ($1F)
  const regs = [[0, 254], [1, 0], [7, 0x3e], [8, 15]];
  const code = asm(CODE_AT, (a) => {
    for (const [r, v] of regs) a.b(0x3e, r, 0xd3, 0xdf, 0x3e, v, 0xd3, 0x1f); // LD A,r / OUT ($DF),A / LD A,v / OUT ($1F),A
    a.label('spin'); a.b(0x18); a.rel('spin');
  });
  const m = booted();
  m.injectP(makeP(code));
  m.psg.take();
  runFrames(m, 20);
  const r = m.psg.regs;
  check('the AY\'s registers written through $DF and $1F', r[0] === 254 && r[1] === 0 && r[7] === 0x3e && r[8] === 15, Array.from(r.slice(0, 9)).join(','));
  const s = m.psg.take();
  let lo = 1, hi = -1;
  for (const v of s) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  check('a tone comes out', s.length > 1000 && hi - lo > 0.1, `${s.length} samples, ${lo.toFixed(2)}..${hi.toFixed(2)}`);
  // the AY at half the Z80's clock: 3.25 MHz / 2 / 16 / 254 = 400 Hz; count the waves
  let crossings = 0;
  for (let i = 2; i < s.length; i += 2) if ((s[i] >= 0) !== (s[i - 2] >= 0)) crossings++;
  const hz = crossings / 2 / (s.length / 2 / 48000);
  check('at 400 Hz (the AY\'s clock 1.625 MHz)', Math.abs(hz - 400) < 20, `${hz.toFixed(0)} Hz`);
  m.ioWrite(0x00ff, 0); // OUT ($FF), as the ROM ends VSYNC: not the ZON X's port
  m.ioWrite(0x7fef, 0); // the Chroma's port: nor this
  m.ioWrite(0x091f, 0x0c); // data: to the register last chosen through $DF (8)
  check('OUT ($FF) and the Chroma\'s port don\'t choose a register', m.psg.regs[8] === 0x0c && m.psg.regs[0] === 254, Array.from(m.psg.regs.slice(0, 9)).join(','));
  const off = makeMachine({ zonx: false });
  off.ioWrite(0x08df, 8);
  off.ioWrite(0x0f1f, 15);
  check('no ZON X-81: the writes go nowhere', off.psg.regs[8] === 0);
}

console.log('joystick');
{
  const m = makeMachine();
  check('Kempston: nothing held reads 0', m.ioRead(0x001f) === 0);
  m.setJoystick(1 | 16); // up, fire
  check('up and fire: bits 3 and 4', m.ioRead(0x001f) === 0x18, m.ioRead(0x001f).toString(16));
  m.setJoystick(8 | 4); // right, left
  check('right bit 0, left bit 1', m.ioRead(0x001f) === 0x03);
  m.setJoystick(2);
  check('down bit 2', m.ioRead(0x001f) === 0x04);
  check('any port with A5 low reads it (as the loose Kempston)', m.ioRead(0xffdf) === 0x04 && m.ioRead(0x00ff) === 0xff);
  check('the keyboard isn\'t touched', (m.ioRead(0xeffe) & 0x1f) === 0x1f);
  // a program reading it: IN A,($1F) into memory, again and again
  let at = 0;
  const code = asm(CODE_AT, (a) => {
    a.label('spin'); a.b(0xdb, 0x1f, 0x32); a.w(a.addr('res')); a.b(0x18); a.rel('spin');
    a.label('res'); at = a.pc; a.b(0xff);
  });
  const p = booted();
  p.injectP(makeP(code));
  runFrames(p, 10);
  p.setJoystick(16 | 8);
  runFrames(p, 2);
  check('a program\'s IN A,($1F) reads fire and right', p.peek(at) === 0x11, p.peek(at).toString(16));
  // as the ZX81's cursor keys instead: 5 6 7 8, and 0 for fire
  const c = makeMachine({ joystick: 'cursor' });
  c.setJoystick(4 | 16); // left, fire
  check('cursor keys: left is 5 (half-row $F7, bit 4)', (c.ioRead(0xf7fe) & 0x1f) === 0x0f);
  check('fire is 0 (half-row $EF, bit 0)', (c.ioRead(0xeffe) & 0x1f) === 0x1e);
  c.setJoystick(1 | 2 | 8);
  check('up 7, down 6, right 8 (half-row $EF, bits 3, 4 and 2)', (c.ioRead(0xeffe) & 0x1f) === 0x03, (c.ioRead(0xeffe) & 0x1f).toString(2));
  check('and the Kempston port reads nothing then', c.ioRead(0x001f) === 0xff);
}
done();
