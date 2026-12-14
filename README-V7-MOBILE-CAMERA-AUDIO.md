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


## V9 camera stability and island travel
- The player controller no longer writes the camera during movement or sailing. The adventure camera is the single camera owner, avoiding competing per-frame transforms.
- The follow target is exponentially damped and uses the ship's stable deck height while sailing, reducing footstep and boat-bob camera shake.
- Ship movement samples its travel path and stops before island shorelines; the Foosha dock approach corridor remains accessible.
- Disembarking searches for the nearest point that is actually inside an island's land polygon/circle, then resets the player's safe position and ground state.
- The procedural character remains the reliable runtime model. The repository's Luffy Blender file is not directly loadable by a browser; a GLB/GLTF export with compatible rig/animations is still required for replacing it.
- The bundled environment GLTFs are loaded with their embedded materials by `environment-assets.js`; no absolute paths or external network dependencies are introduced.
- Validation performed: source-level integration checks only. A live WebGL/device playtest is still required for visual, collision, and touch verification.

- The Dawn mainland now uses a procedural, tiled grass/scrub base-color and bump texture instead of one untextured green fill.
- The forest/mountain GLTF scenic set piece is repositioned over the Mount Colubo uplands, within the Dawn mainland composition.

- External grass, rock, forest, and mountain GLTF instances are now grounded to Dawn Island's 2.0-unit terrain datum after their model bounds are fitted; the Shells Town house cluster retains its 2.25-unit ground alignment.
- The Foosha pier is recognized as walkable ground, with an 8-unit shallow-water wading apron that slopes toward the sea. Beyond that safe depth, the player returns to the last safe shoreline position.

- The Foosha dock is prioritized over the overlapping Dawn mainland polygon for both player ground height and disembark placement; the boat collision exemption covers that same pier corridor.


## V10 terrain, ocean, character and travel pass
- Dawn Island's mainland mesh is now subdivided and displaced using a deterministic terrain-height function: the coastline rises from a sandy low shore into rolling foothills and a Mount Colubo ridge.
- The exact Dawn terrain-height function is shared with player grounding and imported grass/rock/forest/mountain placement, reducing floating props and mismatched walkable heights.
- A mainland shoreline foam line follows the actual island outline and pulses subtly; the existing multi-frequency animated ocean waves, moving surface textures and reflections are retained and strengthened.
- Ambient/hemisphere and sunlight fill were increased, distance fog was softened, and the camera FOV/follow distance were widened. Sailing camera framing uses the stable ship deck datum rather than the boat's bobbing render position.
- The missing browser GLTF request for Luffy was removed. The game now uses its detailed articulated procedural Luffy model (straw hat, red vest, facial features, layered clothing and animation) without a guaranteed 404. The Blender source remains in the repository but still needs an exported GLB/GLTF to use that exact source mesh.
- Boat travel now has an additional collision buffer around the Foosha pier deck as well as island shoreline checks; disembarking uses the shared terrain height.
- Validation: source-level checks only. A live GitHub Pages WebGL playtest, device performance test, and visual inspection of every external GLTF asset are still required.

- Terrain vertex colors now blend a sandy low shoreline into olive grass and exposed rocky highlands; the mesh is sufficiently subdivided for the shared height function to create contoured relief.
- NPCs and enemies now resample the same world ground-height function after movement, so characters on Mount Colubo follow the raised terrain rather than hovering at the old flat-world height.
- Dock collision and landing are data-driven for both Foosha Village Pier and Loguetown Harbor; the ship keeps a narrow approach corridor to each dock and disembarks onto the nearest deck.

- Treasure caches now use the same island ground-height query as the player and NPCs, including the raised Mount Colubo terrain.
- Procedural character animation resets temporary attack/gesture offsets each frame so idle and locomotion poses do not inherit stale arm or torso rotations.
- The shoreline apron now supports up to 24 units of gradual shallow-water movement; Dawn mainland transitions begin at the same low beach datum as the displaced terrain, avoiding a sudden height step at the coast.
- Foosha Village now has a contoured radial terrain surface too: the village streets remain level while the outer island transitions into a sandy shoreline and low grassy hills. Foliage, rocks, tufts, bushes and flowers on the island are positioned using that same ground-height function.


## V11 realistic forest and mountain pass
- Removed the hand-built procedural tree meshes from Dawn Island and the other island decorators. Tree silhouettes now come from the repository's licensed 3D GLTF forest assets only; the small ground-cover and rock dressing remains separate.
- Replaced the one small forest-pack placement with six imported GLTF grove placements at varied heights and rotations, distributed from the foothills through Mount Colubo. The shared terrain-height function grounds each grove.
- Increased the Dawn terrain mountain ridge, side faces and foothill shoulders substantially, creating a wider and steeper Mount Colubo profile for both visuals and player ground-height queries.
- Removed the old row of simple cone peaks. The existing high-detail forest/mountain landscape GLTF is scaled up from 82 to 148 units and grounded over the raised ridge.
- Existing GLTF material maps remain loaded through GLTFLoader, including the forest pack's base-color, normal and metallic/roughness textures. Imported tree meshes now cast desktop shadows and receive terrain shading.
- Mobile and desktop controls, quests, island layout and GitHub Pages relative asset paths are unchanged.
- Validation performed: source-level checks only. Live WebGL screenshots, mobile GPU performance and tree-pack visual quality still require browser testing.


## V12 isolated environment asset placement
- Extracts individual `Background_Tree_Atlas` objects from the forest GLTF instead of cloning the full pack root.
- Extracts the single `Grass_Reeds_LOD0` plant group (reeds + base meshes) and places individual clumps.
- Extracts individual named rock objects instead of cloning the complete rock pack scene.
- Places varied-size tree and plant instances in the Dawn mainland forest zone, leaving selected clearings and grounding instances with `getGroundHeightAt`.
- Stops loading the forest-mountain-landscape GLTF as one object; inspection showed a huge pre-composed scene with hundreds of duplicated nodes, not a clean single mountain asset.
- All asset URLs remain relative to `./assets/external/`. Validation is source-level only; live browser/GPU testing remains necessary.


## V13 upright full-island vegetation
- Imported tree and plant source roots are normalized to upright Y-up orientation; source pack world pitch/roll is discarded.
- Instances receive yaw-only rotation around Y. No slope-normal alignment is applied.
- Tree and plant placement samples the full Dawn mainland polygon instead of a single northern-side band.
- Vegetation clearances protect Foosha, village approaches, Goa, Gray Terminal, and the dock corridor.
- Tree sizes use small, medium, large, and giant tiers; plants vary from small ground clumps to taller reeds.
- Every instance is snapped to the Dawn island ground-height function while preserving the fitted model's bottom-pivot offset.
- Environment module cache key bumped to V21 for GitHub Pages.
- Validation is source-level only; visual checks on phone/desktop and GPU performance remain to be completed.


## V15 — realistic instanced forest
- Replaced the temporary cone / rounded-canopy tree generator with five Y-up tree variants built from tapered trunk segments, buttress roots, primary limbs, secondary forks, and separate alpha-cutout foliage cards.
- Uses the existing forest pack's trunk base-color, normal, and metallic-roughness maps; both branch base-color maps and normal maps; and the tree atlas as the foliage-card texture.
- Trees are placed in dense Colubo foothill groves with lighter island-wide scatter. Towns, the main Foosha opening, Goa, the Gray Terminal edge, and the dock approach retain clearance zones.
- Includes sapling, medium, mature, and rare colossal scale classes; random yaw only; terrain-height placement; subtle per-instance tint variation; and vertex-shader wind sway.
- Uses five variants with instanced trunk, branch, and foliage batches (15 forest draw batches rather than hundreds of separate mesh draw calls).
- Browser cache keys updated to V23.
- Validation status: source and asset-path review only. GitHub Pages browser console, visual appearance, and mobile FPS have not yet been tested.
