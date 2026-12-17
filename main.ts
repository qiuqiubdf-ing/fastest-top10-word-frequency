// Fastest Top-10 Word Frequency Sprint in Node.
// Reads the single input file (MAKEFUN_INPUT_DIR or /input), counts lowercase
// a-z words separated by whitespace with a custom open-addressing hash table
// over the raw bytes (full byte comparison on every probe, so hash collisions
// can never merge distinct words), then writes the ten most frequent words to
// MAKEFUN_OUTPUT_DIR or /output: count descending, ties in ascending byte
// (lexicographic) order, a word that begins another coming first.

import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const names = readdirSync(inDir);
let file = '';
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith('.in')) { file = names[i]; break; }
}
if (!file) file = names[0];
const id = file.endsWith('.in') ? file.slice(0, -3) : file;

const buf = readFileSync(join(inDir, file));
const n = buf.length;

// Open-addressing hash table keyed by word byte ranges in buf. The initial
// capacity scales with the input size so large texts rehash only rarely.
let cap = 1 << 15;
while (cap < (1 << 21) && cap * 8 < n) cap <<= 1;
let mask = cap - 1;
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let hashes = new Uint32Array(cap);
let used = 0;

function grow() {
  const ncap = cap << 1;
  const nmask = ncap - 1;
  const nstarts = new Int32Array(ncap);
  const nlens = new Int32Array(ncap);
  const ncounts = new Int32Array(ncap);
  const nhashes = new Uint32Array(ncap);
  for (let i = 0; i < cap; i++) {
    const l = lens[i];
    if (l !== 0) {
      let idx = hashes[i] & nmask;
      while (nlens[idx] !== 0) idx = (idx + 1) & nmask;
      nstarts[idx] = starts[i];
      nlens[idx] = l;
      ncounts[idx] = counts[i];
      nhashes[idx] = hashes[i];
    }
  }
  cap = ncap; mask = nmask;
  starts = nstarts; lens = nlens; counts = ncounts; hashes = nhashes;
}

let i = 0;
while (i < n) {
  const b = buf[i];
  if (b >= 97 && b <= 122) {
    const start = i;
    let h = 2166136261;
    let c = b;
    while (c >= 97 && c <= 122) {
      h ^= c;
      h = Math.imul(h, 16777619);
      i++;
      if (i >= n) break;
      c = buf[i];
    }
    const len = i - start;
    h >>>= 0;
    let idx = h & mask;
    for (;;) {
      const l = lens[idx];
      if (l === 0) {
        starts[idx] = start;
        lens[idx] = len;
        counts[idx] = 1;
        hashes[idx] = h;
        used++;
        if (used * 10 > cap * 7) grow();
        break;
      }
      if (l === len && hashes[idx] === h) {
        const s = starts[idx];
        let eq = true;
        for (let j = 0; j < len; j++) {
          if (buf[s + j] !== buf[start + j]) { eq = false; break; }
        }
        if (eq) { counts[idx]++; break; }
      }
      idx = (idx + 1) & mask;
    }
  } else {
    i++;
  }
}

let out = '';
if (used > 0) {
  // Collect distinct words and find the 10th-place count threshold.
  const idxs = new Int32Array(used);
  let maxCount = 0;
  let m = 0;
  for (let k = 0; k < cap; k++) {
    if (lens[k] !== 0) {
      idxs[m++] = k;
      if (counts[k] > maxCount) maxCount = counts[k];
    }
  }

  const wordOf = (k) => buf.toString('latin1', starts[k], starts[k] + lens[k]);
  const byCountThenWord = (x, y) => (y.c - x.c) || (x.w < y.w ? -1 : x.w > y.w ? 1 : 0);
  const byWord = (x, y) => (x.w < y.w ? -1 : x.w > y.w ? 1 : 0);

  let picked;
  if (used <= 10) {
    picked = [];
    for (let k = 0; k < m; k++) picked.push({ w: wordOf(idxs[k]), c: counts[idxs[k]] });
    picked.sort(byCountThenWord);
  } else {
    const hist = new Int32Array(maxCount + 1);
    for (let k = 0; k < m; k++) hist[counts[idxs[k]]]++;
    let threshold = 1;
    let above = 0;
    let acc = 0;
    for (let c = maxCount; c >= 1; c--) {
      above = acc;
      acc += hist[c];
      if (acc >= 10) { threshold = c; break; }
    }
    const aboveList = [];
    const tieList = [];
    for (let k = 0; k < m; k++) {
      const c = counts[idxs[k]];
      if (c > threshold) aboveList.push({ w: wordOf(idxs[k]), c });
      else if (c === threshold) tieList.push({ w: wordOf(idxs[k]), c });
    }
    aboveList.sort(byCountThenWord);
    tieList.sort(byWord);
    picked = aboveList.concat(tieList.slice(0, 10 - above));
  }

  const lines = new Array(picked.length);
  for (let k = 0; k < picked.length; k++) lines[k] = picked[k].w + ' ' + picked[k].c;
  out = lines.join('\n') + '\n';
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, id + '.out'), out);
