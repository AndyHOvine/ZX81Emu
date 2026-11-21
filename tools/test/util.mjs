// Shared helpers for the headless tests.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Zx81, SYS, FB_WIDTH, FB_HEIGHT } from '../../web/js/emu/zx81.js';

export const ROM = new Uint8Array(fs.readFileSync(new URL('../../web/roms/zx81.rom', import.meta.url)));
export const OUT_DIR = new URL('../../test-output/', import.meta.url);

export function makeMachine(opts = {}) {
  return new Zx81({ rom: ROM, ...opts });
}

export function runFrames(m, n) {
  for (let i = 0; i < n; i++) m.runFrame();
}

// a machine started and waiting at the K cursor
export function booted(opts = {}) {
  const m = makeMachine(opts);
  let ready = false;
  m.onReady(() => { ready = true; });
  for (let i = 0; i < 300 && !ready; i++) m.runFrame();
  if (!ready) throw new Error('The ROM did not get ready');
  return m;
}

export function shows(m, text) {
  return m.screenText().some((l) => l.includes(text));
}

// runs until the screen shows text (or the frames run out); true if it did
export function runUntilText(m, text, frames = 500) {
  for (let i = 0; i < frames; i++) {
    m.runFrame();
    if (shows(m, text)) return true;
  }
  return false;
}

// types keystrokes (each an array of key names, or a number of frames to wait) and runs till done
export function type(m, strokes, extra = 20) {
  for (const s of strokes) {
    if (typeof s === 'number') m.typeWait(s);
    else m.typeKeys(...s);
  }
  for (let i = 0; i < 3000 && m.typing; i++) m.runFrame();
  runFrames(m, extra);
}

let passed = 0, failed = 0;
export function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${detail ? ': ' + detail : ''}`); }
}

export function done() {
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

// the picture as a PNG in test-output/ (it is looked at by eye too)
export function savePng(m, name) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const s = m.screenshot();
  const file = new URL(name, OUT_DIR);
  fs.writeFileSync(file, encodePng(s.width, s.height, s.rgba));
  return file;
}

// the frame buffer's colour (0xBBGGRR) at frame-buffer pixel x, y
export function pixel(m, x, y) {
  return m.video.fb[y * FB_WIDTH + x] & 0xffffff;
}

// a ZX81 pixel of the display (0-255, 0-191) in the picture
export function displayPixel(m, x, y) {
  return pixel(m, (48 + x) * 2, 48 + y);
}

export { SYS, FB_WIDTH, FB_HEIGHT };

export function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  let o = 0;
  for (let y = 0; y < h; y++) {
    raw[o++] = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      raw[o++] = rgba[i]; raw[o++] = rgba[i + 1]; raw[o++] = rgba[i + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc(buf) {
  let c = -1;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}

// the 8 lines of a character cell in the picture (col 0-31, row 0-23) as bytes, a bit set for
// each pixel that isn't the paper colour
export function cellBits(m, col, row, paper = 0xffffff) {
  const out = [];
  for (let l = 0; l < 8; l++) {
    let v = 0;
    for (let x = 0; x < 8; x++) if (displayPixel(m, col * 8 + x, row * 8 + l) !== paper) v |= 0x80 >> x;
    out.push(v);
  }
  return out;
}

// the ROM's pattern for a character code (inverse with bit 7)
export function glyph(code) {
  const out = [];
  for (let l = 0; l < 8; l++) out.push(ROM[0x1e00 + (code & 0x3f) * 8 + l] ^ (code & 0x80 ? 0xff : 0));
  return out;
}

export const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
export const hex = (a) => a.map((v) => v.toString(16).padStart(2, '0')).join(' ');
