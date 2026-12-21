#!/usr/bin/env node
// Prints an ADMIN_PASSWORD_HASH value (scrypt) for the break-glass administrator sign-in.
// The password is read from the terminal without echo (or from stdin when piped), so it
// never lands in shell history:
//   node scripts/hash-password.mjs
import { randomBytes, scryptSync } from 'node:crypto';
import readline from 'node:readline';

const N = 2 ** 15;
const R = 8;
const P = 1;

function readHidden(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    if (process.stdin.isTTY) {
      process.stdout.write(prompt);
      rl._writeToOutput = () => {};
    }
    rl.question('', (answer) => { rl.close(); if (process.stdin.isTTY) process.stdout.write('\n'); resolve(answer); });
  });
}

// Only a minimum length is enforced, no character-class rules. The sign-in form locks a client
// out after 5 failures and the whole form after 50 per 15 minutes, which limits online guessing.
const MIN = 8;
const RECOMMENDED = 12;
const password = await readHidden(`Administrator password (at least ${MIN} characters): `);
if (password.length < MIN) {
  console.error(`Password too short: use at least ${MIN} characters.`);
  process.exit(1);
}
if (password.length < RECOMMENDED) {
  console.error(`Note: ${password.length} characters accepted; ${RECOMMENDED} or more is recommended for a break-glass account.`);
}
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 32, { N, r: R, p: P, maxmem: 256 * 1024 * 1024 });
console.log(`scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`);
