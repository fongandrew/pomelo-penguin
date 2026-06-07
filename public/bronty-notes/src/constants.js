/**
 * Tuning constants and the phase enum. No logic lives here — every other module
 * imports its magic numbers from this file so the gameplay feel is tweakable in
 * one place. Defaults are deliberately *loose* (slow scroll, wide timing
 * windows) so an early reader has lots of time to find each note. See spec §5.
 */

/**
 * Timing windows for grading a press, in seconds. Loose on purpose. `hit` is the
 * full crossing window (any correct press while the leaf overlaps the hit line
 * counts); `good` and `perfect` are tighter bands around the beat center that
 * earn nicer feedback but the same +1 score.
 *
 * @type {{ perfect: number, good: number }}
 */
export const TUNING = {
	perfect: 0.12, // ±120 ms — sparkle
	good: 0.22, // ±220 ms
};

/** Extra pixels of slack added to the leaf half-width when sizing the hit window. */
export const HIT_GRACE_PX = 26;

/** Seconds a leaf takes to travel from the right edge to the hit line (slow = generous). */
export const TRAVEL_SEC = 6.5;

/** Floor on scroll speed (px/s) so very narrow screens still feel like motion. */
export const MIN_SPEED = 90;

/** Silent lead-in before the first leaf reaches the line (seconds). */
export const LEAD_IN = 4.0;

/**
 * Seconds Bronty stays tucked below the staff after a round starts before rising
 * to his resting height — gives the player a clear look at the clef first, since
 * his head hovers right over it.
 */
export const BRONTY_RISE_DELAY = 1.0;

/** Trailing time after the last leaf crosses before the results screen (seconds). */
export const TAIL = 2.2;

/** How long Bronty stays sad after a wrong/missed note (seconds). */
export const SAD_DURATION = 0.65;

/** Duration of a chomp lunge (seconds). */
export const CHOMP_DURATION = 0.36;

/**
 * Bronty's head geometry. `mouthDx`/`mouthDy` are the offset from the head's
 * center to its mouth (bite) point in the head's local frame; `state.bronty`'s
 * position IS the mouth point, so the head is drawn back-left of it and the leaf
 * flies into the mouth. `restX` is the resting head-center X just inside the
 * left edge. `backDx`/`backDy` is where the neck attaches at the back of the head.
 */
export const BRONTY = { mouthDx: 32, mouthDy: 6, restX: 58, backDx: -22, backDy: 3 };

/** localStorage key prefix for the persisted best streak, suffixed by level id. */
export const BEST_KEY = 'brontynotes_best';

/** localStorage keys for the persisted audio settings. */
export const MUTE_KEY = 'brontynotes_muted';
export const VOLUME_KEY = 'brontynotes_volume';

/** localStorage key for the persisted play mode ('turn' | 'time'). */
export const MODE_KEY = 'brontynotes_mode';

/**
 * Play modes (spec follow-up). `'turn'` is hunt-and-peck: the current note waits
 * at the line indefinitely until the right key is pressed — no time pressure,
 * the gentle default for a brand-new reader. `'time'` is the original timed,
 * scrolling beat.
 *
 * @type {{ TURN: 'turn', TIME: 'time' }}
 */
export const MODE = { TURN: 'turn', TIME: 'time' };

/** Turn-mode leaf spacing easing rate and the pause before the results screen. */
export const TURN_EASE = 9;
export const TURN_END_DELAY = 0.7;

/**
 * Game phase. `MENU` shows the title screen, `SELECT` the level picker, `PLAY`
 * the live song, `OVER` the celebration/results screen, `PRACTICE` the free-play
 * playground (no scoring, no scroll).
 *
 * @type {{ MENU: 0, PLAY: 1, OVER: 2, SELECT: 3, PRACTICE: 4 }}
 */
export const PHASE = { MENU: 0, PLAY: 1, OVER: 2, SELECT: 3, PRACTICE: 4 };
