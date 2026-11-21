// The ZX81's colours for ZX81Emu. GPL v2 or later, see LICENSE.
//
// Without the Chroma 81 the ZX81 is black on white. The Chroma's 16 colours are IGRB (bright,
// green, red, blue): 'standard' has them as the Chroma gives them (dull at 69%, bright full);
// 'grey' is a black and white TV, as most ZX81s were plugged into, and 'green' a green screen.

export const PALETTE_NAMES = ['standard', 'grey', 'green'];
export const PALETTE_LABELS = { standard: 'Standard (Chroma 81 colours)', grey: 'Grey (black and white TV)', green: 'Green screen' };

function rgba(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (0xff000000 | (c(b) << 16) | (c(g) << 8) | c(r)) >>> 0;
}

// the 16 colours by IGRB as RGBA words
export function zx81Colours(name) {
  const out = new Uint32Array(16);
  for (let i = 0; i < 16; i++) {
    const v = i & 8 ? 0xff : 0xb0;
    const r = i & 2 ? v : 0, g = i & 4 ? v : 0, b = i & 1 ? v : 0;
    if (name === 'grey' || name === 'green') {
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      out[i] = name === 'grey' ? rgba(l * 255, l * 255, l * 255) : rgba(l * 40, l * 255, l * 60);
    } else {
      out[i] = rgba(r, g, b);
    }
  }
  return out;
}
