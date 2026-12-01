// owns: source cells and the color they inject, plus per-cell spawn
// edit for: paint rules, inject rate, spawn laws, budget limits

const Source = {
	room: new Float64Array(3),
	want: new Float64Array(3),

	paint(x, y, player, on) {
		const i = y * Field.w + x;
		const bit = 1 << player;
		Field.src[i] = on ? Field.src[i] | bit : Field.src[i] & ~bit;
	},

	// a source plus a small heap, so the map shows a gradient before mass builds up
	seed(x, y, player) {
		Source.paint(x, y, player, 1);
		for (let dy = -2; dy <= 2; dy++) {
			for (let dx = -2; dx <= 2; dx++) {
				const step = 3 - Math.max(Math.abs(dx), Math.abs(dy));
				if (step <= 0) continue;
				Field.v[((y + dy) * Field.w + (x + dx)) * 3 + player] = step * 60 * FP_ONE;
			}
		}
	},

	inject(s) {
		const rate = s.sourceRate * FP_ONE;
		if (!rate) return;
		const v = Field.v;
		const src = Field.src;
		const cap = Field.cap;
		const total = Field.total;
		const budget = Field.budget;
		const room = Source.room;
		room[0] = budget[0] - total[0];
		room[1] = budget[1] - total[1];
		room[2] = budget[2] - total[2];
		for (let i = 0, j = 0; i < Field.n; i++, j += 3) {
			const mask = src[i];
			if (!mask) continue;
			for (let p = 0; p < 3; p++) {
				if (!(mask & (1 << p))) continue;
				if (room[p] <= 0) continue;
				let add = rate;
				if (add > room[p]) add = room[p];
				const head = (cap[p] || CAP_MAX * FP_ONE) - v[j + p];
				if (head <= 0) continue;
				if (add > head) add = head;
				v[j + p] += add;
				room[p] -= add;
				total[p] += add;
			}
		}
	},

	demand(s, amount, capEff, thr) {
		if (amount <= thr || amount >= capEff) return 0;
		const rate = s.spawnRate * FP_ONE;
		if (s.spawnMode === 1) {
			const add = rate * amount / capEff;
			const head = capEff - amount;
			return add > head ? head : add;
		}
		if (s.spawnMode === 2) {
			const span = capEff - thr;
			if (span <= 0) return 0;
			const add = rate * 4 * (amount - thr) * (capEff - amount) / (span * span);
			if (add < 0) return 0;
			const head = capEff - amount;
			return add > head ? head : add;
		}
		const head = capEff - amount;
		return rate > head ? head : rate;
	},

	spawn(s) {
		const rate = s.spawnRate;
		if (!rate) return;
		const v = Field.v;
		const dom = Field.dom;
		const cap = Field.cap;
		const total = Field.total;
		const budget = Field.budget;
		const thr = s.spawnThreshold * FP_ONE;
		const only = s.spawnTerritoryOnly;
		const want = Source.want;
		want[0] = 0; want[1] = 0; want[2] = 0;
		const capEff = [0, 0, 0];
		for (let p = 0; p < 3; p++) capEff[p] = cap[p] || CAP_MAX * FP_ONE;
		for (let i = 0, j = 0; i < Field.n; i++, j += 3) {
			for (let p = 0; p < 3; p++) {
				if (only && dom[i] !== p) continue;
				const d = Source.demand(s, v[j + p], capEff[p], thr);
				if (d > 0) want[p] += d;
			}
		}
		const room = [0, 0, 0];
		for (let p = 0; p < 3; p++) {
			room[p] = budget[p] - total[p];
			if (room[p] < 0) room[p] = 0;
			if (room[p] > want[p]) room[p] = want[p];
		}
		const left = [0, 0, 0];
		for (let p = 0; p < 3; p++) left[p] = room[p];
		for (let i = 0, j = 0; i < Field.n; i++, j += 3) {
			for (let p = 0; p < 3; p++) {
				if (only && dom[i] !== p) continue;
				const d = Source.demand(s, v[j + p], capEff[p], thr);
				if (d <= 0) continue;
				if (left[p] <= 0) continue;
				const last = want[p] - (room[p] - left[p]) <= d;
				let add;
				if (last) add = left[p];
				else add = (d * left[p] / want[p]) | 0;
				if (add <= 0) continue;
				if (add > left[p]) add = left[p];
				v[j + p] += add;
				left[p] -= add;
				total[p] += add;
			}
		}
	},
};

if (typeof module !== 'undefined') module.exports = { Source };
