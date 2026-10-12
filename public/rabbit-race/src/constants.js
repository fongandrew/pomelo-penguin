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
 * hold-to-charge model. A tap is a ~60px hop; a full charge clears ~435px and
 * peaks ~190px up (enough to top the tallest tree).
 */
export const JUMP_VX = /** @type {[number, number]} */ ([150, 520]);
export const JUMP_VY = /** @type {[number, number]} */ ([430, 920]);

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
export const BUNNY_HW = 13;
export const BUNNY_H = 36;

/** How far down into a pit counts as fallen in. */
export const PIT_FALL = 28;

/** Standing room on a pit's lip — feet this far inside the edge still land. */
export const PIT_LIP = 6;

/** Where every runner starts, and the horizontal reach for searching / grabbing. */
export const START_X = 120;
export const REACH = 150;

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

/** The CPU rival's charge noise (± fraction of a full charge) and think time. */
export const AI_ERR = 0.035;
export const AI_BLUNDER = 0.06;
export const AI_THINK_MS = /** @type {[number, number]} */ ([380, 720]);
export const AI_TAKE_DELAY = 550;
