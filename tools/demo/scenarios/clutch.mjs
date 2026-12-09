import { windowsPointer } from "../lib/pointer.mjs";

const TITLE = "Clutch (demo)";
const NAV = { game: { x: 113, y: 191 }, cleanup: { x: 102, y: 283 }, drivers: { x: 98, y: 329 }, decrapify: { x: 106, y: 375 }, history: { x: 98, y: 421 }, settings: { x: 100, y: 467 } };
const ENGLISH = { x: 350, y: 451 };
const TURN_ON = { x: 420, y: 687 };
const END = { x: 420, y: 681 };
const ANALYZE = { x: 400, y: 227 };
const ANALYZE_DECRAPIFY = { x: 400, y: 266 };
const MEASURE = { x: 852, y: 237 };
const CONFIRM = { x: 903, y: 641 };
const FIRST_UPDATE = { x: 309, y: 403 };
const REST = { x: 1000, y: 140 };

export default {
  id: "clutch",
  mode: "desktop",
  grabber: "gdigrab",
  chrome: false,
  launch: ': "${CLUTCH_EXE:?aponte CLUTCH_EXE para o clutch.exe compilado}" && "$CLUTCH_EXE" --demo',
  cleanup: [`powershell.exe -NoProfile -Command "Get-Process clutch -ErrorAction SilentlyContinue | Where-Object MainWindowTitle -eq '${TITLE}' | Stop-Process"`],
  window: TITLE,
  output: { video: "videos/clutch-demo.mp4", poster: "videos/clutch-poster.webp" },
  poster: { caption: 2 },

  async prepare({ sleep }) {
    const mouse = await windowsPointer(TITLE);
    try {
      await mouse.click(NAV.settings.x, NAV.settings.y, 150);
      await sleep(300);
      await mouse.click(ENGLISH.x, ENGLISH.y, 150);
      await sleep(300);
      await mouse.click(NAV.game.x, NAV.game.y, 150);
      await mouse.glide(REST.x, REST.y, 150);
      await sleep(1200);
    } finally {
      mouse.close();
    }
  },

  async run({ begin, caption, sleep }) {
    const mouse = await windowsPointer(TITLE);
    try {
      await sleep(600);
      begin();

      caption("Demo mode: Clutch runs on an invented laptop, with made-up programs, files and drivers");
      await sleep(2800);

      caption("Game Mode closes heavy programs, shuts down WSL and switches to Best performance");
      await mouse.click(TURN_ON.x, TURN_ON.y);
      await mouse.glide(REST.x, REST.y);
      await sleep(2600);

      caption("Programs are asked to close through their window, so an editor with unsaved work stays open");
      await sleep(2800);

      caption("Ending it restores the power mode and reopens what was closed");
      await mouse.click(END.x, END.y);
      await mouse.glide(REST.x, REST.y);
      await sleep(2400);

      await mouse.click(NAV.cleanup.x, NAV.cleanup.y);
      caption("Cleanup analyzes first and shows the size of each category");
      await sleep(300);
      await mouse.click(ANALYZE.x, ANALYZE.y);
      await mouse.glide(REST.x, REST.y);
      await sleep(2200);

      caption("System items are measured apart, because they need administrator rights");
      await mouse.click(MEASURE.x, MEASURE.y);
      await mouse.glide(REST.x, REST.y);
      await sleep(2400);

      caption("Nothing is deleted until you confirm, and files in use are skipped");
      await mouse.click(CONFIRM.x, CONFIRM.y);
      await mouse.glide(REST.x, REST.y);
      await sleep(5200);

      await mouse.click(NAV.decrapify.x, NAV.decrapify.y);
      caption("Decrapify turns off telemetry, ads and AI features, and each setting can be undone");
      await sleep(300);
      await mouse.click(ANALYZE_DECRAPIFY.x, ANALYZE_DECRAPIFY.y);
      await sleep(1800);
      await mouse.click(CONFIRM.x, CONFIRM.y);
      await mouse.glide(REST.x, REST.y);
      await sleep(2600);

      await mouse.click(NAV.drivers.x, NAV.drivers.y);
      caption("Drivers come from Windows Update, with a restore point before installing");
      await sleep(300);
      await mouse.click(ANALYZE.x, ANALYZE.y);
      await sleep(2700);
      await mouse.click(FIRST_UPDATE.x, FIRST_UPDATE.y);
      await sleep(400);
      await mouse.click(CONFIRM.x, CONFIRM.y);
      await mouse.glide(REST.x, REST.y);
      await sleep(4500);

      await mouse.click(NAV.history.x, NAV.history.y);
      caption("History keeps every cleanup and session");
      await mouse.glide(REST.x, REST.y);
      await sleep(3000);
    } finally {
      mouse.close();
    }
  },
};
