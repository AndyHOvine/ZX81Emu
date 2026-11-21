// A game that reads the ZX81's cursor keys (5, 6, 7, 8 and 0 for fire), not a joystick
// interface: the PC's cursor keys, gamepads and the touch stick press those keys.
export default {
  ui: { title: 'Cursor Chase', touchKeys: ['NEWLINE', 'SPACE'] },
  media: { p: 'games/cursorchase.p' },
  joystick: { type: 'cursor', keyboard: true },
};
