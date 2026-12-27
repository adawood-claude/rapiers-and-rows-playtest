# Balance simulator

Plays the web demo's own engine (`play/index.html`) headlessly in jsdom, so results track the game code. The web
demo mirrors the iOS engine.

    cd tools/sim && npm install jsdom@24
    node run.js s41,s41r2 cadet 20 bot,patient,average,hasty     # JSON lines: win rate and loss reasons

- `bot` plays instantly and can tuck pieces one column under an overhang; `patient`, `average` and `hasty` react
  after a delay, act at a limited rate while gravity runs, misjudge placements and sometimes slip a column. They
  never tuck.
- Extra or variant boards: `node run.js <ids> cadet 20 bot extra.js`, where extra.js holds `MODES` entries.
- Yardstick (Dec 2026): Act I Rounds II–III score 95–100% for patient and average on almost every board; the
  hardest (1.2 Round III) 85 / 55 / 5. Goals the players don't aim for (gate hits, ropes, pennants, big clears,
  fire, beacons) aren't measured well.
