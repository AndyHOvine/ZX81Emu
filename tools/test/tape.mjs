// The tape: the ROM's own SAVE recorded as a file (tapeSaved), and that file played back
// (playTape) for the ROM's own LOAD to read bit by bit, with no .p trap: the program comes back.
import { booted, type as typeNow, runFrames, check, done, SYS } from './util.mjs';

// keystrokes with time between them: with a line of BASIC in, the ROM lists it again after
// each key, and a key pressed meanwhile is missed
const type = (m, strokes, extra) => typeNow(m, strokes.flatMap((s) => [s, 15]), extra);

// a machine with a line of BASIC typed in: 10 REM followed by some letters
const a = booted();
type(a, [['1'], ['0'], ['E'], ['T'], ['A'], ['P'], ['E'], ['NEWLINE']], 40);
const lineAt = 0x407d;
const line = [];
for (let p = lineAt; p < a.peek16(SYS.D_FILE); p++) line.push(a.peek(p));
check('the line is in (10 REM TAPE)', line[0] === 0 && line[1] === 10 && line.includes(0xea), line.map((v) => v.toString(16)).join(' '));

console.log('SAVE "AB"');
type(a, [['S'], ['SHIFT', 'P'], ['A'], ['B'], ['SHIFT', 'P'], ['NEWLINE']], 0);
const eLine = a.peek16(SYS.E_LINE);
let files = [];
for (let i = 0; i < 4000 && !files.length; i++) {
  runFrames(a, 10);
  files = a.tapeSaved();
}
check('one file saved', files.length === 1, `${files.length}`);
const file = files[0] ?? new Uint8Array(0);
check('its name: A B, the last with bit 7 set', file[0] === 0x26 && file[1] === (0x27 | 0x80), `${file[0]} ${file[1]}`);
const body = file.subarray(2);
check('then memory from $4009 to E_LINE', body.length === eLine - 0x4009, `${body.length} bytes, ${eLine - 0x4009} expected`);
let same = true;
for (let i = 0; i < line.length; i++) if (body[lineAt - 0x4009 + i] !== line[i]) same = false;
check('the line among them', same);

console.log('LOAD "AB" from the tape');
const b = booted();
type(b, [['J'], ['SHIFT', 'P'], ['A'], ['B'], ['SHIFT', 'P']], 0);
b.playTape([Uint8Array.of(0x26, 0x31 | 0x80, 1, 2, 3), file]); // another file first, "AL"
type(b, [['NEWLINE']], 0);
for (let i = 0; i < 4000 && !b.tapeEnded; i++) runFrames(b, 10);
runFrames(b, 100);
const got = [];
for (let p = lineAt; p < lineAt + line.length; p++) got.push(b.peek(p));
check('the ROM loaded it, passing the other file by: the line is there', got.join() === line.join(), got.map((v) => v.toString(16)).join(' '));
check('back at the K cursor (no report but 0)', b.screenText().some((l) => l.includes('0/0')), JSON.stringify(b.screenText().filter((l) => l)));
done();
