// owns: boot, shared root refs, wiring
// edit for: load order, boot sequence, buttons

const $ = id => document.getElementById(id);

const Main = {
	init() {
		Field.init(128, 128);
		Relief.init(Field.w, Field.h);
		Attraction.init(Field.w, Field.h);
		React.init(Field.w, Field.h);
		Pressure.init(Field.w, Field.h);
		View.init($('canv'), $('tip'));
		Controls.build();
		Main.wire();
		Main.reset();
		Loop.start();
	},

	wire() {
		$('pause').addEventListener('click', Main.pause);
		$('step').addEventListener('click', Main.single);
		$('reset').addEventListener('click', Main.reset);
		$('relief-def').addEventListener('click', () => Controls.relief(0));
		$('relief-react').addEventListener('click', () => Controls.relief(1));
	},

	pause() {
		Settings.paused = Settings.paused ? 0 : 1;
		Controls.sync();
	},

	single() {
		Tick.run(Settings);
		View.draw();
		View.stats($('stats'));
		Controls.borderStats();
	},

	reset() {
		Field.reset();
		Relief.reset(Settings.reliefSeed);
		Attraction.reset();
		React.reset();
		Source.seed(64, 64, 0);
		Source.seed(20, 100, 1);
		Source.seed(107, 20, 2);
		Field.analyze();
		Field.caps(Settings.capBase, Settings.capTerritory);
		View.draw();
		Controls.sync();
		Controls.borderStats();
	},

};

Main.init();
