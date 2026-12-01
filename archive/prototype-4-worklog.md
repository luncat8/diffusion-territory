# prototype/4 worklog
plan: draft-4.md (phase 4) — gas-only sim with spawn growth, ratio combat losses, relief/reaction maps, concentration attention movement, behavior GUI.
changed: prototype/4/settings.js — rules: pressure, spawn (mode/rate/threshold), losses (rate, amount/defend bonus), attention (emit/fade/diffuse/move/seep), border rule, per-pair share/move/attack.
changed: prototype/4/field.js — grid: Q12.12 Int32 storage, dominant/majority border analysis, per-pair border stats (edges, near counts, near sums), settle.
changed: prototype/4/maps.js — two 2D value-noise maps (defense, speed) fit to 0.5..1.5.
changed: prototype/4/spawn.js — owned cells grow own color above threshold; constant/linear/ease modes.
changed: prototype/4/losses.js — border bleed: bigger side takes coefficient*(ratio-1) off, defender bonus off/attacker on top, maps divide defender loss, gated by attack flags.
changed: prototype/4/attention.js — target border emits attraction (scaled by share), diffuses in non-emitter territory, fades; pigment migrates up gradient; sub-threshold seep feeds gradient and fades.
changed: prototype/4/pressure.js — masked multigrid V-cycle per color (adapted from prototype/A), slider as compute budget.
changed: prototype/4/source.js, view.js, controls.js, main.js, index.html, style.css — fresh prototype/4 shell: canvas + tooltip + map view buttons, behavior GUI (6 lines: share slider, gradient/attack checkboxes, amount readout, border length), tick order analyze→spawn→losses→attention→pressure→settle.
changed: prototype/4/experiments/smoke.js — L1 harness (jsdom, canvas/rAF stubs): boot, 30/500-tick stability, acceptance test, spawn, attention emit, border rules, render path.
validation: `node --check` clean on all 11 JS files; tab indent; all files ≤ 500 lines.
validation: `node prototype/4/experiments/smoke.js` ALL PASS — acceptance: 1R attacker vs 0.5R defender gives defender 0.8×base, attacker 0.96×base (20% amount bonus + 20% defender bonus); equal amounts give 0.8/1.2×base.
decisions: amount bonus is one-sided (bigger takes % off, smaller unchanged) so 2× ratio = 20% loss difference; defender bonus is two-sided (defender off, attacker on). Maps divide defender loss only. Attack flags gate losses (either direction). Border default = dominant (strict plurality above threshold); majority selectable.
next step: open prototype/4/index.html in a browser, tune spawn/pressure balance, try the map view buttons and behavior sliders.
