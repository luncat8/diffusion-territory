// owns: combat losses — border cells bleed against foreign pigment
// edit for: loss rate law, ratio/defense bonus coefficients

// base loss is proportional to the amount present; the bigger side takes a
// percentage off (coefficient * (ratio - 1), so 2x ratio = 20% at the default
// coefficient), the defender takes the defender bonus off and the attacker
// pays it on top. relief and reaction maps divide the defender's loss, so
// values above 1 mean better defense and faster reaction. equal amounts and
// neutral maps therefore cancel to equal losses. a pair only bleeds when at
// least one side has attack enabled toward the other.
const Losses = {
	run(s) {
		const rate = s.lossRate;
		if (!rate) return;
		const v = Field.v;
		const dom = Field.dom;
		const defense = Maps.defense;
		const speed = Maps.speed;
		const coef = s.amountBonus / 100;
		const defend = s.defendBonus / 100;
		const th = s.threshold * FP_ONE;
		for (let i = 0, j = 0; i < Field.n; i++, j += 3) {
			const d = dom[i];
			if (d === NO_COLOR) continue;
			const own = v[j + d];
			if (own <= th) continue;
			let foreign = 0;
			let fighting = 0;
			for (let c = 0; c < 3; c++) {
				if (c === d) continue;
				foreign += v[j + c];
				if (s.attack[PAIR_IDX[d * 3 + c]] || s.attack[PAIR_IDX[c * 3 + d]]) fighting = 1;
			}
			if (foreign <= 0 || !fighting) continue;
			const ratio = own > foreign ? own / foreign : foreign / own;
			const bonus = coef * (ratio - 1);
			const defFactor = (1 - defend) / (defense[i] * speed[i]);
			const atkFactor = 1 + defend;
			const defLoss = own * rate / 100 * defFactor * (own > foreign ? 1 - bonus : 1);
			const atkLoss = foreign * rate / 100 * atkFactor * (foreign > own ? 1 - bonus : 1);
			v[j + d] -= defLoss | 0;
			for (let c = 0; c < 3; c++) {
				if (c === d) continue;
				const t = v[j + c];
				if (t > 0) v[j + c] -= atkLoss * (t / foreign) | 0;
			}
		}
	},
};

if (typeof module !== 'undefined') module.exports = { Losses };
