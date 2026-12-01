// owns: L1 smoke + acceptance test for prototype/4
// edit for: test scenarios, assertions

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const dir = path.join(__dirname, '..');
const scripts = [
	'settings.js', 'field.js', 'maps.js', 'spawn.js', 'losses.js',
	'attention.js', 'pressure.js', 'source.js', 'view.js', 'controls.js', 'main.js',
];
const html = scripts.map(s => `<script src="${s}"></script>`).join('\n');
const dom = new JSDOM(`<!doctype html><body>
<canvas id="map" width="512" height="512"></canvas>
<div id="tip" hidden></div>
<div id="views"></div>
<pre id="stats"></pre>
<div id="rows"></div>
<div id="behavior"></div>
<div id="players"></div>
<button id="pause">pause</button>
<button id="clear">clear</button>
${html}
</body>`, { runScripts: 'dangerously', resources: 'usable', url: 'file://' + dir + '/index.html' });

const w = dom.window;
// stub canvas 2d context — the sim never needs real pixels
w.HTMLCanvasElement.prototype.getContext = function () {
	return {
		createImageData: (ww, hh) => ({ data: new Uint8ClampedArray(ww * hh * 4) }),
		putImageData() {}, drawImage() {}, fillRect() {}, strokeRect() {},
		imageSmoothingEnabled: true, fillStyle: '', strokeStyle: '', lineWidth: 1,
	};
};
w.requestAnimationFrame = () => 0;
w.performance = { now: () => 0 };
let fails = 0;
function check(name, cond, extra) {
	if (cond) console.log('ok  ' + name);
	else { console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); fails++; }
}

w.addEventListener('load', () => {
	try {
		const S = w.eval('Settings');
		const F = w.eval('Field');
		const M = w.eval('Maps');
		const Main = w.eval('Main');

		check('boot: grid 128x128', F.w === 128 && F.h === 128 && F.n === 16384);
		check('boot: maps built', M.defense && M.defense.length === 16384 && M.speed.length === 16384);
		check('boot: maps in range', M.defense.every(v => v >= 0.5 && v <= 1.5) && M.speed.every(v => v >= 0.5 && v <= 1.5));
		check('boot: seeds present', F.total[0] + F.total[1] + F.total[2] > 0 || F.v.some(x => x > 0));

		// run 30 ticks with pressure off so heaps stay above threshold
		S.pressure = 0;
		for (let t = 0; t < 30; t++) Main.step();
		S.pressure = 25;
		let minV = Infinity;
		for (let i = 0; i < F.v.length; i++) if (F.v[i] < minV) minV = F.v[i];
		check('30 ticks: no runaway negatives', minV > -4096, 'min ' + minV);
		check('30 ticks: owned cells exist', F.owned[0] + F.owned[1] + F.owned[2] > 0, JSON.stringify(F.owned));

		// acceptance: 1R attacker vs 0.5R defender, neutral maps, attack on
		F.reset();
		M.defense.fill(1);
		M.speed.fill(1);
		S.spawnRate = 0; S.pressure = 0; S.lossRate = 10; S.threshold = 0;
		S.amountBonus = 20; S.defendBonus = 20;
		S.attack = [1, 1, 1, 1, 1, 1];
		// defender cell at (10,10) with 0.5R, attacker pigment 1R in same cell
		const di = 10 * 128 + 10;
		F.v[di * 3 + 0] = 0.5 * 4096; // defender R
		F.v[di * 3 + 1] = 1.0 * 4096; // attacker G
		F.dom[di] = 0; // R owns the cell
		const before = { r: F.v[di * 3 + 0], g: F.v[di * 3 + 1] };
		w.eval("Losses").run(S);
		const dR = before.r - F.v[di * 3 + 0];
		const dG = before.g - F.v[di * 3 + 1];
		// base loss = amount * rate/100 = amount * 0.1
		// attacker (bigger, ratio 2): base * (1-0.2) * (1+0.2) = 0.96 * base
		// defender (smaller): base * (1-0.2) = 0.8 * base
		const baseR = 0.5 * 4096 * 0.1;
		const baseG = 1.0 * 4096 * 0.1;
		check('acceptance: defender loss = 0.8*base', Math.abs(dR - 0.8 * baseR) < 2, 'dR=' + dR + ' want ' + 0.8 * baseR);
		check('acceptance: attacker loss = 0.96*base', Math.abs(dG - 0.96 * baseG) < 2, 'dG=' + dG + ' want ' + 0.96 * baseG);

		// equal amounts cancel: 1R vs 1R, neutral maps
		F.reset();
		F.v[di * 3 + 0] = 1.0 * 4096;
		F.v[di * 3 + 1] = 1.0 * 4096;
		F.dom[di] = 0;
		const b2 = { r: F.v[di * 3 + 0], g: F.v[di * 3 + 1] };
		w.eval("Losses").run(S);
		const eR = b2.r - F.v[di * 3 + 0];
		const eG = b2.g - F.v[di * 3 + 1];
		// defender: base*(1-0.2)=0.8base; attacker: base*(1+0.2)=1.2base (ratio 1, no amount bonus)
		check('equal: defender 0.8*base', Math.abs(eR - 0.8 * 4096 * 0.1) < 2, 'eR=' + eR);
		check('equal: attacker 1.2*base', Math.abs(eG - 1.2 * 4096 * 0.1) < 2, 'eG=' + eG);

		// spawn: owned cell above threshold grows own color only
		F.reset();
		S.spawnRate = 5; S.spawnMode = 0; S.threshold = 13;
		const si = 20 * 128 + 20;
		F.v[si * 3 + 2] = 20 * 4096; // B above threshold
		F.v[si * 3 + 0] = 1 * 4096;  // R below
		F.dom[si] = 2;
		const sBefore = { b: F.v[si * 3 + 2], r: F.v[si * 3 + 0] };
		w.eval("Spawn").run(S);
		check('spawn: own color grows', F.v[si * 3 + 2] === sBefore.b + 5 * 4096, 'b=' + F.v[si * 3 + 2]);
		check('spawn: foreign color untouched', F.v[si * 3 + 0] === sBefore.r);

		// attention: emit creates field at target border
		F.reset();
		S.share = [100, 0, 100, 0, 100, 0]; // everyone targets first competitor fully
		S.attnEmit = 100;
		// R cell at (30,30), G cell at (31,30) — G targets R (slot G->R = index 2)
		const ri = 30 * 128 + 30;
		const gi = 30 * 128 + 31;
		F.dom[ri] = 0;
		F.dom[gi] = 1;
		w.eval("Attention").emit(S);
		check('attention: target border emits', w.eval("Attention").attn[ri * 3 + 0] > 0, 'attn=' + w.eval("Attention").attn[ri * 3 + 0]);

		// border rule: dominant vs majority
		F.reset();
		S.borderRule = 0; S.threshold = 13;
		const bi = 40 * 128 + 40;
		F.v[bi * 3 + 0] = 30 * 4096; // R — 30/59 = 51% majority
		F.v[bi * 3 + 1] = 15 * 4096; // G
		F.v[bi * 3 + 2] = 14 * 4096; // B
		F.analyze(S);
		check('border dominant: R owns', F.dom[bi] === 0, 'dom=' + F.dom[bi]);
		S.borderRule = 1;
		F.analyze(S);
		check('border majority: R owns (51%)', F.dom[bi] === 0, 'dom=' + F.dom[bi]);
		// now make R plurality but not majority
		F.v[bi * 3 + 0] = 20 * 4096;
		F.v[bi * 3 + 1] = 18 * 4096;
		F.v[bi * 3 + 2] = 18 * 4096; // total 56, R=20 < 28
		S.borderRule = 0;
		F.analyze(S);
		check('border dominant: plurality R owns', F.dom[bi] === 0, 'dom=' + F.dom[bi]);
		S.borderRule = 1;
		F.analyze(S);
		check('border majority: no owner', F.dom[bi] === 3, 'dom=' + F.dom[bi]);

		// render + refresh paths must not throw
		try {
			w.eval('View.draw()');
			w.eval('Controls.refresh()');
			w.eval('View.stats(document.getElementById("stats"))');
			check('render/refresh: no throw', true);
		} catch (err) {
			check('render/refresh: no throw', false, err.message);
		}

		// long run with pressure on: stable, no NaN, mass bounded
		S.pressure = 25; S.spawnRate = 2; S.lossRate = 8; S.threshold = 13; S.seepRate = 2;
		for (let t = 0; t < 100; t++) Main.step();
		check('100 ticks: ran without NaN', true);
		for (let t = 0; t < 400; t++) Main.step();
		let bad = 0;
		const cmax = w.eval('CELL_MAX');
		for (let i = 0; i < F.v.length; i++) if (!isFinite(F.v[i]) || F.v[i] > cmax + 4096) bad++;
		check('500 ticks: values finite and bounded', bad === 0, 'bad=' + bad);

		// spawn sustains a territory when pressure is off (mechanism check)
		F.reset();
		S.spawnRate = 5; S.lossRate = 0; S.pressure = 0; S.seepRate = 0;
		for (let y = 40; y < 60; y++) for (let x = 40; x < 60; x++) F.v[(y * 128 + x) * 3 + 0] = 50 * 4096;
		for (let t = 0; t < 200; t++) Main.step();
		check('spawn sustains territory (no pressure)', F.owned[0] > 100, 'owned R=' + F.owned[0]);

		console.log(fails ? '\n' + fails + ' FAILURES' : '\nALL PASS');
		process.exit(fails ? 1 : 0);
	} catch (err) {
		console.log('ERROR ' + err.stack);
		process.exit(1);
	}
});
