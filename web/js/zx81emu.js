// ZX81Emu: a Sinclair ZX81 in the web page (from ZXEmu's page, by HEWCO).
// GPL v2 or later, see LICENSE.

import { Zx81, FB_WIDTH, FB_HEIGHT, JOYSTICK_TYPES } from './emu/zx81.js';
import { expand } from './emu/media.js';
import { STEREO_MODES } from './emu/sound.js';
import { Renderer, CRT_DEFAULTS } from './host/renderer.js';
import { FILTER_DEFAULTS } from './host/crtfilter.js';
import { Audio } from './host/audio.js';
import { Input, DEFAULT_JOY_KEYS } from './host/input.js';
import { createUi } from './host/ui.js';
import { SaveStates } from './host/savestates.js';
import { zx81Colours } from './host/palettes.js';

export const ROM_FILE = 'zx81.rom';

export const DEFAULTS = {
  romPath: 'roms/',
  media: {},
  // true: a program is put in memory and run once the ROM has started (as LOAD "" leaves it);
  // false: it waits for LOAD "" typed; text: keys typed once the ROM has started
  autostart: true,
  type: '',
  chroma: true,
  zonx: true,
  warp: { auto: true },
  joystick: { keyboard: true, keys: DEFAULT_JOY_KEYS, gamepad: true, buttons: {}, type: 'kempston' },
  keyboardMap: 'symbolic',
  video: { crt: true, filter: true, palette: 'standard', border: 'normal', aspect: 'tv', integerScale: false },
  audio: { volume: 0.7, muted: false, stereo: 'abc' },
  ui: {
    toolbar: true, settings: true, minimal: false, clickToStart: true, touchControls: 'auto',
    title: 'ZX81', allowFileDrop: true, touchKeys: ['NEWLINE', 'SPACE', 'Y', 'N', '1', '2', 'SHIFT', '.'],
    touchStick: ['up', 'down', 'left', 'right'], touchFire: ['fire'], touchSlide: false,
    saveStates: true,
  },
  hotkeys: { joystickToggle: 'F9', warp: 'F10', fullscreen: 'F11', reset: '', saveState: 'Shift+F9', loadState: 'Shift+F10' },
  persist: true,
  persistShared: true,
  urlParams: true,
};

const PREF_KEYS = ['crt', 'filter', 'joyKeyMap', 'palette', 'border', 'aspect', 'integerScale', 'volume', 'muted', 'stereo', 'joyKeys', 'keyboardMap',
  'touchSlide', 'touchLayout', 'joystickType', 'chroma', 'zonx'];

const SHARED_PREF_KEYS = ['crt', 'filter', 'palette', 'border', 'aspect', 'integerScale', 'volume', 'muted', 'stereo', 'joyKeys', 'keyboardMap'];
const SHARED_PREFS_KEY = 'zx81emu:shared';

const NO_MEDIA = () => ({ p: null });

function merge(base, over) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = merge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

function fingerprint(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0') + bytes.length.toString(16);
}

function fileName(url) {
  return decodeURIComponent(String(url).split(/[?#]/)[0].split('/').pop());
}

function touchKeyList(s) {
  return s.toLowerCase() === 'none' ? [] : s.split(',').map((k) => k.trim()).filter(Boolean);
}

const flag = (v) => !['0', 'false', 'no', 'off'].includes(String(v).toLowerCase());

function urlOptions() {
  const p = new URLSearchParams(location.search);
  const o = {};
  const media = {};
  for (const k of ['p', 'file']) if (p.has(k)) media[k] = p.get(k);
  if (Object.keys(media).length) o.media = media;
  if (p.has('chroma')) o.chroma = flag(p.get('chroma'));
  if (p.has('zonx')) o.zonx = flag(p.get('zonx'));
  if (p.has('crt') || p.has('palette') || p.has('filter') || p.has('border')) {
    o.video = {};
    if (p.has('crt')) o.video.crt = flag(p.get('crt'));
    if (p.has('filter')) o.video.filter = flag(p.get('filter'));
    if (p.has('palette')) o.video.palette = p.get('palette');
    if (p.has('border')) o.video.border = p.get('border');
  }
  if (p.has('stereo')) o.audio = { stereo: p.get('stereo') };
  if (p.has('title') || p.has('minimal') || p.has('touchkeys') || p.has('touchstick') || p.has('touchfire') || p.has('touchslide')) {
    o.ui = {};
    if (p.has('title')) o.ui.title = p.get('title');
    if (p.has('minimal')) o.ui.minimal = flag(p.get('minimal'));
    if (p.has('touchkeys')) o.ui.touchKeys = touchKeyList(p.get('touchkeys'));
    if (p.has('touchstick')) o.ui.touchStick = touchKeyList(p.get('touchstick'));
    if (p.has('touchfire')) o.ui.touchFire = touchKeyList(p.get('touchfire'));
    if (p.has('touchslide')) o.ui.touchSlide = flag(p.get('touchslide'));
  }
  if (p.has('joykeys') || p.has('joystick')) {
    o.joystick = {};
    if (p.has('joykeys')) o.joystick.keyboard = flag(p.get('joykeys'));
    if (p.has('joystick')) o.joystick.type = p.get('joystick');
  }
  if (p.has('autostart')) o.autostart = p.get('autostart') === '0' ? false : p.get('autostart') === '1' ? true : p.get('autostart');
  return o;
}

export class ZX81Emu {
  static async create(container, options = {}) {
    const a = new ZX81Emu(container, options);
    await a.init();
    return a;
  }

  constructor(container, options) {
    let opts = merge(DEFAULTS, options);
    if (opts.urlParams) {
      const fromUrl = urlOptions();
      opts = merge(opts, fromUrl);
      if (fromUrl.media) opts.media = fromUrl.media;
    }
    this.opts = opts;
    this.container = container;
    this.prefsKey = 'zx81emu:' + location.pathname;
    this.prefs = this.loadPrefs();
    this.touchSlide = !!this.pref('touchSlide', opts.ui.touchSlide);
    this.joystickType = this.pref('joystickType', opts.joystick.type);
    if (!JOYSTICK_TYPES.includes(this.joystickType)) this.joystickType = 'kempston';
    this.chroma = !!this.pref('chroma', opts.chroma);
    this.zonx = !!this.pref('zonx', opts.zonx);
    this.model = 'zx81';
    this.paused = false;
    this.warp = false;
    this.started = false;
    this.media = NO_MEDIA();
    this.mediaIds = new WeakMap();
    this.states = new SaveStates();
    this.quickSlot = 1;
    this.listeners = {};
  }

  isShared(key) {
    return this.opts.persistShared && SHARED_PREF_KEYS.includes(key);
  }

  loadPrefs() {
    if (!this.opts.persist) return {};
    const read = (k) => {
      try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; }
    };
    const page = read(this.prefsKey), shared = read(SHARED_PREFS_KEY);
    const prefs = {};
    for (const [k, v] of Object.entries(page)) if (!this.isShared(k)) prefs[k] = v;
    for (const [k, v] of Object.entries(shared)) if (this.isShared(k)) prefs[k] = v;
    return prefs;
  }

  savePref(key, value) {
    this.prefs[key] = value;
    if (!this.opts.persist) return;
    const store = this.isShared(key) ? SHARED_PREFS_KEY : this.prefsKey;
    try {
      const saved = JSON.parse(localStorage.getItem(store)) || {};
      if (value === undefined) delete saved[key]; else saved[key] = value;
      localStorage.setItem(store, JSON.stringify(saved));
    } catch { }
  }

  pref(key, fallback) {
    return PREF_KEYS.includes(key) && this.prefs[key] !== undefined ? this.prefs[key] : fallback;
  }

  async init() {
    const o = this.opts;
    this.ui = createUi(this, this.container);
    this.ui.message('Loading…');

    const crtPref = this.pref('crt', null);
    const videoCrt = typeof o.video.crt === 'object' ? o.video.crt : { enabled: !!o.video.crt };
    const videoFilter = typeof o.video.filter === 'object' ? o.video.filter : { enabled: !!o.video.filter };
    this.renderer = new Renderer(this.ui.canvas);
    this.renderer.configure({
      palette: this.pref('palette', o.video.palette),
      border: this.pref('border', o.video.border),
      aspect: this.pref('aspect', o.video.aspect),
      integerScale: this.pref('integerScale', o.video.integerScale),
      crt: { ...CRT_DEFAULTS, ...videoCrt, ...(crtPref || {}) },
      filter: { ...FILTER_DEFAULTS, ...videoFilter, ...(this.pref('filter', null) || {}) },
    });

    let stereo = this.pref('stereo', o.audio.stereo);
    if (stereo === true) stereo = 'abc';
    if (stereo === false) stereo = 'mono';
    this.stereo = STEREO_MODES.includes(stereo) ? stereo : 'abc';
    this.audio = new Audio();
    this.audio.setVolume(this.pref('volume', o.audio.volume));
    this.audio.setMuted(this.pref('muted', o.audio.muted));
    this.audio.onReady = (rate) => { if (this.machine) this.machine.psg.setSampleRate(rate); };

    this.input = new Input(null, {
      keyboardMap: this.pref('keyboardMap', o.keyboardMap),
      joyKeys: this.pref('joyKeys', o.joystick.keyboard),
      joyKeyMap: this.pref('joyKeyMap', o.joystick.keys),
      gamepad: o.joystick.gamepad,
      gamepadButtons: o.joystick.buttons,
    });
    this.setupHotkeys();

    try {
      await this.loadConfiguredMedia();
    } catch (e) {
      console.error(e);
      this.ui.message(String(e.message || e), 6000);
    }
    await this.boot();

    this.input.attach(window);
    this.ui.attachInput();
    this.ui.resize();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.audio.suspend(); else { this.audio.resume(); this.lastTime = 0; }
    });

    if (!o.ui.clickToStart) this.start();
    else this.ui.showStart();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  setupHotkeys() {
    const h = this.opts.hotkeys, hk = this.input.hotkeys;
    if (h.joystickToggle) hk[h.joystickToggle] = () => this.setJoystickKeys(!this.input.joyKeysEnabled);
    const minimal = this.opts.ui.minimal;
    if (h.warp && !minimal) hk[h.warp] = () => this.setWarp(!this.warp);
    if (h.fullscreen) hk[h.fullscreen] = () => this.ui.toggleFullscreen();
    if (h.reset && !minimal) hk[h.reset] = () => this.reset();
    if (this.opts.ui.saveStates) {
      if (h.saveState) hk[h.saveState] = () => this.saveState(this.quickSlot);
      if (h.loadState) hk[h.loadState] = () => this.loadState(this.quickSlot);
    }
  }

  async start() {
    if (this.started) return;
    this.started = true;
    this.ui.hideStart();
    try { await this.audio.start(); } catch (e) { console.warn(e); }
  }

  async loadConfiguredMedia() {
    const m = this.opts.media || {};
    if (m.file) await this.addFile(fileName(m.file), await fetchBytes(m.file));
    if (m.p) {
      const url = typeof m.p === 'string' ? m.p : m.p.url;
      await this.addFile(fileName(url), await fetchBytes(url), 'p');
    }
  }

  // a program for the next boot (forceType 'p' takes it whatever its name)
  async addFile(name, bytes, forceType) {
    const items = await expand(name, bytes);
    if (!items.length && forceType) items.push({ name, type: forceType, data: bytes });
    if (!items.length) throw new Error(`Not a ZX81 program: ${name}`);
    const it = items[0];
    this.media.p = it.data;
    this.mediaIds.set(it.data, fingerprint(it.data));
    this.mediaNames = this.mediaNames || {};
    this.mediaNames.p = it.name;
    return ['p'];
  }

  async loadFile(file, { run = true } = {}) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const items = await expand(file.name, bytes);
    if (!items.length) { this.ui.message(`Not a ZX81 program: ${file.name}`, 4000); return; }
    this.media = NO_MEDIA();
    await this.addFile(file.name, bytes);
    if (run) {
      if (await this.boot()) this.ui.message(`Loaded ${file.name}`, 2500);
    } else if (await this.boot({ autostart: false, typeText: false })) {
      this.ui.message(`${file.name} is ready for LOAD "" (J, then SHIFT + P twice, NEWLINE)`, 5000);
    }
    this.start();
  }

  async ensureRom() {
    if (this.rom) return;
    const o = this.opts;
    const rp = o.romPath.endsWith('/') ? o.romPath : o.romPath + '/';
    this.rom = await fetchBytes(rp + ROM_FILE);
  }

  newMachine() {
    const m = new Zx81({
      rom: this.rom, sampleRate: this.audio.sampleRate, joystick: this.joystickType,
      chroma: this.chroma, zonx: this.zonx,
    });
    m.psg.stereo = this.stereo;
    return m;
  }

  async boot({ autostart = true, typeText = true } = {}) {
    let m;
    try {
      await this.ensureRom();
      m = this.newMachine();
    } catch (e) {
      console.error(e);
      this.ui.message(String(e.message || e), 6000);
      return false;
    }
    this.machine = m;
    this.applyColours();
    this.input.setMachine(m);
    this.audio.clear();
    this.lastTime = 0;
    this.acc = 0;
    if (autostart) this.planAutostart();
    else if (this.media.p) m.insertP(this.media.p, true);
    if (typeText && this.opts.type && (!autostart || typeof this.opts.autostart !== 'string')) m.onReady(() => m.typeText(this.opts.type));
    this.ui.update();
    this.ui.refreshPanel();
    this.emit('boot', m);
    return true;
  }

  // the program: in memory and run as soon as the ROM is ready (or keys typed then)
  planAutostart() {
    const m = this.machine, p = this.media.p, auto = this.opts.autostart ?? true;
    if (typeof auto === 'string') {
      if (p) m.insertP(p, true);
      m.onReady(() => m.typeText(auto));
    } else if (p && auto) {
      m.onReady(() => m.injectP(p));
    } else if (p) {
      m.insertP(p, true);
    }
  }

  applyColours() {
    this.machine.video.setColours(zx81Colours(this.renderer.palette));
  }

  async reset() {
    if (await this.boot()) this.ui.message('Reset', 1200);
  }

  async unload() {
    const had = !!this.media.p;
    this.media = NO_MEDIA();
    this.mediaNames = {};
    if (await this.boot({ autostart: false, typeText: false })) {
      this.ui.message(had ? 'Unloaded: starting in BASIC' : 'Nothing loaded', 2000);
    }
  }

  resetToBasic() {
    return this.boot({ autostart: false });
  }

  setStereo(mode) {
    this.stereo = STEREO_MODES.includes(mode) ? mode : mode ? 'abc' : 'mono';
    this.machine.psg.stereo = this.stereo;
    this.savePref('stereo', this.stereo);
  }

  setJoystickType(type) {
    this.joystickType = JOYSTICK_TYPES.includes(type) ? type : 'kempston';
    this.machine.setJoystickType(this.joystickType);
    this.savePref('joystickType', this.joystickType);
    this.ui.message(this.joystickType === 'cursor' ? 'Joystick: cursor keys' : `Joystick: ${this.joystickType}`, 1500);
  }

  // the add-ons: changing one starts the machine again (as plugging it in would)
  setChroma(on) {
    this.chroma = !!on;
    this.savePref('chroma', this.chroma);
    return this.boot();
  }

  setZonX(on) {
    this.zonx = !!on;
    this.savePref('zonx', this.zonx);
    return this.boot();
  }

  setJoystickKeys(on) {
    this.input.setJoyKeysEnabled(!!on);
    this.savePref('joyKeys', !!on);
    this.ui.message(on ? 'Keyboard joystick ON' : 'Keyboard joystick OFF', 1500);
    this.ui.update();
  }

  setJoystickKey(dir, code, slot = 0) {
    const map = {};
    for (const [d, codes] of Object.entries(this.input.joyKeyConfig)) {
      map[d] = [].concat(codes).filter((c) => c !== code);
    }
    const pair = [].concat(this.input.joyKeyConfig[dir] || []).slice(0, 2);
    pair[slot] = code;
    map[dir] = pair.filter((c, i) => c && (c !== code || i === slot));
    this.input.setJoyKeys(map);
    this.savePref('joyKeyMap', map);
  }

  resetJoystickKeys() {
    this.input.setJoyKeys(this.opts.joystick.keys);
    this.savePref('joyKeyMap', undefined);
  }

  setTouchSlide(on) {
    this.touchSlide = !!on;
    this.savePref('touchSlide', this.touchSlide);
    this.ui.message(on ? 'Slide onto buttons ON' : 'Slide onto buttons OFF', 1500);
    this.ui.update();
  }

  setWarp(on) {
    this.warp = !!on;
    this.ui.message(on ? 'Warp ON' : 'Warp OFF', 1200);
    this.ui.update();
  }

  setVideo(opts) {
    this.renderer.configure(opts);
    if (opts.palette !== undefined) this.applyColours();
    for (const k of ['palette', 'border', 'aspect', 'integerScale']) if (opts[k] !== undefined) this.savePref(k, opts[k]);
    const changed = (v) => (typeof v === 'object' ? v : { enabled: !!v });
    if (opts.crt !== undefined) this.savePref('crt', { ...(this.prefs.crt || {}), ...changed(opts.crt) });
    if (opts.filter !== undefined) this.savePref('filter', { ...(this.prefs.filter || {}), ...changed(opts.filter) });
    this.ui.update();
  }

  setVolume(v) { this.audio.setVolume(v); this.savePref('volume', this.audio.volume); }
  setMuted(m) { this.audio.setMuted(m); this.savePref('muted', !!m); this.ui.update(); }

  setKeyboardMap(map) { this.input.keyboardMap = map; this.savePref('keyboardMap', map); }

  pause(p = true) { this.paused = p; if (p) this.audio.suspend(); else { this.audio.resume(); this.lastTime = 0; } this.ui.update(); }

  typeText(text) { this.machine.typeText(text); }

  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, ...args) { for (const fn of this.listeners[ev] || []) fn(...args); }

  gameId() {
    const p = this.media.p;
    return (p && this.mediaIds.get(p)) || 'basic';
  }

  listStates() { return this.states.list(this.gameId()); }

  async saveState(slot) {
    try {
      const state = this.machine.saveState();
      await this.states.save(this.gameId(), slot, { time: Date.now(), thumb: this.thumbnail() }, state);
      this.quickSlot = slot;
      this.ui.message(`Saved to slot ${slot}`, 1500);
    } catch (e) {
      console.error(e);
      this.ui.message(`Could not save: ${e.message || e}`, 4000);
    }
    this.ui.refreshStates();
  }

  async loadState(slot) {
    try {
      const state = await this.states.load(this.gameId(), slot);
      if (!state) { this.ui.message(`Slot ${slot} is empty`, 1500); return false; }
      await this.restoreState(state);
      this.quickSlot = slot;
      this.ui.message(`Loaded slot ${slot}`, 1500);
      return true;
    } catch (e) {
      console.error(e);
      this.ui.message(`Could not load: ${e.message || e}`, 4000);
      return false;
    } finally {
      this.ui.refreshStates();
    }
  }

  async deleteState(slot) {
    try { await this.states.remove(this.gameId(), slot); } catch (e) { console.error(e); }
    this.ui.refreshStates();
  }

  async restoreState(state) {
    await this.ensureRom();
    const m = this.newMachine();
    m.loadState(state);
    this.chroma = m.chroma;
    this.zonx = m.zonx;
    this.machine = m;
    this.applyColours();
    this.input.setMachine(m);
    this.audio.clear();
    this.lastTime = 0;
    this.acc = 0;
    this.renderer.draw(m.video.fb, FB_WIDTH, FB_HEIGHT, m.video.window);
    this.ui.update();
    this.ui.refreshPanel();
    this.emit('boot', m);
  }

  thumbnail() {
    const r = this.renderer, c = r.crop, fb = this.machine.video.fb;
    const src = document.createElement('canvas');
    src.width = c.w; src.height = c.h;
    const img = src.getContext('2d').createImageData(c.w, c.h);
    const px = new Uint32Array(img.data.buffer);
    for (let y = 0; y < c.h; y++) {
      const i = (c.y + y) * FB_WIDTH + c.x;
      px.set(fb.subarray(i, i + c.w), y * c.w);
    }
    src.getContext('2d').putImageData(img, 0, 0);
    const out = document.createElement('canvas');
    out.height = 96;
    out.width = Math.round(96 * r.displayAspect);
    out.getContext('2d').drawImage(src, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    const m = this.machine;
    if (!m || this.paused || document.hidden) return;
    this.input.pollGamepads();
    if (!this.lastTime) this.lastTime = now;
    const dt = Math.min(now - this.lastTime, 100);
    this.lastTime = now;

    const frameMs = (1000 * m.cyclesPerFrame) / m.clock;
    // the ROM's start-up before a program, and typing, go at full speed
    const autoWarp = this.opts.warp.auto && ((!m.ready && !!this.media.p && this.opts.autostart !== false) || m.typing);
    let ran = 0;
    if (this.warp || autoWarp) {
      m.psg.enabled = false;
      const t0 = performance.now();
      do { this.input.service(); m.runFrame(); ran++; } while (performance.now() - t0 < 14);
      this.acc = 0;
      this.audio.clear();
      m.psg.take();
    } else {
      m.psg.enabled = this.started && this.audio.ready;
      this.acc += dt;
      while (this.acc >= frameMs && ran < 4) {
        m.psg.setRateTrim(this.audio.trim(this.audio.sampleRate * 0.06));
        this.input.service();
        m.runFrame();
        this.acc -= frameMs;
        ran++;
      }
      if (ran === 4) this.acc = 0;
      const samples = m.psg.take();
      if (m.psg.enabled) this.audio.push(samples);
    }
    if (ran) {
      this.renderer.draw(m.video.fb, FB_WIDTH, FB_HEIGHT, m.video.window);
      this.ui.tick(autoWarp || this.warp);
    }
  }
}

export default ZX81Emu;
