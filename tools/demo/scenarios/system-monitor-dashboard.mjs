import { spawn } from "node:child_process";

const WARM_UP_MS = 27_000;
const CPU_WORKERS = 8;
const CPU_LOAD_MS = 10_000;
const DOWNLOAD = "https://speed.cloudflare.com/__down?bytes=50000000";
const DOWNLOAD_RATE = "4M";
const AFTER_DOWNLOAD_MS = 3000;

const load = (command, cwd) => spawn("bash", ["-c", command], { cwd, stdio: "ignore" });
const finished = (child, what) =>
  new Promise((resolve, reject) =>
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${what} falhou (código ${code})`))))
  );

export default {
  id: "system-monitor-dashboard",
  mode: "desktop",
  repo: "https://github.com/danisommer/system-monitor-dashboard",
  setup: [
    "g++ -c -fPIC getSysInfo.cpp -o getSysInfo.o",
    "g++ -shared -Wl,-soname,getSysInfo.so -o libGetSysInfo.so getSysInfo.o",
    "test -d .venv || python3 -m venv --system-site-packages .venv",
    ".venv/bin/pip install -q matplotlib",
  ],
  cleanup: ["pkill -f 'while True[:] pass' || true"],
  launch: ".venv/bin/python main.py",
  window: "System Dashboard",
  output: { video: "videos/system-monitor-dashboard-demo.mp4", poster: "videos/system-monitor-dashboard-poster.webp" },
  poster: { caption: 2 },

  async run({ sleep, dir, caption, begin }) {
    await sleep(WARM_UP_MS);
    begin();

    caption("Tkinter + Matplotlib UI; every number comes from a C++ library read through ctypes");
    await sleep(6000);

    caption(`${CPU_WORKERS} busy processes start: the load average rises`);
    const workers = Array.from({ length: CPU_WORKERS }, () => load("python3 -c 'while True: pass'", dir));
    await sleep(CPU_LOAD_MS);
    workers.forEach((worker) => worker.kill());

    caption("A 50 MB download: the receive rate from /proc/net/dev fills the network graph");
    await finished(load(`curl -sSf --limit-rate ${DOWNLOAD_RATE} -o /dev/null '${DOWNLOAD}'`, dir), "download");
    await sleep(AFTER_DOWNLOAD_MS);
  },
};
