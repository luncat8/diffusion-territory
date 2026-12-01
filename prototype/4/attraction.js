// owns: per-competitor attraction fields — emission, diffusion, fade, drift
// edit for: emission rate, diffusion domain, drift normalisation

const Attraction = {
	fields: [null, null, null, null, null, null, null, null, null],
	next: [null, null, null, null, null, null, null, null, null],

	init(w, h) {
		const n = w * h;
		for (let i = 0; i < 9; i++) {
			this.fields[i] = new Float32Array(n);
			this.next[i] = new Float32Array(n);
		}
	},

	reset() {
		for (let i = 0; i < 9; i++) {
			this.fields[i].fill(0);
			this.next[i].fill(0);
		}
	},

	emit(s) {
		const dom = Field.dom;
		const w = Field.w;
		const h = Field.h;
		const target = s.target;
		const emit = s.attractionEmit;
		if (!emit) return;
		for (let p = 0; p < 3; p++) {
			for (let q = 0; q < 3; q++) {
				if (p === q) continue;
				const rate = target[p][q] / 100 * emit;
				if (!rate) continue;
				const f = this.fields[p * 3 + q];
				for (let y = 0; y < h; y++) {
					const row = y * w;
					for (let x = 0; x < w; x++) {
						const a = row + x;
						if (dom[a] !== p) continue;
						if (x + 1 < w && dom[a + 1] === q) f[a] += rate;
						if (x > 0 && dom[a - 1] === q) f[a] += rate;
						if (y + 1 < h && dom[a + w] === q) f[a] += rate;
						if (y > 0 && dom[a - w] === q) f[a] += rate;
					}
				}
			}
		}
	},

	diffuse(s) {
		const k = s.attractionDiffusion / 100;
		if (k <= 0) return;
		const fade = 1 - s.attractionFade / 100;
		const dom = Field.dom;
		const w = Field.w;
		const h = Field.h;
		for (let p = 0; p < 3; p++) {
			for (let q = 0; q < 3; q++) {
				if (p === q) continue;
				const idx = p * 3 + q;
				const f = this.fields[idx];
				const o = this.next[idx];
				o.set(f);
				for (let y = 0; y < h; y++) {
					const row = y * w;
					for (let x = 0; x < w; x++) {
						const a = row + x;
						const da = dom[a];
						if (da !== p && da !== NO_COLOR) continue;
						const va = f[a];
						if (x + 1 < w) {
							const b = a + 1;
							const db = dom[b];
							if (db === p || db === NO_COLOR) {
								const fl = (va - f[b]) * k;
								o[a] -= fl;
								o[b] += fl;
							}
						}
						if (y + 1 < h) {
							const b = a + w;
							const db = dom[b];
							if (db === p || db === NO_COLOR) {
								const fl = (va - f[b]) * k;
								o[a] -= fl;
								o[b] += fl;
							}
						}
					}
				}
				for (let i = 0; i < f.length; i++) f[i] = o[i] * fade;
			}
		}
	},

	// normalised gradient across one edge, bounded to -1..1
	grad(idx, a, b) {
		const f = this.fields[idx];
		const fa = f[a];
		const fb = f[b];
		return (fb - fa) / (1 + fa + fb);
	},
};

if (typeof module !== 'undefined') module.exports = { Attraction };
