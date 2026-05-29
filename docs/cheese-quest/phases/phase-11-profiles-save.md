# Phase 11 — Profiles & localStorage Save

## Goal

Persist progress across browser sessions, with named profiles so multiple kids (or the same kid restarting) can each have their own state. After this phase: opening the game shows a profile picker, picking a profile loads exactly the room and state the player left in, auto-saves happen at known points, and "reset progress" actually wipes a profile.

## Scope

### New / changed

- `src/save.js` (new) — single source of truth for the localStorage schema. Exposes `loadAll()`, `saveProfile(profile)`, `deleteProfile(id)`, `setLastUsed(id)`.
- `src/ui.js` — profile picker overlay (full-canvas), styled to match the in-game theme.
- All earlier phases: anywhere we already stored "story flags" or "last room" in plain `localStorage`, migrate that read/write through `save.js`.

## localStorage schema

Single key per master spec: `cheeseQuest:v1`. Value is a JSON-stringified object:

```ts
{
  lastUsedProfileId: string | null,
  profiles: {
    [id: string]: {
      id: string,
      name: string,
      createdAt: number,           // ms epoch
      currentLevel: 1 | 2 | 3 | 'completed',
      currentRoomId: string | null,
      hearts: { current: number, pool: number },
      carryingRock: boolean,
      perLevel: {
        [levelN: number]: {
          collectedCheese: Array<{ roomId: string, x: number, y: number }>,
          defeatedEnemies: Array<{ roomId: string, anchorId: string }>,
          consumedRocks: Array<{ roomId: string, x: number, y: number }>,
          collectedHearts: Array<{ roomId: string, x: number, y: number }>,
          uncollectedHearts: Array<{ roomId: string, x: number, y: number }>,
        }
      },
      flags: {
        intro_seen: boolean,
        first_rock_seen: boolean,
        // future flags here
      },
      completed: boolean,           // true if level 3 finished
    }
  }
}
```

The `:v1` in the key is intentional — if we later need an incompatible schema change, we move to `:v2` and write a tiny migrator that reads `:v1` and rewrites to `:v2`. Don't try to forward-compatibly read both at once.

## Auto-save points (master spec § Auto-save)

- On level transition (after `loadLevel(n)` settles).
- On cheese pickup.
- On room transition.
- After a dialogue overlay closes.

**Not** during slide, mid-fight, or mid-projectile. Master spec is explicit: "Mid-slide and mid-fight state is not serialized — load drops you at your last room entry with current heart count."

Implementation note: this means **on load, the lobster always lands on the entry door of `currentRoomId`**, not at some arbitrary `(tileX, tileY)`. We never persist sub-room position. This drastically simplifies serialization.

## Profile picker

Shown on every page load before the game starts. UI:

- List of existing profiles with their name and a "delete" button.
- A "new profile" button → name input → creates the profile, sets it as `lastUsedProfileId`, jumps to game.
- The most recent profile is **pre-selected** (visually highlighted; pressing Enter or tapping a "play" button enters with that profile).
- If `lastUsedProfileId` is set, picker can be skipped via a small "continue as X" affordance — but **always** allow opening the picker via a HUD button so a different player can take over.

## Reset

- Profile menu (accessible from a HUD ⚙ button or a key like Esc) offers "reset progress" for the current profile. Confirms before wiping. Resets `currentLevel`, `currentRoomId`, hearts, carrying flag, perLevel maps, and `completed`. **Keeps** the profile itself and its name.
- Completion screen also offers "reset" — shorthand for the same operation.

## Migration of pre-Phase-11 state

If Phase 10 wrote `intro_seen` / `first_rock_seen` to bare localStorage keys, the Phase 11 work should:

1. On first load after deploy, detect those keys.
2. Create a default profile named "Player" if none exists.
3. Migrate the flags into that profile.
4. Delete the old keys.

This is a one-shot migration. Future flags go through `save.js` from the start.

## Tests

### Vitest (unit)

- Round-trip: serialize a profile, deserialize, deep-equal.
- `saveProfile` writes only the profile being saved, doesn't clobber siblings.
- `deleteProfile` removes the profile and updates `lastUsedProfileId` if needed.
- Reset preserves the profile but clears progress.
- Migration logic: given a localStorage with old flag keys, after `loadAll()` the keys are gone and a default profile carries the flags.

### Playwright (browser)

`tests/e2e/cheese-quest-save.spec.js` — heavy use of `page.evaluate(() => localStorage.*)` and `page.reload()`.

- **Fresh browser shows picker**: `localStorage.clear()`, reload → profile picker overlay visible.
- **New profile boots into game**: type a name, click "play" → game starts at level 1 spawn; intro plays.
- **Reload preserves progress**: collect some cheese, transition to room B → reload → profile picker pre-selects current profile, entering loads `state.currentRoomId === 'B'` and `state.cheeseCollected[1].size > 0`.
- **Reload drops you on entry door**, not on arbitrary tile: confirms master-spec rule (no sub-room position serialized). Mid-slide before reload → after reload, lobster is on the room's entry door regardless.
- **Carrying rock survives reload**: pick up rock, reload → `state.lobster.carryingRock === true` (within the same level).
- **Defeated enemies persist**: kill a jellyfish, reload → that one is still gone; the rest reset to anchors.
- **Reset wipes progress, keeps profile**: from settings, reset → `state.currentLevel === 1`, intro plays again (because `intro_seen` was wiped). Profile name still in `localStorage.cheeseQuest:v1.profiles`.
- **Multiple profiles isolated**: create profile A, advance to level 2, switch to picker, create profile B, advance to room 2 → `localStorage` has two profile entries with independent state. Switching back to A shows A's progress.
- **localStorage write timing**: collect a cheese, immediately read `localStorage.cheeseQuest:v1` → that cheese is in the saved state (proves auto-save fired on pickup).
- **Migration from pre-Phase-11 state**: pre-populate `localStorage` with an old-style `intro_seen` key, reload → after `loadAll()`, the bare key is gone, a "Player" profile exists with `flags.intro_seen === true`.

## Definition of done

- [ ] Fresh browser shows profile picker. New profile starts at level 1 with the intro.
- [ ] Reload the page after some progress: profile picker pre-selects the player; entering loads them at the room they left, with their hearts and pool.
- [ ] Carrying a rock through a room transition + reload: rock state preserved.
- [ ] Defeated enemies stay defeated across reloads.
- [ ] Reset progress sends the player back to level 1 intro (intro plays again because flags were wiped — that's correct behavior).
- [ ] Multiple profiles don't interfere with each other.
- [ ] Playwright save spec covers picker, reload-preserves-progress, reload-drops-on-door, rock-survives, defeated-persists, reset, multi-profile isolation, auto-save timing, migration.
- [ ] `npm run check` clean.

## Out of scope

- Cloud sync / cross-device profiles (master spec § Out of scope).
- Best-run / score tracking.
- Profile avatars.
