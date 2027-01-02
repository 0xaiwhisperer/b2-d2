# BP-7 site

A static site: the real robot in 3D, drawn like the 0xaiwhisperer picture, with its 39 motions.

    npm install
    npm start        # http://localhost:4748, rebuilds as you edit
    npm run build    # makes dist/, ready for any static host

**Contract address, GitHub and profile link:** fill in `src/config.js`. Links must start with `https://`. Everything marked "soon" switches on by itself.

**Hosting:** live at https://beepee7.dev on Vercel (`vercel.json`). If the address changes, change it in the `og:` and `canonical` lines of `index.html` too.

- `index.html`, `style.css`: words and layout
- `src/main.js`: page behaviour, names and eyes for each motion, labels
- `src/world.js`: camera for each section, neon ring, planet, drawing passes
- `src/robot.js`, `src/shaders.js`: the robot and the ink-and-neon look
- `assets.mjs` (`npm run assets`): makes the web-sized robot, motions and sounds again from `../studio`
- `light.mjs`: part of that; makes `bp7-first.bin`, the light robot visitors get first. The full one swaps in after the entrance
- `public/img/enter-*.mp4`: a recording of the entrance (wide and phone), played the instant the page opens until the live 3D takes over. Record it again if the entrance, the camera or the robot changes

Based on [Open Duck Mini](https://github.com/apirrone/Open_Duck_Mini) by Antoine Pirrone, Apache 2.0. Fonts: Dela Gothic One and M PLUS Rounded 1c, SIL Open Font License.
