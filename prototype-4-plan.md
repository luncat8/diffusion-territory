# prototype 4 — cultural influence: spawn, losses, relief, attention (gas base)

128×128 grid, three players (R, G, B) as pigment concentrations in planar Q12.12 `Int32Array` (`FP = 12`, 1 display unit = 4096, `Field.ch[0..2]`). Base motion is the main gas engine: staggered-grid compressible gas dynamics with per-pair transport, bulk pressure and VOF species routing, per-cell cap as inflow ceiling. Open `prototype/4/index.html` directly (`file://`) or serve the root folder. No build, no modules, classic `<script>` tags in load order.

Prototype 4 adds four systems on top of that base: per-cell spawn with three growth laws, asymmetric losses by amount ratio and attacker/defender role, two static relief fields, and per-competitor attention that pulls a player's pigment toward a chosen border. Border ownership is configurable. The storyline mapping (towns, monasteries, capitals, castles vs suburbs, trade, ports, universities, roads) is realised through the relief fields.

## base engine (reused)

- `Field.ch[0..2]` planar `[R,G,B]` per cell, `Field.dom` dominant player or `NO_COLOR`, `Field.src` painted sources, `Field.cap`/`Field.budget` per player.
- `Tick.run` order: `analyze` → `caps` → `inject` (sources) → `spawn` → `attraction.emit` → `gas.step` (with attention drift) → `react` (asymmetric) → `trickle.fade` → `analyze`. The final `analyze` keeps `owned`/`total` fresh for stats/view; it is one linear pass and is the documented cost.
- Motion is mass-exact: one flux per edge applied to both ends, `Gas.outScale` normalisation so the donor never goes negative, never clamps to zero.
- Caps limit inflow and injection only; outflow is unconstrained, so a shrinking territory drains instead of freezing. `capEff[p] = cap[p] || CAP_MAX * FP_ONE` is the effective ceiling when `capBase = 0` (no limit); all spawn laws use `capEff`.
- Gas transport respects per-pair `borderOpen`: an open border mixes at the full gas rate, a closed border blocks exactly except for the sub-threshold trickle. `isAttack` does not gate crossing; it only selects the loss role (attacker/defender). Global `blockForeign`/`foreignRate` remain as admin overrides: `blockForeign = 1` forces all borders closed, `foreignRate` sets the uniform foreign flux when blocking is off.

## spawn

Every cell with a pigment above `spawnThreshold` grows that pigment, up to its per-cell cap and the player's total budget (`cap * owned`). Growth is per tick, applied before motion so the new mass diffuses in the same tick.

Three laws, selected by `spawnMode`:

- `0 constant` (default): `add = spawnRate * FP_ONE` per tick while `amount > threshold` and `amount < cap`.
- `1 linear`: `add = spawnRate * FP_ONE * (amount / cap)` — growth proportional to existing amount, capped at `cap - amount`.
- `2 easy in easy out`: `add = spawnRate * FP_ONE * 4 * (amount - threshold) * (cap - amount) / (cap - threshold)^2` clamped to `[0, cap - amount]` — zero at threshold and at cap, maximum in the middle. A cell just above threshold grows slowly, a cell near saturation grows slowly, a mid-strength cell grows fastest.

`spawnTerritoryOnly` (default on): only the dominant player's pigment grows in a cell. Minority pigment below dominance does not self-sustain in foreign territory; it only decays by reaction and depletion. With the checkbox off, any pigment above threshold grows regardless of dominance.

Settings: `spawnMode` (0..2), `spawnRate` (0..64 display units/tick, default 2), `spawnThreshold` (0..255 display units, default 12 ≈ 5 % of 255), `spawnTerritoryOnly` (0/1, default 1). `spawnRate = 0` disables spawn entirely and is a true no-op. If `capEff <= threshold` spawn demand is zero (guards the `(cap - threshold)^2` denominator); linear/easy laws use `capEff`, never raw `cap`.

Spawn uses running rational division for the budget: pass 1 sums demand per player from pre-spawn amounts (read-only, no buffer); pass 2 recomputes each cell's demand from its still-unmodified amount and applies `add = demand * (room / want) | 0` with the last eligible cell taking exact `room`, where `room = budget - total` and `want` is the pass-1 sum. No player exceeds its budget and no quantum is wasted. Source injection keeps its sequential `room` decrement; spawn is fair by construction because every owned cell is eligible.

## losses

Reaction consumes overlapping pigments in a cell. Base demand for a pair `(a, b)` with amounts `A, B` is `base = min(A, B) * reactRate / 100`, where `reactRate` is the existing mix-reaction slider (0..100 %). With three pigments present, each pair is processed independently and losses summed per player, then clamped to available amount with a single scale factor per cell so no channel goes negative. Fractional demand is accumulated per cell per player in `Float64Array` (`React.carry`, 3·n, cleared on reset): the fractional loss is added each tick, the integer part applied, the remainder kept. This removes the sub-quantum stall (`| 0` truncation alone would freeze weak overlap) and matches the `| 0` hot-loop rule (no `Math.floor` in the kernel). The scale factor is `scale = min(1, min_p(available_p / loss_p))` over players with `loss_p > 0`; scaled integer losses are applied, never below zero.

Two asymmetry factors multiply the base:

**Amount ratio.** Let `ratio = max(A,B) / min(A,B)` (≥ 1) and `kAmt = lossAmountCoeff / 100` (0..100 %, default 20 %). The bonus is `bonusAmt = min(0.9, kAmt * (ratio - 1))`. The larger pigment loses `base * (1 - bonusAmt)`, the smaller loses `base * (1 + bonusAmt)`. At `ratio = 2` and the default coefficient the bonus is 20 %: the larger loses 20 % less, the smaller loses 20 % more. At `ratio = 1` the factor is 1 for both, recovering the symmetric `dR : dR` case.

**Attacker / defender.** Each ordered pair has an `isAttack` flag (see attention GUI). If neither attacks, both are defenders and the factor is 1. If exactly one attacks, the attacker loses `base * (1 + kDef)` and the defender loses `base * (1 - kDef)`, where `kDef = lossDefenderCoeff / 100` (0..100 %, default 20 %). If both attack, both are attackers and the factor cancels to 1. The combined loss is the product of the two factors, clamped to the available amount.

Test case (must hold in checks): `A = 1.0` attacker, `B = 0.5` defender, `reactRate = 100`, `kAmt = 20 %`, `kDef = 20 %`. Base `= 0.5`. `ratio = 2`, `bonusAmt = 0.2`. Attacker factor `(1 - 0.2) * (1 + 0.2) = 0.96`, defender factor `(1 + 0.2) * (1 - 0.2) = 0.96`. Both lose `0.48`. The amount bonus for the larger attacker and the defender bonus for the smaller defender cancel exactly. If the larger pigment is the defender, the factors stack: `0.64` vs `1.44`.

Settings: `lossAmountCoeff` (0..100, default 20), `lossDefenderCoeff` (0..100, default 20). Both are global; per-pair attack flags select who is the attacker.

## relief maps

Two static `Float32Array` fields, generated once per reset from a seeded value-noise generator (seed from `reliefSeed`, default 1) and never changed during a run:

- `reliefDef` — defence advantage, range `0.5..1.5`, `1.0` neutral. `> 1` good defence, `< 1` bad defence.
- `reliefReact` — reaction speed, range `0.5..1.5`, `1.0` neutral. `> 1` faster, `< 1` slower.

Generation: 4-octave value noise (lattice sizes 8, 16, 32, 64 with weights 1, 0.5, 0.25, 0.125, normalised, bilinear upsample) gives a smooth base in `0.8..1.2` via `0.8 + 0.4 * noise`. RNG is a dedicated xorshift32 seeded from `reliefSeed`, independent from `Field.rnd`. Feature splats (fixed constants, not sliders) add bias to `reliefDef`: towns 8 (r 4–6, +0.25), conservative rural 12 (r 6–8, +0.20), monasteries 4 (r 3–5, +0.30), capitals 3 (r 5–7, +0.30), castles 6 (r 2–4, +0.30); suburbs 10 (r 5–8, −0.25), trade 6 (r 4–6, −0.20), ports 4 (r 3–5, −0.20), universities 4 (r 3–5, −0.20), roads 8 (r 2–4, −0.20). Result clamped to `0.5..1.5`. `reliefReact` uses the same noise with independent seed offset; trade/ports/roads/universities add `+0.2` at their splat positions, monasteries/castles subtract `0.2` (connected places react fast, enclosed places react slow), clamped to `0.5..1.5`.

Effect in `react`:

- `base *= reliefReact[cell]` — both pigments react faster or slower together.
- Defender loss `*= (2 - reliefDef[cell])` — `1.5` halves defender loss (50 % better), `0.5` raises it by 50 %.
- Attacker loss `*= reliefDef[cell]` — good defence terrain also costs the attacker more.

With no attacker (both defenders) only the defender factor applies to both, so relief still favours the dominant player on high ground.

View: two mutually exclusive toggle buttons `Relief def` and `Relief react`; clicking the active one turns the overlay off, clicking the other switches maps. The overlay replaces pigment pixels (no blend, for readability) with a diverging ramp (dark blue `0.5` → black `1.0` → warm white `1.5`), drawn below source marks and cursor. Toggling off restores pigment view. The maps are also readable in the tooltip as `def 1.23 react 0.87`.

## attention and movement

Each player distributes 100 % of attention across its two competitors. State is `target[p][q]` in percent, `q ≠ p`, with `target[p][q1] + target[p][q2] = 100` always. The GUI has two sliders per player; moving one sets the other to `100 - value` live. Defaults: 50/50 for all players.

For each ordered pair `(p, q)` — "p attends q" — there is an attraction field `A[p][q]`, a `Float32Array` of size `n`, initially zero. It is the pull of q's border on p's pigment.

**Emission.** Every tick, for each 4-neighbour adjacency between a `q`-dominated cell and a `p`-dominated cell, the p-side cell gains `emitRate = target[p][q] / 100 * attractionEmit` in `A[p][q]` (per adjacency, so a p cell touching two q cells gains twice). `attractionEmit` default 1.0, slider 0..4. Emission is the only source; there is no global field. `A[p][q]` is indexed `idx = p * 3 + q` (diagonal unused), six `Float32Array(n)` fields.

**Diffusion and fade.** `A[p][q]` diffuses only between cells where both ends are `p` or `NO_COLOR` (no flux into `q` territory), with the same conservative edge flux as pigment, coefficient `attractionDiffusion` (0..100 %, default 25 %, same `k ≤ 0.25` stability limit; `Float32` needs no ±1 anti-stall quantum), and decays each tick by `A *= (1 - attractionFade)` with `attractionFade` default 2 % (slider 0..20 %). Steady state is a gradient decaying away from the q border: pigment near the border feels a strong pull, pigment deep in p's interior feels almost none, and pigment near the other competitor's border is held by that border's own emission. The fade is what prevents all of p's mass collapsing onto one border.

**Drift.** If `isMove[p][q]` is on, p's pigment flux on each edge where both ends are `p` or `NO_COLOR` gains a drift term toward the neighbour with higher `A[p][q]`: `A_grad = (A_b - A_a) / (1 + A_a + A_b)` (range −1..1, bounded even when `A` is large), `drift = attractionDrift * A_grad * amount` with `attractionDrift` 0..100 % (default 30 %, `driftCoeff = attractionDrift / 100`). Drift from both competitors sums for channel `p`. The drift is added to the diffusion flux for channel `p` only; outgoing flux per cell is normalised by `outScale = min(1, amount / outSum)` (same pattern as `Gas.outScale`) so the donor never goes negative. If `isMove` is off, `A[p][q]` still diffuses and fades but exerts no force.

**Defence and border crossing.** `borderOpen[p][q]` alone decides crossing: if on, p's pigment crosses the p–q border at the full gas rate (mixes freely); if off, p's pigment never crosses into a q-dominated cell, even if `isMove` is on — it piles up at the border and only the trickle below leaks. `isAttack[p][q]` does not gate crossing; it only selects the loss role (attacker loses more, defender loses less). An open border without attack mixes symmetrically (both defenders); an open border with attack mixes asymmetrically.

**Trickle.** A pigment amount below `reactionThreshold` (independent slider, default 12 display units, same default as `spawnThreshold` but not linked) in a foreign-dominated cell never triggers reaction and never counts as dominance. On a closed border edge, only donor amounts below `reactionThreshold` diffuse, at `trickleRate` (default 10 % of the diffusion flux: `flux * trickleRate / 100`); bulk amounts are blocked exactly (branch, not low permeability). Sub-threshold pigment in a foreign cell decays by `trickleFade` (default 1 %/tick: `amount *= (1 - trickleFade / 100)`) in the `trickle.fade` step after `react`. This is the only way a closed border leaks, and it cannot sustain itself: without a source on the far side it fades out.

Settings (global): `attractionEmit`, `attractionDiffusion`, `attractionFade`, `attractionDrift`, `reactionThreshold`, `trickleRate`, `trickleFade`. Per ordered pair: `target[p][q]`, `isMove[p][q]`, `isAttack[p][q]`, `borderOpen[p][q]`.

## behaviour GUI

One row per ordered pair `(p, q)`, six rows total, grouped by `p`. Each row is a single line:

- slider: target % for `q` (the complementary slider for the other competitor mirrors it).
- checkbox `move`: `isMove[p][q]` — follow q's attraction gradient.
- checkbox `attack`: `isAttack[p][q]` — attacker role in losses; off means defence (no border crossing).
- checkbox `open`: `borderOpen[p][q]` — border open, pigment passes freely (mixes) regardless of attack.
- readout: `0.80 G vs 0.91 R` — average p amount in p-side border cells vs average q amount in q-side border cells, in display units with two decimals, coloured by the respective player colour.
- readout: `12 cells · 120.0 km` — border length: number of 4-neighbour adjacencies between p-dominated and q-dominated cells, and length in km at `1 cell = 10 km`.

Border statistics are computed once per stats tick (4 Hz, every 250 ms in `Loop`), not per frame: one pass over all horizontal and vertical edges, counting adjacencies and summing amounts. Averages are over unique border cells (a p cell touching two q cells counts once): p-side average = sum of p amounts in p-dominated cells touching q / count of such cells, likewise q-side. On a GPU engine this pass would be omitted or approximated; on CPU it is one linear scan and is the documented cost. Behaviour rows use created elements without `id` (no `getElementById` collision, per the DOM-panel finding).

## border determination

`Field.dom` decides ownership, and therefore walls, spawn eligibility, emission sites and border length. Three rules, selected by `borderMode`:

- `0 majority` (default, prototype/A behaviour): a cell is owned by the strictly largest pigment if that pigment is at or above `borderThreshold` (default 1.0 display unit). Ties and below-threshold cells are `NO_COLOR` (contested/empty).
- `1 plurality`: the strictly largest pigment owns the cell regardless of threshold (any `> 0` wins). Ties are `NO_COLOR`. Useful to see faint gradients as territory.
- `2 absolute`: a pigment owns the cell only if it exceeds 50 % of the total pigment in the cell and is at or above `borderThreshold`. Otherwise `NO_COLOR`.

`borderThreshold` slider 0..255 display units, default 1. Dominance uses positive parts (`rP = r > 0 ? r : 0`, etc.) so small negative debt never owns a cell; `absolute` uses `totalPos = rP + gP + bP` and requires the largest positive to exceed `totalPos / 2` and reach `borderThreshold * FP_ONE`. Changing the mode or threshold takes effect on the next `analyze` without resetting the field.

## storyline mapping

Cultural influence shares the war-game intuition that towns and fortifications defend well, but the reasons differ: towns, conservative rural areas, monasteries, capital districts and castles defend culturally because they concentrate identity, ritual and memory; modern suburbs, trade centres, ports, universities and roads defend poorly because they are mobile, mixed and externally oriented. The relief maps encode exactly this: the first group raises `reliefDef`, the second lowers it. Reaction speed encodes connectivity: trade, ports, roads and universities react fast (high `reliefReact`), monasteries and castles react slow. Spawn is uniform by default; a future stability map (owner's territory slowly grows stability, falling near borders or under competitor gradient, with spawn weighted by stability) is a separate prototype and is not part of this plan.

## files

`prototype/4/` is a fork of `prototype/A/` with the same load order and ownership discipline (one composer `main.js`, feature files own their state, no cross-file reads at definition time, `module.exports` guard for node checks):

- `index.html` — canvas, tooltip, panel with player buttons, global sliders, six behaviour rows, relief view buttons, pause/step/reset, stats.
- `main.js` — boot, shared `$`, wiring, reset (seeds three sources, generates relief, zeroes attraction).
- `settings.js` — all defaults above, including per-pair tables as 3×3 nested arrays (`target` 0..100, `isMove`/`isAttack`/`borderOpen` 0/1, diagonal unused) initialised to 50/50, move on, attack off, border closed.
- `field.js` — grid, `analyze` with `borderMode`, caps, `settle`, `sample` (tooltip now includes relief and border stats).
- `source.js` — painted sources (unchanged) plus `spawn` (three laws, territory-only gate, budget apportionment).
- `gas.js` — staggered gas dynamics with attention drift and border/trickle rules (fork of main `gas.js`, planar `Field.ch`).
- `attraction.js` — six attraction fields, emission, diffusion, fade, drift helper.
- `relief.js` — seeded value noise, feature splats, `reliefDef`/`reliefReact` generation, ramp function (drawing stays in `view.js`).
- `react.js` — asymmetric losses (amount ratio × attacker/defender × relief), fractional carry, trickle exemption.
- `tick.js` — step order above.
- `view.js` — canvas, tooltip, relief overlay, source marks, cursor.
- `controls.js` — global sliders, behaviour rows, relief buttons, paint pickers.
- `loop.js` — 60 Hz fixed-step accumulator, stats cadence.
- `experiments/` — `load.js`, `checks.js`, `dom-smoke.js`, `snapshot.js` (node-only, never loaded by the page).

## validation

- `node experiments/checks.js`: mass exactness of motion with attention on/off; spawn laws (constant adds fixed, linear scales with amount, easy-in-easy-out is zero at threshold and cap); territory-only gate blocks minority growth; loss test case `1.0 attacker vs 0.5 defender → 0.48 / 0.48` (±1 quantum); defender stacking `larger defender → 0.64 / 1.44` (±1 quantum); relief `1.5` halves defender loss; trickle below threshold never reacts and fades to zero; closed border holds wall except trickle; open border mixes without attack; attraction pulls mass toward the target border and fade leaves a residual near the other border; border modes (majority/plurality/absolute) and threshold; border length counting. `load.js` SIM order is `settings, field, relief, attraction, source, gas, react, tick`.
- `node experiments/dom-smoke.js`: boot, slider count, six behaviour rows with live 100 % mirroring, relief view toggle, paint/erase, tooltip with relief, pause/step/reset, rAF loop.
- `node experiments/snapshot.js`: PNG renders of spawn, relief overlay, and attention pull for visual inspection.

Manual pass: boot, paint three sources, watch spawn fill territory; set G→R 90 % and watch G mass drift to the R border while B border keeps a residual; toggle defence and confirm no crossing except trickle gradient; open the border and attack and watch asymmetric losses; toggle relief view and confirm towns/castles read as high defence; switch border modes and watch ownership change without reset.
