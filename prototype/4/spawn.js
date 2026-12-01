// owns: territory production — owned cells grow their own color
// edit for: growth modes, rate law

const Spawn = {
	run(s) {
		const rate = s.spawnRate * FP_ONE;
		if (!rate) return;
		const v = Field.v;
		const dom = Field.dom;
		const th = s.threshold * FP_ONE;
		const mode = s.spawnMode;
		for (let i = 0, j = 0; i < Field.n; i++, j += 3) {
			const d = dom[i];
			if (d === NO_COLOR) continue;
			const cur = v[j + d];
			if (cur <= th) continue;
			let add;
			if (mode === 0) add = rate;
			else {
				const t = cur / CELL_MAX;
				add = mode === 1 ? rate * t : rate * t * t * (3 - 2 * t);
				add |= 0;
				// quantisation must never freeze growth near the threshold
				if (!add) add = 1;
			}
			const head = CELL_MAX - cur;
			if (add > head) add = head;
			if (add > 0) v[j + d] += add;
		}
	},
};

if (typeof module !== 'undefined') module.exports = { Spawn };
