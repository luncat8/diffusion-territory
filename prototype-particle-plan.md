# prototype particle — fresh and tired workers

128×128 grid, three players (R, G, B). Influence is carried by **workers**: particles that leave home fresh, follow the competitor gradient chosen in the behaviour GUI, write their colour into a cell map, wear out over time and in reactions, walk home tired along a smooth home gradient, and rest until fresh again. The cell map (**ink**) is what territory, borders, spawn and readouts are computed from. Open `prototype/particle/index.html` directly (`file://`) or serve the root folder. No build, no modules, classic `<script>` tags in load order.

The engine is stochastic on purpose. The exact number of workers on the map and the exact amount of ink are not conserved quantities. That is what lets the same design run on a GPU with racy, non-atomic cell writes: lost writes are absorbed by spawn and by a measured gain on the particle side.

Game rules shared with prototype 4 (spawn laws, asymmetric losses, relief maps, border modes, behaviour GUI semantics, storyline) keep the same names and defaults; this plan restates them only where the particle engine changes their meaning.

## state

**Ink.** `Ink.v` is a planar `Float32Array` of `3 * n` (`n = 128 * 128`), channel `p` at offset `p * n`, unit `1.0 = 1R` (cell capacity). Values live in `0..inkCap` (`inkCap = 1.0`). `Ink.dom` is a `Uint8Array` with the owning player or `NO_COLOR` (3), computed by the border rule. `Ink.src` marks painted sources per player.

**Workers.** Fixed slot pool, structure of arrays, allocated once at setup: `poolPerPlayer` slots per player (default 4096), slot range `[p * pool, (p + 1) * pool)` so the player is implied by the slot index.

- `x`, `y` `Float32Array` — position in cell units.
- `hx`, `hy` `Float32Array` — home anchor (spawn cell), the fallback heading when the home gradient is flat.
- `energy` `Float32Array` — `1.0` fresh … `0` exhausted.
- `mass` `Float32Array` — carrying strength, `1.0` for a worker, `scoutMass` for a scout.
- `state` `Uint8Array` — `0 dead`, `1 fresh`, `2 tired`, `3 resting`, `4 scout`.
- `aim` `Uint8Array` — the competitor `q` this worker serves.

Dead slots are not compacted. A dead slot respawns in place (see spawn), so there is no free list, no stream compaction and no allocation, and the same scheme maps one-to-one onto a GPU texture of particles.

**Guide fields.** Coarse `32×32` grid (`guideScale = 4` fine cells per coarse cell side), `Float32Array` each:

- `A[p][q]` — attraction of q's border for p (6 fields), as in prototype 4.
- `H[p]` — home pull for p (3 fields).

Fields are sampled bilinearly at worker positions; the gradient is the bilinear derivative of the same 4 samples. The coarse grid and bilinear sampling make the gradient continuous below cell scale.

**Rng.** One seeded xorshift32 state, owned by `rng.js`; every random decision draws from it, so a seed reproduces a run exactly on CPU.

## guide fields

Guide fields are never written by workers or by worker deposits. A worker therefore cannot climb its own trail or orbit its own mark; the only feedback from workers to guides is through `Ink.dom` (territory moves when ink crosses the border rule), which is slow and intended — territory follows workers.

**Emission.** Each guide update aggregates fine cells into coarse cells:

- `A[p][q]` gains `target[p][q] / 100 * attractionEmit` for every fine p–q border adjacency on the p side inside the coarse cell (per adjacency, so two adjacencies in one coarse cell gain twice).
- `H[p]` gains `homeEmit` for every p source fine cell inside the coarse cell, plus `homeEmit` once per **core** coarse cell of p (all 16 fine cells owned by p).

**Diffusion and fade.** `guideIters` (default 4) Jacobi sweeps per update (double-buffered, no in-place Gauss-Seidel) with coefficient `attractionDiffusion` (≤ 0.25); then `*= (1 - fade)` with `attractionFade` (default 2 %) for `A` and `homeFade` (default 0.5 %) for `H`. `A` diffuses only between coarse cells where each side has at least one fine cell owned by `p` or empty (no flux into pure `q` territory); `H` diffuses everywhere (no mask) so a deep raider still feels a slope home. The low home fade gives `H` a reach across the whole map. The higher attraction fade keeps the pull local to the target border so a player's whole workforce does not collapse onto one front.

Guides update every `guideEvery` ticks (default 2). Cost: 9 fields × 1024 cells × 4 sweeps — negligible next to the worker pass.

## worker lifecycle

**Fresh.** Move with velocity `v = speedFresh * dir + noise * jitter`, where `dir` is:

1. `+∇A[p][aim]` normalised, if `isMove[p][aim]` and `|∇A| > gradEps`;
2. otherwise `-∇H[p]` normalised (walk outward from home, explore);
3. otherwise random heading.

Energy drains by `tireRate` per tick plus reaction losses. When `energy < tiredLevel` the worker turns **tired**. While fresh, it writes ink (see deposit).

**Tired.** Move with `v = speedTired * dir + noise * jitter`, `dir = +∇H[p]` normalised, or toward `(hx, hy)` when `|∇H| < gradEps`. Tired workers do not write ink and do not attack; in a foreign cell they still suffer reactions as defenders. Energy keeps draining at `tireRate * tiredDrain` (default 0.25×); at `0` the worker dies where it stands. Dying on the way back is the cost of a deep raid, and it also bounds the time any worker can wander.

**Resting.** A tired worker becomes **resting** when its cell is in a p core coarse cell or on a p source. Resting workers do not move, write or react; energy rises by `restRate` per tick. At `energy ≥ 1` the worker becomes fresh again and re-rolls `aim` from the target sliders.

**Aim.** On spawn and on every return to fresh, `aim = q1` with probability `target[p][q1] / 100`, else `q2`. The 100 % sliders therefore split the workforce literally: G at 90 % vs R sends nine of ten fresh G workers toward the R border. The attraction fade still matters because a worker aimed at R that is deep in the interior feels almost no pull and explores outward instead.

**Speed and tunnelling.** Speeds are capped at `0.5` cell per tick so a move crosses at most one cell edge, and border rules are evaluated on that single crossing.

Defaults: `speedFresh 0.35`, `speedTired 0.25`, `noise 0.15`, `tireRate 0.002` (≈ 8 s of walking at 60 ticks/s), `tiredLevel 0.3`, `restRate 0.01`, `gradEps 1e-4`.

## border crossing and splitting

A move that would enter a fine cell owned by `q ≠ p`:

- **fresh, `isAttack[p][q]` on, `borderOpen[p][q]` on** — crosses.
- **fresh, otherwise (defence, or attack with a closed border)** — the worker does not cross; the move is cancelled (stays at previous position) with a small random jitter to avoid sticking, so defenders line the border and their deposits reinforce it. With probability `splitChance` (default 5 % per contact) it **splits**: `splitCount` scouts (default 2) of `scoutMass` each are emitted into the foreign cell from free p slots, and the parent loses `splitCount * scoutMass` mass. A parent whose mass falls below `minMass` turns tired.
- **tired** — blocked and reflected, like fresh defence, without splitting.
- **scout** — crosses any border.

Leaving foreign territory toward own or empty cells is always allowed.

**Scouts.** A scout random-walks with a weak `+∇A[p][aim]` bias, writes ink only while `ink[p][cell] < reactionThreshold`, never reacts, never counts toward dominance on its own, and loses `scoutFade` energy per tick (default 2 %) until it dies. Scouts are the particle form of the sub-threshold trickle: they paint a faint gradient of p across a closed border that fades to zero unless renewed. At most `scoutShare` (default 10 %) of a player's slots may be scouts at once; a split with no free scout budget does nothing.

## deposit

A fresh worker writes `depositAmount * mass * energy` into `ink[p][cell]` with probability `writeProb` per tick (defaults `0.04`, `0.25`). Ink is clamped to `inkCap` and faded every tick by `inkFade` (default 1 %), except on sources which are held at `inkCap`. Equilibrium: an owned cell visited by ~0.75 fresh workers on average settles near `0.75 * 0.25 * 0.04 / 0.01 ≈ 0.75R`; unvisited territory decays, so a player keeps only what its workers maintain.

Writes go through `Deposit`, which has two modes:

- `raceMode 0 exact` (default): direct `+=`. The CPU reference.
- `raceMode 1 racy`: emulates GPU plain stores. Each worker writes `ink + amount` into `pending[p][slot]` where `slot = cell * raceSlots + (worker & (raceSlots - 1))` (`worker` is the slot index), last writer wins; pending values are applied at the end of the tick. `pending` is per-player (`3 * n * raceSlots` floats) so different players never collide. Colliding writes inside one slot are lost.

**Compensation.** Each stats tick, `Deposit` compares `intended` (sum of `amount * gain` the workers tried to write, accumulated in a Float64 on the particle side) with `landed` (sum of `pending - ink_before` over dirty slots, read from the applied pending values) and updates `gain = (1 - 0.2) * gain + 0.2 * (intended / landed)`, clamped to `1..2` (EMA α = 0.2). The next ticks multiply every deposit by `gain`. In exact mode `gain` stays `1`. Lost writes are concentrated where workers crowd, so a global gain slightly over-deposits sparse regions; that bias is accepted, and the readout shows it. `raceSlots` (1, 2, 4; default 4) shows how slot hashing lowers the collision rate before compensation.

## spawn

Each player has a population target `alive* = min(poolPerPlayer * (1 - scoutShare), workersPerCell * owned)` with `workersPerCell` default 0.75. Every tick each dead worker slot of p, while `alive < alive*`, tries to respawn with probability `spawnRate` (default 5 %):

1. Sample up to 4 cells uniformly in a `spawnRadius` (default 8, half-side, so a 17×17 box) box around its last home anchor, or around a random p source if it has never lived. If all 4 fail and a p source exists, try one sample around a random p source before staying dead.
2. Accept the first cell owned by p (`spawnTerritoryOnly` on, default) or with `ink[p] > spawnThreshold` (off), with acceptance probability given by the spawn law `L(ink)`:
	- `0 constant` (default): `1` above `spawnThreshold`.
	- `1 linear`: `ink / inkCap`.
	- `2 easy in easy out`: `4 (ink - t)(c - ink) / (c - t)^2`, zero at threshold and at capacity.
3. On success: place the worker at the cell centre plus jitter, set `hx, hy`, `energy 1`, `mass 1`, state fresh, roll `aim`, and subtract `min(spawnCost, ink[p][cell])` (default `spawnCost` 0.1R) from the cell's ink — workers are drawn out of the cell map, never below zero.

The population target is the only count that matters; spawn self-corrects for deaths and for ink lost to racy writes. A GPU version reads `alive` from a reduction at stats cadence and lets dead slots respawn on their own with the same probability, with no atomic counters.

`spawnThreshold` default `0.05R`.

## reactions

Workers fight the cell map, not each other: a fresh or tired worker of p in a cell where `ink[q] ≥ reactionThreshold` reacts against that ink. Work is `O(workers)` with no neighbour search, and q's own workers in the same cell react against `ink[p]` on their own update, which makes the exchange symmetric.

Local amounts: `a = ink[p][cell] + mass * energy * workerWeight` (default `workerWeight 0.5`), `b = ink[q][cell]`. Base demand `base = min(a, b) * reactRate / 100 * reliefReact[cell]`. Factors are the prototype 4 law:

- amount ratio: `bonus = min(0.9, kAmt * (max/min - 1))`, larger side `× (1 - bonus)`, smaller side `× (1 + bonus)`;
- role: attacker `× (1 + kDef)`, defender `× (1 - kDef)`; p is attacker when fresh and `isAttack[p][q]`, else defender (tired always defends); q's ink is attacker when `isAttack[q][p]`, else defender; both attackers or both defenders cancel;
- relief: defender loss `× (2 - reliefDef[cell])`, attacker loss `× reliefDef[cell]`.

p's loss is taken from the worker's energy (`× lossToEnergy`, default 1); q's loss is taken from `ink[q][cell]`. Ink never reacts with ink: all conflict is carried by workers, so a border nobody walks is a cold border.

Test case: `a = 1.0` attacker, `b = 0.5` defender, `reactRate 100`, `kAmt 20 %`, `kDef 20 %`, relief `1.0` → worker loses `0.48` energy units, ink loses `0.48`; with the larger side defending, `0.64` vs `1.44`.

Scouts and resting workers never react. Ink below `reactionThreshold` never reacts.

## relief maps

`reliefDef` and `reliefReact` are the prototype 4 maps: seeded value noise plus storyline splats, `0.5..1.5`, `1.0` neutral, regenerated on reset from `reliefSeed`. Towns, conservative rural areas, monasteries, capital districts and castles raise defence; modern suburbs, trade centres, ports, universities and roads lower it; trade, ports, roads and universities react fast; monasteries and castles react slow. In the particle engine relief also scales rest: `restRate × reliefDef[cell]`, so workers recover faster in culturally solid places — a capital or monastery is where tired influence regains its strength.

## border determination

`Ink.dom` uses the prototype 4 rules on ink: `0 majority` (default — strictly largest channel at or above `borderThreshold`, ties `NO_COLOR`), `1 plurality` (strictly largest, any amount), `2 absolute` (over 50 % of the cell total and at or above `borderThreshold`). `borderThreshold` default `0.05R`. Mode changes apply on the next analyse without reset.

## behaviour GUI

One row per ordered pair `(p, q)`, six rows grouped by p, same controls as prototype 4: target slider (the other competitor mirrors to `100 - value` live), `move`, `attack`, `open`, the border amount readout `0.80 G vs 0.91 R`, and border length `12 cells · 120.0 km` (`1 cell = 10 km`). The particle engine adds one readout per row: workers currently aimed at q, `340 w`.

Per player line: `fresh 1200 · tired 400 · rest 300 · scouts 40`. Deposit line: `race exact` or `race 4 slots · loss 12.3 % · gain 1.14`.

Border statistics, counts and gain are computed at stats cadence (4 Hz) in one linear pass over edges and one over slots. On a GPU engine border length comes from a reduction over an edge-flag texture at the same cadence.

## view

- Ink drawn as additive player colours, intensity by amount.
- Workers drawn as single pixels on top: fresh bright, tired dim, scouts faint; resting hidden. `Show workers` toggle.
- `View guide` cycles off → `A[paint][q1]` → `A[paint][q2]` → `H[paint]` → off, where `paint` is `Settings.paint` and `q1, q2` are its two competitors in order, drawn as a heat ramp.
- `View relief` and `Relief map` buttons as in prototype 4.
- Tooltip: `R 0.62 G 0.04 B 0.00 · def 1.23 react 0.87 · 3 w`.

## tick order

`analyse` (dom, cores) → `guide.update` (every `guideEvery`) → sources hold ink → `spawn` → `move` (border crossing, split) → `react` → `deposit` → `lifecycle` (tire, home check, rest, die) → `ink.fade` → `deposit.apply` (racy mode) → stats at cadence. At most 2 ticks per frame.

Budget: 12 288 slots × (bilinear gradient sample + one cell read/write) per tick, plus 9 coarse fields — well inside a 16 ms frame on CPU.

## settings

Global: `poolPerPlayer` (4096, reset-only), `workersPerCell` (0.75), `spawnMode` (0), `spawnRate` (5 %), `spawnThreshold` (0.05R), `spawnCost` (0.1R), `spawnRadius` (8), `spawnTerritoryOnly` (1), `speedFresh` (0.35), `speedTired` (0.25), `noise` (0.15), `tireRate` (0.002), `tiredLevel` (0.3), `tiredDrain` (0.25), `restRate` (0.01), `depositAmount` (0.04), `writeProb` (0.25), `inkFade` (1 %), `workerWeight` (0.5), `lossToEnergy` (1), `reactRate` (20 %), `reactionThreshold` (0.05R), `lossAmountCoeff` (20), `lossDefenderCoeff` (20), `attractionEmit` (1.0), `attractionDiffusion` (25 %), `attractionFade` (2 %), `homeEmit` (1.0), `homeFade` (0.5 %), `guideEvery` (2), `guideIters` (4), `splitChance` (5 %), `splitCount` (2), `scoutMass` (0.2), `scoutFade` (2 %), `scoutShare` (10 %), `minMass` (0.5), `borderMode` (0), `borderThreshold` (0.05R), `raceMode` (0), `raceSlots` (4), `reliefSeed` (1, reset-only), `seed` (1, reset-only). `poolPerPlayer`, `reliefSeed`, `seed` require reset to take effect.

Per ordered pair: `target[p][q]`, `isMove[p][q]`, `isAttack[p][q]`, `borderOpen[p][q]`.

## files

`prototype/particle/` is self-contained; it does not load files from the root or from other prototypes. `relief.js` and the loss-factor function follow the prototype 4 owners. Global names: `Settings`, `Rng`, `Ink`, `Relief`, `Guide`, `Workers`, `Deposit`, `React`, `Tick`, `View`, `Controls`, `Loop`; no `index.html` id may equal one of them.

- `index.html` — canvas, tooltip, panel, six behaviour rows, view buttons, pause/step/reset, stats; defines load order.
- `main.js` — composer: `$`, boot, wiring.
- `settings.js` — defaults and slider ranges.
- `rng.js` — seeded xorshift32, uniform and jitter draws.
- `ink.js` — ink channels, sources, analyse (dom, cores), fade, border statistics.
- `relief.js` — relief generation and sampling.
- `guide.js` — coarse attraction and home fields: emission, diffusion, fade, bilinear gradient sample.
- `workers.js` — slot pool, spawn, aim roll, lifecycle, counts.
- `move.js` — worker motion, border crossing, reflection, splitting, scouts.
- `react.js` — loss factors and worker-vs-ink reactions.
- `deposit.js` — exact and racy writes, pending slots, gain compensation.
- `tick.js` — step order.
- `view.js` — ink, worker pixels, guide and relief overlays, tooltip.
- `controls.js` — sliders, behaviour rows, view buttons, painting.
- `loop.js` — fixed-step pacing, stats cadence.
- `style.css`.
- `experiments/` — `load.js`, `checks.js`, `dom-smoke.js`, `snapshot.js`; node only.

## validation

`node experiments/checks.js` (seeded, machine-format output):

- spawn laws: constant accepts above threshold, linear scales with ink, easy-in-easy-out is zero at threshold and capacity; territory-only blocks spawn outside owned cells; population converges to `alive*` within 5 %.
- aim split: with target 90/10, fresh aims are 90 % ± 3 % over 10 000 rolls.
- loss test case `1.0 attacker vs 0.5 defender → 0.48 / 0.48`; stacking `0.64 / 1.44`; relief `1.5` halves defender loss.
- defence: no fresh worker ever ends a tick in a q-owned cell with `isAttack` off; closed border with attack on: only scouts cross.
- scouts: never react, never raise `ink[p]` above `reactionThreshold`, all dead within `1 / scoutFade` ticks after splits stop.
- homing: tired workers released at random positions reach a core or die; zero workers remain tired after `1 / (tireRate * tiredDrain)` ticks; no tired worker stays within one cell for more than 200 ticks.
- guide independence: guides are bit-identical with workers frozen in place vs workers removed, for the same `Ink.dom`.
- race: racy mode with 1 slot loses > 5 % of writes at default density; with compensation `landed / intended` returns to `1 ± 0.03` within 20 stats ticks; 4 slots lose less than 1 slot.
- determinism: same seed → identical ink checksum after 600 ticks.

`node experiments/dom-smoke.js`: boot, sliders and six behaviour rows with live 100 % mirroring, worker/guide/relief toggles, paint and erase, tooltip, pause/step/reset, rAF loop.

`node experiments/snapshot.js`: PNGs of fresh/tired flow, a closed border with scouts, guide `A` and `H` overlays.

Manual pass: paint three sources and watch workers fan out and paint territory; set G→R 90 % and see most G workers stream to the R front while a thin G presence holds the B side; switch G→R to defence and confirm workers line the border with a faint scout gradient behind it; open the border and attack and watch tired G workers stream home and rest in the core; toggle racy mode and check the gain readout settles and territory looks unchanged; view relief and confirm workers recover fastest in high-defence places.
