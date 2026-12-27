# Balloon Pop!

A cheerful, colourful **arrow & balloon popping game** designed specially for toddlers (ages 2–5). Zero harsh game-overs, instant tap-to-shoot aiming, joyful Web Audio sound effects, gentle color-learning popups, and a rewarding scoring system with streaks and high scores.

## Features

- **Toddler-Friendly Controls**:
  - **Tap / Click anywhere** on the sky to aim the wooden toy bow and launch a soft foam-tipped feathered arrow right at that spot.
  - **Drag** to preview a dotted rainbow aim arc and release to shoot.
  - **Keyboard**: `Left`/`Right` or `A`/`D` (or `Up`/`Down`) to rotate the bow, `Space` or `Enter` to shoot.
  - Generous hitboxes and arrow piercing let kids enjoy exciting double/triple pops!
- **Scoring System**:
  - Regular Colourful Balloon: **+10 pts**
  - Patterned / Smiley Balloon: **+15 pts**
  - Rainbow Party Balloon: **+25 pts** (extra rainbow burst!)
  - Golden Star Balloon: **+50 pts** (giant confetti shower + fanfare!)
  - **Combo Streak Multiplier**: Pop balloons quickly in a row to build up to **x5** points!
  - **Milestone Celebrations**: Every 100 points in Endless Play triggers a joyful confetti shower and cheering banner.
  - **Persistent Best Scores**: Saved automatically in `localStorage` for both Endless Play and 60s Party modes.
- **Two Game Modes**:
  - **Endless Play** — Relaxed, pressure-free popping with no timer and no Game Over.
  - **60s Party** — A sunny 60-second balloon popping challenge with a star rating and medal scorecard.
- **Adjustable Balloon Speed**: `Slow` (default for toddlers), `Normal`, and `Breezy`.
- **Sensory & Learning Fun**:
  - Colour labels pop up briefly (`Red!`, `Sunny Yellow!`, `Sky Blue!`, etc.) when balloons burst.
  - Optional voice callout button (`🗣️`) using the browser's Web Speech API.
  - Synthesized Web Audio API sounds (marimba/xylophone pops rising in pitch with streaks, soft bow whoosh, golden star chimes, and milestone fanfare) with a mute button (`🔊`).
- **Crisp Responsive Graphics**:
  - Pure HTML5 Canvas with `devicePixelRatio` scaling, smiling sun, drifting clouds, swaying meadow flowers, glossy shaded balloons, dynamic bowstring, and confetti physics.
  - Zero build step or external runtime dependencies required!

## How to Run

Open `index.html` directly in any modern web browser, or serve the folder locally:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Files

- `index.html` — Semantic page structure, HUD, and start/pause/results overlays.
- `styles.css` — Playful rounded theme, chunky 3D buttons, responsive layout, and animations.
- `game.js` — Complete canvas game engine, scoring system, Web Audio synthesizer, input handlers, and `localStorage` persistence.

## License

MIT
