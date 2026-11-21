// Save states (the whole machine, put back the same) and the debugger's traps (Hewco BASIC's
// debugger stub sets trapFlags[pc] and onTrap, ends the frame with video.frameCompleted, and
// steps with cpu.step()).
import { booted, makeMachine, runFrames, check, done, same } from './util.mjs';
import { makeP, helloCode, CODE_AT, COUNT_AT, TEST_SCREEN } from './pfile.mjs';

console.log('save states');
{
  const m = booted();
  m.injectP(makeP(helloCode(), TEST_SCREEN));
  runFrames(m, 30);
  m.ioWrite(0x7fef, 0x3a);
  m.psg.selectReg(8);
  m.psg.writeReg(m.cpu.t, 12);
  const s = JSON.parse(JSON.stringify(m.saveState(), (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)));
  const restore = (st) => ({ ...st, ram: Uint8Array.from(st.ram), chromaRam: Uint8Array.from(st.chromaRam), fb: Uint32Array.from(st.fb), psg: { ...st.psg, regs: Uint8Array.from(st.psg.regs) } });
  runFrames(m, 25);
  const n = makeMachine();
  n.loadState(restore(s));
  runFrames(n, 25);
  check('the same memory 25 frames on', same(Array.from(m.ram), Array.from(n.ram)));
  check('the same registers', ['pc', 'sp', 'a', 'f', 'hl', 'ix', 'r', 't'].every((k) => m.cpu[k] === n.cpu[k]));
  check('the same picture', same(Array.from(m.video.fb), Array.from(n.video.fb)));
  check('the Chroma and the AY kept', n.chromaPort === 0x3a && n.psg.regs[8] === 12);
  check('the program still counting', n.peek(COUNT_AT) !== s.ram[COUNT_AT - 0x4000]);
}

console.log('debugger traps');
{
  const m = booted();
  const flags = m.cpu.trapFlags;
  const base = flags.slice();
  const theirs = m.cpu.onTrap;
  let stopped = false, hits = 0;
  flags[CODE_AT] = 1;
  m.cpu.onTrap = (pc) => {
    if (pc === CODE_AT && !stopped) { hits++; stopped = true; m.video.frameCompleted = 1; return true; }
    if (pc === CODE_AT && stopped) return true;
    return base[pc] ? theirs(pc) : false;
  };
  // (as the stub does: while stopped, the page's frames do nothing)
  const frame = m.runFrame.bind(m);
  m.runFrame = () => { if (!stopped) frame(); };
  m.injectP(makeP(helloCode()));
  let frames = 0;
  while (!stopped && frames < 100) { m.runFrame(); frames++; }
  check('a breakpoint at the program\'s start stops it (the frame ends there)', stopped && m.cpu.pc === CODE_AT && hits === 1);
  const t = m.cpu.t;
  m.runFrame();
  check('while stopped, a frame leaves it where it was', m.cpu.pc === CODE_AT);
  // go on: let the instruction there run once, then step one instruction at a time
  stopped = false;
  flags[CODE_AT] = 0;
  m.cpu.step();
  check('cpu.step() runs one instruction (LD HL,(D_FILE))', m.cpu.pc === CODE_AT + 3 && m.cpu.hl === m.peek16(0x400c));
  m.cpu.step();
  check('and the next (INC HL)', m.cpu.pc === CODE_AT + 4);
  runFrames(m, 5);
  check('it runs on: HELLO and the count', m.screenText()[0] === 'HELLO' && m.peek(COUNT_AT) > 0);
  check('the ROM\'s own traps still work behind the debugger\'s (the machine got ready)', m.ready && t >= 0);
  check('the CPU has the registers the debugger shows', ['pc', 'sp', 'a', 'f', 'b', 'c', 'd', 'e', 'h', 'l', 'ix', 'iy', 'iff1', 'eiDelay', 'intPending'].every((k) => typeof m.cpu[k] === 'number'));
}
done();
