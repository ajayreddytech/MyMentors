// Three-way merge of text: combines two sets of edits made to the same text, one from each device.
// Works on single characters, but keeps HTML tags and entities (like &amp;) whole, so markup is never cut in half.
// Edits in different places are all kept. Edits to the very same place that disagree are reported as a conflict (null).

const TOKEN_RE = /<\/?[a-zA-Z][a-zA-Z0-9]*(?:\s[^<>]*)?\/?>|&#?\w+;|[\s\S]/gu;
const MAX_EDITS = 2000; // a bigger difference than this is treated as one whole change

export const tokenize = (s = "") => s.match(TOKEN_RE) || [];

function pushAll(out, items) {
  for (const t of items) out.push(t);
}

// Myers' O(ND) diff of two token arrays, as a list of "=" (same), "-" (removed) and "+" (added) steps.
// Returns null when the texts differ by more than MAX_EDITS steps.
function myers(A, B) {
  const N = A.length;
  const M = B.length;
  const MAX = N + M;
  if (MAX === 0) return [];
  const off = MAX + 1;
  const V = new Int32Array(2 * MAX + 3);
  const trace = [];
  for (let d = 0; d <= MAX; d++) {
    if (d > MAX_EDITS) return null;
    trace.push(V.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && V[off + k - 1] < V[off + k + 1]) ? V[off + k + 1] : V[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) {
        x++;
        y++;
      }
      V[off + k] = x;
      if (x >= N && y >= M) return backtrack(trace, N, M, d);
    }
  }
  return null;
}

function backtrack(trace, N, M, D) {
  const ops = [];
  let x = N;
  let y = M;
  for (let d = D; d > 0; d--) {
    const v = trace[d];
    const get = (k) => v[k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && get(k - 1) < get(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = get(prevK);
    const prevY = prevX - prevK;
    const mx = down ? prevX : prevX + 1;
    const my = down ? prevY + 1 : prevY;
    while (x > mx && y > my) {
      ops.push("=");
      x--;
      y--;
    }
    ops.push(down ? "+" : "-");
    x = prevX;
    y = prevY;
  }
  while (x > 0 && y > 0) {
    ops.push("=");
    x--;
    y--;
  }
  return ops.reverse();
}

// The changed stretches between two token arrays: {i1, i2} in `a` are replaced by {j1, j2} in `b`.
// Returns null when there are too many changes to work out.
function hunks(a, b) {
  let pre = 0;
  const shorter = Math.min(a.length, b.length);
  while (pre < shorter && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < shorter - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const ops = myers(a.slice(pre, a.length - suf), b.slice(pre, b.length - suf));
  if (!ops) return null;
  const out = [];
  let i = 0;
  let j = 0;
  let cur = null;
  for (const op of ops) {
    if (op === "=") {
      if (cur) {
        out.push(cur);
        cur = null;
      }
      i++;
      j++;
    } else {
      if (!cur) cur = { i1: i, i2: i, j1: j, j2: j };
      if (op === "-") {
        i++;
        cur.i2 = i;
      } else {
        j++;
        cur.j2 = j;
      }
    }
  }
  if (cur) out.push(cur);
  return out.map((h) => ({ i1: h.i1 + pre, i2: h.i2 + pre, j1: h.j1 + pre, j2: h.j2 + pre }));
}

// Base tokens from `start` to `end`, with the given changes (taken from `next`) put in place
function rebuild(B, next, start, end, changes) {
  const out = [];
  let p = start;
  for (const h of changes) {
    pushAll(out, B.slice(p, h.i1));
    pushAll(out, next.slice(h.j1, h.j2));
    p = h.i2;
  }
  pushAll(out, B.slice(p, end));
  return out;
}

// Merge `theirs` and `mine`, which were both changed from `base`. Returns the merged text, or null on a conflict.
export function merge3(base, theirs, mine) {
  if (theirs === mine || theirs === base) return mine;
  if (mine === base) return theirs;
  const B = tokenize(base);
  const T = tokenize(theirs);
  const M = tokenize(mine);
  const ht = hunks(B, T);
  const hm = hunks(B, M);
  if (!ht || !hm) return null;
  const all = [
    ...ht.map((h) => ({ ...h, side: "T" })),
    ...hm.map((h) => ({ ...h, side: "M" })),
  ].sort((p, q) => p.i1 - q.i1 || p.i2 - q.i2);

  const out = [];
  let pos = 0;
  let idx = 0;
  while (idx < all.length) {
    // Edits that overlap (or are two insertions at the same spot) form one group. Edits that only touch don't.
    const start = all[idx].i1;
    let end = all[idx].i2;
    const group = [all[idx++]];
    while (idx < all.length) {
      const next = all[idx];
      const sameSpotInsert = next.i1 === next.i2 && next.i1 === end && group.every((h) => h.i1 === h.i2 && h.i1 === end);
      if (!(next.i1 < end || sameSpotInsert)) break;
      end = Math.max(end, next.i2);
      group.push(next);
      idx++;
    }
    const onT = group.filter((h) => h.side === "T");
    const onM = group.filter((h) => h.side === "M");
    let piece;
    if (!onM.length) piece = rebuild(B, T, start, end, onT);
    else if (!onT.length) piece = rebuild(B, M, start, end, onM);
    else {
      // Both sides changed the same stretch: fine only if they made the same change
      const fromT = rebuild(B, T, start, end, onT);
      const fromM = rebuild(B, M, start, end, onM);
      if (fromT.join("") !== fromM.join("")) return null;
      piece = fromT;
    }
    pushAll(out, B.slice(pos, start));
    pushAll(out, piece);
    pos = end;
  }
  pushAll(out, B.slice(pos));
  return out.join("");
}
