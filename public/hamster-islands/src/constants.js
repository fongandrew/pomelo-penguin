/**
 * Tuning constants for the whole game. Pure data — no DOM, no Matter. The
 * physics numbers were dialed in on the POC and are in Matter's native units
 * (velocities are px per 16.6ms step, forces are Matter force units).
 */

/** Logical canvas size — the camera window into the world. */
export const W = 1100;
export const H = 600;

/** Baseline water surface Y (waves modulate around this — see physics.js). */
export const WATER_Y = 410;

/** Islands sit with their walkable top a bit above the waterline. */
export const ISLAND_TOP_Y = WATER_Y - 30;

/**
 * Min/max jump velocity, interpolated by charge (0..1). The minimum is a
 * deliberate micro-hop so small children can inch forward safely; the max
 * lands a full-charge jump at ~300px — well short of any island gap, so
 * crossings always need at least one placed platform.
 */
export const JUMP_VX = /** @type {[number, number]} */ ([1.6, 6.4]);
export const JUMP_VY = /** @type {[number, number]} */ ([5.0, 11.5]);
export const CHARGE_TIME = 1400;

/**
 * Drag-to-aim jump (grab the hamster, pull toward where you want to go):
 * horizontal drag distance in world px mapping to charge 0..1. Below the
 * minimum the gesture is a cancel.
 */
export const AIM_MIN_DRAG = 12;
export const AIM_MAX_DRAG = 260;

/** Buoyancy model (see applyBuoyancy). */
export const BUOY_K = 0.0000052;
export const BUOY_DAMP = 0.0026;
export const WATER_AIRDRAG = 0.26;
export const RIGHT_SPRING = 0.0018;
export const RIGHT_DAMP = 0.0012;
export const KEEL_MAX = 0.22;

/** Air drag used by both the bodies and the jump predictor. */
export const AIR_DAMP = 0.988;

/** How far below the local water surface counts as fallen in. */
export const DROWN_DEPTH = 20;

export const SHARK_RANGE = 90;
export const SHARK_LOW = WATER_Y - 46;

export const COYOTE_MS = 130;

/** Post-respawn grace period — hazards can't hit a blinking hamster. */
export const INVULN_MS = 1800;

/** Camera zoom bounds (pinch / wheel). */
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 2.8;

/** Crab pinch: knockback speed and re-pinch cooldown. */
export const CRAB_RANGE = 30;
export const CRAB_KNOCK_VX = 4.2;
export const CRAB_KNOCK_VY = 5.5;
export const CRAB_COOL_MS = 1000;

/** Volcano cycle fractions: calm until warnAt, smoking until eruptAt, then lava. */
export const VOLCANO_WARN_AT = 0.55;
export const VOLCANO_ERUPT_AT = 0.75;

/** Wave crest shape: gaussian half-width and the width of the wash zone. */
export const WAVE_SIGMA = 180;
export const WAVE_WASH_RANGE = 160;
export const WAVE_WASH_PUSH = 0.32;

/**
 * Wind shelter: an item this close upwind (and taller than the hamster)
 * blocks gusts. Generous — one big crate should cover about half an
 * island-to-island gap of calm water behind it.
 */
export const SHELTER_RANGE = 280;

/**
 * Grounded gust push: the grip normally plants the hamster instantly, so an
 * unsheltered gust instead slides him directly — this much velocity gained
 * per frame, up to the cap.
 */
export const WIND_GROUND_PUSH = 0.55;
export const WIND_GROUND_MAX = 2.4;

/** How hard ice fights the hamster's usual instant-plant grip (velocity kept per frame). */
export const ICE_SLIDE_KEEP = 0.997;
