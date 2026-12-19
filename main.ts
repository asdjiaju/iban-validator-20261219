// Fastest Bulk IBAN Checksum Validator in Node (make.fun bounty entry).
//
// Reads /input/<id>.in (the only file in /input), one candidate IBAN per
// line, writes /output/<id>.out with "<CC> VALID" or "<CC> INVALID" per line
// ("XX INVALID" when the first two non-space characters are not both ASCII
// letters). Validity, per the brief: after removing spaces and upper-casing,
// length 15..34, /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and the rearranged number
// (first 4 chars moved to the end, A-Z -> 10-35) is 1 mod 97. No country
// table is checked.
//
// Speed approach: one pass over the raw bytes with precomputed per-byte
// tables (value and decimal width), no regex, no string splitting, no
// BigInt. Lines are located with Buffer.indexOf (native memchr). The first
// four characters are handled before the hot loop so the hot loop carries no
// position branch chain; their values are appended to the accumulator at the
// end, which is exactly the brief's rotation. The mod-97 accumulator is a
// plain Number reduced only when it passes 8e13 (acc*100 stays exact below
// 2^53), so the % operator runs a couple of times per line instead of once
// per character. A line whose answer is already decided (bad leading
// letters, broken pattern, a 35th character) stops scanning immediately.
// Output is written byte-wise into a preallocated Buffer.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

let inPath;
let outPath;
try {
  const name = readdirSync('/input')[0];
  inPath = '/input/' + name;
  outPath = '/output/' + name.replace(/\.in$/, '.out');
} catch {
  // Local testing fallback: node main.ts <input> <output>
  inPath = process.argv[2];
  outPath = process.argv[3];
}

const buf = readFileSync(inPath);
const n = buf.length;

// Per-byte tables: VAL = numeric value (digit 0-9, letter 10-35, else -1),
// POW = decimal multiplier for appending the value (10 or 100),
// UP = upper-cased byte.
const VAL = new Int16Array(256).fill(-1);
const POW = new Uint8Array(256).fill(1);
const UP = new Uint8Array(256);
for (let b = 0; b < 256; b++) UP[b] = b;
for (let b = 48; b <= 57; b++) { VAL[b] = b - 48; POW[b] = 10; }
for (let b = 65; b <= 90; b++) { VAL[b] = b - 55; POW[b] = 100; }
for (let b = 97; b <= 122; b++) { VAL[b] = b - 87; POW[b] = 100; UP[b] = b - 32; }

let out = Buffer.allocUnsafe(n > 1048576 ? n : 1048576);
let o = 0;

let i = 0;
while (i < n) {
  // One line: bytes [i, end), end at the LF (every line ends with LF).
  let end = buf.indexOf(10, i);
  if (end === -1) end = n;

  let pos = 0;          // non-space characters seen
  let cc0 = 0, cc1 = 0; // upper-cased first two characters
  let leadBad = 0;      // first two chars are not both ASCII letters
  let ok = 1;           // pattern still satisfied so far
  let acc = 0;          // mod-97 accumulator over chars from position 4 on
  let f0 = 0, f1 = 0, f2 = 0, f3 = 0; // values of the first four chars
  let p0 = 1, p1 = 1, p2 = 1, p3 = 1; // their decimal widths

  let j = i;
  // First up-to-four non-space characters: CC, then the check digits.
  while (j < end && pos < 4) {
    const b = buf[j++];
    if (b === 32) continue; // strip spaces
    const v = VAL[b];
    if (pos === 0) {
      cc0 = UP[b]; f0 = v; p0 = POW[b];
      if (v < 10) leadBad = 1;
    } else if (pos === 1) {
      cc1 = UP[b]; f1 = v; p1 = POW[b];
      if (v < 10) leadBad = 1;
    } else if (pos === 2) {
      f2 = v; p2 = POW[b];
      if (v < 0 || v > 9) ok = 0; // check digits must be digits
    } else {
      f3 = v; p3 = POW[b];
      if (v < 0 || v > 9) ok = 0;
    }
    pos++;
    if (leadBad && pos === 2) break; // XX INVALID whatever follows
    if (!ok) break;                  // CC INVALID whatever follows
  }

  // Hot loop over the account part.
  if (ok && !leadBad && pos === 4) {
    for (; j < end; j++) {
      const b = buf[j];
      if (b === 32) continue;
      const v = VAL[b];
      if (v < 0 || pos === 34) { ok = 0; break; } // bad char, or 35th char
      acc = acc * POW[b] + v;
      if (acc > 8e13) acc %= 97; // acc*100 stays exact (< 2^53)
      pos++;
    }
  }

  if (o + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger, 0, 0, o);
    out = bigger;
  }

  if (leadBad || pos < 2) {
    // "XX INVALID\n"
    out[o] = 88; out[o + 1] = 88; out[o + 2] = 32;
    out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
    out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
    o += 11;
  } else {
    let valid = 0;
    if (ok && pos >= 15) {
      // Append the first four characters (moved to the end) and reduce.
      acc %= 97;
      acc = acc * p0 + f0;
      acc = acc * p1 + f1;
      acc = acc * p2 + f2;
      acc = acc * p3 + f3;
      valid = acc % 97 === 1 ? 1 : 0;
    }
    out[o] = cc0; out[o + 1] = cc1; out[o + 2] = 32;
    if (valid) {
      // "VALID\n"
      out[o + 3] = 86; out[o + 4] = 65; out[o + 5] = 76; out[o + 6] = 73;
      out[o + 7] = 68; out[o + 8] = 10;
      o += 9;
    } else {
      // "INVALID\n"
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
    }
  }

  i = end + 1;
}

writeFileSync(outPath, out.subarray(0, o));
