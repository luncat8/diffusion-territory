// owns: gas-pressure equalization — masked multigrid V-cycle per color
// edit for: cycle counts, transfer strength, aggregation rule

const MG_RELAX = 0.85;
const MG_BOTTOM_SWEEPS = 30;
const MG_LEVEL_SWEEPS = 2;
const MG_FLAT_QUANTUM = 32;
const MG_CYCLES_AT_100 = 6;
// unowned space conducts weakly and frontier edges additionally cut the
// coarsening (a coarse node never mixes both sides), so territory holds its
// pressure and gas pools at the frontier instead of diluting over the map
const MG_WILD = 0.01;
// coarse nodes sum their fine edge weights, so conductance is the parallel-edge
// sum (the old su*sv/(su+sv) factor multiplied it by node size, which let the
// coarse solve bypass the frontier gate)
const MG_G = 0.5;

const Pressure = {
	w: 0,
	h: 0,
	hier: [null, null, null],
	snap: [null, null, null],
	age: [0, 0, 0],
	acc: null,
	xold: null,
	cycleAcc: 0,
	scratch: null,

	init(w, h) {
		this.w = w;
		this.h = h;
		this.hier = [null, null, null];
		this.snap = [null, null, null];
		this.age = [0, 0, 0];
		this.acc = [new Float64Array(w * h), new Float64Array(w * h), new Float64Array(w * h)];
		this.xold = [new Float64Array(w * h), new Float64Array(w * h), new Float64Array(w * h)];
		this.cycleAcc = 0;
		this.scratch = {};
	},

	// the field changed underneath the masks (clear), so drop all built state
	reset() {
		this.hier = [null, null, null];
		this.snap = [null, null, null];
		this.age = [0, 0, 0];
		this.cycleAcc = 0;
		for (const a of this.acc) a.fill(0);
		for (const a of this.xold) a.fill(0);
	},

	scratchFor(name, size, ctor) {
		const cur = this.scratch[name];
		if (cur && cur.length >= size) return cur;
		const arr = new ctor(size);
		this.scratch[name] = arr;
		return arr;
	},

	// a gas has no slowest mode: a local walk needs O(N^2) frames to carry a
	// gradient across the grid, the coarse levels carry it in one V-cycle.
	// the slider is a compute budget: 100 buys a full flatten per frame, a
	// fraction queues fractional cycles so weak settings cost almost nothing
	equalize(s) {
		const t = s.pressure / 100;
		if (t <= 0) return;
		this.refresh();
		const cost = this.cycleAcc + t * MG_CYCLES_AT_100;
		const cycles = cost | 0;
		this.cycleAcc = cost - cycles;
		if (!cycles) return;
		const v = Field.v;
		for (let c = 0; c < 3; c++) {
			const H = this.hier[c];
			if (!H) continue;
			this.solve(H, c, cycles, v);
		}
		Field.settle();
	},

	// masks change when dominance flips; rebuild a color's hierarchy only when
	// its mask drifted past a threshold or aged out. a stale hierarchy is safe:
	// solve re-homes any delta of a cell that left the mask, so mass never
	// crosses a border that closed after the build
	refresh() {
		const dom = Field.dom;
		const limit = dom.length / 64;
		for (let c = 0; c < 3; c++) {
			let mask = this.snap[c];
			if (mask) {
				let drift = 0;
				for (let i = 0; i < mask.length; i++) {
					const d = dom[i];
					if (mask[i] !== ((d === c || d === NO_COLOR) ? 1 : 0) && ++drift > limit) break;
				}
				if (drift <= limit && this.age[c]++ < 15) continue;
			} else {
				this.snap[c] = mask = new Uint8Array(dom.length);
			}
			for (let i = 0; i < mask.length; i++) { const d = dom[i]; mask[i] = (d === c || d === NO_COLOR) ? 1 : 0; }
			this.age[c] = 0;
			this.hier[c] = this.build(c);
		}
	},

	build(c) {
		const w = this.w;
		const h = this.h;
		const dom = Field.dom;
		const H = { idx: new Int32Array(w * h).fill(-1), cells: null, levels: [] };
		const gx = [];
		const gy = [];
		for (let i = 0; i < Field.n; i++) {
			const d = dom[i];
			if (d !== c && d !== NO_COLOR) continue;
			H.idx[i] = gx.length;
			gx.push(i % w);
			gy.push((i / w) | 0);
		}
		const n0 = gx.length;
		if (!n0) return null;
		const cells = new Int32Array(n0);
		for (let i = 0; i < H.idx.length; i++) if (H.idx[i] >= 0) cells[H.idx[i]] = i;
		H.cells = cells;
		let edgeCount = 0;
		for (let i = 0; i < Field.n; i++) {
			const u = H.idx[i];
			if (u < 0) continue;
			const x = i % w;
			if (x + 1 < w && H.idx[i + 1] >= 0) edgeCount++;
			if (i + w < Field.n && H.idx[i + w] >= 0) edgeCount++;
		}
		const eU = new Int32Array(edgeCount);
		const eV = new Int32Array(edgeCount);
		const eW = new Float64Array(edgeCount);
		const kind = new Uint8Array(edgeCount);
		const nodeOwn = new Uint8Array(n0);
		let ei = 0;
		for (let i = 0; i < Field.n; i++) {
			const u = H.idx[i];
			if (u < 0) continue;
			const x = i % w;
			const own = dom[i] === c;
			nodeOwn[u] = own ? 1 : 0;
			if (x + 1 < w) { const v2 = H.idx[i + 1]; if (v2 >= 0) { eU[ei] = u; eV[ei] = v2; const o2 = dom[i + 1] === c; eW[ei] = own && o2 ? 1 : MG_WILD; kind[ei] = own === o2 ? (own ? 0 : 1) : 2; ei++; } }
			if (i + w < Field.n) { const v2 = H.idx[i + w]; if (v2 >= 0) { eU[ei] = u; eV[ei] = v2; const o2 = dom[i + w] === c; eW[ei] = own && o2 ? 1 : MG_WILD; kind[ei] = own === o2 ? (own ? 0 : 1) : 2; ei++; } }
		}
		let lw = w, lh = h;
		let level = {
			sz: new Float64Array(n0).fill(1),
			gx: Int32Array.from(gx),
			gy: Int32Array.from(gy),
			eU,
			eV,
			eW,
			kind,
			nodeOwn,
			parent: null,
		};
		for (;;) {
			H.levels.push(level);
			this.finalize(level);
			if (lw === 1 && lh === 1) break;
			lw = Math.max(1, (lw + 1) >> 1);
			lh = Math.max(1, (lh + 1) >> 1);
			level = this.coarsen(level, lw, lh);
		}
		return H;
	},

	// 2x2 blocks with no internal edge split into components, so a wall that
	// runs through a block keeps the two sides on separate coarse nodes.
	// bucket sort + CSR adjacency: no maps, no per-node objects, all flat arrays
	coarsen(level, cw, ch) {
		const n = level.sz.length;
		const slots = cw * ch;
		const counts = this.scratchFor('counts', slots, Int32Array);
		counts.fill(0);
		const gx = level.gx, gy = level.gy;
		for (let i = 0; i < n; i++) counts[((gy[i] >> 1) * cw) + (gx[i] >> 1)]++;
		const offsets = this.scratchFor('offsets', slots + 1, Int32Array);
		for (let s = 0; s < slots; s++) offsets[s + 1] = offsets[s] + counts[s];
		const members = this.scratchFor('members', n, Int32Array);
		const cursor = this.scratchFor('cursor', slots, Int32Array);
		cursor.set(offsets.subarray(0, slots));
		for (let i = 0; i < n; i++) members[cursor[((gy[i] >> 1) * cw) + (gx[i] >> 1)]++] = i;
		const deg = this.scratchFor('deg', n, Int32Array);
		deg.fill(0);
		for (let e = 0; e < level.eU.length; e++) {
			if (level.kind[e] === 2) continue;
			deg[level.eU[e]]++; deg[level.eV[e]]++;
		}
		const adjOff = this.scratchFor('adjOff', n + 1, Int32Array);
		for (let i = 0; i < n; i++) adjOff[i + 1] = adjOff[i] + deg[i];
		const adjNode = this.scratchFor('adjNode', level.eU.length * 2, Int32Array);
		const acur = this.scratchFor('acur', n, Int32Array);
		acur.set(adjOff.subarray(0, n));
		for (let e = 0; e < level.eU.length; e++) {
			if (level.kind[e] === 2) continue;
			adjNode[acur[level.eU[e]]++] = level.eV[e];
			adjNode[acur[level.eV[e]]++] = level.eU[e];
		}
		const parent = new Int32Array(n).fill(-1);
		const inSlot = this.scratchFor('inSlot', n, Uint8Array);
		inSlot.fill(0);
		const seen = this.scratchFor('seen', n, Uint8Array);
		seen.fill(0);
		const stack = this.scratchFor('stack', n, Int32Array);
		const compArr = this.scratchFor('compArr', n, Int32Array);
		const nextGx = [], nextGy = [], nextSz = [], nextOwn = [];
		for (let s = 0; s < slots; s++) {
			const begin = offsets[s], end = offsets[s + 1];
			if (begin === end) continue;
			let anyOwn = 0;
			for (let i = begin; i < end; i++) anyOwn |= level.nodeOwn[members[i]];
			if (!anyOwn) continue;
			for (let i = begin; i < end; i++) inSlot[members[i]] = 1;
			const cgy = (s / cw) | 0, cgx = s - cgy * cw;
			for (let i = begin; i < end; i++) {
				const start = members[i];
				if (seen[start]) continue;
				let ns = 0, nc = 0, sz = 0;
				stack[ns++] = start;
				seen[start] = 1;
				while (ns) {
					const u = stack[--ns];
					compArr[nc++] = u;
					sz += level.sz[u];
					for (let a = adjOff[u]; a < adjOff[u + 1]; a++) {
						const nb = adjNode[a];
						if (seen[nb] || !inSlot[nb]) continue;
						seen[nb] = 1;
						stack[ns++] = nb;
					}
				}
				const pid = nextGx.length;
				let own = 0;
				for (let k = 0; k < nc; k++) own |= level.nodeOwn[compArr[k]];
				if (!own) continue;
				nextGx.push(cgx);
				nextGy.push(cgy);
				nextSz.push(sz);
				nextOwn.push(level.nodeOwn[start]);
				for (let k = 0; k < nc; k++) parent[compArr[k]] = pid;
			}
			for (let i = begin; i < end; i++) { inSlot[members[i]] = 0; seen[members[i]] = 0; }
		}
		// only territory-territory edges reach the coarse levels: wild space and
		// the frontier must not flatten at coarse speed (every level relaxes its
		// bottleneck edge at full rate), so all wild transfer stays in the fine sweeps
		const emap = new Map();
		for (let e = 0; e < level.eU.length; e++) {
			if (level.kind[e] !== 0) continue;
			const pu = parent[level.eU[e]];
			const pv = parent[level.eV[e]];
			if (pu === pv) continue;
			const a = pu < pv ? pu : pv;
			const b2 = pu < pv ? pv : pu;
			const key = a * 16777216 + b2;
			emap.set(key, (emap.get(key) || 0) + level.eW[e]);
		}
		const cU = [], cV = [], cW = [], cK = [];
		for (const [key, wt] of emap) {
			const a = (key / 16777216) | 0;
			const b2 = key % 16777216;
			cU.push(a);
			cV.push(b2);
			cW.push(wt);
			cK.push(nextOwn[a] === nextOwn[b2] ? (nextOwn[a] ? 0 : 1) : 2);
		}
		level.parent = parent;
		return {
			sz: Float64Array.from(nextSz),
			gx: Int32Array.from(nextGx),
			gy: Int32Array.from(nextGy),
			eU: Int32Array.from(cU),
			eV: Int32Array.from(cV),
			eW: Float64Array.from(cW),
			kind: Uint8Array.from(cK),
			nodeOwn: Uint8Array.from(nextOwn),
			parent: null,
		};
	},

	// smoother damping in the sz-metric; walls make some nodes degree 1, an
	// isolated node gets k = 0 instead of a division by zero
	finalize(level) {
		const n = level.sz.length;
		const coeff = this.scratchFor('coeff', n, Float64Array);
		coeff.fill(0);
		for (let e = 0; e < level.eU.length; e++) {
			const u = level.eU[e], v = level.eV[e];
			const g = level.eW[e] * MG_G;
			coeff[u] += g;
			coeff[v] += g;
		}
		let mc = 0;
		for (let i = 0; i < n; i++) { const q = coeff[i] / level.sz[i]; if (q > mc) mc = q; }
		// cap the step at MG_RELAX: when the strongest cell is itself weak-linked
		// (lone paint dot in wild space), 0.85/mc would relax weak edges at
		// full speed and instantly flatten what should ooze slowly
		level.k = mc > 1 / MG_RELAX ? MG_RELAX / mc : mc > 0 ? MG_RELAX : 0;
		level.ax = new Float64Array(n);
		level.x = new Float64Array(n);
		level.xold = new Float64Array(n);
		level.rxs = new Float64Array(n);
		level.snap = new Float64Array(n);
	},

	// edge flows cancel pairwise, so every sweep keeps Σ sz·x fixed to the quantum
	sweep(H, l, x, sweeps) {
		const lv = H.levels[l];
		for (let s = 0; s < sweeps; s++) {
			const ax = lv.ax;
			ax.fill(0);
			for (let e = 0; e < lv.eU.length; e++) {
				const u = lv.eU[e], v = lv.eV[e];
				const g = lv.eW[e] * MG_G;
				const fl = g * (x[u] - x[v]);
				ax[u] += fl;
				ax[v] -= fl;
			}
			for (let i = 0; i < lv.sz.length; i++) x[i] -= lv.k * ax[i] / lv.sz[i];
		}
	},

	// size-weighted average restriction; mass is preserved by construction
	restrict(H, l, x) {
		const lv = H.levels[l];
		const coarse = H.levels[l + 1];
		const out = coarse.x;
		out.fill(0);
		const acc = lv.rxs;
		acc.fill(0);
		for (let i = 0; i < lv.sz.length; i++) {
			const p = lv.parent[i];
			if (p < 0) continue;
			out[p] += x[i] * lv.sz[i];
			acc[p] += lv.sz[i];
		}
		for (let i = 0; i < out.length; i++) if (acc[i] > 0) out[i] /= acc[i];
	},

	vcycle(H, l, x) {
		const lv = H.levels[l];
		const top = H.levels.length - 1;
		if (l === top) {
			this.sweep(H, l, x, MG_BOTTOM_SWEEPS);
			return;
		}
		this.sweep(H, l, x, MG_LEVEL_SWEEPS);
		const coarse = H.levels[l + 1];
		this.restrict(H, l, x);
		const cx = coarse.x;
		const cxo = coarse.xold;
		for (let i = 0; i < cx.length; i++) cxo[i] = cx[i];
		this.vcycle(H, l + 1, cx);
		for (let i = 0; i < lv.sz.length; i++) {
			const p = lv.parent[i];
			if (p >= 0) x[i] += cx[p] - cxo[p];
		}
		this.sweep(H, l, x, MG_LEVEL_SWEEPS);
	},

	solve(H, c, cycles, v) {
		const lv = H.levels[0];
		const xold = this.xold[c];
		const x = lv.x;
		const snap = lv.snap;
		const cells = H.cells;
		let any = 0;
		for (let i = 0; i < lv.sz.length; i++) {
			const val = v[cells[i] * 3 + c];
			x[i] = val;
			xold[i] = val;
			any |= val;
		}
		if (!any) return; // an all-zero channel is already flat
		for (let cycle = 0; cycle < cycles; cycle++) {
			for (let i = 0; i < lv.sz.length; i++) snap[i] = x[i];
			this.vcycle(H, 0, x);
			let maxDelta = 0;
			for (let i = 0; i < lv.sz.length; i++) {
				const d = x[i] - snap[i];
				const ad = d < 0 ? -d : d;
				if (ad > maxDelta) maxDelta = ad;
			}
			if (maxDelta < MG_FLAT_QUANTUM) break;
		}
		const acc = this.acc[c];
		const dom = Field.dom;
		let sum = 0;
		let rehome = 0;
		let arg = -1, argV = 0;
		for (let i = 0; i < lv.sz.length; i++) {
			const cell = cells[i];
			const j = cell * 3 + c;
			const want = x[i] - xold[i] + acc[cell];
			const m = want | 0;
			acc[cell] = want - m;
			const d = dom[cell];
			if (d !== c && d !== NO_COLOR) { rehome += m; acc[cell] = 0; continue; }
			v[j] += m;
			sum += m;
			if (v[j] > argV) { argV = v[j]; arg = cell; }
		}
		// rounding leftover and stale-mask re-homes go to the richest in-mask
		// cell, so the net field change stays exactly zero
		if (arg < 0 && (sum || rehome)) arg = cells[0];
		if (arg >= 0) v[arg * 3 + c] += rehome - sum;
	},
};

if (typeof module !== 'undefined') module.exports = { Pressure };
