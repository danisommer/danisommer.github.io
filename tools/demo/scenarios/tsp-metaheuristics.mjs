const TOP = 16;
const HEIGHT = 618;
const TERMINAL = [12, TOP, 486, HEIGHT];
const VIEWER = [508, TOP, 760, HEIGHT];
const CHART_PAUSE = 4500;

export default {
  id: "tsp-metaheuristics",
  mode: "terminal",
  repo: "https://github.com/danisommer/tsp-metaheuristics",
  setup: ["test -d .venv || python3 -m venv .venv", ".venv/bin/pip install -q -e ."],
  reset: ["rm -rf figuras instancia.png"],
  env: (dir) => ({ PATH: `${dir}/.venv/bin:${process.env.PATH}`, VIRTUAL_ENV: `${dir}/.venv` }),
  windows: [
    { id: "shell", title: "terminal", rect: TERMINAL, fontSize: 12 },
    { id: "figure", kind: "viewer", title: "", rect: VIEWER },
  ],
  output: { video: "videos/tsp-metaheuristics-demo.mp4", poster: "videos/tsp-metaheuristics-poster.webp" },
  poster: { caption: 2 },

  async run({ caption, run, show, hold }) {
    caption("A random 50-city instance, drawn with the naive route 0, 1, ..., 49");
    await run("shell", "python -m viz --cities 50 --seed 42 --save instancia.png", { waitFor: /\$ $/ });
    await show("figure", "instancia.png", { fit: "contain" });
    await hold(3500);

    caption("Simulated annealing and a genetic algorithm run on the same instance");
    await run("shell", "python -m viz.report --cities 50 --dpi 100", {
      waitFor: /figuras\/comparativo\.png/,
      timeout: 120_000,
    });
    await hold(1200);

    caption("Best route cost over the search, against the nearest-neighbor route");
    await show("figure", "figuras/comparativo.png");
    await hold(CHART_PAUSE);
    caption("Final routes and the side-by-side summary");
    await show("figure", "figuras/comparativo.png", { top: 280 });
    await hold(CHART_PAUSE);

    caption("Annealing: geometric cooling and fewer accepted worsenings over time");
    await show("figure", "figuras/tempera_painel.png", { top: 238 });
    await hold(CHART_PAUSE);
    caption("Genetic algorithm: the whole population converges toward the best route");
    await show("figure", "figuras/ag_painel.png", { fit: "contain" });
    await hold(CHART_PAUSE);
  },
};
