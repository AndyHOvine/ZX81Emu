# ZX81Emu

A Sinclair ZX81 emulator in plain JavaScript for the web browser, made for publishing ZX81
games on itch.io and for Hewco BASIC's `@retro zx81` programs. The published game has no
dependencies and needs no server code: it is a folder of static files.

- A PAL ZX81 (3.25 MHz) with the 16K RAM pack, and its ROM (edition 3) included
- The ULA as the real one works: the picture made from the Z80's own fetches of the display
  file, the NMI generator counting the border's lines, VSYNC from the keyboard read, the INT
  from the refresh address ending each line, the line counter, FAST and SLOW modes. The
  ROM's display and a program's own display driver (IX pointed at it) both work
- The Z80 is ZXEmu's: exact T-states, every undocumented opcode and flag, traps for a debugger
- Three add-ons, each on by default and able to be left off:
  - the **Chroma 81** colour interface: its attribute file and character-code modes, its
    16K of RAM at $C000, the border colour
  - the **ZON X-81** sound unit: an AY-3-8912 (ZXEmu's) on ports $DF and $1F, in stereo
  - a **Kempston-style joystick** interface on port $1F, or the joystick sent as the
    ZX81's cursor keys (5, 6, 7, 8 and 0 for fire) instead
- Programs (`.p`, or a ZIP with one) run at once, or wait for `LOAD ""`, which then loads
  them at once
- CRT emulation and CRT filter (bulge, rounded corners, scanlines, RGB mask, tint)
- Keyboard joystick (switch with F9), gamepads, touch controls on phones
- Save states: four save and load slots per game, kept in the player's browser

---

## 1. Set up

1. Install **Node.js 18 or newer** from https://nodejs.org/ (the LTS version is fine).
2. Open a terminal in the project folder (the one with `run.bat` in it).
3. Linux and macOS only, once: `chmod +x run.sh build.sh`

Nothing else needs installing.

---

## 2. Running

| | Windows | Linux / macOS |
| --- | --- | --- |
| Start in BASIC | `run.bat` | `./run.sh` |
| Run a program | `run.bat C:\games\mygame.p` | `./run.sh ~/games/mygame.p` |
| With settings | `run.bat mygame.p chroma=0 joystick=cursor` | `./run.sh mygame.p chroma=0 joystick=cursor` |

The browser opens on its own; press **Ctrl+C** in the terminal to stop. Settings you can add
after the file:

| Setting | Example | Meaning |
| --- | --- | --- |
| `chroma` | `chroma=0` | the Chroma 81 colour interface on (`1`, the default) or off (`0`) |
| `zonx` | `zonx=0` | the ZON X-81 sound unit on or off |
| `joystick` | `joystick=cursor` | `kempston`, `cursor` (the keys 5, 6, 7, 8 and 0) or `none` |
| `joykeys` | `joykeys=0` | keyboard joystick on (`1`) or off (`0`) at start |
| `autostart` | `autostart=0` | `1` runs the program at once, `0` waits for `LOAD ""`, or text to type |
| `crt` / `filter` | `crt=0 filter=0` | CRT emulation / CRT filter on or off |
| `palette` | `palette=grey` | `standard`, `grey`, `green` |
| `border` | `border=none` | `normal`, `full`, `tight` or `none` |
| `stereo` | `stereo=acb` | the ZON X-81's channels: `abc`, `acb` or `mono` |
| `title` | `title="My Game"` | name on the start screen |
| `minimal` | `minimal=1` | minimal toolbar |
| `touchkeys` | `touchkeys=NEWLINE,SPACE,Y,N` | ZX81 keys shown as buttons on phones and tablets, or `none` |
| `touchstick` | `touchstick=left,right` | directions the touch stick gives, or `none` |
| `touchfire` | `touchfire=up:JUMP,fire:DASH` | the touch fire buttons, each with an optional label, or `none` |
| `touchslide` | `touchslide=1` | a finger sliding onto the touch stick or a fire button takes it |

You can also drag a `.p` onto the emulator, or use the folder button in the toolbar. Hold
**Shift** while clicking the folder button (or while dropping the file) to start in BASIC
with the program ready for `LOAD ""` instead (J, then SHIFT + P twice, then NEWLINE).

When a program runs at once, the ZX81 first starts up as it would when switched on (about
three seconds, at full speed so it takes a moment), then the program goes into memory as
`LOAD ""` leaves it and runs from the line its `.p` was saved to run (`NXTLIN`).

**Save and load.** The floppy disk button opens four save slots; the game pauses while they
are open. **Shift+F9** saves and **Shift+F10** loads the last slot used. Saves are kept in
the browser (IndexedDB), separately for each game.

To run the tests: `npm test`.

---

## 3. Building

Building makes a folder and a ZIP in `dist/`, ready to upload.

| What | Windows | Linux / macOS |
| --- | --- | --- |
| Package as set up in `web/config.js` | `build.bat` | `./build.sh` |
| Package one program | `build.bat C:\games\mygame.p title="My Game"` | `./build.sh ~/games/mygame.p title="My Game"` |
| Choose the package name | `build.bat mygame.p --name mygame` | `./build.sh mygame.p --name mygame` |

The result is `dist/<name>/` and `dist/<name>-itch.zip`. A program given to the build is
copied into the package and set up to start; the settings are the same as for running.
Without a file, the package uses `web/config.js` and whatever you put in `web/games/`.

To try a built package before uploading: `node tools/serve.mjs --root dist/mygame --open`

---

## 4. Setting up a game

For a quick package, `build.bat mygame.p title="My Game"` is enough. For full control, put
your game in `web/games/` and edit `web/config.js`; `run.bat` shows it and `build.bat`
packages it. The [`examples/`](examples/README.md) folder has configs ready to copy over
`web/config.js`, and `hello.p` to try.

```js
export default {
  ui: { title: 'Maze Runner' },
  media: { p: 'games/mazerunner.p' },
};
```

### Colour and sound

The Chroma 81 and the ZON X-81 are plugged in unless the config says otherwise
(`chroma: false`, `zonx: false`). A program that doesn't use them looks and sounds the same
either way, with one exception: with the Chroma 81 the memory from $C000 up is the Chroma's,
where without it the 16K RAM pack is seen there again. Players can switch either off in the
settings panel (the machine starts again).

### Joystick

`joystick.type` chooses where the PC's joystick (keyboard joystick, gamepad, touch stick)
goes: `'kempston'` (port $1F: bit 0 right, 1 left, 2 down, 3 up, 4 fire, reading 0 when
nothing is held), `'cursor'` (the ZX81's keys 5 left, 6 down, 7 up, 8 right and 0 fire, as
games read them), or `'none'`. With the keyboard joystick off, the PC's cursor keys are
SHIFT + 5 to 8, the cursor keys BASIC's editor uses.

```js
export default {
  media: { p: 'games/racer.p' },
  joystick: {
    type: 'kempston',
    keyboard: true,
    keys: { up: ['KeyQ', 'ArrowUp'], down: ['KeyA', 'ArrowDown'], left: ['KeyO', 'ArrowLeft'], right: ['KeyP', 'ArrowRight'], fire: ['Space'] },
  },
};
```

### On-screen keys for phones and tablets

On touch screens ZX81Emu shows a joystick, a fire button and a row of ZX81 keys. Choose the
keys with `ui.touchKeys`: key names, `{ key, label }`, or `{ keys: [...], label }` for keys
pressed together. Key names: `A`–`Z`, `0`–`9`, `SPACE`, `NEWLINE` (or `ENTER`), `SHIFT`, `.`
(or `DOT`), and the shifted keys `RUBOUT`, `EDIT`, `GRAPHICS`, `FUNCTION`, `LEFT`, `DOWN`,
`UP`, `RIGHT` (SHIFT + 5, 6, 7, 8). `BREAK` is SPACE. `ui.touchStick` and `ui.touchFire` work
as in ZXEmu: directions to give, and fire buttons as `'fire'`, `'up:JUMP'` or `'SPACE:BOMB'`.

### A locked-down page

`ui: { minimal: true }` keeps pause, the keyboard joystick switch, save states, the CRT
button, sound and fullscreen, and hides reset, warp, load, unload and settings.

---

## 5. Publishing on itch.io

1. **Build the package**: `build.bat C:\games\mygame.p title="My Game"`, or
   `build.bat --name mygame` for a game set up in `web/config.js`.
2. **Check it**: `node tools/serve.mjs --root dist/mygame --open`
3. **Create the project** on https://itch.io/game/new: **Kind of project** HTML; upload the
   ZIP and tick **This file will be played in the browser**.
4. **Embed options**: viewport **960 × 776** fits the picture and the toolbar; tick
   **Fullscreen button**, and **Mobile friendly** for phone players. SharedArrayBuffer
   support isn't needed.
5. **Save** and use **View page** to try it. Players click *Click to start* (needed for
   sound and keyboard focus).

Players' choices (CRT, keyboard joystick, display settings, volume, stereo, keyboard
mapping) are remembered in their browser and shared with your other ZX81Emu games on the
same site; the joystick type, its keys and the add-ons are remembered per game. Set
`persistShared: false` to keep a game's choices to itself, or `persist: false` to remember
nothing.

---

## Reference

### All config options

| Option | Values | Default |
| --- | --- | --- |
| `media.p` | URL of a `.p` (or a ZIP with one) | |
| `media.file` | the same, with its type worked out | |
| `autostart` | `true` (run at once), `false` (wait for `LOAD ""`), or text to type once the ROM has started | `true` |
| `type` | extra text typed once BASIC is ready | `''` |
| `chroma` | the Chroma 81 plugged in | `true` |
| `zonx` | the ZON X-81 plugged in | `true` |
| `warp.auto` | full speed while the ROM starts up before a program, and while text is typed | `true` |
| `joystick.type` | `'kempston'`, `'cursor'`, `'none'` | `'kempston'` |
| `joystick.keyboard` | start with the keyboard joystick on | `true` |
| `joystick.keys` | `{ up, down, left, right, fire, fire2 }`: a key code or a list each | cursor keys and numpad; fire = Ctrl, Numpad 0 |
| `joystick.buttons` | gamepad button to ZX81 key, e.g. `{ 9: 'NEWLINE' }` | `{}` |
| `keyboardMap` | `'symbolic'` (type what you see) or `'positional'` | `'symbolic'` |
| `video.crt`, `video.filter` | `true`, `false`, or their settings (as ZXEmu's) | `true` |
| `video.palette` | `'standard'`, `'grey'`, `'green'` | `'standard'` |
| `video.border` | `'normal'`, `'full'`, `'tight'`, `'none'` (the display only) | `'normal'` |
| `video.aspect` | `'tv'` or `'square'` | `'tv'` |
| `video.integerScale` | `true`, `false` | `false` |
| `audio.volume` | 0 to 1 | `0.7` |
| `audio.stereo` | the ZON X-81's channels: `'abc'`, `'acb'`, `'mono'` | `'abc'` |
| `ui.title` | name on the start screen and toolbar | `'ZX81'` |
| `ui.minimal`, `ui.saveStates`, `ui.toolbar`, `ui.settings`, `ui.clickToStart`, `ui.allowFileDrop` | as ZXEmu's | |
| `ui.touchControls` | `'auto'`, `true`, `false` | `'auto'` |
| `ui.touchKeys` | ZX81 keys as touch buttons | NEWLINE SPACE Y N 1 2 SHIFT . |
| `ui.touchStick`, `ui.touchFire`, `ui.touchSlide` | the touch stick's directions, fire buttons, sliding | all four, `['fire']`, `false` |
| `hotkeys` | `{ joystickToggle: 'F9', warp: 'F10', fullscreen: 'F11', reset: '', saveState: 'Shift+F9', loadState: 'Shift+F10' }` | |
| `persist`, `persistShared`, `urlParams` | remember choices; share them; allow `?p=` overrides | `true` |
| `romPath` | folder of `zx81.rom` | `'roms/'` |

Page address overrides: `index.html?p=games/x.p&chroma=0&joystick=cursor&crt=0`

### Controls

| PC | ZX81 |
| --- | --- |
| Shift | SHIFT |
| Enter | NEWLINE |
| Backspace, Delete | RUBOUT (SHIFT + 0) |
| Esc | BREAK (SPACE) |
| Cursor keys | SHIFT + 5, 6, 7, 8 (the joystick while the keyboard joystick is on) |
| Tab, Home, End | FUNCTION, EDIT, GRAPHICS |
| Ctrl | joystick fire while the keyboard joystick is on |
| F9 / F10 / F11 | keyboard joystick on or off / warp / fullscreen |
| Shift+F9 / Shift+F10 | save / load the last save slot used |

Typing is symbolic: `"` is SHIFT + P, `$` SHIFT + U and so on, whatever your keyboard needs
for them. BASIC's keywords are single keys, as on the real machine (P is PRINT at the K
cursor). Paste text (Ctrl+V) to type it.

### Using ZX81Emu from your own page

```js
import { ZX81Emu } from './js/zx81emu.js';
const zx = await ZX81Emu.create(document.getElementById('zx81emu'), options);
await zx.addFile('game.p', bytes, 'p'); // the program for the next start
await zx.boot();          // start the ZX81 (and the program)
zx.reset();               // start again, with the program
zx.resetToBasic();        // start again in BASIC (the program ready for LOAD "")
zx.unload();              // remove the program and start in BASIC
zx.setChroma(false);      // the add-ons (each starts the machine again)
zx.setZonX(false);
zx.setJoystickType('cursor');
zx.setJoystickKeys(true);
zx.typeText('PRINT 1\n'); // keys as typed: P is PRINT at the K cursor
await zx.saveState(1);    // slot 1 to 4
await zx.loadState(1);
zx.machine;               // the emulated ZX81 (below)
```

`planAutostart()` is what `boot()` does with the program (run it once the ROM is ready); a
host page can put its own in its place, as Hewco BASIC's panel does.

### The machine without a page (Node)

`web/js/emu/zx81.js` needs no browser, so tools and tests can run a ZX81:

```js
import { Zx81 } from './web/js/emu/zx81.js';
const m = new Zx81({ rom, chroma: true, zonx: true, joystick: 'kempston' });
m.onReady(() => m.injectP(pBytes)); // once the ROM waits at the K cursor
m.runFrame();             // a PAL frame: 64584 T-states (312 lines of 207), 19.9 ms
m.key('SPACE', true);     // keys by name: A-Z, 0-9, SPACE, NEWLINE, SHIFT, '.', RUBOUT ...
m.setJoystick(1 | 16);    // up and fire (bits: 1 up, 2 down, 4 left, 8 right, 16 fire)
m.peek(0x4034);           // memory as the Z80 reads it (FRAMES here)
m.screenText();           // the display file as 24 strings (inverse characters in lower case)
m.screenshot();           // { width: 704, height: 288, rgba }
m.video.fb;               // the picture: 704 x 288 RGBA words, each ZX81 pixel two wide
```

- `new Zx81({ rom, roms, sampleRate, joystick, chroma, zonx })`: `rom` is the 8K ROM (or
  `roms: { zx81 }`); `joystick` is `'kempston'`, `'cursor'` or `'none'`.
- `onReady(fn)`: `fn(machine)` once the ROM has started and waits for a key (some 135
  frames after switching on; at once if it already has).
- `injectP(bytes)`: the `.p` into memory from $4009 to its E_LINE, the stack, the system
  variables below $4009 and the registers as the ROM's `LOAD ""` leaves them when its last
  byte is in, and on into the ROM where `LOAD` goes then (`SLOW_FAST`, $0207: the display
  starts and BASIC runs the line in `NXTLIN`). A `.p` saved to run `RAND USR 16514` (as
  Hewco BASIC's are) starts its machine code. `tools/test/load.mjs` checks that this
  leaves the machine exactly as the ROM's own `LOAD ""` does.
- `insertP(bytes, keep)`: a program for the ROM's `LOAD ""` (with any name), which takes
  it at once (a trap at `NEXT_PROG`, $0347); `keep` leaves it in for the next `LOAD` too.
- `playTape(files, { lead, gap })`: a tape played from now, bit by bit in the ROM's own
  format (each pulse on bit 7 of a read of port $FE): `files` are arrays of bytes, each a
  file's name (its last character with bit 7 set) and then its bytes, as `SAVE` writes them;
  `lead` T-states of quiet first (half a second), `gap` between files (a second). The ROM's
  own `LOAD` reads it (with no `insertP`), and so does a program's own loader.
  `tapeEnded` is true once it has played; `playTape(null)` stops it.
- `tapeSaved(clear)`: the files saved so far, each a `Uint8Array` of its name and bytes, made
  from the pulses the tape output had (an OUT ending VSYNC, in groups of 4 or 9 a bit):
  the ROM's own `SAVE` or a program's own saver. `clear` forgets them after.
- `runFrame()`, `runCycles(n)`, `cycles`, `clock` (3250000), `cyclesPerFrame` (64584).
- `key(name, down)`, `releaseAllKeys()`, `typeText(text)`, `typeKeys(...names)`,
  `typeWait(frames)`, `typing`; `setJoystick(bits)`, `setJoystickType(type)`,
  `setChroma(on)`, `setZonX(on)`.
- `peek(a)`, `poke(a, v)`, `peek16`, `poke16`; `ram` (the RAM pack's 16K), `chromaRam`.
- `cpu`: the Z80, with `pc`, `sp`, `a` ... `ix`, `iy`, `i`, `r`, `iff1`, `t` (T-states into
  the frame), `step()`, `trapFlags` and `onTrap(pc)`: a debugger sets `trapFlags[pc]` and
  `onTrap` returns true to skip the instruction, and ends the frame early with
  `video.frameCompleted = 1` (ZX81Emu's own traps, `$0347` for `LOAD` and `$04CF` for the
  ROM waiting for a key, go through the same `onTrap`).
- `psg`: the ZON X-81's AY (`regs`, `take()` for its samples); `video`: the picture.
- `saveState()`, `loadState(state)`.

### How the ZX81's display is emulated

The ZX81 has no video memory of its own: the Z80 draws the picture by running the display
file. ZX81Emu does what the ULA does, at the T-state:

- **Memory.** The 8K ROM at $0000-$1FFF, again at $2000, $8000 and $A000; the RAM pack at
  $4000-$7FFF, again at $C000-$FFFF (with the Chroma 81, the Chroma's own 16K there for the
  Z80's reads and writes; the display's fetches still get the RAM pack's bytes).
- **The display's fetches.** An opcode fetch (M1) at an address with A15 set, of a byte with
  bit 6 clear, gives the Z80 a NOP; the ULA takes the byte's low 6 bits as a character code
  and bit 7 as inverse, and shows the 8 pixels at `I * 256 + code * 8 + line counter` (the
  ROM's character set, with I = $1E), from 4 T-states after the fetch. A HALT ($76) the
  Z80 runs as it is.
- **The INT.** The Z80's /INT is A6: with interrupts on, an interrupt comes when the last
  fetch's refresh address (R) had bit 6 low. The ROM's display routine sets R so that this
  happens at the HALT ending each row: 207 T-states a line, as the ROM counts them.
- **HSYNC and the line counter.** An HSYNC every 207 T-states moves the 3-bit line counter
  on and starts a new line on the screen; the interrupt's acknowledge starts the count
  again, so each line's HSYNC comes 8 T-states after it. The NMI comes 16 T-states after
  each HSYNC while the NMI generator is on (OUT to a port with A0 low; A1 low turns it off).
  A HALT with the NMI generator on waits for the NMI to the T-state (the ULA's WAIT).
- **VSYNC.** An IN from a port with A0 low while the NMI generator is off starts it (and
  reads the keyboard's half-rows on A8-A15; bit 6 is high for a 50 Hz machine, bit 7 the
  tape, quiet); any OUT ends it. The line counter is held at 0 while it lasts. The picture
  is finished when it starts.

For a display driver of a program's own, the one thing to keep from the ROM is the count of
lines from the end of VSYNC to the first row of characters: the line counter counts every
HSYNC from there, so it must be a multiple of 8 when the first row starts. The ROM's is
MARGIN (55) lines of NMIs and one line for the HALT at the display file's start: 56. The
ROM turns the NMI generator on (OUT $FE) 132 T-states after ending VSYNC (OUT $FF), before
the next HSYNC; a driver that does more between the two must count it.

The ROM's frame (VSYNC to VSYNC) is 310 lines, 64159 T-states: its FRAMES count goes 50.66
times a second. ZX81Emu's frame (`runFrame()`) is a PAL frame (312 lines, 19.9 ms), and the picture
shown is the last one the ULA finished. With no VSYNC for three frames (FAST mode, or a
program that stopped the display) the screen is blank.

**The Chroma 81** (port $7FEF; reading it gives bit 5 clear when it is there): writing
`%00EMIGRB` turns colour on with bit 5, chooses the attribute file (bit 4 set) or the
character-code table (bit 4 clear), and gives the border's colour in bits 0-3. In the
attribute file each character's colour is at its display-file address | $C000: paper in the
high nibble, ink in the low, each IGRB (bright, green, red, blue). In character-code mode
the colour is at $C000 + code * 8 + line, the inverse codes' at $C200 on. Colour off is
black on white with a white border. Dull colours are 69% (176), bright full; bright black
is black.

**The ZON X-81**: OUT to $DF chooses the AY's register, OUT to $1F writes it. Decoded as
A0-A4 high and A5 low, with A7 high choosing and A7 low writing, so the ROM's OUT ($FF)
and the Chroma's $7FEF don't reach it. The AY's clock is half the Z80's (1.625 MHz).

**The Kempston-style joystick**: IN from any port with A5 low (as port $1F): bit 0 right,
1 left, 2 down, 3 up, 4 fire, high when held.

### Testing

`npm test` runs the tests in `tools/test`, each with pictures in `test-output/`:

- `boot.mjs`: the ROM's start-up to the K cursor (the display file, and the cursor drawn
  line by line as the ROM's character set has it), a steady picture, FRAMES at 50 a second,
  `PRINT "HELLO"` typed and run, the keyboard's half-rows
- `load.mjs`: a `.p` made in the test (a REM holding machine code that writes HELLO to the
  display file and counts, and `RAND USR 16514`) by the ROM's own `LOAD ""` and by
  `injectP`, which must leave the machine the same; every character and its inverse on the
  screen; FAST mode's blank screen
- `tape.mjs`: the ROM's own `SAVE` recorded (`tapeSaved`: the name, then memory from $4009
  to E_LINE), and played back (`playTape`, another file first) for the ROM's own `LOAD`,
  which passes the other file by and loads the program
- `driver.mjs`: the same program with a display driver of its own (the ROM's display
  routines copied into its REM, IX pointed at the copy): the whole screen right, steady,
  the keyboard read
- `addons.mjs`: the Chroma 81's two modes and border, the ZON X-81's registers and its tone,
  the Kempston port and the joystick as cursor keys, and each add-on left off
- `state.mjs`: save states; the debugger's traps and single steps
- `package.mjs`: the build's folder and itch.io ZIP
- `browser.mjs`: the page in a headless Chrome or Edge (skipped when there is none)

`tools/dev/disasm.mjs` disassembles the ROM (with EightyOne's `.sym` file for its labels):
`node tools/dev/disasm.mjs $0229 40 web/roms/zx81.rom zx81.edition3.sym`.

---

## Licences and ROM

- ZX81Emu is under the GNU General Public License, version 2 or (at your option) any later
  version. See `LICENSE`.
- The Z80 (`web/js/emu/z80.js`) and the AY (`web/js/emu/sound.js`) are ZXEmu's, by HEWCO,
  unchanged. The CRT emulation, CRT filter, page and build tools come from ZXEmu (and, before
  it, AmsEmu), modified for the ZX81. The headless browser test's driver comes from PetEmu.
- EightyOne (GPL) was the reference for how the machine behaves; no code was taken from it.
- `web/roms/zx81.rom` is the ZX81 ROM, edition 3 (8 KB, SHA-1
  `7b143ee964e9ada89d1f9e88f0bd48d919184cfc`). The Sinclair ROMs are copyright Amstrad,
  which bought Sinclair's computers in 1986. Amstrad allows them to be distributed with
  emulators, on condition that its copyright is acknowledged and that they are not sold,
  and asks for this acknowledgement: Amstrad have kindly given their permission for the
  redistribution of their copyrighted material but retain that copyright.
