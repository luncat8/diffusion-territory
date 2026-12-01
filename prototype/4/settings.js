// owns: rule values shared by the sim and the panel
// edit for: defaults, new rules

// directed pair order for the behavior GUI: [player, competitor]
const PAIRS = [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]];
// slot lookup: PAIR_IDX[owner*3+competitor] = slot into PAIRS/share/move/attack
const PAIR_IDX = new Int8Array(9).fill(-1);
for (let i = 0; i < PAIRS.length; i++) PAIR_IDX[PAIRS[i][0] * 3 + PAIRS[i][1]] = i;
const NAMES = ['R', 'G', 'B'];
const SPAWN_MODES = ['constant', 'linear', 'ease'];
const BORDER_RULES = ['dominant', 'majority'];

const Settings = {
	pressure: 25,
	spawnMode: 0,
	spawnRate: 4,
	threshold: 13,
	lossRate: 8,
	amountBonus: 20,
	defendBonus: 20,
	attnEmit: 100,
	attnFade: 5,
	attnDiffuse: 100,
	moveRate: 25,
	seepRate: 2,
	seepFade: 5,
	borderRule: 0,
	share: [50, 50, 50, 50, 50, 50],
	move: [1, 1, 1, 1, 1, 1],
	attack: [1, 1, 1, 1, 1, 1],
	paint: 0,
	paused: 0,
};

if (typeof module !== 'undefined') module.exports = { Settings, PAIRS, PAIR_IDX, NAMES, SPAWN_MODES, BORDER_RULES };
