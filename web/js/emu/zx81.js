// The Sinclair ZX81 for ZX81Emu, written for it in 2026. GPL v2 or later, see LICENSE.
//
// A PAL ZX81 (3.25 MHz) with the 16K RAM pack, and three add-ons, each of which can be left
// off: the ZON X-81 sound unit (an AY-3-8912), the Chroma 81 colour interface and a
// Kempston-style joystick interface. Usable in Node with no page: the tests and Hewco BASIC
// run it there.
//
// Memory: the 8K ROM at $0000, again at $2000 (and at $8000 and $A000); the 16K RAM pack at
// $4000-$7FFF, seen again at $C000-$FFFF. With the Chroma 81 its own 16K is at $C000-$FFFF for
// the Z80's reads and writes, but the display's fetches there still get the RAM pack's bytes.
//
// The ULA, as the real one works (EightyOne's behaviour the reference):
// - the NMI generator: an OUT to a port with A0 low turns it on, A1 low off. While it is on,
//   each HSYNC (every 207 T-states) sends an NMI. The ROM's NMI handler counts the border's
//   lines with them. A HALT waits for the NMI to the T-state (the ULA's WAIT), so the line the
//   display starts on is always the same
// - VSYNC: an IN from a port with A0 low while the NMI generator is off starts it (and reads
//   the keyboard's half-rows on A8-A15), any OUT ends it. The line counter is held at 0 while
//   it lasts. The picture is finished when it starts and a new one begins when it ends
// - the display: an opcode fetch (M1) at an address with A15 set, of a byte with bit 6 clear,
//   gives the Z80 a NOP; the ULA takes the byte's low 6 bits as a character code and bit 7 as
//   inverse, and shows the 8 pixels at I * 256 + code * 8 + the line counter. Other bytes (a
//   HALT, $76) the Z80 runs as they are
// - the INT: the Z80's /INT is A6, so it comes (with interrupts on) when the refresh address,
//   R, has bit 6 low on the last fetch. The ROM's display routine sets R so that this happens
//   at the end of each line. The interrupt's acknowledge sets the HSYNC counter going again,
//   so each line's HSYNC is a fixed time after it
// - HSYNC: every 207 T-states; it moves the 3-bit line counter on, starts a new line on the
//   screen, and sends the NMI
//
// FAST mode is the NMI generator off: no NMIs, no VSYNC, and the screen blank.
//
// The tape: the ZX81's tape output is VSYNC, so the pulses SAVE makes (an OUT ends VSYNC, an
// IN starts it again) are recorded as files (tapeSaved), and a tape played (playTape) is bit 7
// of a read of the ULA's port, as the ROM's LOAD reads it. Both are in the ROM's own format:
// a byte is 8 bits, the high one first; a bit 4 pulses (0) or 9 (1), each 932 T-states (about
// 500 of signal), then about 4,800 without; a file its name (the last character with bit 7
// set) and its bytes, with no end marker. A .p put in with insertP goes in at once instead.

import { Z80 } from './z80.js';
import { Video, FB_WIDTH, FB_HEIGHT, BORDER, chromaColours } from './video.js';
import { Sound } from './sound.js';
import { ZX_KEYS, CHAR_TO_KEYS, keysOf, zxChar } from './keys.js';

export { FB_WIDTH, FB_HEIGHT, chromaColours };

export const STATE_VERSION = 1;

export const CLOCK = 3250000; // T-states a second
export const LINE_T = 207; // T-states a line
export const LINES = 312; // lines a PAL frame
export const FRAME_T = LINE_T * LINES; // 64584: the emulator's frame, a PAL frame (19.9 ms)

// where the HSYNC comes in the line, in T-states after the interrupt's acknowledge, and the
// NMI after it (at the HSYNC pulse's end)
const HSYNC_AT = 8;
const NMI_AFTER = 16;
const NEVER = 1e9;
// The screen: the frame buffer's first line and first pixel, as the beam counts them. The
// ROM's display has its first character line 56 lines after VSYNC and its first character 75
// T-states after the HSYNC counter's start (the pixels come 4 T-states after the fetch)
const FIRST_LINE = 56 - BORDER;
const FIRST_X = 2 * 75 - BORDER;

export const JOY = { UP: 1, DOWN: 2, LEFT: 4, RIGHT: 8, FIRE: 16, FIRE2: 32 };
export const JOYSTICK_TYPES = ['kempston', 'cursor', 'none'];

// the keys the cursor joystick presses: up, down, left, right, fire (the ZX81's cursor keys
// and 0, as games read them)
const CURSOR_KEYS = ['7', '6', '5', '8', '0'];

// The ROM (edition 3): the system variables, and the places ZX81Emu needs
export const SYS = {
  ERR_NR: 0x4000, FLAGS: 0x4001, ERR_SP: 0x4002, RAMTOP: 0x4004, MODE: 0x4006, PPC: 0x4007,
  VERSN: 0x4009, E_PPC: 0x400a, D_FILE: 0x400c, DF_CC: 0x400e, VARS: 0x4010, DEST: 0x4012,
  E_LINE: 0x4014, CH_ADD: 0x4016, STKBOT: 0x401a, STKEND: 0x401c, LAST_K: 0x4025,
  MARGIN: 0x4028, NXTLIN: 0x4029, FRAMES: 0x4034, CDFLAG: 0x403b,
};
const ROM_NEXT_PROG = 0x0347; // LOAD, waiting for the tape's first byte
const ROM_SLOW_FAST = 0x0207; // where LOAD goes when the last byte is in
const ROM_SIGNATURE = [0xcd, 0x4c, 0x03, 0x18, 0xfb]; // NEXT_PROG: CALL IN_BYTE, JR NEXT_PROG

// the tape's timing, in T-states, as the ROM's SAVE makes it (OUT_BYTE, $031E): a pulse's
// signal and the whole pulse, the quiet after a bit's last pulse; the gap that ends a bit when
// recording (a bit's pulses come every 932), and the quiet that ends a file (or anything not
// 4 or 9 pulses, such as a picture's VSYNC)
const TAPE_HIGH = 500;
const TAPE_PULSE = 932;
const TAPE_BIT_QUIET = 4820;
const TAPE_BIT_GAP = 2500;
const TAPE_FILE_GAP = 30000;

// The ROM waiting for a key (SLOW_DISP, in the editor): the machine is ready the first time it
// gets there (some 135 frames, 2.7 seconds, after switching on: the 16K's display file takes
// a while to make), or after READY_FRAMES whatever happens
const ROM_SLOW_DISP = 0x04cf;
const READY_FRAMES = 500;

// The machine as the ROM's LOAD "" (typed at the K cursor) leaves it when the last byte is in
// and it goes back to BASIC through SLOW_FAST: the stack holds just the error return at
// ERR_SP (RAMTOP - 4), which is NEXT_LINE's return from LINE_RUN, so the command line ends and
// the program runs from NXTLIN; and the system variables below $4009, which a .p doesn't hold.
// Measured from the ROM itself: tools/test/load.mjs checks injectP against the ROM's own LOAD.
const LOAD_RETURN = 0x0676; // NEXT_LINE, after CALL LINE_RUN
const LOAD_FLAGS = 0x80; // FLAGS as the statement running LOAD has them

// the Z80 with the ZX81's ULA round it: the display's fetches, the NMI, the INT from R
class Zx81Cpu extends Z80 {
  constructor(m) {
    super(m);
    this.m = m;
    this.intLen = 0; // no frame interrupt: the INT is A6 at the refresh
    this.frameLen = FRAME_T;
    this.ioContended = false; // no contention on the ZX81: the ULA stops the Z80 only by WAIT
    this.noMreqContended = false;
    // the last fetch's refresh address (R before it went up) had bit 6 low
    this.intHook = () => ((this.r - 1) & 0x40) === 0;
  }

  fetchOp() {
    const pc = this.pc;
    if (pc & 0x8000) {
      const m = this.m;
      const v = pc & 0x4000 ? m.ram[pc & 0x3fff] : m.rom[pc & 0x1fff];
      this.t += 4;
      this.pc = (pc + 1) & 0xffff;
      this.incR();
      if (v & 0x40) return v;
      m.displayFetch(pc, v, this.t);
      return 0;
    }
    return super.fetchOp();
  }

  interrupt() {
    const t0 = this.t;
    super.interrupt();
    this.m.intAck(t0);
  }

  nmi() {
    if (this.halted) {
      this.halted = 0;
      this.pc = (this.pc + 1) & 0xffff;
    }
    this.iff1 = 0;
    this.incR();
    this.t += 5;
    this.push(this.pc);
    this.pc = 0x66;
    this.wz = 0x66;
    this.qf = 0;
    this.nmis++;
  }

  step() {
    const m = this.m;
    // a HALT with the NMI generator on: the ULA's WAIT holds the Z80 so that the NMI is taken
    // at its T-state
    if (this.halted && m.nmiGen && !(this.trapFlags !== null && this.trapFlags[this.pc])) {
      const dt = m.nextNmi - this.t;
      if (dt >= 0 && dt < 4) {
        this.t += dt;
        m.catchUp(this.t);
        if (m.nmiPending) { m.nmiPending = 0; this.nmi(); m.catchUp(this.t); return; }
      }
    }
    super.step();
    m.catchUp(this.t);
    if (m.nmiPending) {
      m.nmiPending = 0;
      this.nmi();
      m.catchUp(this.t);
    }
  }
}

export class Zx81 {
  constructor({ rom, roms, sampleRate = 48000, joystick = 'kempston', chroma = true, zonx = true } = {}) {
    const r = rom || (roms && (roms.zx81 || roms.rom));
    if (!r) throw new Error('The ZX81 ROM is missing');
    this.rom = new Uint8Array(0x2000);
    this.rom.set(r.subarray(0, 0x2000));
    this.ram = new Uint8Array(0x4000); // the 16K RAM pack, $4000-$7FFF
    this.chromaRam = new Uint8Array(0x4000); // the Chroma 81's, $C000-$FFFF
    this.sampleRate = sampleRate;
    this.chroma = !!chroma;
    this.zonx = !!zonx;
    this.joyType = JOYSTICK_TYPES.includes(joystick) ? joystick : 'kempston';
    this.model = 'zx81';
    this.info = { name: 'ZX81 (16K)', model: 'zx81' };
    this.cpu = new Zx81Cpu(this);
    this.cpu.nmis = 0;
    this.video = new Video();
    this.psg = new Sound({ sampleRate, clock: CLOCK, ay: true });
    this.keyCount = new Uint8Array(64);
    this.matrix = new Uint8Array(8);
    this.typedMatrix = new Uint8Array(8);
    this.joy = 0;
    this.tapeP = null; // a .p for the ROM's LOAD
    this.tapeIn = null; // a tape playing: its pulses' starts and ends, in T-states from switch-on
    this.tapeOut = { files: [], bytes: [], bits: 0, byte: 0, pulses: 0, last: 0 };
    this.hardReset();
  }

  // ---------------------------------------------------------------- memory
  read(addr) {
    if (addr & 0x4000) {
      if (addr & 0x8000 && this.chroma) return this.chromaRam[addr & 0x3fff];
      return this.ram[addr & 0x3fff];
    }
    return this.rom[addr & 0x1fff];
  }

  write(addr, v) {
    if (!(addr & 0x4000)) return;
    if (addr & 0x8000 && this.chroma) this.chromaRam[addr & 0x3fff] = v;
    else this.ram[addr & 0x3fff] = v;
  }

  peek(addr) { return this.read(addr & 0xffff); }
  poke(addr, v) { this.write(addr & 0xffff, v & 0xff); }
  peek16(addr) { return this.peek(addr) | (this.peek(addr + 1) << 8); }
  poke16(addr, v) { this.poke(addr, v & 0xff); this.poke(addr + 1, (v >> 8) & 0xff); }

  // ---------------------------------------------------------------- I/O
  intVector() { return 0xff; }

  ioRead(port) {
    let v = 0xff;
    if (!(port & 1)) {
      // the ULA: the keyboard (bit 6 high: a 50 Hz machine; bit 7 the tape, quiet), and VSYNC
      if (!this.nmiGen) this.startVsync(this.cpu.t);
      const hi = port >> 8;
      let bits = 0;
      for (let r = 0; r < 8; r++) if (!(hi & (1 << r))) bits |= this.matrix[r] | this.typedMatrix[r] | this.joyKeyRow(r);
      v = (~bits & 0x1f) | 0x60;
      if (this.tapeIn && this.tapeLevel(this.tBase + this.cpu.t)) v |= 0x80;
    }
    if (this.joyType === 'kempston' && !(port & 0x20)) {
      const b = this.joy;
      v &= (b & JOY.RIGHT ? 1 : 0) | (b & JOY.LEFT ? 2 : 0) | (b & JOY.DOWN ? 4 : 0) | (b & JOY.UP ? 8 : 0) | (b & JOY.FIRE ? 16 : 0);
    }
    if (this.chroma && port === 0x7fef) v &= 0xdf; // bit 5 clear: colour is there
    return v;
  }

  ioWrite(port, v) {
    const t = this.cpu.t;
    if (this.vsync) {
      this.endVsync(t);
      this.tapePulse(this.tBase + t);
    }
    if (!(port & 1)) this.nmiGen = 1;
    if (!(port & 2)) this.nmiGen = 0;
    // the ZON X-81: A0-A4 high and A5 low; A7 high chooses the register ($DF), low writes it ($1F)
    if (this.zonx && (port & 0x3f) === 0x1f) {
      if (port & 0x80) this.psg.selectReg(v);
      else this.psg.writeReg(t, v);
    }
    if (this.chroma && port === 0x7fef) this.chromaPort = v;
  }

  // keys the cursor joystick holds in half-row r
  joyKeyRow(r) {
    if (this.joyType !== 'cursor' || !this.joy) return 0;
    let bits = 0;
    for (let k = 0; k < 5; k++) {
      if (!(this.joy & (1 << k))) continue;
      const code = ZX_KEYS[CURSOR_KEYS[k]];
      if (code >> 3 === r) bits |= 1 << (code & 7);
    }
    return bits;
  }

  // ---------------------------------------------------------------- the ULA
  // the HSYNCs up to T-state t
  catchUp(t) {
    for (;;) {
      if (this.nextNmi < this.nextHsync) {
        if (t < this.nextNmi) return;
        this.nextNmi = NEVER;
        if (this.nmiGen) this.nmiPending = 1;
      } else {
        if (t < this.nextHsync) return;
        this.hsync(this.nextHsync);
      }
    }
  }

  hsync(at) {
    this.lineOrigin = at - HSYNC_AT;
    this.nextHsync = at + LINE_T;
    this.nextNmi = at + NMI_AFTER;
    if (!this.vsync) this.lcntr = (this.lcntr + 1) & 7;
    this.beamLine++;
    this.video.startLine(this.beamLine - FIRST_LINE, this.borderColour());
  }

  intAck(t) {
    this.nextHsync = t + HSYNC_AT;
  }

  startVsync(t) {
    if (this.vsync) return;
    this.catchUp(t);
    this.vsync = 1;
    this.lcntr = 0;
    // the picture is finished (a short one, from VSYNCs close together, is not shown)
    if (this.beamLine > 200) {
      this.video.present(this.beamLine - FIRST_LINE + 1, this.borderColour());
      this.framesNoPicture = 0;
    }
    this.vsyncs++;
  }

  endVsync(t) {
    this.catchUp(t);
    this.vsync = 0;
    this.lcntr = 0;
    this.beamLine = 0;
  }

  // the Chroma 81: colour on
  get colourOn() { return this.chroma && (this.chromaPort & 0x20) !== 0; }

  borderColour() { return this.colourOn ? this.chromaPort & 15 : 15; }

  // a character fetched for the display at addr (code v), its pixels from T-state t
  displayFetch(addr, v, t) {
    const code = v & 0x3f, inv = v & 0x80;
    const lc = this.lcntr;
    let bits = this.read(((this.cpu.i & 0xfe) << 8) | (code << 3) | lc);
    if (inv) bits ^= 0xff;
    let ink = 0, paper = 15;
    if (this.colourOn) {
      const c = this.chromaPort & 0x10 ? this.chromaRam[addr & 0x3fff] : this.chromaRam[((code << 3) | lc) + (inv ? 0x200 : 0)];
      ink = c & 15;
      paper = c >> 4;
    }
    this.video.pixels(2 * (t - this.lineOrigin) - FIRST_X, this.beamLine - FIRST_LINE, bits, ink, paper);
  }

  // ---------------------------------------------------------------- the tape
  // A tape played from now: files, each an array of bytes (its name, the last character with
  // bit 7 set, then its bytes, as SAVE writes them), after `lead` T-states of quiet (half a
  // second unless given) and with a second of quiet between them. null stops it.
  playTape(files, { lead = CLOCK / 2, gap = CLOCK } = {}) {
    if (!files) { this.tapeIn = null; return; }
    const edges = [];
    let t = this.tBase + this.cpu.t + lead;
    for (const file of files) {
      for (const byte of file) {
        for (let bit = 7; bit >= 0; bit--) {
          const n = (byte >> bit) & 1 ? 9 : 4;
          for (let k = 0; k < n; k++) {
            edges.push(t, t + TAPE_HIGH);
            t += TAPE_PULSE;
          }
          t += TAPE_BIT_QUIET - (TAPE_PULSE - TAPE_HIGH);
        }
      }
      t += gap;
    }
    this.tapeIn = { edges, i: 0, end: t };
  }

  // true while the tape has finished playing (or none is in)
  get tapeEnded() { return !this.tapeIn || this.tBase + this.cpu.t >= this.tapeIn.end; }

  // the tape's signal at T-state t (from switch-on): on during a pulse
  tapeLevel(t) {
    const p = this.tapeIn, e = p.edges;
    while (p.i < e.length && e[p.i + 1] <= t) p.i += 2;
    return p.i < e.length && e[p.i] <= t;
  }

  // a pulse to the tape at T-state t: an OUT ending VSYNC
  tapePulse(t) {
    const o = this.tapeOut;
    const gap = t - o.last;
    o.last = t;
    if (gap > TAPE_BIT_GAP) {
      this.tapeBit();
      if (gap > TAPE_FILE_GAP) this.tapeFileEnd();
    }
    o.pulses++;
  }

  // a bit's pulses counted: 4 a 0, 9 a 1; anything else ends the file
  tapeBit() {
    const o = this.tapeOut, n = o.pulses;
    o.pulses = 0;
    if (!n) return;
    const bit = n >= 3 && n <= 5 ? 0 : n >= 8 && n <= 10 ? 1 : -1;
    if (bit < 0) { this.tapeFileEnd(); return; }
    o.byte = ((o.byte << 1) | bit) & 0xff;
    if (++o.bits === 8) {
      o.bytes.push(o.byte);
      o.bits = 0;
      o.byte = 0;
    }
  }

  tapeFileEnd() {
    const o = this.tapeOut;
    if (o.bytes.length) o.files.push(Uint8Array.from(o.bytes));
    o.bytes = [];
    o.bits = 0;
    o.byte = 0;
  }

  // The files saved to the tape so far, each a Uint8Array (its name, then its bytes); one
  // still being saved is left out. clear: forget them after.
  tapeSaved(clear = false) {
    const o = this.tapeOut;
    if (this.tBase + this.cpu.t - o.last > TAPE_FILE_GAP) {
      this.tapeBit();
      this.tapeFileEnd();
    }
    const files = o.files.slice();
    if (clear) o.files = [];
    return files;
  }

  // ---------------------------------------------------------------- traps
  onTrapAt(pc) {
    if (pc === ROM_SLOW_DISP) { this.romWaiting = true; return false; }
    if (pc === ROM_NEXT_PROG && this.tapeP && this.romIs(ROM_NEXT_PROG, ROM_SIGNATURE)) return this.fastLoad();
    return false;
  }

  romIs(addr, sig) {
    for (let i = 0; i < sig.length; i++) if (this.rom[(addr + i) & 0x1fff] !== sig[i]) return false;
    return true;
  }

  // LOAD: the whole .p at once, from $4009 to E_LINE, then on as the ROM goes when the last
  // byte is in (registers as its loop leaves them)
  fastLoad() {
    const p = this.tapeP, cpu = this.cpu;
    this.tapeP = this.tapeKeep ? p : null;
    const end = this.putP(p);
    cpu.hl = end;
    cpu.de = 0xffff;
    cpu.b = 0;
    cpu.c = this.peek(end - 1);
    cpu.pc = ROM_SLOW_FAST;
    return true;
  }

  // the .p's bytes from $4009, up to E_LINE (as the ROM's LOAD stops there); returns E_LINE
  putP(p) {
    if (!p || p.length < 0x40) throw new Error('Not a ZX81 program (.p)');
    for (let i = 0; i < p.length; i++) {
      const addr = SYS.VERSN + i;
      if (addr >= 0x8000) break;
      this.poke(addr, p[i]);
      if (addr > SYS.E_LINE && addr + 1 >= this.peek16(SYS.E_LINE)) break;
    }
    return this.peek16(SYS.E_LINE);
  }

  // ---------------------------------------------------------------- running
  hardReset() {
    this.ram.fill(0);
    this.chromaRam.fill(0);
    this.chromaPort = 0;
    this.nmiGen = 0;
    this.nmiPending = 0;
    this.vsync = 0;
    this.lcntr = 0;
    this.beamLine = 0;
    this.lineOrigin = 0;
    this.nextHsync = LINE_T;
    this.nextNmi = NEVER;
    this.vsyncs = 0;
    this.framesNoPicture = 0;
    this.tBase = 0;
    this.frames = 0;
    this.video.reset();
    this.psg.reset();
    const cpu = this.cpu;
    cpu.reset();
    cpu.t = 0;
    cpu.nmis = 0;
    cpu.trapFlags = new Uint8Array(0x10000);
    cpu.trapFlags[ROM_NEXT_PROG] = 1;
    cpu.trapFlags[ROM_SLOW_DISP] = 1;
    this.romWaiting = false;
    cpu.onTrap = (pc) => this.onTrapAt(pc);
    this.typeQueue = [];
    this.typeHold = 0;
    this.typeGap = 0;
    this.typedMatrix.fill(0);
    this.readyHandlers = [];
    this.ready = false;
  }

  reset() { this.hardReset(); }

  endFrame() {
    const len = FRAME_T;
    this.catchUp(len);
    this.psg.endFrame(len);
    this.cpu.t -= len;
    this.nextHsync -= len;
    if (this.nextNmi < NEVER) this.nextNmi -= len;
    this.lineOrigin -= len;
    this.tBase += len;
    this.frames++;
    // no VSYNC for a while: the television has no picture
    if (++this.framesNoPicture >= 3) this.video.blank(this.borderColour());
    this.video.frameCompleted = 1;
    if (!this.ready && (this.romWaiting || this.frames >= READY_FRAMES)) this.becomeReady();
  }

  // a PAL frame (or less, if the debugger ends it: video.frameCompleted)
  runFrame() {
    this.serviceTyping();
    const cpu = this.cpu, v = this.video;
    while (cpu.t >= FRAME_T) this.endFrame();
    v.frameCompleted = 0;
    while (!v.frameCompleted) {
      cpu.step();
      if (cpu.t >= FRAME_T) this.endFrame();
    }
  }

  runCycles(n) {
    const cpu = this.cpu;
    let left = n;
    while (left > 0) {
      const before = cpu.t;
      cpu.step();
      left -= cpu.t - before;
      while (cpu.t >= FRAME_T) {
        this.endFrame();
        this.serviceTyping();
      }
    }
  }

  get cycles() { return this.tBase + this.cpu.t; }
  get clock() { return CLOCK; }
  get cyclesPerFrame() { return FRAME_T; }
  get busy() { return false; }

  // ---------------------------------------------------------------- keys, joystick
  key(name, down) {
    for (const k of keysOf(name)) {
      const code = ZX_KEYS[k];
      if (down) this.keyCount[code]++;
      else if (this.keyCount[code] > 0) this.keyCount[code]--;
      const row = code >> 3, bit = 1 << (code & 7);
      if (this.keyCount[code]) this.matrix[row] |= bit;
      else this.matrix[row] &= ~bit;
    }
  }

  releaseAllKeys() {
    this.keyCount.fill(0);
    this.matrix.fill(0);
  }

  // bits: JOY.UP, DOWN, LEFT, RIGHT, FIRE
  setJoystick(bits) {
    this.joy = bits & 0x3f;
  }

  setJoystickType(type) {
    this.joyType = JOYSTICK_TYPES.includes(type) ? type : 'none';
  }

  setChroma(on) {
    this.chroma = !!on;
  }

  setZonX(on) {
    this.zonx = !!on;
    if (!on) this.psg.reset();
  }

  typeText(text) {
    for (const ch of text) {
      const k = CHAR_TO_KEYS[ch];
      if (k) this.typeQueue.push(k);
    }
  }

  // presses keys together (names as key() takes them), as one keystroke
  typeKeys(...names) {
    const keys = names.flatMap((n) => keysOf(n));
    if (keys.length) this.typeQueue.push(keys);
  }

  typeKey(name, shift = false) {
    this.typeKeys(...(shift ? ['SHIFT', name] : [name]));
  }

  typeWait(frames) {
    this.typeQueue.push(frames);
  }

  // Typing: each key is held for a few frames (the ROM reads the keyboard once a picture and
  // wants it steady), then let go for a few; longer after NEWLINE, while BASIC takes the line
  // in (in FAST mode, with no pictures, for as long as that takes).
  serviceTyping() {
    if (!this.ready) return;
    if (this.typeHold > 0) {
      if (++this.typeHold <= 4) return;
      this.typeHold = 0;
      this.typedMatrix.fill(0);
      this.typeGap = this.lastTyped.includes('NEWLINE') ? 30 : 4;
      return;
    }
    if (this.typeGap > 0) {
      this.typeGap--;
      return;
    }
    if (!this.typeQueue.length) return;
    const next = this.typeQueue.shift();
    if (typeof next === 'number') { this.typeGap = next; return; }
    this.lastTyped = next;
    for (const k of next) {
      const code = ZX_KEYS[k];
      this.typedMatrix[code >> 3] |= 1 << (code & 7);
    }
    this.typeHold = 1;
  }

  get typing() { return this.typeQueue.length > 0 || this.typeHold > 0; }

  onReady(fn) {
    if (this.ready) fn(this);
    else this.readyHandlers.push(fn);
  }

  becomeReady() {
    this.ready = true;
    const handlers = this.readyHandlers;
    this.readyHandlers = [];
    for (const h of handlers) h(this);
  }

  // ---------------------------------------------------------------- programs
  // A .p for the ROM's LOAD "" (any name): it goes in at once when LOAD starts. keep: it
  // stays for the next LOAD too
  insertP(bytes, keep = false) {
    this.tapeP = bytes ? Uint8Array.from(bytes) : null;
    this.tapeKeep = keep;
  }

  ejectP() { this.tapeP = null; }

  // A .p straight into memory and run, as the ROM's LOAD "" typed at the K cursor would leave
  // it: the bytes from $4009 to E_LINE, the stack and the system variables below $4009 as
  // they are then, and on into the ROM where LOAD goes when its last byte is in (SLOW_FAST,
  // then back to BASIC, which runs the line in NXTLIN). Call it once the machine is ready.
  injectP(bytes) {
    const cpu = this.cpu;
    const ramtop = this.peek16(SYS.RAMTOP);
    // the ROM's start-up: the error return at RAMTOP - 4 (ERR_SP), the stack below it
    const errSp = (ramtop - 4) & 0xffff;
    this.poke16(SYS.ERR_SP, errSp);
    this.poke16(errSp, LOAD_RETURN);
    this.poke(SYS.ERR_NR, 0xff);
    this.poke(SYS.MODE, 0);
    this.poke(SYS.FLAGS, LOAD_FLAGS);
    this.poke16(SYS.PPC, 0xfffe);
    const end = this.putP(bytes);
    cpu.sp = errSp;
    cpu.hl = end;
    cpu.de = 0xffff;
    cpu.b = 0;
    cpu.c = this.peek(end - 1);
    // BC' as the calculator leaves it, working out LOAD's "" (the other registers BASIC sets)
    cpu.b_ = 0x81;
    cpu.c_ = 0x02;
    cpu.ix = 0x0281;
    cpu.iy = 0x4000;
    cpu.i = 0x1e;
    cpu.im = 1;
    cpu.iff1 = cpu.iff2 = 0;
    cpu.halted = 0;
    // as SET_FAST left it when LOAD began: no display, the NMI generator off
    this.nmiGen = 0;
    this.nmiPending = 0;
    cpu.pc = ROM_SLOW_FAST;
    this.ready = true;
    this.readyHandlers = [];
  }

  loadP(bytes) { this.injectP(bytes); }

  // put bytes in memory and run them from exec (no BASIC around them)
  injectBinary(data, load, exec) {
    for (let i = 0; i < data.length; i++) this.poke((load + i) & 0xffff, data[i]);
    this.cpu.pc = exec & 0xffff;
    this.cpu.halted = 0;
  }

  // ---------------------------------------------------------------- screen
  // the display file as text, a string a row (inverse characters as lower case)
  screenText() {
    const rows = [];
    let a = this.peek16(SYS.D_FILE);
    if (this.peek(a) === 0x76) a++;
    for (let r = 0; r < 24; r++) {
      let s = '';
      for (let c = 0; c < 33 && a < 0x8000; c++, a++) {
        const v = this.peek(a);
        if (v === 0x76) break;
        const ch = zxChar(v);
        s += v & 0x80 ? ch.toLowerCase() : ch;
      }
      if (this.peek(a) === 0x76) a++;
      rows.push(s.replace(/\s+$/, ''));
    }
    return rows;
  }

  // the picture now: { width, height, rgba (Uint8Array, 4 bytes a pixel) }
  screenshot() {
    return { width: FB_WIDTH, height: FB_HEIGHT, rgba: new Uint8Array(this.video.fb.buffer.slice(0)) };
  }

  // ---------------------------------------------------------------- save states
  saveState() {
    const c = this.cpu;
    const cpu = {};
    for (const k of ['a', 'f', 'b', 'c', 'd', 'e', 'h', 'l', 'a_', 'f_', 'b_', 'c_', 'd_', 'e_', 'h_', 'l_', 'ix', 'iy', 'sp', 'pc', 'i', 'r', 'iff1', 'iff2', 'im', 'halted', 'eiDelay', 'wz', 'q', 'qf', 't']) cpu[k] = c[k];
    return {
      version: STATE_VERSION,
      model: this.model,
      ram: this.ram.slice(),
      chromaRam: this.chromaRam.slice(),
      cpu,
      machine: {
        chroma: this.chroma, zonx: this.zonx, joyType: this.joyType, chromaPort: this.chromaPort,
        nmiGen: this.nmiGen, nmiPending: this.nmiPending, vsync: this.vsync, lcntr: this.lcntr, beamLine: this.beamLine,
        lineOrigin: this.lineOrigin, nextHsync: this.nextHsync, nextNmi: this.nextNmi, tBase: this.tBase, frames: this.frames,
      },
      fb: this.video.fb.slice(),
      psg: this.psg.saveState(),
    };
  }

  loadState(s) {
    if (s.version !== STATE_VERSION || s.model !== this.model) throw new Error('Incompatible save state');
    this.ram.set(s.ram);
    this.chromaRam.set(s.chromaRam);
    Object.assign(this.cpu, s.cpu);
    Object.assign(this, s.machine);
    this.video.fb.set(s.fb);
    this.video.back.set(s.fb);
    this.psg.loadState(s.psg);
    this.psg.outLen = 0;
    this.releaseAllKeys();
    this.joy = 0;
    this.typeQueue = [];
    this.typedMatrix.fill(0);
    this.ready = true;
    this.readyHandlers = [];
  }
}
