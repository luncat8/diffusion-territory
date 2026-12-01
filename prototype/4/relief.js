// owns: static relief fields — seeded value noise, feature splats, ramp
// edit for: noise octaves, splat counts, storyline mapping

const Relief = {
	def: null,
	react: null,
	rnd: 1,

	init(w, h) {
		this.def = new Float32Array(w * h);
		this.react = new Float32Array(w * h);
	},

	reset(seed) {
		const w = Field.w;
		const h = Field.h;
		const n = Field.n;
		const def = this.def;
		const react = this.react;
		const noiseDef = new Float32Array(n);
		const noiseReact = new Float32Array(n);
		this.noise(w, h, seed, noiseDef);
		this.noise(w, h, (seed * 2654435761 + 1013904223) | 0, noiseReact);
		for (let i = 0; i < n; i++) {
			def[i] = 0.8 + 0.4 * noiseDef[i];
			react[i] = 0.8 + 0.4 * noiseReact[i];
		}
		this.rnd = (seed * 1103515245 + 12345) | 0;
		this.splat(def, 8, 4, 6, 0.25);
		this.splat(def, 12, 6, 8, 0.20);
		this.splat(def, 4, 3, 5, 0.30);
		this.splat(def, 3, 5, 7, 0.30);
		this.splat(def, 6, 2, 4, 0.30);
		this.splat(def, 10, 5, 8, -0.25);
		this.splat(def, 6, 4, 6, -0.20);
		this.splat(def, 4, 3, 5, -0.20);
		this.splat(def, 4, 3, 5, -0.20);
		this.splat(def, 8, 2, 4, -0.20);
		this.splatReact(react, 6, 4, 6, 0.20);
		this.splatReact(react, 4, 3, 5, 0.20);
		this.splatReact(react, 8, 2, 4, 0.20);
		this.splatReact(react, 4, 3, 5, 0.20);
		this.splatReact(react, 4, 3, 5, -0.20);
		this.splatReact(react, 6, 2, 4, -0.20);
		for (let i = 0; i < n; i++) {
			if (def[i] < 0.5) def[i] = 0.5;
			else if (def[i] > 1.5) def[i] = 1.5;
			if (react[i] < 0.5) react[i] = 0.5;
			else if (react[i] > 1.5) react[i] = 1.5;
		}
	},

	rand() {
		let x = this.rnd;
		x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
		this.rnd = x | 0;
		return (x >>> 0) / 4294967296;
	},

	noise(w, h, seed, out) {
		const sizes = [8, 16, 32, 64];
		const weights = [1, 0.5, 0.25, 0.125];
		let wsum = 0;
		for (let o = 0; o < 4; o++) wsum += weights[o];
		const lat = [];
		for (let o = 0; o < 4; o++) {
			const s = sizes[o];
			const g = new Float32Array(s * s);
			let x = (seed + o * 7919) | 0;
			if (!x) x = 1;
			for (let i = 0; i < g.length; i++) {
				x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
				g[i] = (x >>> 0) / 4294967296;
			}
			lat.push(g);
		}
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				let acc = 0;
				for (let o = 0; o < 4; o++) {
					const s = sizes[o];
					const g = lat[o];
					const fx = x / w * s;
					const fy = y / h * s;
					const x0 = fx | 0;
					const y0 = fy | 0;
					const tx = fx - x0;
					const ty = fy - y0;
					const x1 = x0 + 1 < s ? x0 + 1 : x0;
					const y1 = y0 + 1 < s ? y0 + 1 : y0;
					const a = g[y0 * s + x0];
					const b = g[y0 * s + x1];
					const c = g[y1 * s + x0];
					const d = g[y1 * s + x1];
					const top = a + (b - a) * tx;
					const bot = c + (d - c) * tx;
					acc += weights[o] * (top + (bot - top) * ty);
				}
				out[y * w + x] = acc / wsum;
			}
		}
	},

	splat(field, count, rMin, rMax, bias) {
		const w = Field.w;
		const h = Field.h;
		for (let k = 0; k < count; k++) {
			const cx = (this.rand() * w) | 0;
			const cy = (this.rand() * h) | 0;
			const r = rMin + ((this.rand() * (rMax - rMin + 1)) | 0);
			for (let dy = -r; dy <= r; dy++) {
				for (let dx = -r; dx <= r; dx++) {
					if (dx * dx + dy * dy > r * r) continue;
					const x = cx + dx;
					const y = cy + dy;
					if (x < 0 || y < 0 || x >= w || y >= h) continue;
					field[y * w + x] += bias;
				}
			}
		}
	},

	splatReact(field, count, rMin, rMax, bias) {
		this.splat(field, count, rMin, rMax, bias);
	},

	// diverging ramp: dark blue 0.5 -> black 1.0 -> warm white 1.5
	ramp(v, out, p) {
		if (v < 1) {
			const t = (v - 0.5) / 0.5;
			out[p] = (20 + t * 20) | 0;
			out[p + 1] = (20 + t * 20) | 0;
			out[p + 2] = (60 + t * 60) | 0;
		} else {
			const t = (v - 1) / 0.5;
			out[p] = (40 + t * 215) | 0;
			out[p + 1] = (40 + t * 215) | 0;
			out[p + 2] = (40 + t * 215) | 0;
		}
	},
};

if (typeof module !== 'undefined') module.exports = { Relief };
