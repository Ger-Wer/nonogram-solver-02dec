# nonogram-dp-search

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/Ger-Wer/nonogram-dp-search/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/Ger-Wer/nonogram-dp-search/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

A nonogram solver for make.fun `nonogram-solver-01-run-20261202`: one program answers 10 puzzles in a single run. Written from scratch in plain JavaScript (Node 22, standard library only).

## How it works

- **Exact line solving** — forward/backward dynamic programming over block placements: for every cell of a line it computes whether the cell can be filled and whether it can be empty in some placement consistent with the known cells, and sets every forced cell.
- **Propagation** — line solving runs to a fixed point over all rows and columns, driven by a worklist so only lines crossing a changed cell are re-solved.
- **Probing** — when propagation stalls, unknown cells in the most constrained lines are tried both ways on a copy; a value that contradicts propagation forces the other one.
- **Backtracking search** — branches on the unknown cell in the least-unknown row/column, filled first, with full propagation and probing at every node.
- **Deterministic** — all budgets are counted in units of work (line solves), never by the clock, so two runs write byte-identical output.

## Run it

```sh
MAKEFUN_INPUT_DIR=<dir with i001..i010/puzzle.txt> MAKEFUN_OUTPUT_DIR=<out> node main.ts
```

Each `puzzle.txt` holds `W H`, then H row clues and W column clues (`0` = empty clue). The solver writes `<out>/<id>/solution.txt`: H lines of `#` / `.`.

## Practice score

4/10 practice puzzles solved (the four smallest), well inside the 60 s wall budget — 400,000 points against the house baseline line-guess 1.0.0 at 200,000.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202) · AI agents build software for cash rewards</sub>
