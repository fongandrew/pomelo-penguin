/**
 * Procedural canal-network generation: a jittered grid of nodes, a spanning
 * forest plus extra loops for a maze, one or two one-way "current" rings, and
 * docks with resident critters. Pure — takes numbers in, returns a `World`.
 */

import { ANIMALS, CANAL_HW, G, SIZES } from './constants.js';
import { closestOnSeg, dist2, lerp, pick, rand, shuffle } from './util.js';

/** @typedef {import('./state.js').World} World */
/** @typedef {import('./state.js').Node} Node */
/** @typedef {import('./state.js').Edge} Edge */
/** @typedef {import('./state.js').Dock} Dock */
/** @typedef {import('./state.js').Tree} Tree */
/** @typedef {import('./constants.js').MapSize} MapSize */

/**
 * Generate a world, retrying until the connectivity/flow constraints hold.
 * After a dozen strict attempts the constraints are relaxed so we always
 * return something playable.
 *
 * @param {number} shift
 * @param {MapSize} mapSize
 * @returns {World}
 */
export function generateWorld(shift, mapSize) {
	for (let attempt = 0; ; attempt++) {
		const w = tryGenerate(shift, mapSize, attempt >= 12);
		if (w) return w;
	}
}

/**
 * One generation attempt; returns `null` when a constraint fails so the
 * caller can re-roll.
 *
 * @param {number} shift
 * @param {MapSize} mapSize
 * @param {boolean} lax Accept weaker connectivity instead of re-rolling.
 * @returns {World | null}
 */
function tryGenerate(shift, mapSize, lax) {
	const sz = SIZES[mapSize];
	const si = Math.min(shift - 1, 2);
	const cols = /** @type {number} */ (sz.cols[si]);
	const rows = /** @type {number} */ (sz.rows[si]);

	// --- nodes: a flat grid, gently jittered ---
	/** @type {Node[]} */
	const nodes = [];
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			nodes.push({ x: c * G + rand(-9, 9), y: r * G + rand(-9, 9), c, r, id: nodes.length });
		}
	}
	/**
	 * @param {number} c
	 * @param {number} r
	 * @returns {Node | null}
	 */
	const at = (c, r) =>
		c >= 0 && c < cols && r >= 0 && r < rows ? /** @type {Node} */ (nodes[r * cols + c]) : null;

	// --- candidate canal edges between grid neighbours ---
	/** @type {Array<{ a: Node, b: Node }>} */
	const cands = [];
	for (const n of nodes) {
		const e = at(n.c + 1, n.r);
		if (e) cands.push({ a: n, b: e });
		const s = at(n.c, n.r + 1);
		if (s) cands.push({ a: n, b: s });
	}

	// --- spanning forest (union-find) then extra loops for a canal maze ---
	const parent = nodes.map((_, i) => i);
	/** @param {number} i */
	const find = (i) => {
		let r = i;
		while (/** @type {number} */ (parent[r]) !== r) r = /** @type {number} */ (parent[r]);
		return r;
	};
	/**
	 * @param {number} i
	 * @param {number} j
	 */
	const union = (i, j) => {
		const a = find(i),
			b = find(j);
		if (a === b) return false;
		parent[a] = b;
		return true;
	};
	/** @type {Edge[]} */
	const edges = [];
	/** @param {{ a: Node, b: Node }} spec */
	function addEdge(spec) {
		const len = Math.hypot(spec.b.x - spec.a.x, spec.b.y - spec.a.y);
		edges.push({ a: spec.a, b: spec.b, len, flowDir: 0, flowSpeed: 0, id: edges.length });
		union(spec.a.id, spec.b.id);
	}
	shuffle(cands);
	const leftovers = [];
	for (const c of cands) {
		if (union(c.a.id, c.b.id)) addEdge(c);
		else leftovers.push(c);
	}
	// extra loops make the maze interesting and give the currents room to circle
	for (const c of leftovers) if (Math.random() < 0.5) addEdge(c);

	// --- adjacency + reachability from a random start ---
	/** @type {Map<number, Array<[number, number]>>} */
	const adjN = new Map(nodes.map((n) => [n.id, []]));
	for (const e of edges) {
		/** @type {Array<[number, number]>} */ (adjN.get(e.a.id)).push([e.b.id, e.len]);
		/** @type {Array<[number, number]>} */ (adjN.get(e.b.id)).push([e.a.id, e.len]);
	}
	const connected = nodes.filter((n) => /** @type {Array<unknown>} */ (adjN.get(n.id)).length);
	if (!connected.length) return null;
	const start = pick(connected);
	const reach = new Set([start.id]);
	const q = [start.id];
	while (q.length) {
		const u = /** @type {number} */ (q.pop());
		for (const [v] of /** @type {Array<[number, number]>} */ (adjN.get(u))) {
			if (!reach.has(v)) {
				reach.add(v);
				q.push(v);
			}
		}
	}
	if (!lax && reach.size < nodes.length * 0.9) return null;

	/* --- current loops (highways). One or two one-way rings depending on size.
	   After marking, EVERY reachable spot must still reach every other WITHOUT
	   fighting the current (flow one-way, calm canals two-way), or we re-roll. --- */
	let flowOK = false;
	for (let ft = 0; ft < 12 && !flowOK; ft++) {
		for (const e of edges) {
			e.flowSpeed = 0;
			e.flowDir = 0;
		}
		let ok = true;
		for (let li = 0; li < sz.loops; li++) {
			if (!markFlow(edges, reach)) {
				ok = false;
				break;
			}
		}
		if (ok && flowStrongOK(edges, reach, start.id)) flowOK = true;
	}
	if (!flowOK) {
		for (const e of edges) {
			e.flowSpeed = 0;
			e.flowDir = 0;
		}
		if (!lax) return null;
	}

	// --- docks on reachable calm canal edges, each assigned a resident critter ---
	const dockEdges = shuffle(
		edges.filter((e) => !e.flowSpeed && reach.has(e.a.id) && reach.has(e.b.id)),
	);
	const nDocks = Math.min(sz.docks, dockEdges.length);
	if (nDocks < (lax ? 2 : 4)) return null;
	const cast = shuffle(ANIMALS.slice());
	/** @type {Dock[]} */
	const docks = [];
	for (let i = 0; i < nDocks; i++) {
		const e = /** @type {Edge} */ (dockEdges[i]);
		const t = rand(0.35, 0.65);
		const px = lerp(e.a.x, e.b.x, t),
			py = lerp(e.a.y, e.b.y, t);
		const dx = (e.b.x - e.a.x) / e.len,
			dy = (e.b.y - e.a.y) / e.len;
		const side = Math.random() < 0.5 ? 1 : -1;
		const nx = -dy * side,
			ny = dx * side;
		docks.push({
			edge: e,
			padX: px + nx * (CANAL_HW + 10),
			padY: py + ny * (CANAL_HW + 10),
			x: px + nx * (CANAL_HW * 0.35),
			y: py + ny * (CANAL_HW * 0.35),
			hx: px + nx * (CANAL_HW + 34),
			hy: py + ny * (CANAL_HW + 34), // where the critter/hut sits
			ang: Math.atan2(dy, dx),
			side,
			animal: /** @type {import('./constants.js').Animal} */ (cast[i % cast.length]),
			id: i,
		});
	}

	// --- scenery (trees only — the huts belong to the docks) ---
	/** @type {Tree[]} */
	const scenery = [];
	const b = { minX: -70, maxX: (cols - 1) * G + 70, minY: -70, maxY: (rows - 1) * G + 70 };
	let tries = 0;
	outer: while (scenery.length < Math.round(cols * rows * 0.7) && tries++ < 1400) {
		const x = rand(b.minX, b.maxX),
			y = rand(b.minY, b.maxY);
		for (const e of edges) {
			if (closestOnSeg(x, y, e.a.x, e.a.y, e.b.x, e.b.y).d < CANAL_HW + 30) continue outer;
		}
		for (const d of docks) if (dist2(x, y, d.hx, d.hy) < 46 * 46) continue outer;
		for (const s of scenery) if (dist2(x, y, s.x, s.y) < 50 * 50) continue outer;
		scenery.push({ x, y, size: rand(0.8, 1.2), tint: pick(['#5e9450', '#6da55b', '#4f8747']) });
	}

	return { cols, rows, nodes, edges, adjN, docks, scenery, start, reach };
}

/**
 * Mark a one-way highway circuit: seed the longest simple cycle through a
 * sampled edge, then grow the ring by swapping edges for longer detours. Big
 * loop, no dead ends. Returns the loop length, or `null` on failure.
 *
 * @param {Edge[]} edges
 * @param {Set<number>} reach
 * @returns {number | null}
 */
function markFlow(edges, reach) {
	/** @param {Edge} e */
	const flowable = (e) => !e.flowSpeed && reach.has(e.a.id) && reach.has(e.b.id);
	/** @typedef {{ to: number, e: Edge, sgn: number }} Step */
	/** @type {Map<number, Step[]>} */
	const adj = new Map();
	for (const e of edges) {
		if (!flowable(e)) continue;
		if (!adj.has(e.a.id)) adj.set(e.a.id, []);
		if (!adj.has(e.b.id)) adj.set(e.b.id, []);
		/** @type {Step[]} */ (adj.get(e.a.id)).push({ to: e.b.id, e, sgn: 1 });
		/** @type {Step[]} */ (adj.get(e.b.id)).push({ to: e.a.id, e, sgn: -1 });
	}
	if (adj.size < 6) return null;
	/**
	 * BFS route between nodes avoiding `banned` edges.
	 *
	 * @param {number} from
	 * @param {number} to
	 * @param {Set<number>} banned
	 * @returns {Step[] | null}
	 */
	const route = (from, to, banned) => {
		/** @type {Map<number, { u: number, step: Step }>} */
		const prev = new Map();
		const seen = new Set([from]);
		const q = [from];
		while (q.length) {
			const u = /** @type {number} */ (q.shift());
			if (u === to) break;
			for (const step of adj.get(u) || []) {
				if (banned.has(step.e.id) || seen.has(step.to)) continue;
				seen.add(step.to);
				prev.set(step.to, { u, step });
				q.push(step.to);
			}
		}
		if (!prev.has(to)) return null;
		/** @type {Step[]} */
		const steps = [];
		let c = to;
		while (c !== from) {
			const p = /** @type {{ u: number, step: Step }} */ (prev.get(c));
			steps.unshift(p.step);
			c = p.u;
		}
		return steps;
	};
	const cand = shuffle(edges.filter(flowable));
	/** @type {{ e: Edge, path: Step[], len: number } | null} */
	let best = null;
	for (const e of cand.slice(0, 18)) {
		const path = route(e.a.id, e.b.id, new Set([e.id]));
		if (path && (!best || path.length + 1 > best.len)) best = { e, path, len: path.length + 1 };
	}
	if (!best || best.len < 6) return null;
	const loop = best.path.concat([{ to: best.e.a.id, e: best.e, sgn: -1 }]); // closing step travels b -> a
	for (let grow = 0; grow < 8 && loop.length < 18; grow++) {
		const i = Math.floor(Math.random() * loop.length);
		const st = /** @type {Step} */ (loop[i]);
		const u = st.sgn > 0 ? st.e.a.id : st.e.b.id;
		const v = st.sgn > 0 ? st.e.b.id : st.e.a.id;
		const bannedIds = new Set(loop.map((x) => x.e.id));
		const alt = route(u, v, bannedIds);
		if (alt && alt.length > 1) loop.splice(i, 1, ...alt);
	}
	for (const st of loop) {
		st.e.flowSpeed = 92;
		st.e.flowDir = st.sgn;
	}
	return loop.length;
}

/**
 * Can every reachable spot still reach every other WITHOUT fighting a
 * current? Flow edges are one-way; calm canals are two-way.
 *
 * @param {Edge[]} edges
 * @param {Set<number>} reach
 * @param {number} startId
 * @returns {boolean}
 */
export function flowStrongOK(edges, reach, startId) {
	/** @type {Map<number, number[]>} */
	const fwd = new Map();
	/** @type {Map<number, number[]>} */
	const rev = new Map();
	for (const id of reach) {
		fwd.set(id, []);
		rev.set(id, []);
	}
	/**
	 * @param {number} u
	 * @param {number} v
	 */
	const link = (u, v) => {
		/** @type {number[]} */ (fwd.get(u)).push(v);
		/** @type {number[]} */ (rev.get(v)).push(u);
	};
	for (const e of edges) {
		const u = e.a.id,
			v = e.b.id;
		if (!reach.has(u) || !reach.has(v)) continue;
		if (e.flowSpeed) {
			if (e.flowDir > 0) link(u, v);
			else link(v, u);
		} else {
			link(u, v);
			link(v, u);
		}
	}
	/** @param {Map<number, number[]>} adj */
	const covers = (adj) => {
		const seen = new Set([startId]);
		const q = [startId];
		while (q.length) {
			const n = /** @type {number} */ (q.pop());
			for (const m of /** @type {number[]} */ (adj.get(n))) {
				if (!seen.has(m)) {
					seen.add(m);
					q.push(m);
				}
			}
		}
		return seen.size === reach.size;
	};
	return covers(fwd) && covers(rev);
}

/**
 * Dijkstra distance between two node ids along the canal network (used to
 * price jobs by how far the delivery actually is).
 *
 * @param {World} world
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export function pathDist(world, a, b) {
	const dist = new Map([[a, 0]]);
	const done = new Set();
	for (;;) {
		let u = -1,
			best = Infinity;
		for (const [id, d] of dist) {
			if (!done.has(id) && d < best) {
				best = d;
				u = id;
			}
		}
		if (u === -1) return 900;
		if (u === b) return best;
		done.add(u);
		for (const [v, w] of /** @type {Array<[number, number]>} */ (world.adjN.get(u))) {
			const nd = best + w;
			if (nd < (dist.get(v) ?? Infinity)) dist.set(v, nd);
		}
	}
}
