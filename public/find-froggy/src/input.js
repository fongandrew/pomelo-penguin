/**
 * Input wiring: the header buttons (zoom, hint, new pond, play-again), pinch-to-
 * zoom on the scroll surface, a one-shot pointer gesture to unlock audio, and a
 * debounced resize that keeps the confetti canvas in sync. `attachInput` returns
 * a teardown that removes every listener it added — used by the `window.__game`
 * stop hook in tests.
 */

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./audio.js').Audio} Audio */
/** @typedef {import('./confetti.js').Confetti} Confetti */
/** @typedef {ReturnType<import('./game.js').createGame>} Game */

/**
 * @param {object} deps
 * @param {State} deps.state
 * @param {Game} deps.game
 * @param {Audio} deps.audio
 * @param {Confetti} deps.confetti
 * @returns {() => void} teardown
 */
export function attachInput({ state, game, audio, confetti }) {
	const play = state.els.play;

	/** @type {[Element | null, string, EventListenerOrEventListenerObject][]} */
	const bound = [];
	/**
	 * @param {Element | null} el
	 * @param {string} type
	 * @param {EventListenerOrEventListenerObject} fn
	 * @param {boolean | AddEventListenerOptions} [opts]
	 */
	function on(el, type, fn, opts) {
		if (!el) return;
		el.addEventListener(type, fn, opts);
		bound.push([el, type, fn]);
	}

	on(document.getElementById('again'), 'click', () => {
		audio.ctx();
		game.newGame();
	});
	on(document.getElementById('zin'), 'click', () => game.setZoom(state.scale * 1.3));
	on(document.getElementById('zout'), 'click', () => game.setZoom(state.scale / 1.3));
	on(document.getElementById('hint'), 'click', () => {
		audio.ctx();
		game.showHint();
	});
	on(document.getElementById('regen'), 'click', () => {
		audio.ctx();
		game.newGame();
	});

	// ---- pinch to zoom (centered on the fingers) ----
	/** @param {TouchList} t */
	const tdist = (t) => {
		const a = /** @type {Touch} */ (t[0]),
			b = /** @type {Touch} */ (t[1]);
		return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
	};
	/** @param {TouchList} t */
	const tmid = (t) => {
		const a = /** @type {Touch} */ (t[0]),
			b = /** @type {Touch} */ (t[1]);
		return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
	};
	/** @type {{ d0: number; s0: number } | null} */
	let pinch = null;
	on(
		play,
		'touchstart',
		/** @param {Event} e */ (e) => {
			const te = /** @type {TouchEvent} */ (e);
			if (te.touches.length === 2) {
				pinch = { d0: tdist(te.touches), s0: state.scale };
				te.preventDefault();
			}
		},
		{ passive: false },
	);
	on(
		play,
		'touchmove',
		/** @param {Event} e */ (e) => {
			const te = /** @type {TouchEvent} */ (e);
			if (pinch && te.touches.length === 2) {
				te.preventDefault();
				const r = play.getBoundingClientRect(),
					m = tmid(te.touches);
				game.zoomAt(pinch.s0 * (tdist(te.touches) / pinch.d0), m.x - r.left, m.y - r.top);
			}
		},
		{ passive: false },
	);
	on(
		play,
		'touchend',
		/** @param {Event} e */ (e) => {
			if (/** @type {TouchEvent} */ (e).touches.length < 2) pinch = null;
		},
	);
	on(play, 'touchcancel', () => {
		pinch = null;
	});

	const unlock = () => audio.ctx();
	window.addEventListener('pointerdown', unlock, { once: true });

	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let rt;
	const onResize = () => {
		clearTimeout(rt);
		rt = setTimeout(() => confetti.resize(), 120);
	};
	window.addEventListener('resize', onResize);

	return () => {
		for (const [el, type, fn] of bound) el?.removeEventListener(type, fn);
		window.removeEventListener('pointerdown', unlock);
		window.removeEventListener('resize', onResize);
		clearTimeout(rt);
	};
}
