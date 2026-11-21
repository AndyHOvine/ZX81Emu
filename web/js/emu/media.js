// What a file is, for ZX81Emu. GPL v2 or later, see LICENSE.

function ext(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

export function isZip(bytes) {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

// A ZX81 program as SAVE writes it (.p, or .81 as some emulators name it): memory from $4009
// (VERSN, 0) to E_LINE, so E_LINE (its bytes 11 and 12) says how long it is
export function isP(bytes, name = '') {
  const e = ext(name);
  if (e === 'p' || e === '81') return true;
  if (bytes.length < 0x74 || bytes[0] !== 0) return false;
  const eLine = bytes[11] | (bytes[12] << 8);
  const dFile = bytes[3] | (bytes[4] << 8);
  return dFile >= 0x407d && dFile < eLine && Math.abs(eLine - 0x4009 - bytes.length) <= 1;
}

// p (a program), zip, or null
export function detectType(name, bytes) {
  if (isZip(bytes)) return 'zip';
  if (isP(bytes, name)) return 'p';
  return null;
}

export async function unzip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Invalid ZIP file');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = [];
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    const lNameLen = dv.getUint16(local + 26, true);
    const lExtraLen = dv.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = bytes.subarray(start, start + csize);
    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = await inflate(raw, crc, usize);
    else continue;
    files.push({ name: name.split('/').pop(), data });
  }
  return files;
}

async function inflate(raw, crc, size) {
  const gz = new Uint8Array(raw.length + 18);
  gz.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]);
  gz.set(raw, 10);
  const t = raw.length + 10;
  for (let i = 0; i < 4; i++) {
    gz[t + i] = (crc >>> (8 * i)) & 0xff;
    gz[t + 4 + i] = (size >>> (8 * i)) & 0xff;
  }
  const stream = new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// the programs in a file (a ZIP's, or itself), with their types
export async function expand(name, bytes) {
  const type = detectType(name, bytes);
  if (type !== 'zip') return type ? [{ name, type, data: bytes }] : [];
  const out = [];
  for (const f of await unzip(bytes)) {
    const t = detectType(f.name, f.data);
    if (t === 'p') out.push({ name: f.name, type: t, data: f.data });
  }
  return out;
}
