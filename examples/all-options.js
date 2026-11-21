// Every option with its default value, to start from scratch. See README.md, "All config options".
export default {
  romPath: 'roms/',
  media: {
    p: 'games/mygame.p', // or file: (a .p or a ZIP with one)
  },
  autostart: true, // false: wait for LOAD ""; or text to type once the ROM has started
  type: '',
  chroma: true,
  zonx: true,
  warp: { auto: true },
  joystick: {
    type: 'kempston', // 'kempston', 'cursor' or 'none'
    keyboard: true,
    keys: {
      up: ['ArrowUp', 'Numpad8'],
      down: ['ArrowDown', 'Numpad2', 'Numpad5'],
      left: ['ArrowLeft', 'Numpad4'],
      right: ['ArrowRight', 'Numpad6'],
      fire: ['ControlLeft', 'ControlRight', 'Numpad0'],
      fire2: ['AltRight'],
    },
    gamepad: true,
    buttons: {},
  },
  keyboardMap: 'symbolic',
  video: { crt: true, filter: true, palette: 'standard', border: 'normal', aspect: 'tv', integerScale: false },
  audio: { volume: 0.7, muted: false, stereo: 'abc' },
  ui: {
    title: 'ZX81',
    toolbar: true,
    settings: true,
    minimal: false,
    clickToStart: true,
    touchControls: 'auto',
    allowFileDrop: true,
    touchKeys: ['NEWLINE', 'SPACE', 'Y', 'N', '1', '2', 'SHIFT', '.'],
    touchStick: ['up', 'down', 'left', 'right'],
    touchFire: ['fire'],
    touchSlide: false,
    saveStates: true,
  },
  hotkeys: { joystickToggle: 'F9', warp: 'F10', fullscreen: 'F11', reset: '', saveState: 'Shift+F9', loadState: 'Shift+F10' },
  persist: true,
  persistShared: true,
  urlParams: true,
};
