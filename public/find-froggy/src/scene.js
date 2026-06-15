/**
 * Builds the static background SVG for a round: grass, pond/river banks and
 * water (rendered through a gooey blur so overlapping circles merge), lily
 * pads, and scattered land scenery (trees, bushes, rocks, flowers, mushrooms).
 * Side effect: records scenery footprints and perches on `state` so `newGame`
 * can avoid overlaps and seat critters in canopies.
 */

import { shade } from './color.js';
import { clamp, pick, rnd } from './util.js';
import { bodyIndexAt, isWater, sampleWater, smoothPath } from './water.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Point} Point */

/**
 * A candidate scenery item produced by a generator before placement.
 *
 * @typedef {object} SceneItem
 * @property {number} cx
 * @property {number} cy
 * @property {number} fr      Footprint radius.
 * @property {number} baseX
 * @property {number} baseY
 * @property {'big' | 'small'} kind
 * @property {string} svg     For `big` items the full markup (shadow + body); for `small` items the body only — its ground shadow is carried in `shadow`.
 * @property {string} [shadow]  A small prop's cast shadow, kept on the flat ground layer behind all critters.
 * @property {import('./state.js').Perch} [perch]
 */

/**
 * Render the scene and stash scenery metadata on `state`.
 *
 * @param {State} state
 * @param {number} W
 * @param {number} H
 * @returns {string} The scene's inner SVG markup.
 */
export function buildScene(state, W, H) {
	state.scenePerches = [];
	state.scenePads = [];
	state.sceneBigObs = [];
	state.sceneSmallObs = [];
	state.sceneProps = [];
	/** @type {{ x: number; y: number; r: number }[]} */
	const occ = [];
	/** @param {SceneItem} it */
	function freeSpot(it) {
		if (isWater(state, it.cx, it.cy, it.fr * 0.55)) return false;
		if (isWater(state, it.baseX, it.baseY, 8)) return false;
		for (const o of occ) {
			if (Math.hypot(it.cx - o.x, it.cy - o.y) < it.fr + o.r) return false;
		}
		return true;
	}
	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} rx
	 */
	const shadow = (x, y, rx) =>
		`<ellipse cx="${x | 0}" cy="${y | 0}" rx="${rx | 0}" ry="${(rx * 0.34) | 0}" fill="#234e28" opacity=".16"/>`;
	let s = `<defs>
      <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bdeab0"/><stop offset="1" stop-color="#8fd982"/></linearGradient>
      <linearGradient id="water" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${H}"><stop offset="0" stop-color="#a3e0f4"/><stop offset="1" stop-color="#5db1e4"/></linearGradient>
      <filter id="goo" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur in="SourceGraphic" stdDeviation="9" result="b"/><feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"/></filter>
    </defs>`;
	s += `<rect width="${W}" height="${H}" fill="url(#grass)"/>`;
	for (let i = 0; i < Math.round((W * H) / 55000); i++) {
		const x = rnd(0, W),
			y = rnd(0, H),
			r = rnd(40, 130),
			c = Math.random() < 0.5 ? '#a6e29a' : '#7ccb6e';
		s += `<ellipse cx="${x | 0}" cy="${y | 0}" rx="${r | 0}" ry="${(r * 0.6) | 0}" fill="${c}" opacity=".5"/>`;
	}
	// ---- pond banks (single gooey blob) ----
	let bankG = '',
		waterG = '';
	for (const b of state.bodies)
		if (b.kind === 'pond') {
			for (const c of b.circles) {
				bankG += `<circle cx="${c.x | 0}" cy="${c.y | 0}" r="${(c.r + 11) | 0}" fill="#7fae5e"/>`;
				waterG += `<circle cx="${c.x | 0}" cy="${c.y | 0}" r="${c.r | 0}" fill="url(#water)"/>`;
			}
		}
	if (bankG) s += `<g filter="url(#goo)">${bankG}</g>`;
	// ---- river banks ----
	for (const b of state.bodies)
		if (b.kind === 'river') {
			const width = /** @type {number} */ (b.width);
			const d = smoothPath(/** @type {Point[]} */ (b.pts));
			s += `<path d="${d}" fill="none" stroke="#7fae5e" stroke-width="${(width + 13) | 0}" stroke-linecap="round" stroke-linejoin="round"/>`;
		}
	// ---- pond water (single gooey blob, one continuous gradient) ----
	if (waterG) s += `<g filter="url(#goo)">${waterG}</g>`;
	// pond sheen
	for (const b of state.bodies)
		if (b.kind === 'pond') {
			const c0 = /** @type {import('./state.js').Circle} */ (b.circles[0]);
			s += `<ellipse cx="${(c0.x - c0.r * 0.25) | 0}" cy="${(c0.y - c0.r * 0.45) | 0}" rx="${(c0.r * 0.5) | 0}" ry="${(c0.r * 0.2) | 0}" fill="#d6f1fb" opacity=".4"/>`;
		}
	// ---- river water + flow lines (no center stripe) ----
	for (const b of state.bodies)
		if (b.kind === 'river') {
			const pts = /** @type {Point[]} */ (b.pts),
				width = /** @type {number} */ (b.width),
				d = smoothPath(pts);
			s += `<path d="${d}" fill="none" stroke="url(#water)" stroke-width="${width | 0}" stroke-linecap="round" stroke-linejoin="round"/>`;
			const offs = [-0.3, -0.12, 0.06, 0.24];
			for (let fi = 0; fi < offs.length; fi++) {
				const off = /** @type {number} */ (offs[fi]) * width;
				const fd = smoothPath(
					pts.map((p) =>
						b.vertical
							? /** @type {Point} */ ([p[0] + off, p[1]])
							: /** @type {Point} */ ([p[0], p[1] + off]),
					),
				);
				const dash = 8 + fi * 6;
				s += `<path d="${fd}" fill="none" stroke="#d6f1fb" stroke-width="${(width * 0.05 + 1.5).toFixed(1)}" stroke-linecap="round" stroke-dasharray="${dash} ${dash + 14}" opacity="0.5"/>`;
			}
		}
	// ---- lily pads: spaced + capped per pond ----
	const wp = sampleWater(state);
	for (const p of wp) {
		const px = /** @type {number} */ (p[0]),
			py = /** @type {number} */ (p[1]);
		const bi = bodyIndexAt(state, px, py);
		if (bi < 0) continue;
		const b = /** @type {import('./state.js').Body} */ (state.bodies[bi]);
		const maxPads =
			b.kind === 'pond'
				? clamp(Math.round(b.cap * 0.45), 1, 2)
				: Math.min(2, Math.round(/** @type {number} */ (b.len) / 520));
		if (b.padCount >= maxPads) continue;
		const rx = rnd(20, 28),
			ry = Math.round(rx * 0.58);
		let tooClose = false;
		for (const q of state.scenePads) {
			if (Math.hypot(px - q.x, py - q.y) < q.rx + rx + 56) {
				tooClose = true;
				break;
			}
		}
		if (tooClose) continue;
		s += `<ellipse cx="${px | 0}" cy="${(py + ry * 0.55) | 0}" rx="${(rx * 1.02) | 0}" ry="${(ry * 0.5) | 0}" fill="#2f6e8a" opacity=".2"/>`;
		s += `<g transform="translate(${px | 0} ${py | 0})"><ellipse rx="${rx | 0}" ry="${ry | 0}" fill="#5fbf57"/><ellipse rx="${rx | 0}" ry="${ry | 0}" fill="#76cf6a" opacity=".5"/><path d="M0 0 L${rx | 0} ${-(ry * 0.12) | 0} A${rx | 0} ${ry | 0} 0 0 0 ${(rx * 0.42) | 0} ${-(ry * 0.95) | 0} Z" fill="#4aa843"/></g>`;
		state.scenePads.push({ x: px, y: py, r: rx, rx, ry });
		b.padCount++;
		b.count++;
	}
	// ---- land scenery with footprint + water checks ----
	/**
	 * @param {number} n
	 * @param {(x: number, y: number) => SceneItem} gen
	 */
	function placeItems(n, gen) {
		let placed = 0,
			guard = 0;
		while (placed < n && guard < n * 14) {
			guard++;
			const x = rnd(28, W - 28),
				y = rnd(28, H - 28);
			const it = gen(x, y);
			if (!freeSpot(it)) continue;
			occ.push({ x: it.cx, y: it.cy, r: it.fr });
			if (it.kind === 'big') {
				state.sceneBigObs.push({ x: it.cx, y: it.cy, r: it.fr });
				if (it.perch) state.scenePerches.push(it.perch);
				s += it.svg;
			} else {
				// Small props depth-sort against critters: their shadow stays on
				// the flat ground layer, their body floats in a per-z-index layer.
				state.sceneSmallObs.push({ x: it.cx, y: it.cy, r: it.fr });
				if (it.shadow) s += it.shadow;
				state.sceneProps.push({ y: it.baseY, svg: it.svg });
			}
			placed++;
		}
	}
	placeItems(clamp(Math.round((W * H) / 105000), 7, 30), (x, y) => {
		const g = pick(['#4f9e44', '#3f8f3a', '#57ad4b', '#69b85a']),
			k = rnd(0.78, 1.45),
			by = y + 34 * k;
		return {
			cx: x,
			cy: y - 16 * k,
			fr: 46 * k,
			baseX: x,
			baseY: by,
			kind: 'big',
			perch: { x, y: y - 18 * k, r: 30 * k, green: g, kind: 'tree' },
			svg:
				shadow(x, by - 2, 40 * k) +
				`<g transform="translate(${x | 0} ${y | 0}) scale(${k.toFixed(2)})"><rect x="-7" y="0" width="14" height="34" rx="5" fill="#9a6b3f"/>
          <circle cx="-18" cy="-6" r="24" fill="${shade(g, -0.08)}"/><circle cx="18" cy="-6" r="24" fill="${shade(g, -0.08)}"/>
          <circle cx="0" cy="-26" r="28" fill="${g}"/><circle cx="0" cy="-4" r="26" fill="${shade(g, 0.06)}"/></g>`,
		};
	});
	placeItems(clamp(Math.round((W * H) / 88000), 7, 32), (x, y) => {
		const g = pick(['#5cae50', '#6cba5e', '#4f9e44']),
			k = rnd(0.75, 1.35),
			by = y + 16 * k;
		return {
			cx: x,
			cy: y - 6 * k,
			fr: 30 * k,
			baseX: x,
			baseY: by,
			kind: 'big',
			perch: { x, y: y - 4 * k, r: 20 * k, green: g, kind: 'bush' },
			svg:
				shadow(x, by, 30 * k) +
				`<g transform="translate(${x | 0} ${y | 0}) scale(${k.toFixed(2)})"><circle cx="-16" r="16" fill="${g}"/><circle cx="16" r="16" fill="${g}"/><circle cx="0" cy="-8" r="19" fill="${shade(g, 0.06)}"/></g>`,
		};
	});
	placeItems(clamp(Math.round((W * H) / 140000), 5, 23), (x, y) => {
		const r = rnd(11, 24);
		return {
			cx: x,
			cy: y,
			fr: r + 6,
			baseX: x,
			baseY: y + r * 0.6,
			kind: 'small',
			shadow: shadow(x, y + r * 0.6, r * 1.5),
			svg: `<g transform="translate(${x | 0} ${y | 0})"><ellipse rx="${r | 0}" ry="${(r * 0.72) | 0}" fill="#9aa6a8"/><ellipse cx="${-(r * 0.3) | 0}" cy="${-(r * 0.3) | 0}" rx="${(r * 0.5) | 0}" ry="${(r * 0.32) | 0}" fill="#c2cbcc"/></g>`,
		};
	});
	placeItems(clamp(Math.round((W * H) / 35000), 16, 72), (x, y) => {
		const c = pick(['#ff6fae', '#ffd84d', '#ff8c42', '#b98cff', '#ff6363', '#ffffff']);
		let g = `<g transform="translate(${x | 0} ${y | 0})"><line x1="0" y1="0" x2="0" y2="14" stroke="#3f8f3a" stroke-width="2"/>`;
		for (let a = 0; a < 5; a++) {
			const an = (a / 5) * 6.283;
			g += `<circle cx="${(Math.cos(an) * 6) | 0}" cy="${(Math.sin(an) * 6) | 0}" r="4.5" fill="${c}"/>`;
		}
		return {
			cx: x,
			cy: y + 8,
			fr: 13,
			baseX: x,
			baseY: y + 12,
			kind: 'small',
			svg: g + `<circle r="3.5" fill="#ffd84d"/></g>`,
		};
	});
	placeItems(clamp(Math.round((W * H) / 158000), 4, 18), (x, y) => ({
		cx: x,
		cy: y + 4,
		fr: 16,
		baseX: x,
		baseY: y + 12,
		kind: 'small',
		shadow: shadow(x, y + 12, 15),
		svg: `<g transform="translate(${x | 0} ${y | 0})"><rect x="-4" y="0" width="8" height="12" rx="3" fill="#f3ead5"/>
        <path d="M-13 2 A13 11 0 0 1 13 2 Z" fill="#e3554f"/><circle cx="-4" cy="-3" r="2" fill="#fff"/><circle cx="5" cy="-1" r="1.6" fill="#fff"/></g>`,
	}));
	return s;
}
