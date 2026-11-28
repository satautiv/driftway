# Playtest notes

Round 1 tests the M3 prototype (#38): https://satautiv.github.io/driftway/

Props are placeholder boxes on purpose (real art is M4). Progress is kept only until the page reloads. The question for this round is whether the rules are readable: can people tell what is tall, what is low, and why a tile won't move?

## What to try

- Play pack 1 (Still Water) from level 1 to level 20, on a phone and on a computer.
- Phone: swipe a tile toward the empty square, or tap it. Tap or swipe the boat out through the river mouth. Drag with two fingers to turn the view (it springs back).
- Computer: the arrow keys slide the tile next to the empty square, Enter sails out, Z undoes, R restarts, H gives a hint, X toggles x-ray. Mouse: drag or click tiles, and right-drag to turn the view.
- Try Undo, Restart, Hint and X-ray at least once each.

## What to write down

The most important signal is **misread heights**: a moment when someone expected a move to work and it bumped, or expected a bump and it slid. Write down what they thought and what was really there.

## Template (copy one block per person and device)

```text
Tester:            (name or initials)
Device / browser:  (e.g. Pixel 7 + Chrome, iPhone 13 + Safari, Windows laptop + Firefox)
Date:

Levels played:     (e.g. 1–20)
Per level, if notable: level, moves vs goal, stars, hint used?
  -
  -

Got stuck on:      (level, and what they were trying)
Misread heights:   (what they expected, what happened, which tile)
Input problems:    (swipe went the wrong way, tap not picked up, view hard to turn, …)
Bugs:              (what happened, what they did just before, a screenshot if possible)
Other comments:
```

## Checks Claude ran before round 1 (2026-11-28)

- Every pack-1 level played to a 3-star finish, automatically, in headless Chromium (Playwright): by keyboard in a 1280×800 desktop window, and by taps in a Pixel 7 phone profile. This runs in CI on every push.
- Swipes (desktop mouse drag) and taps (phone touch) solve p1-01. A blocked move leaves the counter at 0. A hint comes from the solver worker in the production build and caps the solve at 2 stars.
- Screenshots looked at by eye at 1280×800, 360×640 and 390×844 (iPhone 12 profile): level select, play, bump flash, x-ray, hint arrow, `?debug` overlay, complete dialog. The board fits between the bars at every size.
- While the worker analyses the largest level (p2-06, 165,936 states), the main thread has no task over 50 ms.
- Not checked by Claude (needs real devices): real phone GPUs and frame rate, iPhone Safari, Firefox, how swipes feel on a real touchscreen, the two-finger orbit on a real phone.

## Round 1 results

(Vytautas adds notes here, or in a comment on #38. Findings become issues with the `playtest` label.)
