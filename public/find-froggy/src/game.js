/**
 * The round controller: builds a fresh board (`newGame`), scatters the critters
 * across water / pads / perches / ground with a spatial hash to avoid overlaps,
 * and owns the gameplay verbs — tapping a baby (`onTap` → `flyHome`), the win
 * sequence (`winRound`), the hint scroll (`showHint`), and zoom/pan.
 *
 * `createGame` closes over the shared `state`, `audio`, and `confetti` so the
 * click handlers wired during spawning can reach them without globals.
 */

import { farColor, hexToHsl, hslToHex, nearMiss, shade, waterRGB } from './color.js';
import {
	AIR_ANIMALS,
	EMOJI_FILL,
	FOOT_NUDGE,
	LAND_ANIMALS,
	sizeFactor,
	SUBMERGE,
	TREE_ONLY,
	WATER_ANIMALS,
} from './constants.js';
import { buildScene } from './scene.js';
import { frogSVG, houseSVG, penguinSVG } from './svg.js';
import { clamp, pick, rnd, shuffle } from './util.js';
import { bodyIndexAt, buildWater, isWater, sampleWater } from './water.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').CreatureDef} CreatureDef */
/** @typedef {import('./state.js').CreatureRec} CreatureRec */
/** @typedef {import('./state.js').Point} Point */
/** @typedef {import('./audio.js').Audio} Audio */
/** @typedef {import('./confetti.js').Confetti} Confetti */

/**
 * Build the DOM button for a creature definition (frog/penguin SVG or emoji),
 * including its base shadow and water/leaf veil.
 *
 * @param {CreatureDef} d
 * @returns {HTMLButtonElement}
 */
function makeCritter(d) {
	const btn = document.createElement('button');
	btn.className = 'critter';
	btn.type = 'button';
	btn.setAttribute('aria-label', d.label);
	if (d.type === 'animal' && Math.random() < 0.5) btn.classList.add('flip');
	let html = '';
	if (d.base) html += `<span class="base ${d.base}"></span>`;
	let art;
	if (d.type === 'frog') {
		art = frogSVG(/** @type {string} */ (d.color));
	} else if (d.type === 'penguin') {
		art = penguinSVG();
	} else {
		const emoji = /** @type {string} */ (d.emoji);
		const nudge = FOOT_NUDGE[emoji];
		art = `<span class="emoji"${nudge ? ` style="--ey:${2 + nudge}%"` : ''}>${emoji}</span>`;
	}
	html += `<span class="body">` + art + `</span>`;
	if (d.veil === 'water') {
		btn.classList.add('inwater');
		btn.style.setProperty('--cut', Math.round((d.depth || 0.36) * 100) + '%');
		btn.style.setProperty('--wc', d.wc || '110,190,230');
		html += `<span class="veil water"></span>`;
	} else if (d.veil === 'leaves') {
		const leaf = /** @type {string} */ (d.leaf);
		html += `<span class="veil leaves" style="--leaf:${leaf};--leaf2:${shade(leaf, -0.12)}"></span>`;
	}
	btn.innerHTML = html;
	return btn;
}

/**
 * Wire up a game controller bound to `state`.
 *
 * @param {State} state
 * @param {Audio} audio
 * @param {Confetti} confetti
 */
export function createGame(state, audio, confetti) {
	const { play, sizer, world, scene, houseEl, winEl, hintBtn } = state.els;

	function applyZoom() {
		world.style.transform = 'scale(' + state.scale + ')';
		sizer.style.width = state.worldW * state.scale + 'px';
		sizer.style.height = state.worldH * state.scale + 'px';
	}

	/** @param {number} ns */
	function setZoom(ns) {
		ns = clamp(ns, 0.45, 3.0);
		if (ns === state.scale) return;
		const cx = play.scrollLeft + play.clientWidth / 2,
			cy = play.scrollTop + play.clientHeight / 2,
			ratio = ns / state.scale;
		state.scale = ns;
		applyZoom();
		play.scrollLeft = cx * ratio - play.clientWidth / 2;
		play.scrollTop = cy * ratio - play.clientHeight / 2;
	}

	/**
	 * @param {number} ns
	 * @param {number} px
	 * @param {number} py
	 */
	function zoomAt(ns, px, py) {
		ns = clamp(ns, 0.45, 3.0);
		if (ns === state.scale) return;
		const cx = (play.scrollLeft + px) / state.scale,
			cy = (play.scrollTop + py) / state.scale;
		state.scale = ns;
		applyZoom();
		play.scrollLeft = cx * state.scale - px;
		play.scrollTop = cy * state.scale - py;
	}

	function winRound() {
		winEl.classList.add('show');
		audio.fanfare();
		confetti.fire();
	}

	/**
	 * Animate a found baby flying into Mommy's nest, then reveal it there.
	 *
	 * @param {HTMLElement} el
	 * @param {number} index
	 */
	function flyHome(el, index) {
		const fr = el.getBoundingClientRect(),
			hr = houseEl.getBoundingClientRect();
		el.style.pointerEvents = 'none';
		el.remove();
		const reveal = () => {
			const w = document.getElementById('winfrog-' + index);
			if (w) w.classList.add('show');
		};
		if (state.reduce) {
			reveal();
			return;
		}
		const flyer = document.createElement('div');
		flyer.className = 'flyer';
		flyer.style.left = fr.left + 'px';
		flyer.style.top = fr.top + 'px';
		flyer.style.width = fr.width + 'px';
		flyer.style.height = fr.height + 'px';
		flyer.innerHTML = `<span class="body">${frogSVG(state.targetHex)}</span>`;
		document.body.appendChild(flyer);
		const dx = hr.left + hr.width * 0.5 - (fr.left + fr.width / 2),
			dy = hr.top + hr.height * 0.45 - (fr.top + fr.height / 2);
		requestAnimationFrame(() => {
			flyer.classList.add('glow');
			flyer.style.transform = 'scale(1.12)';
			setTimeout(() => {
				flyer.style.transition =
					'transform .85s cubic-bezier(.4,0,.2,1), opacity .85s, filter .5s ease';
				flyer.style.transform = `translate(${dx}px,${dy}px) scale(.16) rotate(10deg)`;
				flyer.style.opacity = '0.55';
			}, 200);
		});
		setTimeout(() => {
			flyer.remove();
			reveal();
		}, 1120);
	}

	/** @param {CreatureRec} rec */
	function onTap(rec) {
		audio.ctx();
		if (rec.found || !rec.isTarget) return;
		rec.found = true;
		state.found++;
		audio.boing();
		flyHome(rec.el, state.found - 1);
		if (state.found >= 3) {
			hintBtn.disabled = true;
			setTimeout(winRound, state.reduce ? 100 : 1250);
		}
	}

	function showHint() {
		const t = state.creatures.find((c) => c.isTarget && !c.found);
		if (!t) return;
		const ex = parseFloat(t.el.style.left) + parseFloat(t.el.style.width) / 2,
			ey = parseFloat(t.el.style.top) + parseFloat(t.el.style.height) / 2;
		const tx = ex * state.scale - play.clientWidth / 2 + rnd(-0.16, 0.16) * play.clientWidth,
			ty = ey * state.scale - play.clientHeight / 2 + rnd(-0.16, 0.16) * play.clientHeight;
		play.scrollTo({ left: tx, top: ty, behavior: 'smooth' });
	}

	function newGame() {
		state.found = 0;
		state.scale = 1;
		winEl.classList.remove('show');
		hintBtn.disabled = false;
		[...world.querySelectorAll('.critter,.ring,.prop')].forEach((n) => n.remove());

		const vw = play.clientWidth || 360,
			vh = play.clientHeight || 540;
		state.worldW = clamp(Math.round(vw * 2.3), 1000, 2200);
		state.worldH = clamp(Math.round(vh * 2.5), 1400, 2600);
		const worldW = state.worldW,
			worldH = state.worldH;
		world.style.width = worldW + 'px';
		world.style.height = worldH + 'px';
		applyZoom();

		buildWater(state, worldW, worldH);
		scene.setAttribute('width', String(worldW));
		scene.setAttribute('height', String(worldH));
		scene.setAttribute('viewBox', `0 0 ${worldW} ${worldH}`);
		scene.innerHTML = buildScene(state, worldW, worldH);

		// Ground props (flowers/mushrooms/rocks) render as individual layers so
		// they depth-sort against the critters by ground-contact Y, rather than
		// sitting flat behind everything in the #scene background.
		for (const prop of state.sceneProps) {
			const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			layer.setAttribute('class', 'prop');
			layer.setAttribute('width', String(worldW));
			layer.setAttribute('height', String(worldH));
			layer.setAttribute('viewBox', `0 0 ${worldW} ${worldH}`);
			layer.style.zIndex = String(Math.round(prop.y));
			layer.innerHTML = prop.svg;
			world.appendChild(layer);
		}

		const baseH = rnd(0, 360),
			baseS = rnd(0.6, 0.9),
			baseL = rnd(0.5, 0.62);
		state.targetHex = hslToHex(baseH, baseS, baseL);
		const [th, ts, tl] = hexToHsl(state.targetHex);
		houseEl.innerHTML = houseSVG(state.targetHex);

		const N = clamp(Math.round((worldW / 78) * (worldH / 78)), 117, 270);
		const animN = Math.round(N * 0.24),
			penguinN = clamp(Math.round(N * 0.05), 3, 8),
			decoyN = N - 3 - animN - penguinN;
		/** @type {CreatureDef[]} */
		const defs = [];
		for (let i = 0; i < 3; i++)
			defs.push({
				type: 'frog',
				color: state.targetHex,
				target: true,
				habitat: 'amphi',
				label: 'baby frog',
			});
		for (let i = 0; i < decoyN; i++) {
			const color = Math.random() < 0.64 ? nearMiss(th, ts, tl) : farColor(th);
			defs.push({ type: 'frog', color, target: false, habitat: 'amphi', label: 'frog' });
		}
		for (let i = 0; i < animN; i++) {
			const r = Math.random();
			/** @type {CreatureDef['habitat']} */
			let habitat;
			let emoji;
			if (r < 0.26) {
				habitat = 'water';
				emoji = pick(WATER_ANIMALS);
			} else if (r < 0.52) {
				habitat = 'air';
				emoji = pick(AIR_ANIMALS);
			} else {
				habitat = 'land';
				emoji = pick(LAND_ANIMALS);
			}
			defs.push({ type: 'animal', emoji, target: false, habitat, label: 'animal' });
		}
		for (let i = 0; i < penguinN; i++)
			defs.push({ type: 'penguin', target: false, habitat: 'land', label: 'penguin' });
		shuffle(defs);

		const M = Math.round(N * 3.1),
			aspect = worldW / worldH;
		const ccols = Math.max(6, Math.round(Math.sqrt(M * aspect))),
			crows = Math.ceil(M / ccols);
		const cw = worldW / ccols,
			ch = worldH / crows;
		/** @type {Point[]} */
		const grid = [];
		for (let r = 0; r < crows; r++)
			for (let c = 0; c < ccols; c++) {
				const x = c * cw + cw / 2 + (Math.random() - 0.5) * cw * 0.6,
					y = r * ch + ch / 2 + (Math.random() - 0.5) * ch * 0.6;
				grid.push([clamp(x, 6, worldW - 6), clamp(y, 6, worldH - 6)]);
			}
		shuffle(grid);
		const landPool = grid.filter((p) => !isWater(state, p[0], p[1], 30));
		const waterPool = sampleWater(state);
		const padQ = shuffle(state.scenePads.slice());
		const perchQ = shuffle(state.scenePerches.slice());
		function takeTreePerch() {
			for (let i = 0; i < perchQ.length; i++) {
				if (/** @type {import('./state.js').Perch} */ (perchQ[i]).kind === 'tree')
					return perchQ.splice(i, 1)[0];
			}
			return null;
		}

		const HCELL = 72;
		/** @type {Map<string, number[]>} */
		const HASH = new Map();
		/** @type {{ x: number; y: number; r: number }[]} */
		const placedPts = [];
		/**
		 * @param {number} ix
		 * @param {number} iy
		 */
		const hk = (ix, iy) => ix + ',' + iy;
		/**
		 * @param {number} x
		 * @param {number} y
		 * @param {number} r
		 */
		function add(x, y, r) {
			const id = placedPts.length;
			placedPts.push({ x, y, r });
			const ix = Math.floor(x / HCELL),
				iy = Math.floor(y / HCELL),
				k = hk(ix, iy);
			const cell = HASH.get(k);
			if (cell) cell.push(id);
			else HASH.set(k, [id]);
		}
		/**
		 * @param {number} x
		 * @param {number} y
		 * @param {number} r
		 * @param {number} [gap]
		 */
		function basic(x, y, r, gap) {
			gap = gap || 0;
			const ix = Math.floor(x / HCELL),
				iy = Math.floor(y / HCELL);
			for (let dx = -1; dx <= 1; dx++)
				for (let dy = -1; dy <= 1; dy++) {
					const a = HASH.get(hk(ix + dx, iy + dy));
					if (!a) continue;
					for (const id of a) {
						const o = /** @type {{ x: number; y: number; r: number }} */ (
							placedPts[id]
						);
						if (Math.hypot(x - o.x, y - o.y) < (r + o.r) * 0.94 + gap) return false;
					}
				}
			return true;
		}
		/**
		 * @param {number} x
		 * @param {number} y
		 * @param {number} r
		 */
		function ground(x, y, r) {
			if (!basic(x, y, r, 4)) return false;
			for (const o of state.sceneBigObs) {
				if (Math.hypot(x - o.x, y - o.y) < o.r + r * 0.8) return false;
			}
			for (const o of state.sceneSmallObs) {
				if (Math.hypot(x - o.x, y - o.y) < r + o.r * 0.8) return false;
			}
			return true;
		}
		/**
		 * @param {CreatureDef} d
		 * @param {number} persp
		 */
		function sizeFor(d, persp) {
			return clamp(rnd(31, 37) * persp * sizeFactor(d), 14, 90);
		}

		/**
		 * @param {CreatureDef} d
		 * @param {number} cx
		 * @param {number} cy
		 * @param {number} size
		 * @param {number} z
		 */
		function spawn(d, cx, cy, size, z) {
			const x = clamp(cx - size / 2, 2, worldW - size - 2),
				y = clamp(cy - size / 2, 2, worldH - size - 2);
			const btn = makeCritter(d);
			btn.style.left = x + 'px';
			btn.style.top = y + 'px';
			btn.style.width = btn.style.height = size + 'px';
			btn.style.setProperty(
				'--rot',
				(d.veil === 'leaves' ? rnd(-5, 5) : 0).toFixed(1) + 'deg',
			);
			btn.style.zIndex = String(z);
			const em = btn.querySelector('.emoji');
			if (em instanceof HTMLElement) em.style.fontSize = size * EMOJI_FILL + 'px';
			/** @type {CreatureRec} */
			const rec = { el: btn, isTarget: d.target, found: false };
			btn.addEventListener('click', () => onTap(rec));
			world.appendChild(btn);
			state.creatures.push(rec);
			add(cx, cy, size / 2);
		}

		state.creatures = [];
		for (const d of defs) {
			if (d.type === 'animal' && d.emoji && TREE_ONLY.includes(d.emoji)) {
				const pr = takeTreePerch();
				if (!pr) continue;
				const persp = 0.85 + (pr.y / worldH) * 0.4,
					size = Math.min(sizeFor(d, persp), pr.r * 1.5);
				d.base = null;
				d.veil = 'leaves';
				d.leaf = pr.green;
				spawn(d, pr.x, pr.y - pr.r * 0.1, size, Math.round(pr.y) + 1);
				continue;
			}
			const wantPad = d.habitat === 'amphi' && padQ.length && Math.random() < 0.2;
			const wantPerch =
				sizeFactor(d) <= 1.0 &&
				((d.habitat === 'air' && perchQ.length && Math.random() < 0.6) ||
					(d.habitat === 'amphi' && perchQ.length && Math.random() < 0.12) ||
					(d.habitat === 'land' && perchQ.length && Math.random() < 0.12));

			if (d.habitat === 'water') {
				/** @type {Point | null} */
				let p = null;
				let pbi = -1,
					psize = 0,
					scan = 0;
				while (waterPool.length && scan < 110) {
					scan++;
					const c = /** @type {Point} */ (waterPool.pop());
					if (!basic(c[0], c[1], 16, 18)) continue;
					const persp = 0.85 + (c[1] / worldH) * 0.4,
						size = sizeFor(d, persp),
						Dh = size * 0.6 + 5,
						Dd = size * 0.45 + 5;
					// stay clear of the shore
					if (
						!isWater(state, c[0] - Dh, c[1], 0) ||
						!isWater(state, c[0] + Dh, c[1], 0) ||
						!isWater(state, c[0], c[1] + Dd, 0)
					)
						continue;
					const bi = bodyIndexAt(state, c[0], c[1]);
					const body = state.bodies[bi];
					if (bi < 0 || !body || body.count >= body.cap) continue;
					p = c;
					pbi = bi;
					psize = size;
					break;
				}
				if (!p) continue;
				/** @type {import('./state.js').Body} */ (state.bodies[pbi]).count++;
				const size = psize;
				d.base = 'water';
				d.veil = 'water';
				d.depth = SUBMERGE[d.emoji ?? ''] || 0.36;
				d.wc = waterRGB(p[1] / worldH);
				spawn(d, p[0], p[1], size, Math.round(p[1]));
				continue;
			}
			if (wantPad) {
				const pad = /** @type {import('./state.js').Pad} */ (padQ.pop());
				const persp = 0.85 + (pad.y / worldH) * 0.4,
					size = Math.min(sizeFor(d, persp), pad.rx * 1.55);
				d.base = 'pad';
				d.veil = null;
				spawn(d, pad.x, pad.y - size * 0.22, size, Math.round(pad.y));
				continue;
			}
			if (wantPerch) {
				const pr = /** @type {import('./state.js').Perch} */ (perchQ.pop());
				const persp = 0.85 + (pr.y / worldH) * 0.4,
					size = Math.min(sizeFor(d, persp), pr.r * 1.5);
				d.base = null;
				d.veil = 'leaves';
				d.leaf = pr.green;
				spawn(d, pr.x, pr.y - pr.r * 0.1, size, Math.round(pr.y) + 1);
				continue;
			}
			if (d.habitat === 'air') {
				/** @type {Point | null} */
				let q = null;
				let scan = 0;
				while (landPool.length && scan < 60) {
					scan++;
					const c = /** @type {Point} */ (landPool.pop());
					if (basic(c[0], c[1], 16, 4)) {
						q = c;
						break;
					}
				}
				if (!q) continue;
				const persp = 0.85 + (q[1] / worldH) * 0.4,
					size = sizeFor(d, persp);
				d.base = null;
				d.veil = null;
				// Key off the foot (cy + size/2), like ground critters and props,
				// so a standing bird doesn't float in front of nearer scenery.
				spawn(d, q[0], q[1], size, Math.round(q[1] + size / 2));
				continue;
			}
			// ground
			/** @type {{ c: Point; size: number } | null} */
			let chosen = null;
			let scan = 0;
			while (landPool.length && scan < 80) {
				scan++;
				const c = /** @type {Point} */ (landPool.pop());
				const persp = 0.85 + (c[1] / worldH) * 0.4,
					size = sizeFor(d, persp);
				if (ground(c[0], c[1], size / 2)) {
					chosen = { c, size };
					break;
				}
			}
			if (!chosen) continue;
			d.base = 'ground';
			d.veil = null;
			spawn(
				d,
				chosen.c[0],
				chosen.c[1],
				chosen.size,
				Math.round(chosen.c[1] + chosen.size / 2),
			);
		}

		requestAnimationFrame(() => {
			play.scrollLeft = (sizer.clientWidth - play.clientWidth) / 2;
			play.scrollTop = (sizer.clientHeight - play.clientHeight) / 2;
		});
	}

	return { newGame, setZoom, zoomAt, showHint, applyZoom };
}
