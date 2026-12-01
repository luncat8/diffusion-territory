// owns: panel widgets and their binding to Settings
// edit for: slider list, labels, behavior lines, buttons

const CONTROLS = [
	{ key: 'pressure', label: 'Gas pressure', min: 0, max: 100, step: 1, unit: '%', hint: 'masked multigrid equalize per color' },
	{ key: 'spawnRate', label: 'Spawn rate', min: 0, max: 20, step: 1, unit: '/f', hint: 'color an owned cell adds each frame above threshold' },
	{ key: 'threshold', label: 'Threshold', min: 0, max: 64, step: 1, unit: '', hint: 'amount above which a cell is owned and grows' },
	{ key: 'lossRate', label: 'Combat loss rate', min: 0, max: 50, step: 1, unit: '%', hint: 'share of border pigment lost to the other side each frame' },
	{ key: 'amountBonus', label: 'Amount bonus', min: 0, max: 100, step: 1, unit: '%', hint: 'coefficient: bigger side takes this % off per 1x ratio over 1' },
	{ key: 'defendBonus', label: 'Defender bonus', min: 0, max: 100, step: 1, unit: '%', hint: 'defender takes this % off, attacker pays it on top' },
	{ key: 'attnEmit', label: 'Attraction emit', min: 0, max: 500, step: 1, unit: '', hint: 'field a target border emits per frame' },
	{ key: 'attnFade', label: 'Attraction fade', min: 0, max: 50, step: 1, unit: '%', hint: 'field decay per frame' },
	{ key: 'attnDiffuse', label: 'Attraction diffuse', min: 0, max: 100, step: 1, unit: '%', hint: 'field spread into own territory per frame' },
	{ key: 'moveRate', label: 'Gradient move rate', min: 0, max: 100, step: 1, unit: '%', hint: 'pigment migrated up the gradient per frame' },
	{ key: 'seepRate', label: 'Seep rate', min: 0, max: 100, step: 1, unit: '%', hint: 'sub-threshold pigment crossing borders per frame' },
	{ key: 'seepFade', label: 'Seep fade', min: 0, max: 50, step: 1, unit: '%', hint: 'seep decay per frame' },
];

const Controls = {
	knobs: [],
	picks: [],
	shareKnobs: [],
	moveBoxes: [],
	attackBoxes: [],
	readouts: [],
	borders: [],
	paintDot: null,

	build() {
		const host = $('rows');
		for (const def of CONTROLS) {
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
		// spawn mode select
		const modeRow = document.createElement('div');
		modeRow.className = 'row';
		const modeLabel = document.createElement('label');
		modeLabel.textContent = 'Spawn mode';
		const modeSel = document.createElement('select');
		for (let i = 0; i < SPAWN_MODES.length; i++) {
			const opt = document.createElement('option');
			opt.value = i;
			opt.textContent = SPAWN_MODES[i];
			modeSel.append(opt);
		}
		modeSel.value = Settings.spawnMode;
		modeSel.addEventListener('change', () => { Settings.spawnMode = +modeSel.value; });
		modeRow.append(modeLabel, modeSel);
		host.append(modeRow);
		// border rule select
		const ruleRow = document.createElement('div');
		ruleRow.className = 'row';
		const ruleLabel = document.createElement('label');
		ruleLabel.textContent = 'Border rule';
		const ruleSel = document.createElement('select');
		for (let i = 0; i < BORDER_RULES.length; i++) {
			const opt = document.createElement('option');
			opt.value = i;
			opt.textContent = BORDER_RULES[i];
			ruleSel.append(opt);
		}
		ruleSel.value = Settings.borderRule;
		ruleSel.addEventListener('change', () => { Settings.borderRule = +ruleSel.value; });
		ruleRow.append(ruleLabel, ruleSel);
		host.append(ruleRow);
		// behavior lines, one per directed pair
		const bh = $('behavior');
		for (let slot = 0; slot < 6; slot++) {
			const owner = PAIRS[slot][0];
			const comp = PAIRS[slot][1];
			const line = document.createElement('div');
			line.className = 'bline';
			const tag = document.createElement('span');
			tag.className = 'btag';
			tag.textContent = NAMES[owner] + '→' + NAMES[comp];
			tag.style.color = ['#f66', '#6f6', '#66f'][owner];
			const share = document.createElement('input');
			share.type = 'range';
			share.min = 0;
			share.max = 100;
			share.step = 1;
			share.value = Settings.share[slot];
			share.addEventListener('input', () => Controls.shareEdit(slot, share));
			const move = document.createElement('input');
			move.type = 'checkbox';
			move.checked = !!Settings.move[slot];
			move.title = 'move by competitor gradient (open border ⇒ free pass)';
			move.addEventListener('change', () => { Settings.move[slot] = move.checked ? 1 : 0; });
			const atk = document.createElement('input');
			atk.type = 'checkbox';
			atk.checked = !!Settings.attack[slot];
			atk.title = 'attack';
			atk.addEventListener('change', () => { Settings.attack[slot] = atk.checked ? 1 : 0; });
			const ro = document.createElement('span');
			ro.className = 'bread';
			const bl = document.createElement('span');
			bl.className = 'bbord';
			line.append(tag, share, move, atk, ro, bl);
			bh.append(line);
			Controls.shareKnobs.push(share);
			Controls.moveBoxes.push(move);
			Controls.attackBoxes.push(atk);
			Controls.readouts.push(ro);
			Controls.borders.push(bl);
		}
		// paint picks
		const host2 = $('players');
		for (let p = 0; p < 3; p++) {
			const b = document.createElement('button');
			b.className = 'pick p' + p;
			b.textContent = NAMES[p];
			b.addEventListener('click', () => Controls.pick(p));
			host2.append(b);
			Controls.picks.push(b);
		}
		Controls.paintDot = document.createElement('span');
		Controls.paintDot.className = 'hint';
		host2.append(Controls.paintDot);
		// view buttons
		const vh = $('views');
		const modes = ['territory', 'defense', 'speed'];
		for (let m = 0; m < 3; m++) {
			const b = document.createElement('button');
			b.className = 'vbtn';
			b.textContent = modes[m];
			b.addEventListener('click', () => Controls.view(m));
			vh.append(b);
			Controls['vbtn' + m] = b;
		}
		Controls.view(0);
	},

	edit(def, input, val) {
		Settings[def.key] = +input.value;
		Controls.show(def, input, val);
	},

	show(def, input, val) {
		const v = Settings[def.key];
		val.textContent = v + def.unit;
		input.value = v;
	},

	// shares per owner sum to 100: editing one slider rebalances the other
	shareEdit(slot, input) {
		const owner = PAIRS[slot][0];
		const other = slot ^ 1;
		let v = +input.value;
		if (v < 0) v = 0;
		if (v > 100) v = 100;
		Settings.share[slot] = v;
		Settings.share[other] = 100 - v;
		Controls.shareKnobs[slot].value = v;
		Controls.shareKnobs[other].value = 100 - v;
	},

	pick(p) {
		Settings.paint = p;
		Controls.sync();
	},

	view(m) {
		View.mode = m;
		for (let i = 0; i < 3; i++) Controls['vbtn' + i].classList.toggle('on', i === m);
	},

	sync() {
		for (const k of Controls.knobs) Controls.show(k.def, k.input, k.val);
		for (let p = 0; p < 3; p++) Controls.picks[p].classList.toggle('on', Settings.paint === p);
		Controls.paintDot.textContent = 'paint: click map';
		$('pause').textContent = Settings.paused ? 'resume' : 'pause';
	},

	// per-pair readout: our avg amount in our border cells vs theirs, plus border length
	refresh() {
		for (let slot = 0; slot < 6; slot++) {
			const owner = PAIRS[slot][0];
			const comp = PAIRS[slot][1];
			const key = owner * 3 + comp;
			const edges = Field.edges[key];
			const near = Field.near[key];
			const ourAvg = near ? Field.nearSum[key] / near / FP_ONE : 0;
			const theirAvg = Field.near[comp * 3 + owner] ?
				Field.nearSum[comp * 3 + owner] / Field.near[comp * 3 + owner] / FP_ONE : 0;
			Controls.readouts[slot].textContent =
				ourAvg.toFixed(2) + ' ' + NAMES[owner] + ' vs ' + theirAvg.toFixed(2) + ' ' + NAMES[comp];
			Controls.borders[slot].textContent = edges + ' cells';
		}
	},
};
