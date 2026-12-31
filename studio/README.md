# Duck Studio

The Open Duck Mini with the lamp body and head, pulled off the robot into a local 3D dashboard: look at it, pose it,
take parts out for printing, and export it for animation.

```
npm install
npm run build     # reads model/, writes model/robot.json and exports/
npm start         # http://localhost:4646, this machine only
```

## Photoshoots

The Photo section on the right has six lightings, thirteen camera angles and four picture formats. What the window shows is
what gets saved. The lights turn with the camera, so a lighting looks the same from every side. *Batch* renders every
ticked combination in the current pose into a zip (one per 40 photos), 3840 px on the long side, named `lighting_format_angle.png`.
Lightings, angles and formats are plain lists at the top of `web/studio.js`; add a line there to add one.

## Animations

The timeline under the duck chains the motions it was trained on: 57 clips in `model/motions/` (simulated movement, lamp
colours and sound), copied from the animation server with `node fetch-motions.mjs http://<server>:8776`. Run it again after training
new ones. Joins into and out of a walk keep the standing foot planted; the duck's path continues from clip to clip.

- *Shot*: each motion can have its own angle or close-up, and the video cuts at the middle of the join. A shot stands just far
  enough back that the whole motion stays in the picture, and turns with the way the duck faces at the cut. *Use this view*
  keeps an angle you dragged to; any other dragging lasts until the next cut. Head close-ups follow the head.
- *Save video*: MP4 at 50 fps with sound, 1080 px on the short side, in the lighting, format and angle showing. Every frame is
  rendered in turn, so a slow computer only takes longer.
- *Save GLB*: the same take as joint keyframes for Blender or a web page. Lamp colours and sound are not in the GLB.
- Pause on any frame to take photos, or to carry on from that pose with the sliders.
- Ready-made reels are lists in `model/reels.json`. `node motion.test.mjs` reports foot slip and joint speed in every join.

## Cinematic films

`cinema/` path-traces the duck in Blender: a furnished room at real scale, low sun through a window with foliage outside,
lens blur, motion blur and a moving camera. It plays the same trained motions, sounds and ring colours as the timeline.

```
node cinema/setup.mjs                    # once: portable Blender and CC0 room assets, into tools/ and assets/ (not in git)
node cinema/render.mjs sunday --stills   # one frame per shot, to judge light and framing
node cinema/render.mjs thunder --preview # the whole film small and rough, with sound, in about five minutes
node cinema/render.mjs sunday            # the film, to exports/video/sunday.mp4
```

- A film is a list of shots in `cinema/films/`. The short form is a shot type and a motion, as in `moods.json`; the types
  (room, hero, eye, walk, above, night, finale) are in `cinema/shots.mjs`. `sunday.json` spells every camera out.
- `thunder.json` is cut to music and its camera never stops. A camera `path` is a list of keys (`t` in seconds, `pos`, `look`,
  `lens`, `fstop`), joined by one smooth curve. A negative `from` holds the first pose while the camera is on its way.
- For the whole film: `music` is a file in `assets/music/` (not in git) with a start time and volume, `robot_volume` sets the duck's
  own sounds under it, `alive` sways the leaves so their shadows drift, and `beat` (first beat, seconds between) makes the boombox bump.
- Positions are metres in the room: x right, y away from the camera (the wall is 0), z up. `"eye"` and `"body"` follow the duck.
- Stop whenever you like: finished frames are kept, and the same command carries on. Changing a shot renders only that shot
  again; changing the room or the duck renders all of them. It pauses by itself under 25 % battery.
- `room.py` is the set and the light, `duck.py` the materials, `film.py` the camera and render settings, `finish.py` bloom,
  grain, fades and the MP4. Needs an NVIDIA RTX card. The first render ever compiles for about four minutes.
- `exports/open-duck.glb` is the duck it films, so run `npm run build` after changing parts.

## The Matrix duck

Pick the robot at the top left. The second one, *Matrix duck*, has a round LED matrix for a face, then a raised border, then the
LED strip. Body, legs, joints and motions are the lamp duck's.

- The matrix is the FoxLabs 95 mm board: 112 WS2812B on a 12 x 12 grid (tindie.com/products/foxlabs/round-leds-matrix-95mm-12x12-ws2812b-bw).
  Only its diameter and LED count are published. LED pitch (7.75 mm), thickness and plug positions are read off photos or assumed,
  so measure the board and correct `BOARD` in `model/cad/matrix-face/build.mjs` before printing.
- `npm run face` rebuilds the parts, checks them against the rest of the head and rebuilds the robot. They replace the face plate, eye
  retainer and lens; shell, strip, diffuser and LED carrier are reused with the same screws. From the front: border, window (2 mm smoked
  light-spreading acrylic, or printed), light grid, board, housing. The board goes in from the front; the border clicks in and the
  diffuser's edge covers it.
- Expressions are pixel art in `web/faces.js`, plain data the robot's own code can use too. `model/faces.json` gives every trained motion its
  faces, on the story beats and blinks the animation server has for it. New motions show a plain face until they get a line there.
- `model/robots.json` lists the robots, each a set of parts to remove and add. The build writes the first to `exports/`, others to `exports/<id>/`.
- The films in `cinema/` still use the lamp duck.

## B2-D2, the bee: a livery in two filaments

The third robot is the Matrix duck dressed as a bee. Every printed part is one of two filaments, and the colour is in the part itself, not
a skin drawn on top. The *Filaments* pickers in the studio try other pairs. Three parts are neither: the LED diffuser (white or clear, it has
to let light through), the matrix window (smoked) and the soles, which are the second colour but in TPU.

- `npm run bee` cuts the colours into the shells and rebuilds. Stripes, honeycomb and one-colour parts are at the top and bottom of
  `model/liveries/bee.mjs`. Shapes are unchanged; the volume is checked.
- Stripes run straight round the robot because the shells stand on the bed along that axis: each edge is one filament change. The honeycomb
  is only on faces that print against the bed, two 0.2 mm layers deep. Eight shells need 16 changes; the green livery needed 2105.
- `exports/bee/bed-3mf/` has those shells turned for the bed, one object with a yellow and a black part. `filament-changes.csv` has the
  heights, for printers without a filament changer: print the shell in one piece and add a filament change at each height.
- Body top and bottom change at the same heights, so print them on one plate and share the changes. Keep 0.2 mm layers.
- `body_rear` has six small pieces that float 0.2-0.3 mm off the shell. They were like that in the 10 December print file too.

## Where the model comes from

- `model/open_duck_lamp.urdf` is the robot's own description, as it runs on the robot.
- `model/meshes/` has the full-detail meshes, good enough to print.
- `model/meshes_light/` holds the duck's own light version of two servo casings, used on screen and in the GLB.
- `model/cad/lamp-head-v6/` is the CadQuery source of the head. Change dimensions in `params.py`. The body shells and
  leg covers have no CAD source here, only meshes.
- `model/open_duck_lamp.xml` is the MuJoCo model, `policy_gait.json` the walk cycle the policy was trained on.

## What build writes to exports/ (not in git)

- `open-duck.glb`: whole robot, metres, coloured, standing. Each joint is a node with the runtime's own name
  (`left_knee`, `head_yaw`, ...), with its axis in the node's frame: z for all of them, y for the antennas.
- `spare-stl-mm/`: the two spare bearing blocks.
- `print-stl-mm/`: one STL per printed mesh, millimetres. `print-list.csv` has quantities and sizes.

## Worth knowing

- Colours of one print are separate STLs in a shared frame. Load them together as one object with several parts.
- The seven `v6_livery_*` meshes are thin open skins for renders. They do not print.
- The STLs are not turned for the bed.
- `model/fitted_parts.json` holds every change on top of the 14 December URDF:
  - Swapped, same place as the old mesh: `head_pitch_to_yaw` for the reinforced v2 of 27 December, and the neck sheets
    (19 December) and knee-to-ankle sheets (21 December) for the patched ones, which have one screw recess filled. The
    patched leg sheets are used in all four spots, since the files don't say which ones were replaced.
  - Added: the lamp mount cradle and two clamp bars of 21 December. The cradle bolts onto the head roll mount's four
    holes and its ribs sit in the slots of the lamp's deck, which fixes its place. The clamp bars can go either way
    round (0.9 mm apart); the way with more room is used.
- The original meshes of swapped parts stay in `model/meshes/`. Remove a line under `replace` and rebuild to go back.
- The joint limits allow poses where parts touch: head yaw past about 108° either way, and neck pitch from about 60°.
  This was measured one joint at a time from the standing pose.
- The cradle fills the space where the main shell still has four screw posts, so they overlap in the model. On a printed
  shell those posts have to be gone for the cradle to go in.
- `model/spares/` holds the two bearing blocks of 21 December (bearing 5 mm and 15 mm further forward). The original
  block stays fitted, by the owner's choice: with either spare the bearing runs into `head_yaw_to_roll` in this model.

Based on Open Duck Mini by Antoine Pirrone, Apache 2.0 (`model/LICENSE_Open_Duck_Mini_Apache-2.0.txt`).
