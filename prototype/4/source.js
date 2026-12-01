// owns: seeding and painting pigment onto the field
// edit for: seed shape, paint rules

const Source = {
	paint(x, y, player, on) {
		if (x < 0 || y < 0 || x >= Field.w || y >= Field.h) return;
		const i = y * Field.w + x;
		const j = i * 3 + player;
		if (on) Field.v[j] = Math.min(Field.v[j] + 64 * FP_ONE, CELL_MAX);
		else Field.v[j] = 0;
	},

	// a heap, so the map shows a gradient before mass builds up
	seed(x, y, player) {
		for (let dy = -6; dy <= 6; dy++) {
			for (let dx = -6; dx <= 6; dx++) {
				const step = 7 - Math.max(Math.abs(dx), Math.abs(dy));
				if (step <= 0) continue;
				const px = x + dx;
				const py = y + dy;
				if (px < 0 || py < 0 || px >= Field.w || py >= Field.h) continue;
				Field.v[(py * Field.w + px) * 3 + player] = step * 30 * FP_ONE;
			}
		}
	},
};

if (typeof module !== 'undefined') module.exports = { Source };
