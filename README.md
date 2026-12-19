# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/asdjiaju/iban-validator-20261219/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/asdjiaju/iban-validator-20261219/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Entry for the make.fun bounty "Fastest Bulk IBAN Checksum Validator in Node".

`main.ts` (plain JavaScript, Node 22, standard library only) reads
`/input/<id>.in`, one candidate IBAN per line, and writes `/output/<id>.out`
with `<CC> VALID` or `<CC> INVALID` per line (`XX INVALID` when the first two
non-space characters are not both ASCII letters). A line is valid when, after
removing spaces and upper-casing, it is 15–34 characters, matches
`/^[A-Z]{2}\d{2}[A-Z0-9]+$/`, and the rearranged number (first four
characters moved to the end, A–Z → 10–35) is 1 mod 97, per ISO 13616.

## How it is fast

- One pass over the raw bytes; lines located with `Buffer.indexOf`
  (native memchr). No regex, no string splitting, no BigInt, no per-line
  allocations.
- Precomputed per-byte tables give each byte's numeric value and decimal
  width, so the hot loop is a table lookup, a multiply-add, and a rare
  reduction.
- The mod-97 accumulator is a plain `Number` reduced only when it passes
  8e13 (`acc * 100` stays exact below 2^53), so `%` runs a couple of times
  per line instead of once per character.
- The first four characters are handled before the hot loop (their values
  are appended at the end, which is exactly the brief's rotation), keeping
  the hot loop free of a position branch chain.
- A line whose answer is already decided (bad leading letters, broken
  pattern, a 35th character) stops scanning immediately.
- Output is written byte-wise into a preallocated `Buffer`.

## Verification

- All three public examples from the kit (`ex1-brief`, `ex2-edges`,
  `p1-practice`, 95,189 lines) reproduce the reference output byte for byte.
- A 3,021-line generated corpus (valid IBANs incl. real country examples,
  letter-heavy bodies, check digits 00/01/02/97/98/99, lengths 13–50,
  grouped/lowercase/extra-space layouts, punctuation and non-ASCII letters,
  empty and junk lines) matches an independent BigInt oracle exactly.

## Benchmark

On the kit's 95,189-line practice test (2.7 MB), the validation pass runs in
about 33 ms in-process on this machine — roughly **2.9 million lines/sec**
(~80 MB/sec) — excluding Node start-up and file I/O.
