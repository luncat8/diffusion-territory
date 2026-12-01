// owns: validation checks for the rules — mass, spawn, losses, relief, attention
// edit for: new rule assertions

const load = require('./load');
const sim = load();
const { Settings, Field, Relief, Attraction, Source, Diffuse, React, Pressure, Tick, FP, FP_ONE, NO_COLOR } = sim;

const W = 64;
const H = 64;
let failures = 0;

const BASE = {
	diffusion: 100, brownian: 20, depletion: 0, reaction: 20, sourceRate: 0,
	capBase: 0, capTerritory: 100, blockForeign: 1, foreignRate: 0,
	substeps: 1, pressure: 0, paused: 0, paint: 0,
	spawnMode: 0, spawnRate: 0, spawnThreshold: 12, spawnTerritoryOnly: 1,
	lossAmountCoeff: 20, lossDefenderCoeff: 20, reliefSeed: 1,
	attractionEmit: 1, attractionDiffusion: 25, attractionFade: 2, attractionDrift: 30,
	reactionThreshold: 12, trickleRate: 10, trickleFade: 1,
	borderMode: 0, borderThreshold: 1,
	target: [[0, 50, 50], [50, 0, 50], [50, 50, 0]],
	isMove: [[0, 1, 1], [1, 0, 1], [1, 1, 0]],
	isAttack: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
	borderOpen: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
};

function setup(over) {
	Field.init(W, H);
	Relief.init(W, H);
	Attraction.init(W, H);
	React.init(W, H);
	Pressure.init(W, H);
	Object.assign(Settings, BASE, over);
	Settings.target = [[0, 50, 50], [50, 0, 50], [50, 50, 0]];
	Settings.isMove = [[0, 1, 1], [1, 0, 1], [1, 1, 0]];
	Settings.isAttack = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
	Settings.borderOpen = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
	if (over) {
		if (over.target) Settings.target = over.target;
		if (over.isMove) Settings.isMove = over.isMove;
		if (over.isAttack) Settings.isAttack = over.isAttack;
		if (over.borderOpen) Settings.borderOpen = over.borderOpen;
	}
	Relief.reset(Settings.reliefSeed);
	Attraction.reset();
	React.reset();
}

function check(name, ok, value) {
	if (!ok) failures++;
	console.log(`check=${name} ok=${ok ? 1 : 0} value=${value}`);
}

function massOf(ch) {
	let s = 0;
	for (let i = 0; i < Field.n; i++) s += Field.v[i * 3 + ch];
	return s;
}

function run(n) {
	for (let i = 0; i < n; i++) Tick.run(Settings);
}

// mass exactness of motion with attention on/off
for (const drift of [0, 30]) {
	setup({ diffusion: 100, brownian: 20, attractionDrift: drift, spawnRate: 0, reaction: 0, depletion: 0 });
	for (let y = 0; y < H; y++) Field.v[(y * W + (W >> 1)) * 3] = 255 * FP_ONE;
	const m0 = massOf(0);
	run(200);
	check(`mass_motion_drift${drift}`, massOf(0) === m0, `${m0} -> ${massOf(0)}`);
}

// spawn laws
setup({ spawnMode: 0, spawnRate: 2, spawnThreshold: 12, spawnTerritoryOnly: 0, diffusion: 0, brownian: 0, reaction: 0 });
Field.v[0] = 100 * FP_ONE;
Field.analyze();
Field.caps(0, 100);
const before0 = Field.v[0];
Source.spawn(Settings);
check('spawn_constant', Field.v[0] === before0 + 2 * FP_ONE, `${(Field.v[0] / FP_ONE).toFixed(2)}`);

setup({ spawnMode: 1, spawnRate: 2, spawnThreshold: 12, spawnTerritoryOnly: 0, diffusion: 0, brownian: 0, reaction: 0, capBase: 200, capTerritory: 0 });
Field.v[0] = 100 * FP_ONE;
Field.analyze();
Field.caps(Settings.capBase, Settings.capTerritory);
const capEff = Field.cap[0] || 4095 * FP_ONE;
const expectLin = 2 * FP_ONE * (100 * FP_ONE) / capEff;
Source.spawn(Settings);
const gotLin = Field.v[0] - 100 * FP_ONE;
check('spawn_linear', Math.abs(gotLin - expectLin) <= 1, `${(gotLin / FP_ONE).toFixed(3)} vs ${(expectLin / FP_ONE).toFixed(3)}`);

setup({ spawnMode: 2, spawnRate: 2, spawnThreshold: 12, spawnTerritoryOnly: 0, diffusion: 0, brownian: 0, reaction: 0, capBase: 200, capTerritory: 0 });
Field.v[0] = 12 * FP_ONE;
Field.analyze();
Field.caps(Settings.capBase, Settings.capTerritory);
Source.spawn(Settings);
check('spawn_easy_at_threshold', Field.v[0] === 12 * FP_ONE, `${(Field.v[0] / FP_ONE).toFixed(3)}`);
Field.v[0] = 200 * FP_ONE;
Field.analyze();
Field.caps(Settings.capBase, Settings.capTerritory);
Source.spawn(Settings);
check('spawn_easy_at_cap', Field.v[0] === 200 * FP_ONE, `${(Field.v[0] / FP_ONE).toFixed(3)}`);

// territory-only gate blocks minority growth
setup({ spawnMode: 0, spawnRate: 2, spawnThreshold: 12, spawnTerritoryOnly: 1, diffusion: 0, brownian: 0, reaction: 0 });
Field.v[0] = 200 * FP_ONE;
Field.v[1] = 100 * FP_ONE;
Field.analyze();
Field.caps(0, 100);
Source.spawn(Settings);
check('spawn_territory_only', Field.v[1] === 100 * FP_ONE, `g=${(Field.v[1] / FP_ONE).toFixed(2)}`);

// loss test case 100 attacker vs 50 defender -> 48 / 48 (same ratio as 1.0 vs 0.5, above threshold)
setup({ reaction: 100, lossAmountCoeff: 20, lossDefenderCoeff: 20, diffusion: 0, brownian: 0, spawnRate: 0, depletion: 0 });
for (let i = 0; i < Relief.def.length; i++) { Relief.def[i] = 1; Relief.react[i] = 1; }
Settings.isAttack[0][1] = 1;
Field.v[0] = 100 * FP_ONE;
Field.v[1] = 50 * FP_ONE;
React.run(Settings);
const la = 100 * FP_ONE - Field.v[0];
const lb = 50 * FP_ONE - Field.v[1];
check('loss_cancel', Math.abs(la - 48 * FP_ONE) <= 1 && Math.abs(lb - 48 * FP_ONE) <= 1, `${(la / FP_ONE).toFixed(4)} / ${(lb / FP_ONE).toFixed(4)}`);

// defender stacking larger defender -> 16 / 36 at reactRate 50 (factors 0.64 / 1.44, no clamp)
setup({ reaction: 50, lossAmountCoeff: 20, lossDefenderCoeff: 20, diffusion: 0, brownian: 0, spawnRate: 0, depletion: 0 });
for (let i = 0; i < Relief.def.length; i++) { Relief.def[i] = 1; Relief.react[i] = 1; }
Settings.isAttack[1][0] = 1;
Field.v[0] = 100 * FP_ONE;
Field.v[1] = 50 * FP_ONE;
React.run(Settings);
const la2 = 100 * FP_ONE - Field.v[0];
const lb2 = 50 * FP_ONE - Field.v[1];
check('loss_stack', Math.abs(la2 - 16 * FP_ONE) <= 1 && Math.abs(lb2 - 36 * FP_ONE) <= 1, `${(la2 / FP_ONE).toFixed(4)} / ${(lb2 / FP_ONE).toFixed(4)}`);

// relief 1.5 halves defender loss
setup({ reaction: 100, lossAmountCoeff: 0, lossDefenderCoeff: 0, diffusion: 0, brownian: 0, spawnRate: 0, depletion: 0 });
for (let i = 0; i < Relief.def.length; i++) { Relief.def[i] = 1; Relief.react[i] = 1; }
Relief.def[0] = 1.5;
Settings.isAttack[0][1] = 1;
Field.v[0] = 100 * FP_ONE;
Field.v[1] = 50 * FP_ONE;
React.run(Settings);
const ld = 50 * FP_ONE - Field.v[1];
check('relief_halves_defender', Math.abs(ld - 25 * FP_ONE) <= 1, `${(ld / FP_ONE).toFixed(4)}`);

// trickle below threshold never reacts and fades to zero
setup({ reaction: 100, diffusion: 0, brownian: 0, spawnRate: 0, trickleFade: 100 });
Field.v[0] = 200 * FP_ONE;
Field.v[1] = 5 * FP_ONE;
Field.analyze();
React.run(Settings);
check('trickle_no_react', Field.v[1] === 5 * FP_ONE, `${(Field.v[1] / FP_ONE).toFixed(2)}`);
Diffuse.trickleFade(Settings);
check('trickle_fades', Field.v[1] === 0, `${(Field.v[1] / FP_ONE).toFixed(2)}`);

// closed border holds wall except trickle; open border mixes
setup({ diffusion: 100, blockForeign: 1, spawnRate: 0, reaction: 0 });
for (let y = 0; y < H; y++) {
	Field.v[(y * W + 10) * 3] = 200 * FP_ONE;
	Field.v[(y * W + 11) * 3 + 1] = 200 * FP_ONE;
}
run(50);
let leaked = 0;
for (let y = 0; y < H; y++) if (Field.v[(y * W + 11) * 3] > 12 * FP_ONE) leaked++;
check('closed_holds', leaked === 0, `leaked=${leaked}`);

setup({ diffusion: 100, blockForeign: 0, foreignRate: 100, spawnRate: 0, reaction: 0 });
for (let y = 0; y < H; y++) {
	Field.v[(y * W + 10) * 3] = 200 * FP_ONE;
	Field.v[(y * W + 11) * 3 + 1] = 200 * FP_ONE;
}
run(50);
leaked = 0;
for (let y = 0; y < H; y++) if (Field.v[(y * W + 11) * 3] > 0) leaked++;
check('open_mixes', leaked > 0, `mixed=${leaked}`);

setup({ diffusion: 100, blockForeign: 1, spawnRate: 0, reaction: 0 });
Settings.borderOpen[0][1] = 1;
for (let y = 0; y < H; y++) {
	Field.v[(y * W + 10) * 3] = 200 * FP_ONE;
	Field.v[(y * W + 11) * 3 + 1] = 200 * FP_ONE;
}
run(50);
leaked = 0;
for (let y = 0; y < H; y++) if (Field.v[(y * W + 11) * 3] > 0) leaked++;
check('open_without_attack', leaked > 0, `mixed=${leaked}`);

// attraction pulls mass toward target border
setup({ diffusion: 100, brownian: 0, spawnRate: 0, reaction: 0, attractionEmit: 4, attractionDiffusion: 25, attractionFade: 2, attractionDrift: 100, blockForeign: 1 });
for (let y = 0; y < H; y++) {
	for (let x = 0; x < 20; x++) Field.v[(y * W + x) * 3] = 100 * FP_ONE;
	for (let x = 20; x < 40; x++) Field.v[(y * W + x) * 3 + 1] = 100 * FP_ONE;
}
Settings.target[0][1] = 100;
Settings.target[0][2] = 0;
Settings.isMove[0][1] = 1;
run(200);
let near = 0, far = 0;
for (let y = 0; y < H; y++) {
	near += Field.v[(y * W + 19) * 3];
	far += Field.v[(y * W + 2) * 3];
}
check('attraction_pulls', near > far, `near=${(near / FP_ONE).toFixed(0)} far=${(far / FP_ONE).toFixed(0)}`);

// border modes
setup({ borderMode: 0, borderThreshold: 1, diffusion: 0, brownian: 0, spawnRate: 0, reaction: 0 });
Field.v[0] = 0.5 * FP_ONE;
Field.v[1] = 0.4 * FP_ONE;
Field.analyze();
check('border_majority', Field.dom[0] === NO_COLOR, `dom=${Field.dom[0]}`);
setup({ borderMode: 1, borderThreshold: 1, diffusion: 0, brownian: 0, spawnRate: 0, reaction: 0 });
Field.v[0] = 0.5 * FP_ONE;
Field.v[1] = 0.4 * FP_ONE;
Field.analyze();
check('border_plurality', Field.dom[0] === 0, `dom=${Field.dom[0]}`);
setup({ borderMode: 2, borderThreshold: 1, diffusion: 0, brownian: 0, spawnRate: 0, reaction: 0 });
Field.v[0] = 60 * FP_ONE;
Field.v[1] = 50 * FP_ONE;
Field.analyze();
check('border_absolute', Field.dom[0] === 0, `dom=${Field.dom[0]}`);

// border length counting
setup({ diffusion: 0, brownian: 0, spawnRate: 0, reaction: 0 });
for (let y = 0; y < H; y++) {
	Field.v[(y * W + 10) * 3] = 200 * FP_ONE;
	Field.v[(y * W + 11) * 3 + 1] = 200 * FP_ONE;
}
Field.analyze();
let len = 0;
for (let y = 0; y < H; y++) if (Field.dom[y * W + 10] === 0 && Field.dom[y * W + 11] === 1) len++;
check('border_length', len === H, `len=${len}`);

console.log(`failures=${failures}`);
process.exit(failures ? 1 : 0);
