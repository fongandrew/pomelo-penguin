# Phase 4 — Level Files & Multi-Room World

## Goal

Replace the hardcoded room with a real level loaded from a plain-text file. Implement doors and room transitions. Build out level 1 (4 rooms, seaweed theme). After this phase: Lobstery can walk through a door and land in the next room; the screen swaps instantly per master spec ("flip-screen" model).

## Scope

### New modules

- `src/level.js` — fetches `/cheese-quest/levels/levelN.txt` (absolute path per the README's cross-cutting convention — relative paths would 404 when the user visits `/cheese-quest` without the trailing slash), parses header + rooms, returns a structured `Level` object.
- `src/world.js` — extended to hold the active level + active room. `enterRoom(state, roomId, entryDoor)` sets up the new room, places the lobster on the entry door, sets `justTransitioned = true`.

### New asset

- `levels/level1.txt` — the actual level 1 content, 4 rooms, seaweed-themed grids. Spawn in room A; finish flag in room D; cheese spread across rooms B/C/D.

### `render.js` updates

- Reads the active room from state instead of the Phase 2 hardcoded grid.
- Background pattern + wall sprite chosen from the level's `theme` field. For now: just sand-checker + green walls. Real themed sprites land in Phase 12 — but the **theme field is wired up now** so phase 7/8 themes don't require plumbing changes.

## Level file format

Defined in master spec § "Level Files." Format summary:

- `name:` and `theme:` top-level keys.
- A `map:` block whose indented lines are an ASCII **super-map**: each `[XX]` cell is a unique 2-character room ID, and `[  ]` (two spaces between brackets) marks an empty cell. Rooms whose cells are adjacent left/right or up/down share an edge.
- Then `[XX]` grid blocks (one per room ID) of 10×10 characters.

The parser must:

1. Tokenize the header up to the first `[X]` block: `name:`, `theme:`, then the indented `map:` block.
2. Build adjacency from the super-map: for each room ID, find its left/right/up/down neighbor by checking the four orthogonal cells.
3. For each `[XX]` block, read lines into a 2D character grid.
4. Map each character via the legend table (master spec § Legend). Door tiles (`_`) are stored on the room with empty `destRoomId`/`destX`/`destY`.
5. **Pair doors**: for each door at edge E in room R, find R's super-map neighbor N on E, then find a door in N on the opposite edge at the same cross-axis position. Set the original door's `destRoomId`/`destX`/`destY` to that match.
6. **Validate** at the end of parsing:
   - Exactly one `L` and one `F` across the level.
   - Every super-map cell has a `[XX]` block; every `[XX]` block has a super-map cell; no duplicate IDs in the map.
   - Door tiles are on a perimeter edge of their room.
   - Door's edge has a super-map neighbor; the neighbor has a door at the matching cross-axis position.
   - Patrols don't overlap cheese/finish/spawn/doors/rocks or each other.
   - Rooms are rectangular.
7. **Bad files fail loudly**: throw with a message naming the offending room. The boot path catches and renders a red text panel on canvas.

## POC reference

POC has the **room-and-door mechanics** working with hardcoded JS rooms:

- `ROOMS` map of grids and `ROOM_ADJACENCY` from→{direction:to} (~lines 269–328).
- `enterRoom` reducer (~413–429) sets up lobster position + `justTransitioned` flag.
- `doorTarget` (~673–696) computes destination room + entry tile from the door's edge position. **Auto-pairing by edge position** — POC matches what we now do, just with the adjacency baked into JS instead of read from a super-map.
- `triggerDoorTransition` + `tryDoorMove` + the `justTransitioned` lifecycle (~698–725, 789–797, 936–946) — port forward exactly. The "step off the door tile clears the suppression flag" detail is in `updateLobsterVisual`'s ~line 944.

What this phase adds beyond POC:
- The **plain-text level file format** and parser, including the super-map adjacency block.
- Multi-level support (POC has only "the level"); `loadLevel(n)` swaps in the new file's rooms.
- Validation pass (no patrol on bad tiles, no orphan grid blocks, mismatched door positions, etc.).
- Theme registry with placeholder `drawSeaweedWall` / `drawShipwreckWall` / `drawCoralWall`.

## Door semantics

- A door tile (`_` in the grid) is single-tile and must be on a room edge.
- Stepping onto a door triggers `enterRoom(targetRoom, entryX, entryY)`. The lobster lands on the target door tile.
- `state.lobster.justTransitioned = true` immediately after the transition. While set, the slide-complete handler doesn't auto-trigger another transition (which would otherwise bounce the lobster right back).
- **Override**: if the through-direction is *re-pressed* (released and pressed again) or *tapped* while standing on the door post-transition, suppression clears and the player can go back. A held key alone does not override.
- Clear `justTransitioned` once the lobster steps off the door tile.

## Theme pipeline

`level.theme` is one of `'seaweed' | 'shipwreck' | 'coral'`. The renderer has a small theme registry:

```js
const THEMES = {
  seaweed:   { background: drawSandChecker, wall: drawSeaweedWall },
  shipwreck: { background: drawPlanks,      wall: drawShipwreckWall },
  coral:     { background: drawReef,        wall: drawCoralWall },
};
```

For Phase 4, only `seaweed` has real implementations; the others can be `drawPlaceholder` until their phase. This is the minimum hook so themes drop in as one-line additions.

## Tests

### Vitest (unit)

- Parser tests: golden-file tests against a small fixture level (`tests/fixtures/level-tiny.txt`) covering: 2 rooms, 1 door connecting them, a cheese, a spawn, a finish flag, a jellyfish patrol anchor. Assert auto-pairing produced the expected `destRoomId`/`destX`/`destY`.
- Validator tests: feed broken levels, assert each error case throws with a useful message:
  - missing `L`, missing `F`, two `L`s
  - duplicate room ID in the map
  - super-map cell with no `[XX]` block (and vice versa)
  - door not on a perimeter edge
  - door on an edge with no super-map neighbor
  - mismatched door cross-axis positions between paired rooms
  - non-rectangular room
  - unknown character in grid
- `enterRoom(roomId, x, y)` reducer tests: lobster lands at the given tile, `justTransitioned` set.

### Playwright (browser)

`tests/e2e/cheese-quest-rooms.spec.js`:

- Boot lands in the spawn room: `state.currentRoomId` matches the level's spawn-room super-map ID.
- **Door transition**: place lobster adjacent to a door via debug helper, hold direction toward it, wait for transition → `state.currentRoomId` changes to the door's target and `state.lobster.{tileX, tileY}` equal the matching door's coords in the new room.
- **`justTransitioned` suppression**: after transition, idle for a few ticks → lobster stays in the new room (no auto-bounce). Re-press the through-direction → bounces back as expected.
- **Bad level file → red error panel**: stub the level fetch via `page.route(...)` with broken text, assert `__game.error` is exposed with the offending room ID.
- **Level fetch URL is absolute**: intercept network requests via `page.route('**/levels/*.txt', ...)` and assert the URL is `/cheese-quest/levels/level1.txt` (not relative). Catches a regression of the absolute-path convention from the README.

## Definition of done

- [ ] Level 1 file parses without error.
- [ ] Visiting the game lands you in the spawn room of level 1.
- [ ] Walking onto a door swaps to the target room with the lobster on the entry door tile.
- [ ] Holding a direction through a door doesn't immediately bounce back (suppression works).
- [ ] Re-tapping the through-direction goes back through.
- [ ] Bad level file → red error panel naming the offending room.
- [ ] Playwright rooms spec covers transition, suppression, error-panel, and absolute-path-fetch assertions.
- [ ] `npm run check` clean.

## Out of scope

- Picking up cheese / triggering finish flag (Phase 5).
- Enemies that the patrol anchors imply (Phase 6).
- Per-level state persistence across rooms (Phase 6 — for "defeated enemies stay defeated" — and Phase 11 for save/load).
