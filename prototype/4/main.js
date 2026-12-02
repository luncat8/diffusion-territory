// owns: boot wiring, the tick order, the frame loop
// edit for: grid size, seed layout, tick order

const $ = id => document.getElementById(id);

const W = 128;
const H = 128;

const Loop = {
	fps: 0,
	frame: 0,
	last: 0,
	frames: 0,
	fpsAt: 0,

	start() {
		this.last = performance.now();
		this.fpsAt = this.last;
		requestAnimationFrame(Loop.tick);
	},

	tick(now) {
		requestAnimationFrame(Loop.tick);
		if (Settings.paused) { Loop.last = now; return; }
		Loop.frame++;
		Loop.frames++;
		if (now - Loop.fpsAt >= 500) {
			Loop.fps = Math.round(Loop.frames * 1000 / (now - Loop.fpsAt));
			Loop.frames = 0;
			Loop.fpsAt = now;
		}
		Main.step();
		View.draw();
		View.stats($('stats'));
		Controls.refresh();
	},
};

const Main = {
	step() {
		const s = Settings;
		Field.analyze(s);
		Spawn.run(s);
		Losses.run(s);
		Attention.emit(s);
		Attention.diffuse(s);
		Attention.move(s);
		Attention.seepStep(s);
		Attention.fade(s);
		Pressure.equalize(s);
		Field.settle();
	},

	boot() {
		Field.init(W, H);
		Maps.build(W, H);
		Pressure.init(W, H);
		Attention.init(Field.n);
		Source.seed(32, 64, 0);
		Source.seed(96, 64, 1);
		Source.seed(64, 32, 2);
		Field.analyze(Settings);
		View.init($('map'), $('tip'));
		Controls.build();
		Controls.sync();
		$('pause').addEventListener('click', () => {
			Settings.paused = Settings.paused ? 0 : 1;
			Controls.sync();
		});
		$('clear').addEventListener('click', () => {
			Field.reset();
			Attention.reset();
			Pressure.reset();
			Field.analyze(Settings);
		});
		Loop.start();
	},
};

if (typeof document !== 'undefined' && document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', () => Main.boot());
} else if (typeof document !== 'undefined') {
	Main.boot();
}

if (typeof module !== 'undefined') module.exports = { Main, Loop, $ };
