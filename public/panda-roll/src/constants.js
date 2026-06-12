/**
 * Central tunables for Panda Roll. The spec (§12) calls these out as dial-in
 * values — they live here, not inline, so a balancing pass touches one file.
 */

export const PHYS = {
	gravity: 28,
	pandaRadius: 0.8,

	// Roll
	rollDrag: 0.16, // rolling resistance per second, scaled by surface friction
	maxSpeed: 32, // soft cap, scaled by surface maxSpeedMultiplier
	softCapDrag: 2.5, // how hard the soft cap reins in excess speed

	// Steering — turn rate is inversely proportional to speed (spec §2, core).
	// Steering rotates the velocity vector (momentum is preserved), so fast
	// lines turn wide instead of scrubbing to a crawl.
	steerBaseTurnRate: 2.6, // rad/s at standstill
	steerMinTurnRate: 0.15, // floor, as a fraction of the base rate
	maxSteerSpeed: 34, // speed at which the turn rate bottoms out
	steerLowSpeedAccel: 8, // below crawling speed, steer as a direct nudge
	airSteerTuck: 6, // tucked-in-air lateral accel (token control)

	// Forward auto-assist (spec §2): invisible nudge out of near-stalls on
	// shallow slopes so minor dips never force walk-recovery.
	stallSpeed: 2.4,
	stallSlope: 0.08,
	stallAssist: 5,

	// Charged jump: hold compresses the ball, release launches.
	jumpChargeTime: 0.7, // seconds of hold for a full charge
	jumpMin: 8,
	jumpMax: 16,
	walkHop: 8, // fixed hop from walk form (recovery)
	chargeDrag: 0.6, // extra drag while compressed against the ground

	// Glide (untucked + airborne)
	glideGravityFactor: 0.22,
	glideFallCap: 5, // terminal fall speed while gliding
	glideSteerAuthority: 16,
	glideForwardDrag: 0.3,

	// Landing
	slamConvert: 0.5, // fraction of impact speed converted to roll speed (tucked)
	slamMinImpact: 6, // below this the landing is too soft to count as a slam
	walkLandDamp: 0.2, // untucked landings plop into a near-stop

	// Walk (untucked + grounded) — intentionally low-utility recovery mode.
	walkSpeed: 3.4,
	walkSteer: 6,
	walkSettle: 10, // 1/s convergence of velocity to the waddle

	// Obstacles & course walls
	obstacleScrub: 0.4, // tangential speed multiplier on a hit
	obstacleBounce: 4, // push-back speed away from the obstacle
	wallRestitution: 0.4,
	wallMargin: 0.4,
};

export const SCORE = {
	comboWindow: 2, // seconds between pickups to keep the chain alive (spec §4)
	comboStep: 0.25, // multiplier gained per chained pickup
	comboMax: 5,
	timeRate: 60, // points per second under par — continuous, no medal cliffs
	airRate: 25, // points per second of air/glide time
	/**
	 * Collectible point values by tier (spec §4).
	 * @type {{ fruit: number, food: number, coin: number, envelope: number }}
	 */
	values: { fruit: 10, food: 50, coin: 150, envelope: 500 },
};

/** Contactless pickup radius from panda centre to collectible centre. */
export const PICKUP_RADIUS = 1.7;
