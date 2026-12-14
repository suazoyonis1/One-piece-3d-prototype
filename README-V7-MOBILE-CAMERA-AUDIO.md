# V7 mobile and camera upgrade

This update is based on the current `main` branch of the repository. It preserves the existing Dawn Island, quests, player combat, ship and environment asset systems.

## Changes
- Adds a responsive compass/objective strip.
- Adds a mobile virtual movement stick, touch camera drag, and Jump/Attack/Dash/Skill/Interact controls.
- Adds first-person/third-person switching (Tab on desktop, on-screen button on touch devices).
- Adds a smoothed over-the-shoulder camera with periodic raycast obstruction checks.
- Adds procedural Web Audio feedback and a simple ocean-noise ambience, unlocked after a user gesture.
- Caps mobile device pixel ratio and disables real-time shadows on touch-first devices.
- Removes the empty `js/delete` file.

## Desktop
WASD/arrow keys move using the existing movement system; right mouse drag orbits the camera; Tab switches perspective; Space jumps; left-click attacks; C dodges; Q uses Gomu Pistol; F interacts; M toggles sound.

## Mobile
Use the left virtual stick to move/turn, drag the right side of the screen to orbit, and use the on-screen action buttons.

## Notes
The first-person mode hides the player mesh and uses the existing third-person character camera target. It does not yet add first-person arm meshes. Audio is synthesized locally with the Web Audio API; no audio downloads are required.
