// A ZX81 program file (.p) made in the tests: the system variables from $4009, a BASIC program
// of two lines (0 REM holding machine code, which starts at 16514, and 1 RAND USR 16514), the
// full display file (25 HALTs and 24 x 32 spaces) and the variables' end marker. NXTLIN is
// line 1, so the program runs as soon as it has loaded (as the .p files Hewco BASIC makes).

export const CODE_AT = 16514; // $4082: the first byte of the REM

// screen(row, col): a character code for each cell of the display file (spaces if not given)
export function makeP(code, screen = null) {
  const prog = [];
  // 0 REM <code>
  const rem = [0xea, ...code, 0x76];
  prog.push(0x00, 0x00, rem.length & 0xff, rem.length >> 8, ...rem);
  // 1 RAND USR 16514
  const line1At = 0x407d + prog.length;
  const digits = [...'16514'].map((d) => 28 + Number(d));
  const body = [0xf9, 0xd4, ...digits, 0x7e, 0x8f, 0x01, 0x04, 0x00, 0x00, 0x76];
  prog.push(0x00, 0x01, body.length & 0xff, body.length >> 8, ...body);
  const dfile = 0x407d + prog.length;
  const display = [0x76];
  for (let r = 0; r < 24; r++) {
    for (let c = 0; c < 32; c++) display.push(screen ? screen(r, c) : 0);
    display.push(0x76);
  }
  const vars = dfile + display.length;
  const eLine = vars + 1;

  const sys = new Uint8Array(0x407d - 0x4009);
  const at = (addr, ...bytes) => bytes.forEach((b, i) => { sys[addr - 0x4009 + i] = b; });
  const w = (addr, v) => at(addr, v & 0xff, (v >> 8) & 0xff);
  at(0x4009, 0); // VERSN
  w(0x400a, 1); // E_PPC
  w(0x400c, dfile); // D_FILE
  w(0x400e, dfile + 1); // DF_CC
  w(0x4010, vars); // VARS
  w(0x4012, 0); // DEST
  w(0x4014, eLine); // E_LINE
  w(0x4016, eLine + 4); // CH_ADD
  w(0x4018, 0); // X_PTR
  w(0x401a, eLine + 5); // STKBOT
  w(0x401c, eLine + 5); // STKEND
  at(0x401e, 0); // BERG
  w(0x401f, 0x405d); // MEM
  at(0x4022, 2); // DF_SZ
  w(0x4023, 0); // S_TOP
  w(0x4025, 0xffff); // LAST_K
  at(0x4027, 0xff); // DBOUNCE
  at(0x4028, 55); // MARGIN
  w(0x4029, line1At); // NXTLIN: line 1, run at once
  w(0x402b, 0); // OLDPPC
  w(0x4030, 0x0c8d); // T_ADDR
  w(0x4034, 0xffff); // FRAMES
  at(0x4038, 0xbc); // PR_CC
  at(0x4039, 0x21, 0x18); // S_POSN
  at(0x403b, 0x40); // CDFLAG: SLOW
  for (let i = 0; i < 32; i++) at(0x403c + i, 0); // PRBUFF
  at(0x405c, 0x76);
  return Uint8Array.from([...sys, ...prog, ...display, 0x80]);
}

// ZX81 character codes for text (capitals, digits, space)
export function zx(text) {
  return [...text.toUpperCase()].map((c) => (c === ' ' ? 0 : c >= '0' && c <= '9' ? 28 + Number(c) : c >= 'A' && c <= 'Z' ? 38 + c.charCodeAt(0) - 65 : 0));
}

// a little Z80 assembler's helpers: labels resolved in a second pass
export function asm(origin, build) {
  const labels = {};
  const pass = (final) => {
    const out = [];
    const ctx = {
      get pc() { return origin + out.length; },
      label(n) { labels[n] = origin + out.length; },
      b(...bytes) { out.push(...bytes.map((v) => v & 0xff)); },
      w(v) { out.push(v & 0xff, (v >> 8) & 0xff); },
      addr(n) { return final ? labels[n] : 0; },
      rel(n) { const d = final ? labels[n] - (origin + out.length + 1) : 0; out.push(d & 0xff); },
    };
    build(ctx);
    return out;
  };
  pass(false);
  return pass(true);
}

// The test program: prints HELLO at the top of the display file, then counts in a byte
// (COUNT_AT) for ever
export const COUNT_AT = CODE_AT + 21;
export function helloCode() {
  return asm(CODE_AT, (a) => {
    a.b(0x2a, 0x0c, 0x40, 0x23, 0x11); a.w(a.addr('text')); a.b(0x06, 5); // LD HL,(D_FILE) / INC HL / LD DE,text / LD B,5
    a.label('loop'); a.b(0x1a, 0x77, 0x23, 0x13, 0x10); a.rel('loop'); // LD A,(DE) / LD (HL),A / INC HL / INC DE / DJNZ
    a.label('spin'); a.b(0x21); a.w(a.addr('count')); a.b(0x34, 0x18); a.rel('spin'); // LD HL,count / INC (HL) / JR spin
    a.label('count'); a.b(0);
    a.label('text'); a.b(...zx('HELLO'));
  });
}

// every character and its inverse, over the whole screen (row 0 left for HELLO)
export const TEST_SCREEN = (r, c) => (r === 0 ? 0 : ((r * 32 + c) & 0x3f) | (r & 1 ? 0x80 : 0));
