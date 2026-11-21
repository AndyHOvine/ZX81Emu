// Makes examples/hello.p, the example program: HELLO at the top, every character and its
// inverse below, and a count going round for ever (as the tests' program).
import fs from 'node:fs';
import { makeP, helloCode, TEST_SCREEN } from '../test/pfile.mjs';

const file = new URL('../../examples/hello.p', import.meta.url);
fs.writeFileSync(file, makeP(helloCode(), TEST_SCREEN));
console.log('examples/hello.p written');
