// owns: the two advantage maps — relief defense and reaction speed
// edit for: noise shape, value range, seeds

const MAP_LO = 0.5;
const MAP_HI = 1.5;

const Maps = {
	defense: null,
	speed: null,

	build(w, h) {
		this.defense = Maps.blend(Maps.noise(w, h, 2463534242, 16), Maps.noise(w, h, 1013904223, 8), 0.65);
		this.speed = Maps.blend(Maps.noise(w, h, 3624370637, 16), Maps.noise(w, h, 668265263, 8), 0.65);
		Maps.fit(this.defense);
		Maps.fit(this.speed);
	},

	// lattice value noise, bilinear inside cells; setup-time only
	noise(w, h, seed, cell) {
		const cols = (((w - 1) / cell) | 0) + 2;
		const rows = (((h - 1) / cell) | 0) + 2;
		const lattice = new Float32Array(cols * rows);
		let rnd = seed | 0;
		for (let i = 0; i < lattice.length; i++) {
			rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5;
			lattice[i] = (rnd >>> 0) / 4294967295;
		}
		const out = new Float32Array(w * h);
		for (let y = 0; y < h; y++) {
			const gy = y / cell;
			const y0 = gy | 0;
			const fy = gy - y0;
			const r0 = y0 * cols;
			const r1 = r0 + cols;
			for (let x = 0; x < w; x++) {
				const gx = x / cell;
				const x0 = gx | 0;
				const fx = gx - x0;
				const top = lattice[r0 + x0] + (lattice[r0 + x0 + 1] - lattice[r0 + x0]) * fx;
				const bot = lattice[r1 + x0] + (lattice[r1 + x0 + 1] - lattice[r1 + x0]) * fx;
				out[y * w + x] = top + (bot - top) * fy;
			}
		}
		return out;
	},

	blend(a, b, wa) {
		const out = new Float32Array(a.length);
		for (let i = 0; i < out.length; i++) out[i] = a[i] * wa + b[i] * (1 - wa);
		return out;
	},

	// stretch to the rule range so both maps use the full 0.5..1.5
	fit(map) {
		let lo = Infinity;
		let hi = -Infinity;
		for (let i = 0; i < map.length; i++) {
			const t = map[i];
			if (t < lo) lo = t;
			if (t > hi) hi = t;
		}
		const span = hi > lo ? hi - lo : 1;
		for (let i = 0; i < map.length; i++) map[i] = MAP_LO + (map[i] - lo) / span * (MAP_HI - MAP_LO);
	},
};

if (typeof module !== 'undefined') module.exports = { Maps, MAP_LO, MAP_HI };
