// The page's set-up: a game for itch.io goes in web/games/ and is named in media.
// See README.md, "Setting up a game", for every option.
export default {
  ui: {
    title: 'ZX81',
    clickToStart: true,
  },

  media: {
    // p: 'games/mygame.p',
  },

  // true: the program runs as soon as the ZX81 has started; false: it waits for LOAD ""
  autostart: true,

  // the add-ons, each on unless set false here
  chroma: true,
  zonx: true,

  joystick: {
    keyboard: true,
    type: 'kempston', // or 'cursor' (the ZX81's 5, 6, 7, 8 and 0), or 'none'
  },

  video: {
    crt: true,
    filter: true,
    palette: 'standard',
    border: 'normal',
  },

  audio: {
    stereo: 'abc',
  },
};
