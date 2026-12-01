// owns: the per-frame kernel sequence
// edit for: step order

const Tick = {
	run(s) {
		Field.analyze();
		Field.caps(s.capBase, s.capTerritory);
		Source.inject(s);
		Source.spawn(s);
		Attraction.emit(s);
		for (let i = 0; i < s.substeps; i++) {
			Diffuse.brownian(s);
			Diffuse.diffusion(s);
			Attraction.diffuse(s);
		}
		React.run(s);
		Diffuse.trickleFade(s);
		Diffuse.deplete(s);
		Pressure.equalize(s);
		Field.analyze();
	},
};

if (typeof module !== 'undefined') module.exports = { Tick };
