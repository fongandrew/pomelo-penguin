/**
 * Hand-drawn full-body critters (no emoji "floating heads"). One parametric
 * chibi renderer covers all 16 species via a spec table: round body + head,
 * two feet, species-specific ears/tail/face extras. `(x, y)` is the ground
 * point; positive `flip` faces right.
 */

import { TAU } from './util.js';

/** @typedef {import('./constants.js').Species} Species */

/**
 * @typedef {object} CritterSpec
 * @property {string} body Main fur/feather color.
 * @property {string} belly
 * @property {'round' | 'biground' | 'pointy' | 'floppy' | 'long' | 'droop' | 'side' | 'tuft'
 * 	| 'none'} ears
 * @property {'nub' | 'puff' | 'curl' | 'curlthin' | 'sweep' | 'thin' | 'bushy' | 'squirrel'
 * 	| 'none'} tail
 * @property {string} [earC] Ear color override (defaults to body).
 * @property {string} [inner] Inner-ear color.
 * @property {string} [head] Head color override (badger's white face).
 * @property {string} [muzzle] Light muzzle patch + nose (dog/bear).
 * @property {string} [snout] Oval snout with nostrils (pig/cow).
 * @property {string} [feet] Feet color override (chick/owl orange).
 * @property {boolean} [frogEyes] Eye bulges on top of the head.
 * @property {boolean} [owlEyes] Big round white eyes + beak.
 * @property {boolean} [whiskers]
 * @property {string} [beak] Small pointed beak (chick).
 * @property {string} [shell] Turtle shell dome.
 * @property {string} [spikes] Hedgehog spike coat.
 * @property {string} [patches] Cow patch color.
 * @property {string} [horns] Cow horn color.
 * @property {string} [stripes] Badger face-stripe color.
 * @property {boolean} [wing] Tiny folded wing on the body (chick).
 * @property {string} [wings] Folded side wings (owl).
 * @property {string} [nose] Big oval nose (koala).
 */

/** @type {Record<Species, CritterSpec>} */
export const CRITTER_SPECS = {
	dog: {
		body: '#c98d5e',
		belly: '#f2e2c8',
		ears: 'floppy',
		earC: '#a46f42',
		tail: 'curl',
		muzzle: '#f2e2c8',
	},
	cat: {
		body: '#9598a8',
		belly: '#e8e6ef',
		ears: 'pointy',
		inner: '#e9b3c0',
		tail: 'sweep',
		whiskers: true,
	},
	rabbit: { body: '#d8ccc0', belly: '#f6efe7', ears: 'long', inner: '#efb9c7', tail: 'puff' },
	bear: { body: '#a06b3f', belly: '#d9b98c', ears: 'round', tail: 'nub', muzzle: '#d9b98c' },
	frog: { body: '#6db54c', belly: '#cfe8a8', ears: 'none', tail: 'none', frogEyes: true },
	turtle: { body: '#79b465', belly: '#a8d18c', ears: 'none', tail: 'nub', shell: '#8a6a44' },
	mouse: {
		body: '#b9b3c8',
		belly: '#eae6f2',
		ears: 'biground',
		inner: '#efb9c7',
		tail: 'thin',
	},
	fox: {
		body: '#e08b3f',
		belly: '#fbe8d2',
		ears: 'pointy',
		earC: '#8a5a28',
		tail: 'bushy',
	},
	koala: {
		body: '#9aa1ad',
		belly: '#d6dae1',
		ears: 'biground',
		inner: '#e0b7c2',
		tail: 'none',
		nose: '#3d4148',
	},
	pig: { body: '#f0a8b8', belly: '#fbd3dc', ears: 'droop', tail: 'curlthin', snout: '#d87b91' },
	cow: {
		body: '#f2ede4',
		belly: '#f2ede4',
		ears: 'side',
		tail: 'thin',
		patches: '#5a524c',
		horns: '#ded3b8',
		snout: '#e8b9c4',
	},
	chick: {
		body: '#ffd166',
		belly: '#ffe3a0',
		ears: 'none',
		tail: 'none',
		beak: '#f08a24',
		feet: '#f08a24',
		wing: true,
	},
	owl: {
		body: '#a9825c',
		belly: '#e3cba4',
		ears: 'tuft',
		tail: 'none',
		owlEyes: true,
		beak: '#e0a41a',
		feet: '#f08a24',
		wings: '#8a6a44',
	},
	badger: {
		body: '#7d7d7d',
		belly: '#a8a8a8',
		ears: 'round',
		earC: '#5a5a5a',
		inner: '#f0eeea',
		tail: 'nub',
		head: '#f0eeea',
		stripes: '#3c3c3c',
	},
	squirrel: { body: '#b06f3d', belly: '#f0d9b8', ears: 'round', tail: 'squirrel' },
	hedgehog: {
		body: '#d8b184',
		belly: '#eed9b8',
		ears: 'round',
		tail: 'none',
		spikes: '#7a5b3a',
	},
};

const INK = '#2e342b';

/**
 * Draw a full-bodied critter standing at ground point `(x, y)`, about
 * `26 * s` px tall. `flip = 1` faces right, `-1` left.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Species} id
 * @param {number} x
 * @param {number} y
 * @param {number} s
 * @param {number} [flip]
 * @param {boolean} [shadow]
 */
export function drawCritter(ctx, id, x, y, s, flip = 1, shadow = true) {
	const spec = CRITTER_SPECS[id];
	ctx.save();
	ctx.translate(x, y);
	if (shadow) {
		ctx.fillStyle = 'rgba(46,52,43,0.15)';
		ctx.beginPath();
		ctx.ellipse(0, 0.5 * s, 8 * s, 2.8 * s, 0, 0, TAU);
		ctx.fill();
	}
	ctx.scale(s * flip, s);

	/** @type {(cx: number, cy: number, rx: number, ry: number, rot?: number) => void} */
	const blob = (cx, cy, rx, ry, rot = 0) => {
		ctx.beginPath();
		ctx.ellipse(cx, cy, rx, ry, rot, 0, TAU);
		ctx.fill();
	};

	// tail (behind the body)
	ctx.fillStyle = spec.body;
	ctx.strokeStyle = spec.body;
	switch (spec.tail) {
		case 'nub':
			blob(-7.2, -7.5, 2, 2);
			break;
		case 'puff':
			ctx.fillStyle = spec.belly;
			blob(-7, -7, 2.6, 2.6);
			break;
		case 'curl':
			ctx.lineWidth = 2.4;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.arc(-7.6, -10.5, 2.8, TAU * 0.2, TAU * 0.85);
			ctx.stroke();
			break;
		case 'curlthin':
			ctx.strokeStyle = spec.snout || spec.body;
			ctx.lineWidth = 1.5;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.arc(-7.4, -9, 1.9, TAU * 0.15, TAU * 0.9);
			ctx.stroke();
			break;
		case 'sweep':
			ctx.lineWidth = 2.4;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.moveTo(-6, -5.5);
			ctx.quadraticCurveTo(-11.5, -7, -11, -13);
			ctx.stroke();
			break;
		case 'thin':
			ctx.lineWidth = 1.4;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.moveTo(-6, -6);
			ctx.quadraticCurveTo(-11, -7, -11.5, -11);
			ctx.stroke();
			blob(-11.5, -11.5, 1.4, 1.8);
			break;
		case 'bushy':
			blob(-9.5, -10, 5, 3.6, -0.55);
			ctx.fillStyle = spec.belly;
			blob(-12.6, -13, 2.1, 2.1);
			ctx.fillStyle = spec.body;
			break;
		case 'squirrel':
			// big plume arcing up behind the back, a shade darker than the body
			ctx.fillStyle = '#96582a';
			blob(-7.6, -7.5, 3.9, 3.4);
			blob(-9.2, -13.5, 4.4, 4);
			blob(-7, -18.5, 3.4, 3.2);
			break;
		case 'none':
			break;
	}

	// feet
	ctx.fillStyle = spec.feet || spec.earC || spec.body;
	blob(-3.2, -0.8, 2.3, 1.6);
	blob(3.2, -0.8, 2.3, 1.6);

	// body + belly (turtles read as a green body peeking out of a shell rim,
	// so the shell goes down first and the body sits inside it)
	if (spec.shell) {
		ctx.fillStyle = spec.shell;
		blob(0, -8, 7.4, 6.8);
		ctx.fillStyle = spec.body;
		blob(0.4, -7.2, 5.4, 5);
		ctx.fillStyle = spec.belly;
		blob(0.8, -6.2, 3.5, 3.3);
	} else {
		ctx.fillStyle = spec.body;
		blob(0, -7.5, 7, 6.5);
		ctx.fillStyle = spec.belly;
		blob(1.5, -6, 4.2, 4.4);
	}

	// species coats over the body
	if (spec.spikes) {
		// spike mane ringing the head: left → over the top → right
		ctx.fillStyle = spec.spikes;
		for (let i = 0; i < 8; i++) {
			const a = Math.PI * 0.95 + (i / 7) * (1.1 * Math.PI);
			const bx = 0.5 + Math.cos(a) * 5.4,
				by = -15 + Math.sin(a) * 5;
			const tx = 0.5 + Math.cos(a) * 10.6,
				ty = -15 + Math.sin(a) * 9.8;
			const px = -Math.sin(a),
				py = Math.cos(a);
			ctx.beginPath();
			ctx.moveTo(bx + px * 1.8, by + py * 1.8);
			ctx.lineTo(tx, ty);
			ctx.lineTo(bx - px * 1.8, by - py * 1.8);
			ctx.closePath();
			ctx.fill();
		}
	}
	if (spec.patches) {
		ctx.fillStyle = spec.patches;
		blob(-3, -9.5, 3, 2.3, 0.3);
		blob(3.8, -5.5, 2.3, 1.8, -0.2);
	}
	if (spec.wing) {
		ctx.fillStyle = '#f3b73f';
		blob(-3.5, -8.5, 3, 2.1, 0.5);
	}
	if (spec.wings) {
		ctx.fillStyle = spec.wings;
		blob(-5.2, -9, 2.2, 4.2, 0.25);
		blob(5.8, -9, 2, 4, -0.2);
	}

	// ears (behind the head where they attach high)
	const earC = spec.earC || spec.body;
	switch (spec.ears) {
		case 'round':
			ctx.fillStyle = earC;
			blob(-2.6, -21.5, 2.6, 2.6);
			blob(4.4, -21.5, 2.6, 2.6);
			if (spec.inner) {
				ctx.fillStyle = spec.inner;
				blob(-2.6, -21.5, 1.3, 1.3);
				blob(4.4, -21.5, 1.3, 1.3);
			}
			break;
		case 'biground':
			ctx.fillStyle = earC;
			blob(-3.6, -21.5, 3.7, 3.7);
			blob(5.4, -21.5, 3.7, 3.7);
			if (spec.inner) {
				ctx.fillStyle = spec.inner;
				blob(-3.6, -21.5, 2, 2);
				blob(5.4, -21.5, 2, 2);
			}
			break;
		case 'pointy': {
			ctx.fillStyle = spec.body;
			/** @type {(bx: number) => void} */
			const ear = (bx) => {
				ctx.beginPath();
				ctx.moveTo(bx - 2.6, -19.5);
				ctx.lineTo(bx - 0.2, -26);
				ctx.lineTo(bx + 2.6, -20.2);
				ctx.closePath();
				ctx.fill();
			};
			ear(-2.2);
			ear(4.6);
			if (spec.earC) {
				ctx.fillStyle = spec.earC;
				ctx.beginPath();
				ctx.moveTo(-3.4, -22.4);
				ctx.lineTo(-2.4, -26);
				ctx.lineTo(-1.2, -22.6);
				ctx.closePath();
				ctx.fill();
				ctx.beginPath();
				ctx.moveTo(3.4, -22.6);
				ctx.lineTo(4.4, -26);
				ctx.lineTo(5.6, -22.8);
				ctx.closePath();
				ctx.fill();
			}
			break;
		}
		case 'floppy':
			// drawn after the head (below) so they hang over it
			break;
		case 'long':
			ctx.fillStyle = spec.body;
			blob(-1.6, -25.5, 2.1, 5.4, 0.16);
			blob(4, -25.5, 2.1, 5.4, -0.1);
			if (spec.inner) {
				ctx.fillStyle = spec.inner;
				blob(-1.6, -25, 1, 3.6, 0.16);
				blob(4, -25, 1, 3.6, -0.1);
			}
			break;
		case 'droop':
			ctx.fillStyle = spec.snout || spec.body;
			blob(-2.4, -20.8, 2.2, 2.6, 0.7);
			blob(4.6, -20.8, 2.2, 2.6, -0.7);
			break;
		case 'side':
			ctx.fillStyle = spec.body;
			blob(-4.8, -19, 2.9, 1.7, 0.25);
			blob(6.8, -19, 2.9, 1.7, -0.25);
			if (spec.horns) {
				ctx.fillStyle = spec.horns;
				blob(-1.8, -23, 1.2, 2, 0.5);
				blob(3.8, -23, 1.2, 2, -0.5);
			}
			break;
		case 'tuft':
			ctx.fillStyle = spec.body;
			ctx.beginPath();
			ctx.moveTo(-4.6, -20.5);
			ctx.lineTo(-3.4, -25);
			ctx.lineTo(-1, -21.5);
			ctx.closePath();
			ctx.fill();
			ctx.beginPath();
			ctx.moveTo(3, -21.5);
			ctx.lineTo(5.4, -25);
			ctx.lineTo(6.6, -20.5);
			ctx.closePath();
			ctx.fill();
			break;
		case 'none':
			break;
	}

	// head
	ctx.fillStyle = spec.head || spec.body;
	blob(1, -16.5, 6.6, 6.4);
	if (spec.ears === 'floppy') {
		ctx.fillStyle = earC;
		blob(-4.2, -18.5, 2.1, 4, 0.4);
		blob(6.4, -18.5, 2.1, 4, -0.4);
	}
	if (spec.patches) {
		ctx.fillStyle = spec.patches;
		blob(4.2, -19.5, 2.8, 2.2, -0.4);
	}
	if (spec.stripes) {
		// two tall bands running from above the ears down to the muzzle,
		// plus a nose tip on the central white stripe
		ctx.fillStyle = spec.stripes;
		blob(-1.3, -17, 1.3, 5.4, 0.14);
		blob(3.9, -17, 1.3, 5.4, -0.14);
		ctx.fillStyle = INK;
		blob(1.2, -12.4, 1, 0.8);
	}

	// face
	if (spec.frogEyes) {
		ctx.fillStyle = spec.body;
		blob(-2, -21.8, 2.5, 2.5);
		blob(4.2, -21.8, 2.5, 2.5);
		ctx.fillStyle = '#fff';
		blob(-1.8, -22, 1.7, 1.7);
		blob(4.4, -22, 1.7, 1.7);
		ctx.fillStyle = INK;
		blob(-1.4, -22, 0.8, 0.8);
		blob(4.8, -22, 0.8, 0.8);
		ctx.strokeStyle = INK;
		ctx.lineWidth = 0.9;
		ctx.beginPath();
		ctx.arc(1.2, -15.5, 2.6, TAU * 0.08, TAU * 0.42);
		ctx.stroke();
	} else if (spec.owlEyes) {
		ctx.fillStyle = '#fff';
		blob(-1.4, -17, 2.5, 2.5);
		blob(3.6, -17, 2.5, 2.5);
		ctx.fillStyle = INK;
		blob(-1, -17, 1.2, 1.2);
		blob(4, -17, 1.2, 1.2);
		if (spec.beak) {
			ctx.fillStyle = spec.beak;
			ctx.beginPath();
			ctx.moveTo(0.4, -15.4);
			ctx.lineTo(1.3, -12.8);
			ctx.lineTo(2.2, -15.4);
			ctx.closePath();
			ctx.fill();
		}
	} else {
		ctx.fillStyle = spec.stripes ? '#fff' : INK;
		const eyeR = spec.stripes ? 0.75 : 0.95;
		blob(-1.2, -17.4, eyeR, eyeR);
		blob(3.4, -17.4, eyeR, eyeR);
		if (spec.muzzle) {
			ctx.fillStyle = spec.muzzle;
			blob(2.2, -14.4, 2.8, 2.1);
			ctx.fillStyle = INK;
			blob(2.4, -15.4, 1, 0.8);
		} else if (spec.snout) {
			ctx.fillStyle = spec.snout;
			blob(2.6, -15, 2.7, 2);
			ctx.fillStyle = 'rgba(46,52,43,0.55)';
			blob(1.7, -15, 0.5, 0.7);
			blob(3.5, -15, 0.5, 0.7);
		} else if (spec.nose) {
			ctx.fillStyle = spec.nose;
			blob(1.6, -15.8, 1.7, 2.4);
		} else if (spec.beak) {
			ctx.fillStyle = spec.beak;
			ctx.beginPath();
			ctx.moveTo(9.2, -15.6);
			ctx.lineTo(5.4, -17.3);
			ctx.lineTo(5.4, -14.2);
			ctx.closePath();
			ctx.fill();
		} else if (!spec.stripes) {
			// badger's nose is drawn with its stripes above
			ctx.fillStyle = INK;
			blob(1.4, -15.2, 0.8, 0.6);
		}
		if (spec.whiskers) {
			ctx.strokeStyle = 'rgba(46,52,43,0.5)';
			ctx.lineWidth = 0.6;
			for (const dy of [-15.8, -14.4]) {
				ctx.beginPath();
				ctx.moveTo(4.6, dy);
				ctx.lineTo(9, dy - 0.6);
				ctx.stroke();
				ctx.beginPath();
				ctx.moveTo(-2.2, dy);
				ctx.lineTo(-6.4, dy - 0.6);
				ctx.stroke();
			}
		}
	}
	ctx.restore();
}

/**
 * A small drawn duck for map markers (same silhouette as the in-game boat
 * duck, static). `(x, y)` is the waterline center.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} s
 */
export function drawDuckIcon(ctx, x, y, s) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(s, s);
	ctx.fillStyle = '#ffd166';
	ctx.beginPath();
	ctx.ellipse(0, 0, 15, 10, 0, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(-13, -2);
	ctx.quadraticCurveTo(-21, -8, -14, -9);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = '#f3b73f';
	ctx.beginPath();
	ctx.ellipse(-2, 0, 8, 5.5, -0.25, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#ffd166';
	ctx.beginPath();
	ctx.arc(10, -12, 7.5, 0, TAU);
	ctx.fill();
	ctx.fillStyle = '#f08a24';
	ctx.beginPath();
	ctx.moveTo(16, -13);
	ctx.lineTo(24, -10.5);
	ctx.lineTo(16, -8.5);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = INK;
	ctx.beginPath();
	ctx.arc(11.5, -13.5, 1.6, 0, TAU);
	ctx.fill();
	ctx.restore();
}
