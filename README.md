<p align="center"><img src="docs/images/hero.webp" width="100%" alt="BP-7, a small white and green robot with one big round eye, dancing in front of a neon ring"></p>

<p align="center">
<b><a href="#spin-it-around">3D model</a></b> &nbsp;·&nbsp;
<b><a href="#whats-inside">What's inside</a></b> &nbsp;·&nbsp;
<b><a href="#it-has-a-mood-for-that">Moods</a></b> &nbsp;·&nbsp;
<b><a href="#print-one">Print one</a></b> &nbsp;·&nbsp;
<b><a href="#run-it-on-your-computer">Run it</a></b> &nbsp;·&nbsp;
<b><a href="#why-a-token">Token</a></b>
</p>

BP-7 is a real walking robot, about as tall as your knee. It has one round eye: a small screen behind glass, with a ring of 36 lights around it. It also has two antennas for eyebrows and a speaker for a voice. It struts, sulks, giggles, dozes off and sneezes.

This repo holds its full 3D model, the files to print it, 57 motions with their lights and sounds, a studio to pose and film it in, and its website.

<p align="center"><img src="docs/images/walk.webp" width="100%" alt="BP-7 walking past a neon sign on a rooftop at sunset, across a desert, and through falling snow"></p>
<table><tr>
<td width="33%"><img src="docs/images/photo-garden.webp" alt="BP-7 standing on a garden table in the sun"></td>
<td width="33%"><img src="docs/images/photo-arcade.webp" alt="BP-7 laughing on a glowing arcade floor under a sign with its name"></td>
<td width="33%"><img src="docs/images/photo-moon.webp" alt="BP-7 on the moon, with the Earth behind it"></td>
</tr></table>
<p align="center"><sub>Rendered in Blender from the 3D model. The walks are its own trained motions.</sub></p>

## Spin it around

<p align="center"><a href="https://beepee7.dev"><img src="docs/images/spin.webp" width="100%" alt="BP-7 turning on a dark round stand in front of a neon ring, seen from every side"></a></p>

Want to turn it yourself? Drag BP-7 around at **[beepee7.dev](https://beepee7.dev)**.

To work with the model, take **[docs/bp-7.glb](docs/bp-7.glb)** into Blender: it has the colours, and every joint moves. **[docs/bp-7.stl](docs/bp-7.stl)** is the whole robot as one shape, which you can turn right here on GitHub, in GitHub's single colour.

<p align="center"><img src="docs/images/design.webp" width="100%" alt="Front, side and back views of BP-7: 50 cm tall, 26 cm wide, 33 cm long"></p>

## What's inside

<p align="center"><img src="docs/images/exploded.webp" width="720" alt="BP-7 coming apart into its shells, lens, light ring, computer, servos and feet, then closing up again"></p>

| | |
|:--|:--|
| **Brain** | Raspberry Pi 5, tucked inside its head |
| **Muscles** | 14 STS3215 bus servos for legs, neck and head, plus 2 small ones for the antennas |
| **Balance** | BNO055 motion sensor |
| **Face** | A round 1.28 inch LCD behind a 40 mm glass lens, in a ring of 36 lights |
| **Voice** | 40 mm speaker |
| **Power** | Two battery cells, charged over USB-C |
| **Body** | 3D printed from 56 different files, with soft TPU soles |

## It has a mood for that

<p align="center"><img src="docs/images/moods.webp" width="100%" alt="Six moods playing side by side: hello, happy dance, startled, sneeze, doze off and sad sigh"></p>

Each motion is recorded joint by joint at 50 frames a second, together with the colours of its light ring and its sounds. They come in four groups:

| Group | Motions | For example |
|:--|:-:|:--|
| Moods | 15 | giggle, sneeze, shy, sad sigh |
| Walks | 11 | strut, sneaky, sleepwalk, stopping for a butterfly |
| Skills | 13 | listening, thinking, low battery, photo pose |
| Cinematic | 18 | headbang, double take, over the shoulder, stretch and yawn |

You'll find them in [studio/model/motions](studio/model/motions). The easiest way to watch them is the studio.

## One robot, more faces

<p align="center"><img src="docs/images/faces.webp" width="100%" alt="Eight close-ups of BP-7, each with a different look in its eye: happy, laughing, in love, winking, surprised, angry, sad and sleepy"></p>

BP-7's eye is a screen, so it can smile, wink, glare, tear up or turn into a heart. There are 41 looks so far. The ring of lights around it changes colour to match.

The eye is built around Waveshare's 1.28 inch round LCD, behind a 40 mm glass lens. It takes three printed parts: [the face](print/classic/v8_lcd_face.stl), [a cup that centres the screen](print/classic/v8_lcd_bezel.stl) and [the ring that holds it in](print/classic/v8_lcd_retainer.stl). Some of the board's thicknesses aren't published, so measure yours before you print them.

## Print one

| Folder | What's in it |
|:--|:--|
| [print/classic](print/classic) | The white and green robot, one STL per part, in millimetres. [print-list.csv](print/classic/print-list.csv) has the quantities. |
| [print/bee](print/bee) | The eight bee shells as two-colour 3MF files, already turned for the bed. [filament-changes.csv](print/bee/filament-changes.csv) has the heights, for printers without a filament changer. Every other part is the same shape as in `print/classic`. |
| [print/spares](print/spares) | Two other sizes of the head's bearing block |

STLs whose names differ only after `__` are the colours of one part. Load them together as one object. The notes on fit are in the [studio's README](studio/README.md#worth-knowing), worth reading first.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

**The studio:** pose it, chain its motions, take photos, save videos.

```sh
cd studio
npm install
npm run build
npm start        # http://localhost:4646
```

**The website:** BP-7 as a cartoon you can poke, live at [beepee7.dev](https://beepee7.dev).

```sh
cd site
npm install
npm start        # http://localhost:4748
```

<p align="center"><img src="docs/images/planet.webp" width="100%" alt="Cartoon BP-7 strutting around a tiny planet with crystals and little houses"></p>

## Why a token?

Token-based creator fees could provide independent robotics developers with funding for research, hardware and development without relying exclusively on traditional investors.

This introduces the possibility of a decentralized creator economy where individuals can finance technological innovation through community participation, although funding remains uncertain and trading carries financial risks.

**$BP7 contract address, on Solana:**

```
Ex8CpQaTaT6Uzrsgx1tfJVg3FSu8baxRbct3ErALmfun
```

Check that it matches the one on [beepee7.dev](https://beepee7.dev) before you do anything with it. [View the token on Solscan](https://solscan.io/token/Ex8CpQaTaT6Uzrsgx1tfJVg3FSu8baxRbct3ErALmfun).

## Coming next

- [ ] The code that shows these eyes on the real robot's screen
- [ ] The Isaac Sim pipeline that BP-7's motions come from

## Made by

<img src="docs/images/maker.webp" width="150" align="left" alt="Cartoon of 0xaiwhisperer, laughing, with an arm around BP-7">

**[@0xaiwhisperer](https://github.com/0xaiwhisperer)**

BP-7 is based on [Open Duck Mini](https://github.com/apirrone/Open_Duck_Mini) by Antoine Pirrone, used under the [Apache 2.0 licence](studio/model/LICENSE_Open_Duck_Mini_Apache-2.0.txt), with a new head, body and personality.

<br clear="left">
