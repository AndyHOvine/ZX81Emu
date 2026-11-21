# Example configs

Ready-made `config.js` files for common kinds of game, and `hello.p`, a small program to try
(HELLO, every character and its inverse, and a count that goes round for ever). Pick the
config closest to yours, copy it into place, change the file name and title, and build.

| File | For |
| --- | --- |
| `game.js` | a ZX81 program (`.p`) that runs at once, with the Chroma 81 and the ZON X-81 |
| `black-and-white.js` | a plain ZX81: no colour, no sound, a grey picture |
| `cursor-keys.js` | a game that reads the cursor keys 5, 6, 7, 8 and 0 instead of a joystick |
| `load-yourself.js` | the program waits for `LOAD ""` |
| `itch-minimal.js` | a locked-down page for players, with the minimal toolbar |
| `no-crt.js` | sharp pixels, no CRT effects |
| `all-options.js` | every option with its default value, to start from scratch |

## Using one

1. **Put your game in `web/games/`**, for example `web/games/mygame.p`.
2. **Copy the example over `web/config.js`** (copy `web/config.js` somewhere first if you
   have changed it): `copy examples\game.js web\config.js` on Windows,
   `cp examples/game.js web/config.js` on Linux and macOS.
3. **Edit `web/config.js`**: the file name after `games/` and the title.
4. **Try it**: `run.bat` (Windows) or `./run.sh`.
5. **Build the package** for itch.io: `build.bat --name mygame` or `./build.sh --name mygame`.

Don't give the game file to `build.bat` when you use a config like this: that is the quick
route, which makes its own config from the command line (see *Building* in the main README).

Every option is described in the main [README](../README.md), under *All config options*.
