# V7 mobile, camera and audio upgrade

This branch adds a mobile control layer and a user-controlled orbit camera while retaining the existing Dawn Island gameplay systems.

## Included
- Responsive mobile movement joystick.
- Touch camera drag zone and on-screen Jump, Attack, Dash, Skill and Interact actions.
- First-person/third-person camera toggle (Tab on desktop).
- Smooth shoulder camera with raycast obstruction avoidance.
- Procedural Web Audio cues and a low-volume synthesized ambient sea bed, unlocked only after user input.
- Mobile pixel-ratio cap and reduced mobile shadow cost.
- Compass strip that complements the existing quest panel and minimap.

## Desktop
WASD/arrow keys move, right mouse drag orbits the camera, Tab switches camera view, Space jumps, left-click performs the existing melee combo, C dodges, Q uses Gomu Pistol, F interacts, and M toggles sound.

## Mobile
Use the left joystick to move and turn, drag the right-side camera area to orbit, and tap the on-screen actions.

## Compatibility notes
The existing character, quests, enemies, ship, island and minimap code remain the source of gameplay state. First-person mode currently changes the camera and hides the character mesh; it does not create a separate first-person arm rig. No external audio or model downloads are required.

## V8 mobile HUD layout
- Touch/small-screen layouts hide the large stats card, center compass, keyboard legend and quest card by default.
- A circular top-left sea chart and compact HP/Stamina/Berries/Level readout preserve essential navigation and status.
- The top-right HUD button expands/collapses full stats and the current quest on demand.
- Joystick and action buttons sit in opposite bottom corners with iOS safe-area padding and translucent styling.
- Third-person mobile framing is pulled back and raised slightly; mobile exposure is increased for clearer visibility.
- Desktop layout and keyboard/mouse controls remain unchanged.
