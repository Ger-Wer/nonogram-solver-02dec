// Nonogram solver — written from scratch for make.fun nonogram-solver-01-run-20261202.
// One program answers 10 puzzles in a single run: reads /input/<id>/puzzle.txt,
// writes /output/<id>/solution.txt ('#' filled, '.' empty).
// Method: exact per-line solving by forward/backward DP over block placements,
// iterated to a fixed point, then full probing, then deterministic backtracking
// search. All budgets are counted in units of work (line solves), never by the
// clock, so two runs produce byte-identical output. Plain JavaScript, Node 22,
// only the standard library.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Global work budget: counted in line solves, shared across the whole set.
const WORK_BUDGET = 400000;
let work = 0;
let budgetOut = false;

function parsePuzzle(text) {
  const lines = text.split('\n');
  const [w, h] = lines[0].trim().split(/\s+/).map(Number);
  const clue = (s) => (s.trim() === '0' ? [] : s.trim().split(/\s+/).map(Number));
  const rows = [];
  const cols = [];
  for (let y = 0; y < h; y++) rows.push(clue(lines[1 + y]));
  for (let x = 0; x < w; x++) cols.push(clue(lines[1 + h + x]));
  return { w, h, rows, cols };
}

function cluesMatch(cells, blocks) {
  let bi = 0;
  let run = 0;
  for (let i = 0; i <= cells.length; i++) {
    const filled = i < cells.length && cells[i] === 1;
    if (filled) run++;
    else if (run > 0) {
      if (bi >= blocks.length || blocks[bi] !== run) return false;
      bi++;
      run = 0;
    }
  }
  return bi === blocks.length;
}

// Solve one line exactly: known is Int8Array (n): -1 unknown, 0 empty, 1 filled.
// Sets every cell forced by the clue, in place. Returns 1 if anything changed,
// 0 if nothing changed, -1 on contradiction.
function lineSolve(known, blocks) {
  work++;
  if (work > WORK_BUDGET) { budgetOut = true; return 0; }
  const n = known.length;
  const k = blocks.length;
  // Fully known line: just verify it against the clue.
  let hasUnknown = 0;
  for (let i = 0; i < n; i++) if (known[i] === -1) { hasUnknown = 1; break; }
  if (!hasUnknown) return cluesMatch(known, blocks) ? 0 : -1;
  if (k === 0) {
    let changed = 0;
    for (let i = 0; i < n; i++) {
      if (known[i] === 1) return -1;
      if (known[i] === -1) { known[i] = 0; changed = 1; }
    }
    return changed;
  }
  // Prefix counts of known-empty cells, for O(1) "no empty inside [a,b)" tests.
  const emptyPref = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) emptyPref[i + 1] = emptyPref[i] + (known[i] === 0 ? 1 : 0);
  const noEmpty = (a, b) => emptyPref[b] - emptyPref[a] === 0;

  // fwd[i][j]: first j blocks fit in cells [0..i), with cell i-1 empty (or i==0).
  const fwd = [];
  for (let i = 0; i <= n; i++) fwd.push(new Uint8Array(k + 1));
  fwd[0][0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      let ok = 0;
      if (known[i - 1] !== 1 && fwd[i - 1][j]) ok = 1;
      if (!ok && j > 0) {
        const L = blocks[j - 1];
        if (i >= L && noEmpty(i - L, i)) {
          if (i - L === 0) { if (j - 1 === 0) ok = 1; }
          else if (known[i - L - 1] !== 1 && fwd[i - L - 1][j - 1]) ok = 1;
        }
      }
      fwd[i][j] = ok;
    }
  }
  if (!fwd[n][k]) return -1;
  // bwd[i][j]: blocks j..k-1 fit in cells [i..n).
  const bwd = [];
  for (let i = 0; i <= n; i++) bwd.push(new Uint8Array(k + 1));
  bwd[n][k] = 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = k; j >= 0; j--) {
      let ok = 0;
      if (known[i] !== 1 && bwd[i + 1][j]) ok = 1;
      if (!ok && j < k) {
        const L = blocks[j];
        if (i + L <= n && noEmpty(i, i + L)) {
          if (i + L === n) { if (j + 1 === k) ok = 1; }
          else if (known[i + L] !== 1 && bwd[i + L + 1][j + 1]) ok = 1;
        }
      }
      bwd[i][j] = ok;
    }
  }
  // Which cells can be filled: any valid placement of any block covering them.
  // Difference array: one pass over valid placements, then a prefix sum.
  // A block starting at s needs a clean prefix before it: cell s-1 empty
  // (or s==0), i.e. the first j blocks fit in [0..s-1) — fwd[s][j] alone is
  // NOT enough, it also allows a block ending exactly at s (adjacent blocks).
  const canFill = new Uint8Array(n);
  const diff = new Int32Array(n + 1);
  for (let j = 0; j < k; j++) {
    const L = blocks[j];
    for (let s = 0; s + L <= n; s++) {
      const prefixOk = s === 0 ? j === 0 : (known[s - 1] !== 1 && fwd[s - 1][j]);
      if (!prefixOk) continue;
      if (!noEmpty(s, s + L)) continue;
      let afterOk;
      if (s + L === n) afterOk = (j + 1 === k);
      else afterOk = known[s + L] !== 1 && bwd[s + L + 1][j + 1];
      if (!afterOk) continue;
      diff[s]++;
      diff[s + L]--;
    }
  }
  let run = 0;
  for (let p = 0; p < n; p++) { run += diff[p]; if (run > 0) canFill[p] = 1; }
  let changed = 0;
  for (let p = 0; p < n; p++) {
    if (known[p] !== -1) continue;
    // Can cell p be empty? Some j with fwd[p][j] and bwd[p+1][j].
    let canEmpty = 0;
    for (let j = 0; j <= k; j++) {
      if (fwd[p][j] && bwd[p + 1][j]) { canEmpty = 1; break; }
    }
    if (!canFill[p] && !canEmpty) return -1;
    if (canFill[p] && !canEmpty) { known[p] = 1; changed = 1; }
    else if (!canFill[p] && canEmpty) { known[p] = 0; changed = 1; }
  }
  return changed;
}

// Propagate line solving over all rows and columns until fixpoint, using a
// worklist: only lines crossing a changed cell are re-solved. Returns 1 if
// solved, 0 if stalled with unknowns left, -1 on contradiction.
function propagate(grid, w, h, rows, cols, seedRow, seedCol) {
  const rowDirty = new Uint8Array(h);
  const colDirty = new Uint8Array(w);
  const queue = [];
  if (seedRow === undefined || seedRow < 0) {
    rowDirty.fill(1);
    colDirty.fill(1);
    for (let y = 0; y < h; y++) queue.push(y);
    for (let x = 0; x < w; x++) queue.push(h + x);
  } else {
    // Only the lines crossing the newly set cell need solving; the rest of
    // the grid was already propagated. This makes probe trials cheap.
    rowDirty[seedRow] = 1;
    colDirty[seedCol] = 1;
    queue.push(seedRow, h + seedCol);
  }
  let head = 0;
  const line = new Int8Array(Math.max(w, h));
  while (head < queue.length) {
    if (budgetOut) return 0;
    const item = queue[head++];
    if (item < h) {
      const y = item;
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      for (let x = 0; x < w; x++) line[x] = grid[y * w + x];
      const r = lineSolve(line.subarray(0, w), rows[y]);
      if (r === -1) return -1;
      if (r === 1) {
        for (let x = 0; x < w; x++) {
          if (line[x] !== grid[y * w + x]) {
            grid[y * w + x] = line[x];
            if (!colDirty[x]) { colDirty[x] = 1; queue.push(h + x); }
          }
        }
      }
    } else {
      const x = item - h;
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      for (let y = 0; y < h; y++) line[y] = grid[y * w + x];
      const r = lineSolve(line.subarray(0, h), cols[x]);
      if (r === -1) return -1;
      if (r === 1) {
        for (let y = 0; y < h; y++) {
          if (line[y] !== grid[y * w + x]) {
            grid[y * w + x] = line[y];
            if (!rowDirty[y]) { rowDirty[y] = 1; queue.push(y); }
          }
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === -1) return 0;
  return 1;
}

// One probing pass: for unknown cells (most constrained lines first), test
// both values on a copy with propagation only. Returns 1 if a cell was fixed
// (grid updated + propagated), 0 if nothing fixed, -1 on contradiction.
function probeOnce(grid, w, h, rows, cols) {
  // Order unknown cells by (unknowns in its row + unknowns in its col), ascending.
  const rowUnknown = new Int32Array(h);
  const colUnknown = new Int32Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (grid[y * w + x] === -1) { rowUnknown[y]++; colUnknown[x]++; }
  const cells = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (grid[y * w + x] === -1) cells.push([rowUnknown[y] + colUnknown[x], y * w + x]);
  cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // Probing every unknown cell is far too slow on 60-70 grids: probe only the
  // most constrained ones per pass, and charge the trial work honestly.
  const PROBE_LIMIT = 60;
  for (let ci = 0; ci < cells.length && ci < PROBE_LIMIT; ci++) {
    const [, idx] = cells[ci];
    if (grid[idx] !== -1) continue;
    if (budgetOut) return 0;
    for (const value of [1, 0]) {
      const trial = Int8Array.from(grid);
      trial[idx] = value;
      const r = propagate(trial, w, h, rows, cols, (idx / w) | 0, idx % w);
      if (budgetOut) return 0;
      if (r === -1) {
        // The tried value is impossible: the other one is forced.
        grid[idx] = 1 - value;
        const r2 = propagate(grid, w, h, rows, cols, (idx / w) | 0, idx % w);
        if (r2 === -1) return -1;
        if (r2 === 1) return 1;
        return 1;
      }
      void r;
    }
  }
  return 0;
}

// Recursive search. Returns 1 solved, 0 failed (contradiction or budget out).
// seedRow/seedCol: the cell set since the parent's propagation (only its lines
// need solving); -1 for a fresh grid.
function search(grid, w, h, rows, cols, depth, seedRow, seedCol) {
  if (budgetOut) return 0;
  const p = propagate(grid, w, h, rows, cols, seedRow, seedCol);
  if (p === -1) return 0;
  if (p === 1) return 1;
  if (budgetOut) return 0;
  // Probing rounds (bounded by work budget through probeOnce's own checks).
  for (let round = 0; round < 8; round++) {
    const pr = probeOnce(grid, w, h, rows, cols);
    if (pr === -1) return 0;
    if (pr === 0) break;
    if (budgetOut) return 0;
    let solved = 1;
    for (let i = 0; i < grid.length; i++) if (grid[i] === -1) { solved = 0; break; }
    if (solved) return 1;
  }
  if (budgetOut) return 0;
  // Branch: unknown cell in the row/col with the fewest unknowns.
  let bestIdx = -1;
  let bestScore = Infinity;
  const rowUnknown = new Int32Array(h);
  const colUnknown = new Int32Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (grid[y * w + x] === -1) { rowUnknown[y]++; colUnknown[x]++; }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (grid[y * w + x] !== -1) continue;
      const s = rowUnknown[y] + colUnknown[x];
      if (s < bestScore) { bestScore = s; bestIdx = y * w + x; }
    }
  }
  if (bestIdx === -1) return 1;
  if (depth > 400) return 0;
  for (const value of [1, 0]) {
    const trial = Int8Array.from(grid);
    trial[bestIdx] = value;
    if (search(trial, w, h, rows, cols, depth + 1, (bestIdx / w) | 0, bestIdx % w) === 1) {
      grid.set(trial);
      return 1;
    }
    if (budgetOut) return 0;
  }
  return 0;
}

function solvePuzzle(p) {
  const { w, h, rows, cols } = p;
  const grid = new Int8Array(w * h).fill(-1);
  budgetOut = false;
  const ok = search(grid, w, h, rows, cols, 0, -1, -1);
  if (ok === 1) {
    // Final self-check against every clue.
    for (let y = 0; y < h; y++)
      if (!cluesMatch(grid.subarray(y * w, y * w + w), rows[y])) return grid;
    for (let x = 0; x < w; x++) {
      const col = new Int8Array(h);
      for (let y = 0; y < h; y++) col[y] = grid[y * w + x];
      if (!cluesMatch(col, cols[x])) return grid;
    }
  }
  return grid;
}

function main() {
  const ids = readdirSync(INPUT_DIR).sort();
  // Solve smaller puzzles first (bank the easy wins, leave budget for the big ones).
  const jobs = [];
  for (const id of ids) {
    const p = parsePuzzle(readFileSync(join(INPUT_DIR, id, 'puzzle.txt'), 'utf8'));
    jobs.push({ id, p });
  }
  jobs.sort((a, b) => (a.p.w * a.p.h) - (b.p.w * b.p.h) || (a.id < b.id ? -1 : 1));
  const out = new Map();
  for (const { id, p } of jobs) {
    const grid = solvePuzzle(p);
    const lines = [];
    for (let y = 0; y < p.h; y++) {
      let s = '';
      for (let x = 0; x < p.w; x++) s += grid[y * p.w + x] === 1 ? '#' : '.';
      lines.push(s);
    }
    out.set(id, lines.join('\n') + '\n');
  }
  for (const id of ids) {
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), out.get(id));
  }
}

main();
