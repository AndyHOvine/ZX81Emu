// A locked-down page for players: pause, joystick, save states, CRT, sound and fullscreen only.
export default {
  ui: { title: 'Space Blaster', minimal: true, touchKeys: ['NEWLINE', 'SPACE'] },
  media: { p: 'games/spaceblaster.p' },
  video: { crt: true, filter: true },
};
