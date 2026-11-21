// The ZX81's picture for ZX81Emu, written for it in 2026. GPL v2 or later, see LICENSE.
//
// The ULA makes the picture from what the Z80 fetches (zx81.js does that part); this is the
// television's side: lines start at each HSYNC, a picture is finished at each VSYNC, and the
// frame buffer is what the screen shows. As ZXEmu's, the frame buffer holds the 256 x 192
// pixels of the display and 48 pixels of border round them, each ZX81 pixel two pixels wide
// (704 x 288), so ZXEmu's renderer and CRT shaders see the same picture shape.
//
// It is drawn into a second buffer as the beam goes and shown whole at the next VSYNC, since
// the ZX81's pictures needn't line up with the emulator's frames (a program in FAST mode makes
// none: the screen is blank then).

export const BORDER = 48; // ZX81 pixels of border round the display in the frame buffer
export const FB_WIDTH = (256 + 2 * BORDER) * 2;
export const FB_HEIGHT = 192 + 2 * BORDER;

// the 16 colours by IGRB (bright, green, red, blue) as the Chroma 81 gives them: dull at 69%,
// bright at full, bright black black
export function chromaColours(dull = 0xb0, bright = 0xff) {
  const out = new Uint32Array(16);
  for (let i = 0; i < 16; i++) {
    const v = i & 8 ? bright : dull;
    const r = i & 2 ? v : 0, g = i & 4 ? v : 0, b = i & 1 ? v : 0;
    out[i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  }
  return out;
}

export class Video {
  constructor() {
    this.fb = new Uint32Array(FB_WIDTH * FB_HEIGHT); // the picture shown
    this.back = new Uint32Array(FB_WIDTH * FB_HEIGHT); // the picture being drawn
    this.colours = chromaColours();
    // the display in the frame buffer: Renderer's border 'none'
    this.window = { x: BORDER * 2, y: BORDER, w: 512, h: 192 };
    this.reset();
  }

  setColours(c) {
    this.colours = Uint32Array.from(c);
  }

  reset() {
    this.frameCompleted = 0;
    this.pictures = 0; // pictures finished (VSYNCs that ended one)
    this.fb.fill(this.colours[15]);
    this.back.fill(this.colours[15]);
  }

  // a new line on the screen at frame-buffer line y: the border colour all along it
  startLine(y, colour) {
    if (y < 0 || y >= FB_HEIGHT) return;
    const o = y * FB_WIDTH;
    this.back.fill(this.colours[colour], o, o + FB_WIDTH);
  }

  // eight ZX81 pixels at x (in ZX81 pixels from the frame buffer's left), line y
  pixels(x, y, bits, ink, paper) {
    if (y < 0 || y >= FB_HEIGHT || x <= -8 || x >= FB_WIDTH / 2) return;
    const c1 = this.colours[ink], c0 = this.colours[paper];
    const back = this.back;
    let o = y * FB_WIDTH + x * 2;
    const row = y * FB_WIDTH, end = row + FB_WIDTH;
    for (let b = 0x80; b; b >>= 1, o += 2) {
      if (o < row || o >= end) continue;
      const c = bits & b ? c1 : c0;
      back[o] = c;
      back[o + 1] = c;
    }
  }

  // the picture finished: the lines the beam didn't reach are border, and it is shown
  present(fromLine, colour) {
    const c = this.colours[colour];
    for (let y = Math.max(0, fromLine); y < FB_HEIGHT; y++) this.back.fill(c, y * FB_WIDTH, (y + 1) * FB_WIDTH);
    const shown = this.fb;
    this.fb = this.back;
    this.back = shown;
    this.pictures++;
  }

  // no picture (no VSYNC for a while: FAST mode, or the display stopped)
  blank(colour) {
    this.fb.fill(this.colours[colour]);
  }
}
