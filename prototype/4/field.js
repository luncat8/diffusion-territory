// owns: the cell grid — fixed point storage, dominance/border analysis, pair border stats
// edit for: grid size, fixed point bits, border rule

const FP = 12;
const FP_ONE = 1 << FP;
const FP_HALF = 1 << (FP - 1);
const NO_COLOR = 3;
const CELL_MAX = 255 << FP;

const Field = {
	w: 0,
	h: 0,
	n: 0,
	v: null,
	dom: null,
	owned: new Int32Array(3),
	total: new Float64Array(3),
	// per directed slot owner*3+neighbor: contact edge count (symmetric) and the
	// owner's pigment sum over its border cells facing that neighbor
	edges: new Int32Array(9),
	near: new Int32Array(9),
	nearSum: new Float64Array(9),

	init(w, h) {
		this.w = w;
		this.h = h;
		this.n = w * h;
		this.v = new Int32Array(this.n * 3);
		this.dom = new Uint8Array(this.n);
		this.reset();
	},

	reset() {
		this.v.fill(0);
		this.dom.fill(NO_COLOR);
		this.owned.fill(0);
		this.total.fill(0);
		this.edges.fill(0);
		this.near.fill(0);
		this.nearSum.fill(0);
	},

	// dominance decides borders: dominant = current rule (strictly largest color
	// above threshold), majority = more than half of the cell total; below the
	// threshold a cell is uncontrolled no matter the rule
	analyze(s) {
		const v = this.v;
		const dom = this.dom;
		const owned = this.owned;
		const total = this.total;
		const th = s.threshold * FP_ONE;
		const majority = s.borderRule === 1;
		owned.fill(0);
		total.fill(0);
		for (let i = 0, j = 0; i < this.n; i++, j += 3) {
			const r = v[j], g = v[j + 1], b = v[j + 2];
			total[0] += r; total[1] += g; total[2] += b;
			let c = NO_COLOR;
			if (majority) {
				const sum = r + g + b;
				if (r >= th && r + r > sum) c = 0;
				else if (g >= th && g + g > sum) c = 1;
				else if (b >= th && b + b > sum) c = 2;
			} else {
				if (r >= th && r > g && r > b) c = 0;
				else if (g >= th && g > r && g > b) c = 1;
				else if (b >= th && b > r && b > g) c = 2;
			}
			dom[i] = c;
			if (c !== NO_COLOR) owned[c]++;
		}
		this.borders();
	},

	borders() {
		const v = this.v;
		const dom = this.dom;
		const edges = this.edges;
		const near = this.near;
		const nearSum = this.nearSum;
		edges.fill(0);
		near.fill(0);
		nearSum.fill(0);
		for (let y = 0; y < this.h; y++) {
			const row = y * this.w;
			for (let x = 0; x < this.w; x++) {
				const a = row + x;
				const da = dom[a];
				if (da === NO_COLOR) continue;
				for (let d = 0; d < 2; d++) {
					if (d === 0 ? x + 1 >= this.w : y + 1 >= this.h) continue;
					const b = d === 0 ? a + 1 : a + this.w;
					const db = dom[b];
					if (db === NO_COLOR || db === da) continue;
					edges[da * 3 + db]++;
					edges[db * 3 + da]++;
					near[da * 3 + db]++;
					nearSum[da * 3 + db] += v[a * 3 + da];
					near[db * 3 + da]++;
					nearSum[db * 3 + da] += v[b * 3 + db];
				}
			}
		}
	},

	// a cell can end a step a few quanta below zero; keep that debt in place and
	// hand anything deeper to the richest neighbour, so mass stays exact
	settle() {
		const v = this.v;
		const w = this.w;
		const h = this.h;
		for (let i = 0, j = 0; i < this.n; i++, j += 3) {
			for (let c = 0; c < 3; c++) {
				const debt = v[j + c];
				if (debt > -FP_ONE) continue;
				const x = i % w;
				const y = (i / w) | 0;
				let best = -1;
				let bestV = 0;
				if (x > 0) { const t = v[(i - 1) * 3 + c]; if (t > bestV) { bestV = t; best = i - 1; } }
				if (x + 1 < w) { const t = v[(i + 1) * 3 + c]; if (t > bestV) { bestV = t; best = i + 1; } }
				if (y > 0) { const t = v[(i - w) * 3 + c]; if (t > bestV) { bestV = t; best = i - w; } }
				if (y + 1 < h) { const t = v[(i + w) * 3 + c]; if (t > bestV) { bestV = t; best = i + w; } }
				if (best < 0) continue;
				v[j + c] = 0;
				v[best * 3 + c] += debt;
			}
		}
	},

	sample(x, y, out) {
		const i = y * this.w + x;
		const j = i * 3;
		const v = this.v;
		for (let c = 0; c < 3; c++) {
			const val = v[j + c];
			out[c] = val > 0 ? val >> FP : 0;
			out[c + 3] = val > 0 ? val & (FP_ONE - 1) : 0;
		}
		out[6] = this.dom[i];
	},
};

if (typeof module !== 'undefined') module.exports = { Field, FP, FP_ONE, FP_HALF, NO_COLOR, CELL_MAX };
