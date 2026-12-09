import { windowsPointer } from "../lib/pointer.mjs";

const TITLE = "hxtra-editor (demo)";
const SIZE = { width: 1240, height: 616 };
const CONNECT = { x: 227, y: 17 };
const SAVE_EDITED = { x: 784, y: 57 };
const PRESETS_Y = 73;
const PRESET_ROW = 24;
const CHAIN = { x: 563, y: 155, step: 81.4 };
const POWER = { dx: 20, y: 133 };
const KNOBS = { x: 530, y: 436, step: 120 };
const TABS = { x: 28, favorites: 155 };

const preset = (slot) => ({ x: 125, y: PRESETS_Y + slot * PRESET_ROW });
const block = (position) => ({ x: Math.round(CHAIN.x + (position - 1) * CHAIN.step), y: CHAIN.y });
const power = (position) => ({ x: block(position).x + POWER.dx, y: POWER.y });
const knob = (index) => ({ x: KNOBS.x + index * KNOBS.step, y: KNOBS.y });
const turned = (index, pixels) => ({ x: knob(index).x, y: KNOBS.y - pixels });

export default {
  id: "hxtra-editor",
  mode: "desktop",
  grabber: "gdigrab",
  chrome: false,
  launch: ': "${HXTRA_EDITOR:?aponte HXTRA_EDITOR para o hxtra-editor.exe compilado}" && "$HXTRA_EDITOR" --demo',
  cleanup: [`powershell.exe -NoProfile -Command "Get-Process hxtra-editor -ErrorAction SilentlyContinue | Where-Object MainWindowTitle -eq '${TITLE}' | Stop-Process"`],
  window: TITLE,
  output: { video: "videos/hxtra-editor-demo.mp4", poster: "videos/hxtra-editor-poster.webp" },
  poster: { caption: 2 },

  async prepare({ sleep }) {
    const mouse = await windowsPointer(TITLE);
    try {
      await mouse.size(SIZE.width, SIZE.height);
      await mouse.glide(700, 300, 200);
      await sleep(800);
    } finally {
      mouse.close();
    }
  },

  async run({ begin, caption, sleep }) {
    const mouse = await windowsPointer(TITLE);
    try {
      await sleep(600);
      begin();

      caption("Demo mode: a simulated HX Stomp with invented presets and models stands in for the pedal");
      await sleep(1800);
      await mouse.click(CONNECT.x, CONNECT.y);
      await sleep(2200);

      caption("Selecting a block opens its parameters, named by the model catalog");
      await mouse.click(block(2).x, block(2).y);
      await sleep(900);
      await mouse.drag(knob(0), turned(0, 60));
      await sleep(400);
      await mouse.drag(knob(2), turned(2, 35));
      await sleep(1200);

      caption("Blocks switch on and off right on the chain");
      await mouse.click(power(4).x, power(4).y);
      await sleep(1600);

      caption("Loading a preset reads the unit's edit buffer back");
      await mouse.click(preset(3).x, preset(3).y);
      await sleep(1500);
      await mouse.click(block(4).x, block(4).y);
      await sleep(900);
      await mouse.drag(knob(1), turned(1, 45));
      await sleep(1200);

      caption("Saving stores the edited preset in its slot");
      await mouse.click(SAVE_EDITED.x, SAVE_EDITED.y);
      await sleep(1800);

      caption("Favorites list the block each one holds");
      await mouse.click(TABS.x, TABS.favorites);
      await mouse.glide(700, 300);
      await sleep(2600);
    } finally {
      mouse.close();
    }
  },
};
