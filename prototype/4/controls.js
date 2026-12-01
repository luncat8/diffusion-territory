// owns: panel widgets and their binding to Settings
// edit for: slider list, labels, paint players, buttons

const GROUPS = [
	{ name: 'Motion', keys: ['diffusion', 'brownian', 'depletion', 'reaction', 'sourceRate', 'capBase', 'capTerritory', 'foreignRate', 'substeps', 'pressure'] },
	{ name: 'Spawn', keys: ['spawnMode', 'spawnRate', 'spawnThreshold'] },
	{ name: 'Losses', keys: ['lossAmountCoeff', 'lossDefenderCoeff'] },
	{ name: 'Attention', keys: ['attractionEmit', 'attractionDiffusion', 'attractionFade', 'attractionDrift', 'reactionThreshold', 'trickleRate', 'trickleFade'] },
	{ name: 'Border', keys: ['borderMode', 'borderThreshold', 'reliefSeed'] },
];

const CONTROLS = [
	{ key: 'diffusion', label: 'Diffusion', min: 0, max: 100, step: 1, unit: '%', hint: 'flux per neighbour, 100 = widest stable step' },
	{ key: 'brownian', label: 'Brownian shift', min: 0, max: 100, step: 1, unit: '%', hint: 'chance to swap a cell with a random neighbour before diffusion' },
	{ key: 'depletion', label: 'Depletion', min: 0, max: 8, step: 1, unit: '/f', hint: 'color removed from every cell each frame' },
	{ key: 'reaction', label: 'Mix reaction', min: 0, max: 100, step: 1, unit: '%', hint: 'share of the smaller color removed where two colors meet' },
	{ key: 'sourceRate', label: 'Source rate', min: 0, max: 255, step: 1, unit: '/f', hint: 'color a source cell adds each frame' },
	{ key: 'capBase', label: 'Max color per cell', min: 0, max: 1023, step: 1, unit: '', hint: 'per-cell ceiling on a 16-cell territory; 0 = no limit' },
	{ key: 'capTerritory', label: 'Small territory boost', min: 0, max: 100, step: 1, unit: '%', hint: 'how far a smaller territory raises the per-cell ceiling' },
	{ key: 'foreignRate', label: 'Diffuse into other color', min: 0, max: 100, step: 1, unit: '%', hint: 'flux into cells another color holds, used when blocking is off' },
	{ key: 'substeps', label: 'Steps per frame', min: 1, max: 2, step: 1, unit: '', hint: 'physics passes per frame' },
	{ key: 'pressure', label: 'Gas pressure equalize', min: 0, max: 100, step: 1, unit: '%', hint: 'masked multigrid V-cycle per color: respects color walls, ignores the per-cell ceiling' },
	{ key: 'spawnMode', label: 'Spawn law', min: 0, max: 2, step: 1, unit: '', hint: '0 constant, 1 linear, 2 easy in easy out' },
	{ key: 'spawnRate', label: 'Spawn rate', min: 0, max: 64, step: 1, unit: '/f', hint: 'color a cell grows per frame above threshold' },
	{ key: 'spawnThreshold', label: 'Spawn threshold', min: 0, max: 255, step: 1, unit: '', hint: 'amount above which a cell grows' },
	{ key: 'lossAmountCoeff', label: 'Loss amount coeff', min: 0, max: 100, step: 1, unit: '%', hint: 'bonus for the larger pigment in a pair' },
	{ key: 'lossDefenderCoeff', label: 'Loss defender coeff', min: 0, max: 100, step: 1, unit: '%', hint: 'bonus for the defender in a pair' },
	{ key: 'attractionEmit', label: 'Attraction emit', min: 0, max: 4, step: 0.1, unit: '', hint: 'pull emitted at the target border per tick' },
	{ key: 'attractionDiffusion', label: 'Attraction diffusion', min: 0, max: 100, step: 1, unit: '%', hint: 'how far the attraction field spreads' },
	{ key: 'attractionFade', label: 'Attraction fade', min: 0, max: 20, step: 1, unit: '%', hint: 'decay per tick; keeps pull local to the border' },
	{ key: 'attractionDrift', label: 'Attraction drift', min: 0, max: 100, step: 1, unit: '%', hint: 'how strongly pigment follows the attraction gradient' },
	{ key: 'reactionThreshold', label: 'Reaction threshold', min: 0, max: 255, step: 1, unit: '', hint: 'below this, pigment never reacts and trickles' },
	{ key: 'trickleRate', label: 'Trickle rate', min: 0, max: 100, step: 1, unit: '%', hint: 'sub-threshold flux across a closed border' },
	{ key: 'trickleFade', label: 'Trickle fade', min: 0, max: 20, step: 1, unit: '%', hint: 'sub-threshold decay per tick in foreign cells' },
	{ key: 'borderMode', label: 'Border rule', min: 0, max: 2, step: 1, unit: '', hint: '0 majority, 1 plurality, 2 absolute' },
	{ key: 'borderThreshold', label: 'Border threshold', min: 0, max: 255, step: 1, unit: '', hint: 'minimum amount to own a cell' },
	{ key: 'reliefSeed', label: 'Relief seed', min: 1, max: 99, step: 1, unit: '', hint: 'reset to regenerate relief maps' },
];

const Controls = {
	knobs: [],
	picks: [],
	paintDot: null,
	targets: [[null, null, null], [null, null, null], [null, null, null]],
	amounts: [[null, null, null], [null, null, null], [null, null, null]],
	lengths: [[null, null, null], [null, null, null], [null, null, null]],
	seen: null,
	stamp: 0,
	len: null,
	sum: null,
	cnt: null,

	build() {
		const host = $('rows');
		const byKey = {};
		for (const def of CONTROLS) byKey[def.key] = def;
		for (const grp of GROUPS) {
			const title = document.createElement('div');
			title.className = 'group';
			title.textContent = grp.name;
			host.append(title);
			for (const key of grp.keys) {
				const def = byKey[key];
				const row = document.createElement('div');
				row.className = 'row';
				const head = document.createElement('label');
				const name = document.createElement('span');
				name.textContent = def.label;
				const val = document.createElement('output');
				head.append(name, val);
				const input = document.createElement('input');
				input.type = 'range';
				input.title = def.hint;
				input.min = def.min;
				input.max = def.max;
				input.step = def.step;
				input.value = Settings[def.key];
				input.addEventListener('input', () => Controls.edit(def, input, val));
				row.append(head, input);
				host.append(row);
				Controls.knobs.push({ def, input, val });
				Controls.show(def, input, val);
			}
			if (grp.name === 'Motion') Controls.check(host, 'blockForeign', 'Colors block each other');
			if (grp.name === 'Spawn') Controls.check(host, 'spawnTerritoryOnly', 'Spawn only in own territory');
		}
		const host2 = $('players');
		for (let p = 0; p < 3; p++) {
			const b = document.createElement('button');
			b.className = 'pick p' + p;
			b.textContent = View.names[p];
			b.addEventListener('click', () => Controls.pick(p));
			host2.append(b);
			Controls.picks.push(b);
		}
		Controls.paintDot = document.createElement('span');
		Controls.paintDot.className = 'hint';
		host2.append(Controls.paintDot);
		Controls.behaviour();
		Controls.allocStats();
	},

	check(host, key, label) {
		const block = document.createElement('div');
		block.className = 'row check';
		const tick = document.createElement('input');
		tick.type = 'checkbox';
		tick.checked = !!Settings[key];
		const bt = document.createElement('label');
		bt.textContent = label;
		bt.prepend(tick);
		tick.addEventListener('change', () => { Settings[key] = tick.checked ? 1 : 0; });
		block.append(bt);
		host.append(block);
	},

	behaviour() {
		const host = $('behaviour');
		const table = document.createElement('table');
		table.className = 'behaviour';
		const head = document.createElement('tr');
		const corner = document.createElement('th');
		corner.textContent = 'p\\q';
		head.append(corner);
		for (let q = 0; q < 3; q++) {
			const th = document.createElement('th');
			th.textContent = View.names[q];
			th.className = 'p' + q;
			head.append(th);
		}
		table.append(head);
		for (let p = 0; p < 3; p++) {
			const tr = document.createElement('tr');
			const th = document.createElement('th');
			th.textContent = View.names[p];
			th.className = 'p' + p;
			tr.append(th);
			for (let q = 0; q < 3; q++) {
				const td = document.createElement('td');
				if (p === q) {
					td.textContent = '—';
					td.className = 'diag';
				} else {
					Controls.cell(td, p, q);
				}
				tr.append(td);
			}
			table.append(tr);
		}
		host.append(table);
	},

	cell(td, p, q) {
		const row = document.createElement('div');
		row.className = 'row';
		const head = document.createElement('label');
		const name = document.createElement('span');
		name.textContent = View.names[p] + '→' + View.names[q];
		const val = document.createElement('output');
		head.append(name, val);
		const input = document.createElement('input');
		input.type = 'range';
		input.title = 'target % for ' + View.names[q];
		input.min = 0;
		input.max = 100;
		input.step = 1;
		input.value = Settings.target[p][q];
		input.addEventListener('input', () => Controls.target(p, q, input, val));
		row.append(head, input);
		td.append(row);
		Controls.targets[p][q] = { input, val };
		Controls.showTarget(p, q);
		const checks = document.createElement('div');
		checks.className = 'checks';
		Controls.flag(checks, p, q, 'isMove', 'move');
		Controls.flag(checks, p, q, 'isAttack', 'attack');
		Controls.flag(checks, p, q, 'borderOpen', 'open');
		td.append(checks);
		const amt = document.createElement('div');
		amt.className = 'readout';
		td.append(amt);
		Controls.amounts[p][q] = amt;
		const len = document.createElement('div');
		len.className = 'readout';
		td.append(len);
		Controls.lengths[p][q] = len;
	},

	flag(host, p, q, key, label) {
		const lab = document.createElement('label');
		const tick = document.createElement('input');
		tick.type = 'checkbox';
		tick.checked = !!Settings[key][p][q];
		tick.addEventListener('change', () => { Settings[key][p][q] = tick.checked ? 1 : 0; });
		lab.append(tick, document.createTextNode(label));
		host.append(lab);
	},

	target(p, q, input, val) {
		const v = +input.value;
		Settings.target[p][q] = v;
		let other = -1;
		for (let c = 0; c < 3; c++) if (c !== p && c !== q) other = c;
		Settings.target[p][other] = 100 - v;
		Controls.showTarget(p, q);
		Controls.showTarget(p, other);
	},

	showTarget(p, q) {
		const t = Controls.targets[p][q];
		if (!t) return;
		const v = Settings.target[p][q];
		t.input.value = v;
		t.val.textContent = v + '%';
	},

	edit(def, input, val) {
		Settings[def.key] = +input.value;
		Controls.show(def, input, val);
	},

	show(def, input, val) {
		const v = Settings[def.key];
		if (def.key === 'capBase') val.textContent = v ? v + def.unit : 'off';
		else if (def.key === 'spawnMode') val.textContent = ['constant', 'linear', 'easy'][v] || v;
		else if (def.key === 'borderMode') val.textContent = ['majority', 'plurality', 'absolute'][v] || v;
		else if (def.key === 'attractionEmit') val.textContent = (+v).toFixed(1);
		else val.textContent = v + def.unit;
		input.value = v;
	},

	pick(p) {
		Settings.paint = p;
		Controls.sync();
	},

	relief(which) {
		View.reliefView = View.reliefView === which ? -1 : which;
		Controls.sync();
	},

	allocStats() {
		this.seen = [];
		for (let i = 0; i < 9; i++) this.seen.push(new Int32Array(Field.n));
		this.len = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
		this.sum = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
		this.cnt = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
	},

	borderStats() {
		const dom = Field.dom;
		const v = Field.v;
		const w = Field.w;
		const h = Field.h;
		const len = this.len;
		const sum = this.sum;
		const cnt = this.cnt;
		for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) { len[p][q] = 0; sum[p][q] = 0; cnt[p][q] = 0; }
		for (let y = 0; y < h; y++) {
			const row = y * w;
			for (let x = 0; x < w; x++) {
				const a = row + x;
				const da = dom[a];
				if (da === NO_COLOR) continue;
				if (x + 1 < w) {
					const db = dom[a + 1];
					if (db !== NO_COLOR && db !== da) { len[da][db]++; len[db][da]++; }
				}
				if (y + 1 < h) {
					const db = dom[a + w];
					if (db !== NO_COLOR && db !== da) { len[da][db]++; len[db][da]++; }
				}
			}
		}
		this.stamp++;
		for (let i = 0; i < Field.n; i++) {
			const p = dom[i];
			if (p === NO_COLOR) continue;
			const x = i % w;
			const y = (i / w) | 0;
			const amt = v[i * 3 + p] / FP_ONE;
			for (let q = 0; q < 3; q++) {
				if (q === p) continue;
				let touches = false;
				if (x + 1 < w && dom[i + 1] === q) touches = true;
				if (!touches && x > 0 && dom[i - 1] === q) touches = true;
				if (!touches && y + 1 < h && dom[i + w] === q) touches = true;
				if (!touches && y > 0 && dom[i - w] === q) touches = true;
				if (!touches) continue;
				const seen = this.seen[p * 3 + q];
				if (seen[i] === this.stamp) continue;
				seen[i] = this.stamp;
				sum[p][q] += amt;
				cnt[p][q]++;
			}
		}
		for (let p = 0; p < 3; p++) {
			for (let q = 0; q < 3; q++) {
				if (p === q) continue;
				const a = cnt[p][q] ? sum[p][q] / cnt[p][q] : 0;
				const b = cnt[q][p] ? sum[q][p] / cnt[q][p] : 0;
				const amt = Controls.amounts[p][q];
				if (amt) {
					amt.textContent = a.toFixed(2) + ' ' + View.names[p] + ' vs ' + b.toFixed(2) + ' ' + View.names[q];
					amt.style.color = '';
				}
				const ln = Controls.lengths[p][q];
				if (ln) ln.textContent = len[p][q] + ' cells · ' + (len[p][q] * 10).toFixed(1) + ' km';
			}
		}
	},

	sync() {
		for (const k of Controls.knobs) Controls.show(k.def, k.input, k.val);
		for (let p = 0; p < 3; p++) Controls.picks[p].classList.toggle('on', Settings.paint === p);
		Controls.paintDot.textContent = 'paint source: click map';
		$('pause').textContent = Settings.paused ? 'resume' : 'pause';
		$('relief-def').classList.toggle('on', View.reliefView === 0);
		$('relief-react').classList.toggle('on', View.reliefView === 1);
		for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) if (p !== q) Controls.showTarget(p, q);
	},
};
