// owns: asymmetric losses — amount ratio, attacker/defender, relief, carry
// edit for: loss factors, relief scaling, fractional accumulation

const React = {
	carry: null,

	init(w, h) {
		this.carry = new Float64Array(w * h * 3);
	},

	reset() {
		this.carry.fill(0);
	},

	// one pair draw: returns loss for a and b via out[0], out[1]
	pair(s, a, b, pa, pb, cell, out) {
		if (a <= 0 || b <= 0) { out[0] = 0; out[1] = 0; return; }
		const thr = s.reactionThreshold * FP_ONE;
		if (a < thr || b < thr) { out[0] = 0; out[1] = 0; return; }
		const base = (a < b ? a : b) * s.reaction / 100 * Relief.react[cell];
		if (!base) { out[0] = 0; out[1] = 0; return; }
		const kAmt = s.lossAmountCoeff / 100;
		const kDef = s.lossDefenderCoeff / 100;
		const ratio = (a > b ? a / b : b / a);
		let bonus = kAmt * (ratio - 1);
		if (bonus > 0.9) bonus = 0.9;
		const aBig = a >= b;
		const fAmtA = aBig ? 1 - bonus : 1 + bonus;
		const fAmtB = aBig ? 1 + bonus : 1 - bonus;
		const atkA = !!s.isAttack[pa][pb];
		const atkB = !!s.isAttack[pb][pa];
		let fRoleA = 1;
		let fRoleB = 1;
		if (atkA && !atkB) { fRoleA = 1 + kDef; fRoleB = 1 - kDef; }
		else if (!atkA && atkB) { fRoleA = 1 - kDef; fRoleB = 1 + kDef; }
		const def = Relief.def[cell];
		const fRelA = atkA && !atkB ? def : (!atkA && atkB ? 2 - def : (atkA && atkB ? def : 2 - def));
		const fRelB = atkB && !atkA ? def : (!atkB && atkA ? 2 - def : (atkB && atkA ? def : 2 - def));
		out[0] = base * fAmtA * fRoleA * fRelA;
		out[1] = base * fAmtB * fRoleB * fRelB;
	},

	run(s) {
		if (!s.reaction) return;
		const v = Field.v;
		const carry = this.carry;
		const out = [0, 0];
		for (let i = 0, j = 0; i < Field.n; i++, j += 3) {
			const a = v[j], b = v[j + 1], c = v[j + 2];
			let la = 0, lb = 0, lc = 0;
			if (a > 0 && b > 0) {
				React.pair(s, a, b, 0, 1, i, out);
				la += out[0]; lb += out[1];
			}
			if (a > 0 && c > 0) {
				React.pair(s, a, c, 0, 2, i, out);
				la += out[0]; lc += out[1];
			}
			if (b > 0 && c > 0) {
				React.pair(s, b, c, 1, 2, i, out);
				lb += out[0]; lc += out[1];
			}
			if (!la && !lb && !lc) continue;
			let scale = 1;
			if (la > 0 && a > 0) scale = Math.min(scale, a / la);
			if (lb > 0 && b > 0) scale = Math.min(scale, b / lb);
			if (lc > 0 && c > 0) scale = Math.min(scale, c / lc);
			if (scale < 0) scale = 0;
			if (scale > 1) scale = 1;
			la *= scale; lb *= scale; lc *= scale;
			const ca = carry[j] + la;
			const cb = carry[j + 1] + lb;
			const cc = carry[j + 2] + lc;
			const ia = ca | 0;
			const ib = cb | 0;
			const ic = cc | 0;
			carry[j] = ca - ia;
			carry[j + 1] = cb - ib;
			carry[j + 2] = cc - ic;
			if (ia > 0) v[j] = a - ia > 0 ? a - ia : 0;
			if (ib > 0) v[j + 1] = b - ib > 0 ? b - ib : 0;
			if (ic > 0) v[j + 2] = c - ic > 0 ? c - ic : 0;
		}
	},
};

if (typeof module !== 'undefined') module.exports = { React };
