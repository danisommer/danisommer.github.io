const URL = "https://danisommer.github.io/grafo-quest/";
const ALGORITHM = "select:has(option[value=dijkstra])";
const GRAPH = "svg:has(text)";
const RUN_TIMEOUT = 120_000;

const finished = (page) =>
  page.waitForFunction(
    () => {
      const step = document.body.innerText.match(/passo (\d+) \/ (\d+)/);
      return step && step[1] === step[2];
    },
    null,
    { timeout: RUN_TIMEOUT }
  );

export default {
  id: "grafo-quest",
  mode: "browser",
  output: { video: "videos/grafo-quest-demo.mp4", poster: "videos/grafo-quest-poster.webp" },
  poster: { caption: 1 },

  async run({ page, begin, caption, click, move, sleep }) {
    await page.goto(URL, { waitUntil: "networkidle" });
    await page.mouse.move(640, 600);
    begin();

    caption("Graph algorithms as a game: missions, an arena and a lab");
    await sleep(2500);
    await move(page.getByText("Missões").first());
    await sleep(700);
    await move(page.getByText("Arena de Algoritmos").first());
    await sleep(700);
    await click(page.getByText("Laboratório de Grafos").first());
    await sleep(1200);

    caption("Dijkstra from A, step by step: each relaxation, the distances and the pseudocode line");
    await click(page.getByRole("button", { name: "Executar" }));
    await move(GRAPH);
    await finished(page);
    await sleep(2000);

    caption("Kruskal on the same graph: sorted edges and union-find build the minimum spanning tree");
    await move(ALGORITHM);
    await page.selectOption(ALGORITHM, "kruskal");
    await sleep(600);
    await click(page.getByRole("button", { name: /Executar|Reiniciar/ }));
    await move(GRAPH);
    await finished(page);
    await sleep(2500);
  },
};
