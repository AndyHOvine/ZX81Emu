// A small Z80 disassembler, for reading the ZX81 ROM while working on ZX81Emu.
//
//   node tools/dev/disasm.mjs <start> [count] [rom] [sym]
//
// start and count in hex ($ or 0x) or decimal; the ROM defaults to web/roms/zx81.rom. A .sym
// file (address name, a line each, as EightyOne's) labels the addresses it knows.

import fs from 'node:fs';

const R = ['b', 'c', 'd', 'e', 'h', 'l', '(hl)', 'a'];
const RP = ['bc', 'de', 'hl', 'sp'];
const RP2 = ['bc', 'de', 'hl', 'af'];
const CC = ['nz', 'z', 'nc', 'c', 'po', 'pe', 'p', 'm'];
const ALU = ['add a,', 'adc a,', 'sub ', 'sbc a,', 'and ', 'xor ', 'or ', 'cp '];
const ROT = ['rlc', 'rrc', 'rl', 'rr', 'sla', 'sra', 'sll', 'srl'];
const hex = (v, n) => '$' + v.toString(16).toUpperCase().padStart(n, '0');

// one instruction at addr: { len, text }; read(a) gives a byte; name(a) a label or null
export function disasm(read, addr, name = () => null) {
  let p = addr;
  const b = () => read(p++ & 0xffff);
  const w = () => { const lo = b(); return lo | (b() << 8); };
  const lab = (a) => name(a) || hex(a, 4);
  let op = b();
  let ix = null;
  if (op === 0xdd || op === 0xfd) { ix = op === 0xdd ? 'ix' : 'iy'; op = b(); }
  let dval = 0;
  const reg = (k, useD = true) => {
    if (ix && k === 6) {
      if (useD) dval = (b() << 24) >> 24;
      return `(${ix}${dval < 0 ? '-' : '+'}${hex(Math.abs(dval), 2)})`;
    }
    if (ix && (k === 4 || k === 5)) return ix + (k === 4 ? 'h' : 'l');
    return R[k];
  };
  const rp = (k) => (k === 2 && ix ? ix : RP[k]);
  const rp2 = (k) => (k === 2 && ix ? ix : RP2[k]);
  let t;
  if (op === 0xcb) {
    let d = 0;
    if (ix) d = (b() << 24) >> 24;
    const o = b();
    const x = o >> 6, y = (o >> 3) & 7, z = o & 7;
    const target = ix ? `(${ix}${d < 0 ? '-' : '+'}${hex(Math.abs(d), 2)})` : R[z];
    t = x === 0 ? `${ROT[y]} ${target}` : `${['', 'bit', 'res', 'set'][x]} ${y},${target}`;
  } else if (op === 0xed) {
    const o = b();
    const x = o >> 6, y = (o >> 3) & 7, z = o & 7, pp = y >> 1, q = y & 1;
    if (x === 1) {
      if (z === 0) t = y === 6 ? 'in (c)' : `in ${R[y]},(c)`;
      else if (z === 1) t = y === 6 ? 'out (c),0' : `out (c),${R[y]}`;
      else if (z === 2) t = `${q ? 'adc' : 'sbc'} hl,${RP[pp]}`;
      else if (z === 3) t = q ? `ld ${RP[pp]},(${lab(w())})` : `ld (${lab(w())}),${RP[pp]}`;
      else if (z === 4) t = 'neg';
      else if (z === 5) t = y === 1 ? 'reti' : 'retn';
      else if (z === 6) t = `im ${[0, 0, 1, 2, 0, 0, 1, 2][y]}`;
      else t = ['ld i,a', 'ld r,a', 'ld a,i', 'ld a,r', 'rrd', 'rld', 'nop', 'nop'][y];
    } else if (x === 2 && z <= 3 && y >= 4) {
      t = [['ldi', 'cpi', 'ini', 'outi'], ['ldd', 'cpd', 'ind', 'outd'], ['ldir', 'cpir', 'inir', 'otir'], ['lddr', 'cpdr', 'indr', 'otdr']][y - 4][z];
    } else t = `db $ED,${hex(o, 2)}`;
  } else {
    const x = op >> 6, y = (op >> 3) & 7, z = op & 7, pp = y >> 1, q = y & 1;
    if (x === 0) {
      if (z === 0) {
        if (y === 0) t = 'nop';
        else if (y === 1) t = "ex af,af'";
        else { const d = (b() << 24) >> 24; const to = (p + d) & 0xffff; t = `${['djnz', 'jr', 'jr nz,', 'jr z,', 'jr nc,', 'jr c,'][y - 2]} ${lab(to)}`.replace(', ', ','); }
      } else if (z === 1) t = q ? `add ${rp(2)},${rp(pp)}` : `ld ${rp(pp)},${hex(w(), 4)}`;
      else if (z === 2) {
        t = ['ld (bc),a', 'ld a,(bc)', 'ld (de),a', 'ld a,(de)'][y] ||
          (y === 4 ? `ld (${lab(w())}),${rp(2)}` : y === 5 ? `ld ${rp(2)},(${lab(w())})` : y === 6 ? `ld (${lab(w())}),a` : `ld a,(${lab(w())})`);
      } else if (z === 3) t = `${q ? 'dec' : 'inc'} ${rp(pp)}`;
      else if (z === 4) t = `inc ${reg(y)}`;
      else if (z === 5) t = `dec ${reg(y)}`;
      else if (z === 6) { const r = reg(y); t = `ld ${r},${hex(b(), 2)}`; }
      else t = ['rlca', 'rrca', 'rla', 'rra', 'daa', 'cpl', 'scf', 'ccf'][y];
    } else if (x === 1) {
      if (op === 0x76) t = 'halt';
      else if (ix && (y === 6 || z === 6)) t = `ld ${y === 6 ? reg(6) : R[y]},${z === 6 ? reg(6) : R[z]}`;
      else t = `ld ${reg(y)},${reg(z)}`;
    } else if (x === 2) t = ALU[y] + reg(z);
    else {
      if (z === 0) t = `ret ${CC[y]}`;
      else if (z === 1) t = q ? ['ret', 'exx', `jp (${rp(2)})`, `ld sp,${rp(2)}`][pp] : `pop ${rp2(pp)}`;
      else if (z === 2) t = `jp ${CC[y]},${lab(w())}`;
      else if (z === 3) t = [() => `jp ${lab(w())}`, () => 'cb', () => `out (${hex(b(), 2)}),a`, () => `in a,(${hex(b(), 2)})`, () => `ex (sp),${rp(2)}`, () => 'ex de,hl', () => 'di', () => 'ei'][y]();
      else if (z === 4) t = `call ${CC[y]},${lab(w())}`;
      else if (z === 5) t = q ? (pp === 0 ? `call ${lab(w())}` : 'db') : `push ${rp2(pp)}`;
      else if (z === 6) t = ALU[y] + hex(b(), 2);
      else t = `rst ${hex(y * 8, 2)}`;
    }
  }
  return { len: p - addr, text: t };
}

if (process.argv[1] && process.argv[1].endsWith('disasm.mjs')) {
  const num = (s) => (/^(\$|0x)/i.test(s) ? parseInt(s.replace(/^(\$|0x)/i, ''), 16) : parseInt(s, 10));
  const start = num(process.argv[2] || '0');
  const count = num(process.argv[3] || '40');
  const romFile = process.argv[4] || new URL('../../web/roms/zx81.rom', import.meta.url);
  const rom = fs.readFileSync(romFile);
  const symFile = process.argv[5];
  const names = new Map();
  if (symFile && fs.existsSync(symFile)) {
    for (const line of fs.readFileSync(symFile, 'utf8').split(/\r?\n/)) {
      const m = /^([0-9A-Fa-f]{4})\s+(\S+)/.exec(line);
      if (m) names.set(parseInt(m[1], 16), m[2]);
    }
  }
  const read = (a) => rom[a & 0x1fff];
  let a = start;
  for (let i = 0; i < count; i++) {
    const { len, text } = disasm(read, a, (x) => names.get(x) || null);
    const bytes = [];
    for (let k = 0; k < len; k++) bytes.push(read(a + k).toString(16).padStart(2, '0'));
    const label = names.get(a);
    if (label) console.log(`${label}:`);
    console.log(`  ${a.toString(16).padStart(4, '0')}  ${bytes.join(' ').padEnd(12)} ${text}`);
    a += len;
  }
}
