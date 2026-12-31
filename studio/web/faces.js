// Expressions for the round 12 x 12 LED matrix, seen from the front. No three.js here, so the robot's own code can use it too.
// A frame is written as "row pixels|row pixels": # is the face's own colour, letters are fixed colours, a dot is off.
// Rows not written are off. The corners of the square have no LED: rows 0 and 11 have only columns 4-7, 1 and 10 have 2-9, 2, 3, 8 and 9 have 1-10.
export const SIZE = 12;
export const hasLed = (r, c) => Math.hypot(r - 5.5, c - 5.5) < 6;
const LETTERS = { r: '#ff2a1c', p: '#ff5a96', w: '#ffffff', b: '#38a0ff', y: '#ffb400', g: '#24e05a', d: '#303a40' };
const CYAN = '#3fe0ff', GOLD = '#ffb81c', PINK = '#ff5a9e', BLUE = '#3f86ff', RED = '#ff2f1c', GREEN = '#2ef06a', VIOLET = '#a070ff';
const EYES = '3 ..##....##..|4 ..##....##..|5 ..##....##..', ARCS = '3 ..#......#..|4 .#.#....#.#.', SMILE = '7 ..#......#..|8 ...#....#...|9 ....####....';
const heart = '2 ..##....##..|3 .####..####.|4 .##########.|5 .##########.|6 ..########..|7 ...######...|8 ....####....|9 .....##.....';
const smallHeart = '3 ...##..##...|4 ..########..|5 ..########..|6 ...######...|7 ....####....|8 .....##.....';

// ms: how long each frame shows. blink: the rows the eyes are on, for faces that can blink. once: stops on the last frame
export const FACES = {
  neutral: { name: 'Neutral', colour: CYAN, blink: [3, 5], frames: [`${EYES}|8 ....####....`] },
  smile: { name: 'Smile', colour: CYAN, blink: [3, 5], frames: [`${EYES}|${SMILE}`] },
  happy: { name: 'Happy', colour: GOLD, frames: [`${ARCS}|${SMILE}`] },
  laugh: { name: 'Laughing', colour: GOLD, ms: 130, frames: [`${ARCS}|7 ..########..|8 ..########..|9 ...#rrrr#...`, `2 ..#......#..|3 .#.#....#.#.|7 ..########..|8 ...rrrrrr...`] },
  love: { name: 'In love', colour: PINK, ms: 420, frames: [`2 .#.#....#.#.|3 .###....###.|4 .###....###.|5 ..#......#..|${SMILE}`, `3 .#.#....#.#.|4 .###....###.|5 ..#......#..|${SMILE}`] },
  heart: { name: 'Beating heart', colour: RED, ms: 380, frames: [heart, smallHeart] },
  wink: { name: 'Wink', colour: CYAN, frames: [`3 ..##........|4 ..##....###.|5 ..##........|${SMILE}`] },
  proud: { name: 'Proud', colour: GOLD, ms: 220, frames: [`1 ...y........|${ARCS}|${SMILE}|6 ..........y.`, `2 ..........y.|${ARCS}|${SMILE}|10 ...y........`, `5 y..........y|${ARCS}|${SMILE}`] },
  shy: { name: 'Shy', colour: PINK, blink: [3, 4], frames: ['3 ...##....##.|4 ...##....##.|6 .pp......pp.|8 .....##.....'] },
  curious: { name: 'Curious', colour: CYAN, blink: [2, 5], frames: ['2 ..##........|3 ..##....##..|4 ..##....##..|5 ..##....##..|8 .....##.....'] },
  lookleft: { name: 'Looking left', colour: CYAN, blink: [3, 5], frames: ['3 .....##..##.|4 .....##..##.|5 .....##..##.|8 ......###...'] },
  lookright: { name: 'Looking right', colour: CYAN, blink: [3, 5], frames: ['3 .##..##.....|4 .##..##.....|5 .##..##.....|8 ...###......'] },
  surprised: { name: 'Surprised', colour: '#ffe27a', frames: ['2 ..##....##..|3 .####..####.|4 .####..####.|5 ..##....##..|7 .....##.....|8 ....#..#....|9 .....##.....'] },
  scared: { name: 'Scared', colour: '#dff6ff', ms: 60, frames: ['3 .###....###.|4 .#.#....#.#.|5 .###....###.|8 ..#.#.#.#...|9 ...#.#.#....', '3 .###....###.|4 .#.#....#.#.|5 .###....###.|8 ...#.#.#.#..|9 ....#.#.#...'] },
  sad: { name: 'Sad', colour: BLUE, frames: ['2 ...#....#...|3 .##......##.|5 ..##....##..|8 ...######...|9 ..#......#..'] },
  crying: { name: 'Crying', colour: BLUE, ms: 260, frames: ['4 .###....###.|5 ..w.........|8 ....####....|9 ...#....#...', '4 .###....###.|6 ..w......w..|8 ....####....|9 ...#....#...', '4 .###....###.|7 ..w......w..|8 ....####....|9 ...#....#...', '4 .###....###.|5 .........w..|8 ..w.####.w..|9 ...#....#...'] },
  angry: { name: 'Angry', colour: RED, frames: ['2 .##......##.|3 ...##..##...|4 ..##....##..|5 ..##....##..|8 ...######...|9 ..#......#..'] },
  stubborn: { name: 'Stubborn', colour: '#ff7a1c', blink: [4, 5], frames: ['3 .####..####.|4 ..##....##..|5 ..##....##..|8 ...######...'] },
  confused: { name: 'Confused', colour: VIOLET, blink: [2, 5], frames: ['2 .......###..|3 .......###..|4 ..##...###..|5 ..##........|8 ..##...##...|9 ....###..#..'] },
  sleepy: { name: 'Sleepy', colour: '#6f8cff', frames: ['4 .###....###.|5 ..##....##..|8 .....##.....'] },
  asleep: { name: 'Asleep', colour: '#5670e0', ms: 700, frames: ['6 .###....###.|9 .....##.....', '3 .......##...|4 .......##...|6 .###....###.|9 .....##.....', '1 ......###...|2 .......#....|3 ......###...|6 .###....###.|9 .....##.....'] },
  yawn: { name: 'Yawning', colour: '#6f8cff', frames: ['3 .###....###.|6 ....####....|7 ...######...|8 ...######...|9 ....####....'] },
  squeeze: { name: 'Eyes squeezed', colour: GOLD, frames: ['2 .#........#.|3 ..##....##..|4 ..##....##..|5 .#........#.|8 ...#.##.#...|9 ....#..#....'] },
  dizzy: { name: 'Dizzy', colour: VIOLET, ms: 200, frames: ['2 .#.#....#.#.|3 ..#......#..|4 .#.#....#.#.|7 ...##..##...|8 .....##.....', '2 ..#......#..|3 .###....###.|4 ..#......#..|7 .....##.....|8 ...##..##...'] },
  thinking: { name: 'Thinking', colour: CYAN, ms: 320, frames: ['2 ...##....##.|3 ...##....##.|8 ..##........', '2 ...##....##.|3 ...##....##.|8 ..##.##.....', '2 ...##....##.|3 ...##....##.|8 ..##.##.##..'] },
  listening: { name: 'Listening', colour: GREEN, ms: 120, frames: ['5 #..#..##..#.|6 #.####.#####|7 .......#....', '4 ...#....#...|5 .#.##.#.##.#|6 .#########.#|7 ...#....#...', '3 .....#......|4 .....##.....|5 ..#.###.#.#.|6 ###.######.#|7 .....#..#...', '5 .#..#..#..#.|6 #######.####|7 ....#.......'] },
  whistle: { name: 'Whistling', colour: CYAN, ms: 240, frames: [`3 ..#......#..|4 .#.#....#.#.|8 .....##.....|9 .....##.....`, `3 ..#......#..|4 .#.#....#.#.|6 .........yy.|7 .........y..|8 .....##.yy..|9 .....##.....`] },
  music: { name: 'Music', colour: PINK, ms: 250, frames: ['2 ....#####...|3 ....#####...|4 ....#...#...|5 ....#...#...|6 ....#...#...|7 ..###.###...|8 ..###.###...', '1 .....#####..|2 .....#####..|3 .....#...#..|4 .....#...#..|5 .....#...#..|6 ...###.###..|7 ...###.###..'] },
  question: { name: 'Question mark', colour: VIOLET, frames: ['1 ....####....|2 ...##..##...|3 .......##...|4 ......##....|5 .....##.....|6 .....##.....|8 .....##.....|9 .....##.....'] },
  bang: { name: 'Exclamation mark', colour: '#ffe27a', ms: 110, frames: ['1 .....##.....|2 .....##.....|3 .....##.....|4 .....##.....|5 .....##.....|6 .....##.....|8 .....##.....|9 .....##.....', '1 ....#..#....|2 ....#..#....|3 ....#..#....|4 ....#..#....|5 ....#..#....|6 .....##.....|8 .....##.....|9 .....##.....'] },
  check: { name: 'Tick', colour: GREEN, ms: 70, once: true, frames: ['6 .##.........', '6 .##.........|7 ..##........|8 ...##.......', '5 ......##....|6 .##..##.....|7 ..####......|8 ...##.......', '3 ........##..|4 .......##...|5 ......##....|6 .##..##.....|7 ..####......|8 ...##.......'] },
  arrowleft: { name: 'Arrow to its left', colour: GOLD, ms: 130, frames: [0, 1, 2, 3].map((k) => [2, 3, 4, 5, 6, 7, 8, 9].map((r) => { const x = 3.5 - Math.abs(r - 5.5); let s = ''; for (let c = 0; c < 12; c++) s += ((c - Math.round(x) - k + 12) % 4) < 2 ? '#' : '.'; return `${r} ${s}`; }).join('|')) },
  three: { name: 'Countdown 3', colour: GOLD, frames: ['2 ...#####....|3 .......##...|4 .......##...|5 ....####....|6 .......##...|7 .......##...|8 ...#####....'] },
  two: { name: 'Countdown 2', colour: GOLD, frames: ['2 ...#####....|3 .......##...|4 .......##...|5 ....####....|6 ...##.......|7 ...##.......|8 ...######...'] },
  one: { name: 'Countdown 1', colour: GOLD, frames: ['2 .....##.....|3 ....###.....|4 .....##.....|5 .....##.....|6 .....##.....|7 .....##.....|8 ....####....'] },
  flash: { name: 'Camera flash', colour: '#ffffff', ms: 120, once: true, frames: ['full', '5 .....##.....|6 .....##.....', ''] },
  battery: { name: 'Battery low', colour: '#dff6ff', ms: 450, frames: ['3 .########...|4 .#......#...|5 .#rr....##..|6 .#rr....##..|7 .#......#...|8 .########...', '3 .########...|4 .#......#...|5 .#......##..|6 .#......##..|7 .#......#...|8 .########...'] },
  charging: { name: 'Charging', colour: '#dff6ff', ms: 300, frames: [0, 2, 4, 6].map((n) => { const f = 'g'.repeat(n).padEnd(6, '.'); return `3 .########...|4 .#${f}#...|5 .#${f}##..|6 .#${f}##..|7 .#${f}#...|8 .########...`; }) },
  glitch: { name: 'Glitch', colour: RED, ms: 80, frames: ['1 ..#####.....|3 ....##...##.|4 ##....##....|7 .....####...|8 .#......##..', '2 .##.....###.|4 ....##......|5 ########....|6 ...#........|9 ..#...####..', '0 ....#.#.....|3 ..##...##...|4 ##....##....|5 ..##....##..|8 ...######...', '4 #.#.#.#.#.#.|5 .#.#.#.#.#.#|7 ..#######...|10 ..##..##....'] },
  boot: { name: 'Starting up', colour: CYAN, ms: 110, frames: [1, 2, 3, 4, 5, 6].map((k) => Array.from({ length: 12 }, (_, r) => `${r} ${Array.from({ length: 12 }, (_, c) => { const d = Math.hypot(r - 5.5, c - 5.5); return d < k && d >= k - 1.1 ? '#' : '.'; }).join('')}`).join('|')) },
  off: { name: 'Off', colour: '#000000', frames: [''] },
};

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const parsed = new Map();
function frame(art) {
  if (!parsed.has(art)) {
    const rows = Array.from({ length: SIZE }, () => '.'.repeat(SIZE));
    if (art === 'full') rows.fill('#'.repeat(SIZE));
    else if (art) for (const line of art.split('|')) {
      const [r, px] = line.split(' ');
      if (!(r >= 0 && r < SIZE) || px?.length !== SIZE || /[^.#rpwbygd]/.test(px)) throw new Error(`bad row in a face: ${line}`);
      rows[r] = px;
    }
    parsed.set(art, rows);
  }
  return parsed.get(art);
}

// The face at a moment, as 12 x 12 RGB bytes, top left first. shut: true while blinking
export function draw(name, seconds = 0, shut = false, out = new Uint8Array(SIZE * SIZE * 3)) {
  const f = FACES[name] || FACES.neutral, n = Math.max(0, Math.floor((seconds * 1000) / (f.ms || 1000))), rows = frame(f.frames[f.once ? Math.min(n, f.frames.length - 1) : n % f.frames.length]);
  out.fill(0);
  for (let c = 0; c < SIZE; c++) {
    const [top, bottom] = shut && f.blink ? f.blink : [-1, -1];
    let lid = null;
    for (let r = 0; r < SIZE; r++) {
      let p = rows[r][c];
      if (r >= top && r <= bottom) { if (p !== '.') lid = p; p = r === bottom && lid ? lid : '.'; }
      if (p !== '.' && hasLed(r, c)) out.set(rgb(p === '#' ? f.colour : LETTERS[p]), (r * SIZE + c) * 3);
    }
  }
  return out;
}

// What a motion's face shows at a moment: its beats are [seconds, face], its blinks [from, to]
export function acting(track, seconds) {
  const beat = track?.beats.findLast((b) => seconds >= b[0]) || track?.beats[0] || [0, 'neutral'];
  return { name: beat[1], seconds: Math.max(0, seconds - beat[0]), shut: !!track?.blinks.some((b) => seconds >= b[0] - 0.02 && seconds < b[1] + 0.04) };
}
