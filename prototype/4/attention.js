// owns: concentration movement — attraction fields, gradient migration, border seep
// edit for: emission/diffusion/fade rates, migration law, seep law

// each color's border facing a competitor emits an attraction field (scaled by
// that competitor's share slider); the field diffuses through non-emitter
// territory and fades, and the owner's pigment migrates up its gradient toward
// the border. sub-threshold pigment seeps across borders without reacting,
// feeding the same gradient, and fades to zero.
const Attention = {
	attn: null,
	seep: null,

	init(n) {
		this.attn = new Float32Array(n * 3);
		this.seep = new Float32Array(n * 3);
	},

	reset() {
		this.attn.fill(0);
		this.seep.fill(0);
	},

	emit(s) {
		const attn = this.attn;
		const dom = Field.dom;
		const w = Field.w;
		const h = Field.h;
		const share = s.share;
		const emit = s.attnEmit;
		if (!emit) return;
		for (let y = 0; y < h; y++) {
			const row = y * w;
			for (let x = 0; x < w; x++) {
				const i = row + x;
				const d = dom[i];
				if (d === NO_COLOR) continue;
				for (let dir = 0; dir < 4; dir++) {
					const nx = x + (dir === 0 ? 1 : dir === 1 ? -1 : 0);
					const ny = y + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
					if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
					const nb = dom[ny * w + nx];
					if (nb === NO_COLOR || nb === d) continue;
					const slot = PAIR_IDX[nb * 3 + d];
					const sh = share[slot < 0 ? 0 : slot];
					if (sh > 0) attn[i * 3 + d] += emit * sh / 100;
				}
			}
		}
	},

	diffuse(s) {
		const attn = this.attn;
		const dom = Field.dom;
		const w = Field.w;
		const h = Field.h;
		const k = s.attnDiffuse / 100 * 0.25;
		if (!k) return;
		for (let c = 0; c < 3; c++) {
			for (let y = 0; y < h; y++) {
				const row = y * w;
				for (let x = 0; x < w; x++) {
					const i = row + x;
					if (dom[i] === c) continue;
					const j = i * 3 + c;
					const cur = attn[j];
					if (cur === 0) continue;
					let out = 0;
					if (x + 1 < w && dom[i + 1] !== c) { attn[j + 3] += cur * k; out += cur * k; }
					if (x > 0 && dom[i - 1] !== c) { attn[j - 3] += cur * k; out += cur * k; }
					if (y + 1 < h && dom[i + w] !== c) { attn[j + w * 3] += cur * k; out += cur * k; }
					if (y > 0 && dom[i - w] !== c) { attn[j - w * 3] += cur * k; out += cur * k; }
					attn[j] = cur - out;
				}
			}
		}
	},

	move(s) {
		const attn = this.attn;
		const v = Field.v;
		const dom = Field.dom;
		const w = Field.w;
		const h = Field.h;
		const rate = s.moveRate / 100;
		if (!rate) return;
		for (let slot = 0; slot < 6; slot++) {
			if (!s.move[slot]) continue;
			const owner = PAIRS[slot][0];
			const target = PAIRS[slot][1];
			for (let y = 0; y < h; y++) {
				const row = y * w;
				for (let x = 0; x < w; x++) {
					const i = row + x;
					if (dom[i] !== owner) continue;
					const j = i * 3 + owner;
					const cur = v[j];
					if (cur <= 0) continue;
					const here = attn[i * 3 + target];
					let best = -1;
					let bestA = here;
					if (x + 1 < w && dom[i + 1] !== target) {
						const a = attn[(i + 1) * 3 + target];
						if (a > bestA) { bestA = a; best = i + 1; }
					}
					if (x > 0 && dom[i - 1] !== target) {
						const a = attn[(i - 1) * 3 + target];
						if (a > bestA) { bestA = a; best = i - 1; }
					}
					if (y + 1 < h && dom[i + w] !== target) {
						const a = attn[(i + w) * 3 + target];
						if (a > bestA) { bestA = a; best = i + w; }
					}
					if (y > 0 && dom[i - w] !== target) {
						const a = attn[(i - w) * 3 + target];
						if (a > bestA) { bestA = a; best = i - w; }
					}
					if (best < 0) continue;
					const grad = bestA - here;
					if (grad <= 0) continue;
					const amt = cur * rate * grad / (grad + 1);
					v[j] -= amt | 0;
					v[best * 3 + owner] += amt | 0;
				}
			}
		}
	},

	seepStep(s) {
		const seep = this.seep;
		const attn = this.attn;
		const v = Field.v;
		const dom = Field.dom;
		const w = Field.w;
		const h = Field.h;
		const th = s.threshold * FP_ONE;
		const rate = s.seepRate / 100;
		const fade = 1 - s.seepFade / 100;
		for (let i = 0, j = 0; i < Field.n; i++, j += 3) {
			for (let c = 0; c < 3; c++) {
				const cur = v[j + c];
				if (cur <= 0 || cur >= th) continue;
				const x = i % w;
				const y = (i / w) | 0;
				let best = -1;
				let bestV = Infinity;
				if (x > 0 && dom[i - 1] !== c) { const t = v[(i - 1) * 3 + c]; if (t < bestV) { bestV = t; best = i - 1; } }
				if (x + 1 < w && dom[i + 1] !== c) { const t = v[(i + 1) * 3 + c]; if (t < bestV) { bestV = t; best = i + 1; } }
				if (y > 0 && dom[i - w] !== c) { const t = v[(i - w) * 3 + c]; if (t < bestV) { bestV = t; best = i - w; } }
				if (y + 1 < h && dom[i + w] !== c) { const t = v[(i + w) * 3 + c]; if (t < bestV) { bestV = t; best = i + w; } }
				if (best < 0) continue;
				const amt = cur * rate;
				v[j + c] -= amt | 0;
				seep[best * 3 + c] += amt;
				attn[best * 3 + c] += amt * 0.01;
			}
		}
		// the film lands one frame later minus its transit fade, so crossings
		// build the gradient beyond the border instead of vanishing
		for (let i = 0; i < seep.length; i++) {
			const t = seep[i] * fade;
			const m = t | 0;
			v[i] += m;
			seep[i] = t - m;
		}
	},

	fade(s) {
		const attn = this.attn;
		const f = 1 - s.attnFade / 100;
		for (let i = 0; i < attn.length; i++) attn[i] *= f;
	},
};

if (typeof module !== 'undefined') module.exports = { Attention };
