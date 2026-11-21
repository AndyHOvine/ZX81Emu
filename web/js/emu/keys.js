// The ZX81's keyboard for ZX81Emu, written for it in 2026. GPL v2 or later, see LICENSE.
//
// Eight half-rows of five keys, laid out as the Spectrum's: SHIFT where the Spectrum has CAPS
// SHIFT and `.` where it has SYMBOL SHIFT. A half-row is read when its address line (A8-A15)
// is low on an IN from a port with A0 low; bits 0-4 are 0 for keys held.

const ROWS = [
  ['SHIFT', 'Z', 'X', 'C', 'V'],
  ['A', 'S', 'D', 'F', 'G'],
  ['Q', 'W', 'E', 'R', 'T'],
  ['1', '2', '3', '4', '5'],
  ['0', '9', '8', '7', '6'],
  ['P', 'O', 'I', 'U', 'Y'],
  ['NEWLINE', 'L', 'K', 'J', 'H'],
  ['SPACE', '.', 'M', 'N', 'B'],
];

// key name -> row * 8 + bit
export const ZX_KEYS = {};
ROWS.forEach((row, r) => row.forEach((k, b) => { ZX_KEYS[k] = r * 8 + b; }));
// other names for the same keys (the Spectrum's among them, so code written for ZXEmu works)
Object.assign(ZX_KEYS, {
  CAPS: ZX_KEYS.SHIFT, CAPSSHIFT: ZX_KEYS.SHIFT, LSHIFT: ZX_KEYS.SHIFT,
  DOT: ZX_KEYS['.'], PERIOD: ZX_KEYS['.'], STOP: ZX_KEYS['.'], SYMBOL: ZX_KEYS['.'], SYMSHIFT: ZX_KEYS['.'], SYM: ZX_KEYS['.'],
  ENTER: ZX_KEYS.NEWLINE, RETURN: ZX_KEYS.NEWLINE,
});

// keys that are two keys at once: the shifted ones BASIC uses for editing
export const COMBO_KEYS = {
  RUBOUT: ['SHIFT', '0'], DELETE: ['SHIFT', '0'], BACKSPACE: ['SHIFT', '0'], DEL: ['SHIFT', '0'],
  LEFT: ['SHIFT', '5'], DOWN: ['SHIFT', '6'], UP: ['SHIFT', '7'], RIGHT: ['SHIFT', '8'],
  CURLEFT: ['SHIFT', '5'], CURDOWN: ['SHIFT', '6'], CURUP: ['SHIFT', '7'], CURRIGHT: ['SHIFT', '8'],
  EDIT: ['SHIFT', '1'], GRAPHICS: ['SHIFT', '9'], FUNCTION: ['SHIFT', 'NEWLINE'],
  BREAK: ['SPACE'],
};

// every name key() takes
export function isZxKey(name) {
  return ZX_KEYS[name] !== undefined || COMBO_KEYS[name] !== undefined;
}

// keys a name presses
export function keysOf(name) {
  if (COMBO_KEYS[name]) return COMBO_KEYS[name];
  return ZX_KEYS[name] !== undefined ? [name] : [];
}

// the keys that type a character: [keys...]. Letters are the unshifted keys (in the ZX81's
// K mode they give BASIC's keywords, as on the machine); the symbols are SHIFT and a key.
export const CHAR_TO_KEYS = (() => {
  const m = {};
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    m[c] = [c];
    m[c.toLowerCase()] = [c];
  }
  for (const c of '0123456789') m[c] = [c];
  const shifted = {
    '"': 'P', $: 'U', '(': 'I', ')': 'O', '-': 'J', '+': 'K', '=': 'L',
    ':': 'Z', ';': 'X', '?': 'C', '/': 'V', '*': 'B', '<': 'N', '>': 'M', ',': '.', '£': 'SPACE',
  };
  for (const [ch, k] of Object.entries(shifted)) m[ch] = ['SHIFT', k];
  Object.assign(m, { '.': ['.'], ' ': ['SPACE'], '\r': ['NEWLINE'], '\n': ['NEWLINE'], '\b': ['SHIFT', '0'] });
  return m;
})();

// The ZX81's character codes as text: 0-63 and their inverses (128-191) as the nearest ASCII,
// the block graphics as spaces and #, anything else (BASIC's keywords) as ?
const CHARSET = ' ##########"£$:?()><=+-*/;,.0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function zxChar(code) {
  const c = code & 0x7f;
  if (c < 64) return code === 0x80 ? '#' : c === 0 ? ' ' : CHARSET[c];
  return '?';
}

// ASCII text as ZX81 character codes (what the ROM's own text uses); what it hasn't is a space
export function zxCodes(text) {
  const out = [];
  for (const ch of text.toUpperCase()) {
    const i = CHARSET.indexOf(ch);
    out.push(i >= 11 || ch === ' ' ? Math.max(0, i) : 0);
  }
  return out;
}
