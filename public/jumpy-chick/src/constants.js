/**
 * Tuning constants and the phase enum. No logic lives here — every other module
 * imports its magic numbers from this file so the gameplay feel is tweakable in
 * one place.
 */

/** Downward acceleration (px/s²). */
export const GRAVITY = 1500;
/** Vertical velocity applied on a tap-jump (negative = up). */
export const JUMP_VEL = -780;
/** Base forward (rightward) speed; ramps with score via `forwardVel`. */
export const FORWARD_VEL = 200;
/** Water surface as a ratio of screen height. */
export const WATER_Y_RATIO = 0.78;
/** Upward acceleration while flapping (exceeds gravity for a net rise). */
export const FLAP_FORCE = 2400;
/** Cap on upward speed during a flap so it stays gentle. */
export const FLAP_MAX_VY = -260;
/** Starting (and max) number of lives. */
export const MAX_LIVES = 5;
/** Max seconds of flapping allowed per air-trip. */
export const MAX_AIR_FLAP = 3;
/** localStorage key for the persisted best score. */
export const BEST_KEY = 'jumpychick_best';

/**
 * Game phase. `MENU` shows the title screen, `PLAY` is the live run, `OVER` is
 * the splash-and-game-over state.
 *
 * @type {{ MENU: 0, PLAY: 1, OVER: 2 }}
 */
export const PHASE = { MENU: 0, PLAY: 1, OVER: 2 };
