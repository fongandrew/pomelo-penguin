# Panda Roll — Game Design & Implementation Spec

**High concept:** A panda tucks into a ball and rolls down a hill. The player steers, glides, and bounces through varied terrain to maximize a score built from collectibles and finish time. Cute on the surface, but the depth comes from managing momentum: speed earns points and air, but costs control.

**Platform target [DECIDED]:** Ships as a single build that runs in a **desktop web browser** and on **mobile/iPad touch** (in-browser). This is a hard constraint and drives several decisions below — most importantly input (§8) and engine choice (§10). Design every interaction to work with both a keyboard/mouse/gamepad and a touchscreen from day one; do not bolt touch on later.

This document is the handoff brief. Decisions marked **[DECIDED]** are fixed; items marked **[OPEN]** are deliberately left to the implementer or a follow-up pass.

---

## 1. Core loop

1. Panda starts at the top of a course, tucked into a ball.
2. Gravity pulls it downhill. Player steers, jumps over hazards, glides off ramps, and threads through collectible-rich lines.
3. Player crosses the finish line.
4. Score is tallied: collectibles + combo multiplier + time bonus + air/trick bonus.
5. Show final score with a breakdown (collectibles / combo / time / air), offer retry. The fantasy is "find the perfect line and ride it clean."

**Win condition [DECIDED]:** Reach the finish line. There is no fail state from running out of health; the only loss is a bad score (and optionally a soft time limit — see §7).

---

## 2. Movement & physics

The panda is a sphere collider in **roll** form. Everything below tunes around that.

### Roll (primary state) [DECIDED]
- Gravity-driven. The course trends downhill, so the panda accelerates naturally; the player rarely needs to push forward.
- **Steering:** left/right input applies a turning force.
- **Speed vs. control tension [DECIDED, core]:** steering authority is *inversely proportional* to current speed. At low speed the panda turns sharply; at high speed it turns wide. This is the central skill expression — committing to a fast line means giving up precision. Expose the curve as a tunable (e.g. `steerAuthority = baseAuthority * clamp(1 - speed/maxSteerSpeed, minAuthority, 1)`).
- **Speed (forward/back) [DECIDED — no manual control]:** there is **no dedicated brake or accelerate input.** Two reasons: it keeps the touch layout to three actions (steer / tuck / jump), and—more importantly—it preserves the core tension. The player can't trivially brake into every turn; they must read the line and use *terrain* (mud, water, grass) to scrub speed. Speed control stays diegetic.
  - The one concession is a **light contextual forward auto-assist:** if the panda nearly stalls on a shallow slope, apply a gentle nudge so the player isn't dumped into walk-recovery over a minor dip. Walk stays reserved for genuine ditches/pits. Tune the assist to be invisible when things are going well.

### Unroll → context-dependent [DECIDED]
One input toggles tuck/untuck. What "untucked" does depends on whether the panda is airborne:

- **Airborne → Glide.** Panda spreads into a flying-squirrel pose. Reduced fall speed, increased lateral steering authority, reduced forward speed. Used to extend air, line up landings, and snatch high collectibles. Re-tucking mid-air drops the panda and converts the fall back into roll speed on landing (reward a clean, well-timed tuck-and-slam — see Feel §9).
- **Grounded → Walk.** A slow waddle. **Intentionally low-utility.** Its *only* real purpose is recovery: getting unstuck from a ditch, pit, or dead-flat spot where gravity won't restart the roll. The player walks back to a slope, then re-tucks to resume rolling. Do not balance the game around walking as a traversal option.

### Jump / Bounce [DECIDED]
- A **charged jump**: hold to compress the ball against the ground (visible squash), release to launch. Charge level scales jump height.
- Primary uses: clear obstacles (rocks, logs, fences), reach ramps, hop over ditches to avoid the walk-recovery penalty entirely.
- **Bounce pads** in the world (e.g. hot springs, mushrooms) give a fixed or scaled bounce regardless of charge.
- **[OPEN]** whether landing a jump *on the beat* of rhythmic terrain (see §3) grants a small boost. Nice-to-have, not required for v1.

---

## 3. Surfaces (the speed-modifier system) — no accretion

The panda never grows or picks anything up. Variety comes entirely from the surface it's rolling on. Each surface modifies **friction/speed** and **steering grip**. Suggested starting set:

| Surface | Speed effect | Grip / steering | Notes |
|---|---|---|---|
| Grass | Baseline | Normal | Default terrain |
| Stone path | Slightly faster | Normal | Smooth, predictable fast line |
| Ice | Much faster | Very low | High risk, high reward; easy to overshoot turns |
| Mud | Slower, sticky | High | Safe but kills momentum; punishes greedy lines |
| Gravel / scree | Slower | Normal, "rattly" | Mild speed tax; visual/audio rattle |
| Wet leaves | Faster | Low | Slippery; looks safe, isn't |
| Boost strip (bamboo slats / arrows) | Big speed up | Normal | Designer-placed reward lane |
| Shallow water | Slower | Normal | Drag; use to *intentionally* scrub speed before a hard turn |

Implement as a per-surface material with `{ frictionMultiplier, gripMultiplier, maxSpeedMultiplier }` so designers can author new surfaces by data, not code. **[OPEN]** final tuning values.

---

## 4. Collectibles & scoring

### Collectible tiers [DECIDED]
- **Fruit** (apples, oranges, peaches): common, low value. Scatter densely to draw lines.
- **Chinese food** (dumplings, baozi, spring rolls, etc.): rarer, higher value. Place on risky or skillful lines (off ramps, on the ice shortcut, mid-glide).
- **Rare / golden tier — red envelopes (hóngbāo) & coins [DECIDED]:** high value, sparse. Place as the payoff on the riskiest lines and biggest ramps — the items that reward the players who commit to a dangerous route. Coins can be the standard rare pickup; a red envelope can be the top-value "jackpot" that's worth going out of your way for.

Collecting is contactless-on-touch (roll/glide through it). No inventory, no weight.

### Combo multiplier [DECIDED]
- Collecting items in quick succession (within a rolling time window, e.g. 2s, refreshed on each pickup) builds a multiplier. Missing the window resets it.
- This rewards reading the course and maintaining flow — the multiplier, not raw item value, should be where good players pull ahead.

### Scoring formula [DECIDED, tunable]
```
FinalScore = (CollectibleValue * ComboMultiplier)
           + TimeBonus
           + AirBonus
```
- **TimeBonus [DECIDED — continuous]:** `max(0, parTime - actualTime) * timeRate`. Faster always pays more, smoothly — no medal cliffs. Set `parTime` per course; `timeRate` is the tuning knob for how much speed matters vs. collecting.
- **AirBonus [DECIDED — in v1]:** small points per second of glide/air time, encouraging ramp and glide use. Keep the rate low enough that it rewards stylish play without overtaking the collectible + time pillars.

The two pillars the player explicitly asked for — **hit elements** and **finish fast** — are intentionally in tension: the collectible-rich line is often not the fastest line. That tradeoff is the game.

---

## 5. Level / terrain structure

- **Overall trend: downhill**, but undulating — rises, dips, banked turns, plateaus. [DECIDED]
- **Ramps:** for air, shortcuts, and reaching high collectibles. [DECIDED]
- **Branching lines [DECIDED, recommended]:** offer at least two routes through major sections — e.g. a fast/dangerous ice line vs. a slower collectible-dense grass line. This is the cheapest way to make scoring decisions meaningful and add replay value.
- **Ditches / pits / dead-flat spots [DECIDED]:** the one place where walk-recovery matters. Place them as soft punishments for bad lines or missed jumps. A player who jumps well never needs to walk.
- **Obstacles:** rocks, logs, fences, trees — things to steer around or jump over. Hitting them scrubs speed (and thus time + combo), but does not "kill."
- **Start gate** and **finish line** with clear readable framing.
- **[OPEN]** seasons/weather as a reskin-and-retune of one geometry (icy winter, muddy spring, leaf-strewn autumn) is a strong, cheap replayability lever — flagged for later, not v1.

---

## 6. Camera

- Chase cam behind and slightly above the ball. [DECIDED]
- Pulls back and lowers FOV-feel as speed increases to sell velocity and show more of what's coming. [DECIDED]
- Smooth/damped follow; avoid jitter on bumpy terrain. During glide, ease to a slightly wider/higher framing to show landing options.
- **[OPEN]** how much the camera leads into turns.

---

## 7. Pause / exit [DECIDED]
No soft time limit. The finish line is the only natural end. Provide a **pause control** (button on touch, Esc/Start on desktop) that opens a small menu: **Resume / Restart / Quit to menu.** This is the player's way to bail out of or restart a run at any time — including if they somehow get truly stuck. Pausing freezes the simulation and the timer.

---

## 8. Controls (cross-platform)

All input routes through an **abstract action map** (`steerAxis`, `tuckToggle`, `jumpCharge`/`jumpRelease`, `cameraNudge`). Devices bind to actions; gameplay code never reads raw keys or touches. The same actions must be drivable from keyboard/mouse, gamepad, **and** touch.

### Desktop (keyboard/mouse + optional gamepad)

| Action | Input |
|---|---|
| Steer | A,D / arrows / left stick |
| Tuck ↔ Untuck (glide/walk) | Shift or Space-tap / face button |
| Charge + Jump | Hold + release a key / face button |
| Camera nudge | Mouse / right stick |
| Pause / exit menu | Esc / Start |

### Touch (phone / iPad) [DECIDED]
Thumb-zone layout, designed so both hands rest at screen edges and never cover the action:
- **Steer — left thumb [DECIDED]:** a **virtual stick / touch-drag** on the lower-left (drag left or right of an anchor point). Reliable, works identically across devices. (Tilt/orientation steering is deferred to a *later, opt-in setting* — never the default and never required.)
- **Tuck/Untuck — right thumb:** a tap button (lower-right).
- **Charge + Jump — right thumb:** a hold-and-release button. The charged-jump mechanic maps perfectly to touch: press-and-hold to charge, lift to launch. Place it where the resting thumb already sits.
- **Pause — top corner:** small button opening Resume / Restart / Quit (§7).
- **Camera:** auto-follow only on touch by default; no manual camera control required to play.

### iPad specifics
iPads may have a Magic Keyboard, trackpad, or game controller attached. Support all of them via the same action map, and let the player switch input mid-session without a settings trip (detect last-used device, swap the on-screen prompts/HUD accordingly). Hide touch controls when a physical input is active.

### Cross-platform input rules [DECIDED]
- Never gate a core action behind an input only one platform has (no "right-click to X", no "two-finger gesture" for anything essential).
- Respect **safe areas** (notches, home indicator, rounded corners); keep thumb buttons clear of them.
- Audio and fullscreen on mobile browsers require a user gesture — start them on the first tap (e.g. a "Tap to start" gate), not on load.
- Provide a sensitivity/dead-zone setting for steering; touch and stick want different curves.

---

## 9. Feel / juice (what makes it "cute and ridiculous")

These are not optional polish — they carry the tone:
- **Squash & stretch** on the ball: compress on jump-charge and on landing, stretch at high speed.
- **Tuck-and-slam payoff:** a clean mid-air re-tuck that lands going downhill should *visibly and audibly* reward momentum (dust burst, speed lines, a little "pomf").
- **Panda expressions:** wide-eyed at high speed, dizzy spirals when stuck/walking, content when gliding.
- **Collectible pops:** satisfying pickup sound + particle, ascending pitch as the combo climbs.
- **Surface feedback:** distinct roll audio per surface (ice = smooth hiss, gravel = rattle, mud = squelch). This doubles as a gameplay readability cue.
- **Avalanche of cuteness on the finish:** confetti, a big score count-up, the panda doing a little pose.

---

## 10. Scope & tech notes

- **3D**, single-player, single-character.
- Needs a real-ish **rigid-body physics** layer for the rolling sphere, surface materials, and collisions.
- **Engine [DECIDED]: Three.js + Rapier.** One web codebase runs on desktop browsers and mobile/iPad touch with no app-store step. Rapier (WASM) handles the rolling-sphere rigid body, per-surface materials, and collisions; Cannon-es is an acceptable lighter fallback if Rapier proves heavy on low-end mobile.
- **Mobile-web performance budget [DECIDED constraint]:**
  - Target a stable **60 fps on desktop and a mid-tier tablet; 30 fps floor** on older phones. Profile on a real device early, not just desktop.
  - Keep draw calls and physics bodies modest; favor instanced collectibles/props, baked lighting, LODs, and a capped physics step. Mind WebGL memory and texture sizes on mobile.
  - Provide a quality toggle (or auto-detect) that scales shadows/particle density/draw distance so low-end phones still hit the framerate floor.
- **Orientation [DECIDED]: landscape only.** Render the game in landscape; on a portrait-held phone, either auto-rotate the canvas into landscape or show a "rotate your device" prompt until the player turns it. Build the HUD for landscape only — no portrait layout needed.
- Build a touch-friendly, responsive **HUD** (score, combo, timer) that scales across screen sizes within landscape.
- Author surfaces, collectibles, and obstacles as **data-driven prefabs/components** so designers can build courses without touching physics code.

---

## 11. v1 vs. later

**v1 (must-have):** roll + speed/control tension, tuck↔glide↔walk, charged jump + bounce pads, surface system, fruit + Chinese-food + golden (red envelope/coin) collectibles, combo multiplier, collectible + continuous-time + air scoring, one course with at least one branch, chase camera, desktop + touch controls (virtual-stick steer, action-map driven), landscape rendering, pause/restart/quit, mobile-web framerate floor met on a real device, responsive HUD, core feel pass.

**Later (nice-to-have):** rhythm-on-beat boosts, seasons/weather variants, multiple courses, optional opt-in tilt steering.

---

## 12. Remaining tuning (post-greenlight, not blockers)
These are values to dial in during build, not design decisions:
1. Surface tuning values — friction/grip/max-speed per material (§3).
2. Combo window duration and multiplier curve (§4).
3. `timeRate` and `airRate` balance vs. collectible values (§4).
4. Forward auto-assist strength / stall threshold (§2).
5. Camera turn-lead and speed-based pullback amounts (§6).
6. Rapier vs. Cannon-es if mobile physics perf is tight (§10).
