# Bronty the Brontosaurus — Note-Reading Side-Scroller

A sight-reading game for an early reader (K–2). Notes scroll right→left as **leaves**;
**Bronty** stretches his neck up and down to eat the leaf at the right height. Because
vertical position on a staff *is* pitch, reaching the correct height = reading the note.

Target: a single standalone HTML/JS file. No build tooling, no external assets required.

---

## 1. Core loop

1. Leaves drift in from the right edge at the **height of their note** on the staff.
2. A fixed **hit line** sits near the left edge, just where Bronty's head can reach.
3. The player holds the correct piano key while the leaf crosses the hit line.
4. Bronty's **head and neck shoot out from the left edge** at the leaf's height and chomp
   the leaf at the hit line, then retract.
5. Pressing any key (on-screen or computer) plays its pitch immediately — ear and eye
   train together at all times, including on wrong notes.

The staff occupies the **top zone**; the piano keyboard occupies the **bottom zone**.
Bronty is anchored at the **left edge**; his long neck emerges from there at the height of
the note and lunges right to the hit line to chomp.

---

## 2. Bronty mechanic (the "game" feel)

- **Emergence height = pitch.** The neck emerges from the **left edge** at the leaf's
  vertical position. That position maps exactly to a staff position, and the leaf and the
  neck's emergence point must share one `pitch → y` function so they never disagree.
- **Chomp = a horizontal lunge.** On a correct keypress, the head darts right along that
  height to the hit line, chomps, and retracts. The lunge is the keypress made visible;
  its timing is what the scoring reads.
- **Resting position:** neck retracted just inside the left edge, head hovering at the
  clef's landmark height (treble: the G line; bass: the F line). Treble levels mostly
  emerge *higher* than rest; bass levels mostly *lower* — quietly reinforcing the clef
  difference.
- **Eat = success.** Correct key held through the crossing → the chomp connects.
- **Perfect = a clean snap** on the beat → sparkle + bonus (see scoring).
- **Miss is soft.** Leaf drifts past uneaten, small "aw" from Bronty, no scary buzzer.
  Early levels never punish with lives; later levels may.

### Score and Bronty's happiness — two separate things

**Score** is simple: **+1 for every note played correctly**, cumulative, never goes down.
It's the "how did I do" tally for the song.

**Happiness** is Bronty's **mood, driven by streak** — *consecutive* correct notes. Each
correct note in a row makes him happier and smilier (big grin → smile → neutral as the
baseline range). A **wrong or missed note makes him sad/grumpy and breaks the streak**, so
happiness drops. Build a streak back up and he cheers up again. His face animates across
the mood range from the current happiness value, giving per-note emotional feedback
separate from the dry score number. Neither one can end the run (no fail state).

---

## 3. Orientation

- **Landscape-locked.** The two-zone layout needs the width.
- On portrait devices, show a friendly interstitial (animated rotating-phone icon, Bronty
  tipped on his side) saying "Turn me sideways!" rather than trying to reflow. Resume
  automatically when rotated.
- Attempt the Screen Orientation API lock where supported; the interstitial is the
  reliable fallback.

---

## 4. Keyboard

Two octaves, pivoting on **Middle C (C4)**.

- **Treble levels:** C4 → C6 (Middle C up two octaves).
- **Bass levels:** C2 → C4 (Middle C down two octaves).

So the on-screen keyboard re-anchors around the clef, with Middle C always present as the
shared hinge. 15 white keys + 10 black keys per range.

The **on-screen tappable keyboard is the primary input** for a young kid. Computer-key
mapping is a secondary convenience (useful for a parent demoing). Suggested computer
mapping, two rows = two octaves:

| Octave | White keys (C D E F G A B) | Black keys |
|---|---|---|
| Lower  | `Z X C V B N M` | `S D _ G H J` (C# D# _ F# G# A#) |
| Upper  | `Q W E R T Y U I` (…B C) | `2 3 _ 5 6 7` (C# D# _ F# G# A#) |

Early levels should **highlight only the active note range** on the keyboard (dim or
gently disable the rest) so the kid isn't hunting across 25 keys for one of two answers.

---

## 5. Scoring

Per the design: holding the correct key while the leaf is on the line = success; nailing
the beat = bonus.

Define, per leaf: a **crossing window** (the time the leaf body overlaps the hit line,
proportional to leaf width ÷ scroll speed) and a **beat center** T (midpoint of that
window).

- **Hit (success):** correct key held at any point during the crossing window. With slow
  scrolling and a wide leaf, this window is generous — there's plenty of time to find the
  note. A hit gives **+1 score** and **extends the happiness streak**.
- **Good:** correct key's press onset within ±220 ms of T.
- **Perfect:** press onset within ±120 ms of T → sparkle (a nicer chomp; still +1 score).
- **Wrong or missed note:** no score, and it **breaks the streak** → Bronty gets sad.

All windows are **tunable constants** at the top of the file, defaulted **loose** so a
beginner has lots of time to figure out each note; tighten them as a later difficulty
knob. Remember the two meters are independent: **score** counts correct notes and only
goes up; **happiness** tracks the current streak and rises/falls with it. There is **no
fail state** — nothing ever ends the run early (see §6).

---

## 6. Difficulty & levels

A level is defined by four largely independent knobs:

`(clef, note set, scroll speed, rhythm complexity)`

Each level is a **finite song that ends** — play the sequence to completion, then a
results / celebration screen. There is **no fail state and no lives**: missing notes only
dips Bronty's happiness, never ends the run. The "score" for a song is essentially how
happy Bronty ended up.

- **Clef:** treble first; bass is treated as harder (introduced later).
- **Note set:** start at **landmark notes**, expand outward from Middle C.
- **Scroll speed:** slow to start; increasing speed is its own difficulty axis.
- **Rhythm:** uniform quarter notes first; mixed durations later.

Treble landmarks to anchor on: **Middle C (C4)** and **Treble G (G4)** (the line the clef
curls around). Bass landmark: **Bass F (F3)** plus Middle C.

### Sketch progression

| # | Clef | Notes | Speed | Rhythm |
|---|------|-------|-------|--------|
| 1 | Treble | C4, G4 (landmarks only) | Slow | Uniform ♩ |
| 2 | Treble | C4–G4 (fill the steps) | Slow | Uniform ♩ |
| 3 | Treble | C4–C5 | Medium | Uniform ♩ |
| 4 | Treble | C4–C6 (full range) | Medium | Mixed ♩ ♪ 𝅗𝅥 |
| 5 | Treble | full range | Fast | Mixed |
| 6 | Bass | C4, F3 (landmarks) | Slow | Uniform ♩ |
| 7 | Bass | F3–C4 | Slow | Uniform ♩ |
| 8 | Bass | C2–C4 (full range) | Medium→fast | Mixed |

Level-select screen with locked/unlocked states; clearing a level unlocks the next.

---

## 7. Note sequences

Prefer **real micro-melodies** restricted to each level's note set over pure random —
more musical and more satisfying, and it smuggles in actual repertoire:

- *Hot Cross Buns* = E–D–C (fits a 3-note landmark level)
- *Mary Had a Little Lamb* = E–D–C–D–E–E–E
- *Twinkle Twinkle* (C–C–G–G–A–A–G) once G is in range

Mix authored tunes with constrained random generation (bias toward landmarks; cap leap
size early so notes mostly step to neighbors). Store sequences as data so new ones are
easy to add.

---

## 8. Practice / playground mode

- Free keyboard: press keys, hear pitches, no scoring, no scrolling.
- **Toggle: show staff position** — pressing a key lights up where that note sits on the
  staff (and optionally its letter name), so it doubles as a "what does this key look
  like?" explorer.
- Stretch: record a short sequence and watch it scroll back as a playable mini-level.

---

## 9. Visual style

- **Background: purple** (kid's pick). Pick a friendly mid-purple and keep the staff,
  leaves, and Bronty high-contrast against it so notes stay easy to read.
- Bright, rounded, storybook art; the mood face on Bronty should be readable at a glance.

---

## 10. Sound

- **Web Audio synthesized tones**, shaped piano-ish: fast attack, exponential decay, a
  small stack of harmonics. Zero assets, instant, fully tunable, keeps it one file.
- Play on every keypress (right or wrong) and on Bronty's chomp.
- Sampled piano is a clean future upgrade if more warmth is wanted; not needed for v1.
- Master volume + mute control (audio-heavy game; parents will want this).

---

## 11. Learning-support toggles

- **Note letter on play/eat (always on):** whenever a key is pressed or a leaf is eaten,
  display that note's letter (C, D, E…) prominently — e.g. a big letter popping near
  Bronty's head / the hit line, and/or on the key itself. This is *not* just an early-level
  toggle; it's always shown so the kid constantly connects key ↔ staff position ↔ letter.
- **Note-name leaves:** additionally show the letter inside the leaf for early levels; this
  one can fade out as the player improves. Default on for levels 1–2.
- Landmark notes can be drawn with a distinct leaf color so they read as anchors.
- Favor **icons, color, and sound over text** otherwise — reading words is its own load at
  this age (the single note letter is the deliberate exception, since it's the thing being
  taught).

---

## 12. Data model sketch (for the build step)

```js
const TUNING = {
  perfectMs: 120,   // loose on purpose — lots of time for a beginner
  goodMs: 220,
  // crossing window derived from leaf width / speed (slow speed => wide window)
};

// SCORE: +1 per correct note, cumulative, never decreases.
// HAPPINESS: derived from the current streak of consecutive correct notes.
//   correct note  -> streak++  -> happier
//   wrong/missed  -> streak = 0 -> sad, then climbs back as streak rebuilds
// Map streak -> mood face, e.g. 0:grumpy, 1-2:neutral, 3-5:smile, 6+:big grin.

// One source of truth shared by leaf renderer AND Bronty's neck emergence point:
function pitchToY(pitch, clef) { /* MIDI/step number → staff pixel Y */ }

const LEVELS = [
  {
    id: 1,
    name: "Hello, Middle C",
    clef: "treble",
    noteSet: ["C4", "G4"],          // explicit set, or {low, high} range
    speedPxPerSec: 70,              // slow start
    rhythm: "uniform-quarter",       // | "mixed"
    showNoteNames: true,             // note letter is always shown regardless (see §11)
    sequence: "auto",                // | authored array of {pitch, durationBeats}
    // finite: plays to the end of the sequence, then a celebration screen
  },
  // ...
];
```

---

## 13. Decisions locked

1. **Two separate meters:** **Score** = +1 per correct note (only goes up). **Happiness** =
   Bronty's mood, driven by the **streak** of consecutive correct notes; a wrong/missed
   note breaks the streak and makes him sad (§2, §5).
2. **No lives / no fail state.** Each level is a **finite song** that plays to the end (§6).
3. **Background: purple** (§9).
4. **Start easy, lots of time** — slow scroll + loose timing windows by default (§5, §12).
5. **Note letter always displayed** on key press / leaf eat (§11).

### Still to confirm during playtest
- Whether the default timing windows feel right, or should start even looser.
- How expressive Bronty's mood faces need to be (how many distinct moods) for v1.
