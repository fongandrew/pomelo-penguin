/**
 * Tuning constants for the whole game. Pure data — no DOM. Distances are world
 * px, speeds px/s, gravity px/s², durations ms. The world is a long side-view
 * strip; the camera window is `W`×`H` scaled to fit, widened to fill the stage.
 */

/** Logical canvas size — the camera window into the world. */
export const W = 1100;
export const H = 600;

/** The grass line every runner stands on (pits cut holes in it). */
export const GROUND_Y = 440;

/** Gravity, px/s². */
export const GRAVITY = 2200;

/**
 * Min/max jump velocity, interpolated by charge (0..1) — the Hamster Islands
 * hold-to-charge model. A tap is a ~65px hop; a full charge clears ~510px and
 * peaks ~220px up (comfortably over the tallest tree).
 */
export const JUMP_VX = /** @type {[number, number]} */ ([160, 570]);
export const JUMP_VY = /** @type {[number, number]} */ ([450, 980]);

/** Time to charge from 0 to a full jump. */
export const CHARGE_TIME = 1100;

/**
 * Drag-to-aim jump (grab the bunny, pull toward where you want to go):
 * horizontal drag distance in screen-ish world px mapping to charge 0..1.
 * Below the minimum the gesture is a cancel.
 */
export const AIM_MIN_DRAG = 12;
export const AIM_MAX_DRAG = 240;

/** Fixed physics substep — the predictor integrates the exact same steps. */
export const STEP_MS = 1000 / 120;

/** Runner collision box: half-width and height above the feet (ears excluded). */
export const BUNNY_HW = 14;
export const BUNNY_H = 48;

/**
 * Terrain feel. Slides pull you downhill (SLIDE_ACC scaled by the slope, up
 * to SLIDE_MAX); on flat ground leftover slide speed fades by FRICTION, so a
 * fast slide coasts ~100px — sometimes right into whatever comes next.
 * Bumping a wall sends you back at BOUNCE × your speed. Lips up to STEP_SNAP
 * high are stepped onto; ground more than WALL_TOL above your feet is a wall.
 */
export const SLIDE_ACC = 1400;
export const SLIDE_MAX = 520;
export const FRICTION = 1400;
export const BOUNCE = 0.35;
export const STEP_SNAP = 12;
export const WALL_TOL = 14;

/** How far down into a pit counts as fallen in. */
export const PIT_FALL = 28;

/** Standing room on a pit's lip — feet this far inside the edge still land. */
export const PIT_LIP = 6;

/** Where every runner starts, and the horizontal reach for searching / grabbing. */
export const START_X = 120;
export const REACH = 150;

/** Landing this close to a dropped carrot picks it up without a tap. */
export const AUTO_GRAB = 26;

/** "Take" works when the carrot holder is this close. */
export const TAKE_RANGE = 90;

/** After the carrot changes hands, nobody can take it for this long. */
export const STEAL_GUARD_MS = 1500;

/** A bonk: frozen this long before snapping back an obstacle. */
export const HURT_MS = 700;

/** Post-respawn grace — obstacles can't hit a blinking bunny. */
export const INVULN_MS = 1000;

/** Pre-race countdown. */
export const COUNTDOWN_MS = 3000;

/** Obstacle geometry. */
export const SPIKE_H = 20;
export const FLAME_H = 30;
export const TREE_TRUNK_HW = 9;
export const SMASHER_W = 64;
export const SMASHER_BLOCK_H = 44;
export const SMASHER_LIFT = 170;
/** How high above the ground the branch a smasher hangs from is. */
export const SMASHER_BRANCH = 270;
