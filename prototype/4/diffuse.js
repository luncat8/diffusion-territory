// owns: motion kernels — Brownian cell exchange, diffusion flux, depletion
// edit for: scheme, stability limit, edge rules

const Diffuse = {
	// parity pairing swaps every cell at most once per pass, so one cell cannot
	// travel far in a single frame and no second buffer is needed
	brownian(s) {
		const prob = s.brownian * 10;
		if (prob <= 0) return;
		const v = Field.v;
		const dom = Field.dom;
		const w = Field.w;
		const h = Field.h;
		const block = s.blockForeign;
		let rnd = Field.rnd;
		for (let y = 0; y < h; y++) {
			const row = y * w;
			for (let x = (y & 1) ? 0 : 1; x < w; x += 2) {
				const a = row + x;
				rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5;
				if ((rnd >>> 0) % 1000 >= prob) continue;
				const dir = (rnd >>> 20) & 3;
				let bx = x;
				let by = y;
				if (dir < 2) bx += dir === 0 ? 1 : -1;
				else by += dir === 2 ? 1 : -1;
				if (bx < 0) bx = 1;
				else if (bx >= w) bx = w - 2;
				if (by < 0) by = 1;
				else if (by >= h) by = h - 2;
				if (bx < 0 || by < 0) continue;
				const b = by * w + bx;
				if (block && dom[a] !== NO_COLOR && dom[b] !== NO_COLOR && dom[a] !== dom[b]) continue;
				const ja = a * 3;
				const jb = b * 3;
				if (v[ja] === v[jb] && v[ja + 1] === v[jb + 1] && v[ja + 2] === v[jb + 2]) continue;
				let t = v[ja]; v[ja] = v[jb]; v[jb] = t;
				t = v[ja + 1]; v[ja + 1] = v[jb + 1]; v[jb + 1] = t;
				t = v[ja + 2]; v[ja + 2] = v[jb + 2]; v[jb + 2] = t;
			}
		}
		Field.rnd = rnd | 0;
	},

	// one flux per edge applied to both ends: exactly conservative, k <= 0.25
	// keeps the 4-neighbour update stable. a rounded flux of zero is replaced by
	// one quantum towards the low side: without that, quantisation makes a
	// staircase a fixed point and the gradient freezes short of flat.
	diffusion(s) {
		if (s.diffusion <= 0) return;
		const k = Math.max(1, Math.round(s.diffusion * 64 / 100));
		const v = Field.v;
		const o = Field.nxt;
		const w = Field.w;
		const h = Field.h;
		const dom = Field.dom;
		const cap = Field.cap;
		const block = s.blockForeign;
		const cut = block ? 0 : (k * s.foreignRate / 100) | 0;
		const trickK = (k * s.trickleRate / 100) | 0;
		const thr = s.reactionThreshold * FP_ONE;
		const driftCoeff = s.attractionDrift / 100;
		o.set(v);
		for (let y = 0; y < h; y++) {
			const row = y * w;
			for (let x = 0; x < w; x++) {
				const a = row + x;
				for (let d = 0; d < 2; d++) {
					if (d === 0 ? x + 1 >= w : y + 1 >= h) continue;
					const b = d === 0 ? a + 1 : a + w;
					const ja = a * 3;
					const jb = b * 3;
					const da = dom[a];
					const db = dom[b];
					for (let c = 0; c < 3; c++) {
						const va = v[ja + c];
						const vb = v[jb + c];
						const diff = va - vb;
						let f = 0;
						if (diff) {
							const dDom = diff > 0 ? da : db;
							const rDom = diff > 0 ? db : da;
							const donorAmt = diff > 0 ? va : vb;
							let kk = k;
							let blocked = false;
							if (rDom !== NO_COLOR && rDom !== c) {
								if (dDom === c || dDom === NO_COLOR) {
									const q = rDom;
									const open = s.isAttack[c][q] && s.borderOpen[c][q];
									if (!open) {
										if (donorAmt > 0 && donorAmt < thr) {
											kk = trickK;
											if (!kk) blocked = true;
										} else if (block) blocked = true;
										else {
											kk = cut;
											if (!kk) blocked = true;
										}
									}
								} else if (dDom !== rDom) {
									if (block) blocked = true;
									else {
										kk = cut;
										if (!kk) blocked = true;
									}
								}
							}
							if (!blocked) {
								f = (diff * kk + FP_HALF) >> FP;
								if (!f) f = diff > 0 ? 1 : -1;
							}
						}
						if (driftCoeff > 0 && (da === c || da === NO_COLOR) && (db === c || db === NO_COLOR)) {
							for (let q = 0; q < 3; q++) {
								if (q === c) continue;
								if (!s.isMove[c][q]) continue;
								const g = Attraction.grad(c * 3 + q, a, b);
								if (!g) continue;
								const donorAmt = g > 0 ? va : vb;
								if (donorAmt <= 0) continue;
								let drift = driftCoeff * g * donorAmt;
								const maxDrift = donorAmt / 4;
								if (drift > maxDrift) drift = maxDrift;
								else if (drift < -maxDrift) drift = -maxDrift;
								f += (drift + (drift > 0 ? 0.5 : -0.5)) | 0;
							}
						}
						if (!f) continue;
						const cp = cap[c];
						if (cp) {
							const room = f > 0 ? cp - vb : cp - va;
							if (f > 0) f = f > room ? (room > 0 ? room : 0) : f;
							else f = -f > room ? (room > 0 ? -room : 0) : f;
							if (!f) continue;
						}
						o[ja + c] -= f;
						o[jb + c] += f;
					}
				}
			}
		}
		Field.v = o;
		Field.nxt = v;
		Field.settle();
	},

	trickleFade(s) {
		const fade = s.trickleFade / 100;
		if (fade <= 0) return;
		const thr = s.reactionThreshold * FP_ONE;
		const v = Field.v;
		const dom = Field.dom;
		for (let i = 0, j = 0; i < Field.n; i++, j += 3) {
			const d = dom[i];
			if (d === NO_COLOR) continue;
			for (let c = 0; c < 3; c++) {
				if (c === d) continue;
				const amt = v[j + c];
				if (amt <= 0 || amt >= thr) continue;
				v[j + c] = (amt * (1 - fade)) | 0;
			}
		}
	},

	deplete(s) {
		const d = s.depletion * FP_ONE;
		if (!d) return;
		const v = Field.v;
		for (let j = 0; j < v.length; j++) {
			const val = v[j] - d;
			v[j] = val > 0 ? val : 0;
		}
	},
};

if (typeof module !== 'undefined') module.exports = { Diffuse };
