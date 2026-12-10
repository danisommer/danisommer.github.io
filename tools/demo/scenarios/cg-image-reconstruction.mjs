const LEFT = 12;
const WIDTH = 1256;
const TOP = 16;
const GAP = 10;
const CLIENT_HEIGHT = 238;
const SERVER_HEIGHT = 180;
const FONT_SIZE = 12;
const PROJECT = "icsm31-projeto";
const DATA = process.env.CG_DATA ?? `${process.env.HOME}/prog/dis-utfpr/icsm31-projeto/data`;
const REPORT = /Relatorio gerado em (\S+\.pdf)/;
const COMPARATIVE = /Relatorio comparativo gerado em (\S+\.pdf)/;
const REQUEST_TIMEOUT = 300_000;

export default {
  id: "cg-image-reconstruction",
  mode: "terminal",
  repo: "https://github.com/danisommer/cg-image-reconstruction",
  setup: [
    `test -f "${DATA}/H-2.csv" || { echo "Sem os dados do professor em ${DATA} (aponte CG_DATA)"; exit 1; }`,
    `ln -sfn "${DATA}" ${PROJECT}/data`,
    `python3 -m venv ${PROJECT}/.venv && ${PROJECT}/.venv/bin/pip install -q -r ${PROJECT}/client/requirements.txt`,
  ],
  reset: [
    `test -f ${PROJECT}/data/H-2.csv`,
    "pkill -f 'server[.]py' || true",
    "pkill -f '/exe/server-compile[d]' || true",
    `rm -rf ${PROJECT}/reports`,
  ],
  cleanup: ["pkill -f 'server[.]py' || true", "pkill -f '/exe/server-compile[d]' || true"],
  env: (dir) => ({
    PATH: `${dir}/${PROJECT}/.venv/bin:${process.env.PATH}`,
    VIRTUAL_ENV: `${dir}/${PROJECT}/.venv`,
  }),
  windows: [
    { id: "client", title: "cliente", cwd: PROJECT, rect: [LEFT, TOP, WIDTH, CLIENT_HEIGHT], fontSize: FONT_SIZE },
    {
      id: "python",
      title: "servidor Python",
      cwd: `${PROJECT}/server-interpreted`,
      rect: [LEFT, TOP + CLIENT_HEIGHT + GAP, WIDTH, SERVER_HEIGHT],
      fontSize: FONT_SIZE,
    },
    {
      id: "go",
      title: "servidor Go",
      cwd: `${PROJECT}/server-compiled`,
      rect: [LEFT, TOP + CLIENT_HEIGHT + SERVER_HEIGHT + 2 * GAP, WIDTH, SERVER_HEIGHT],
      fontSize: FONT_SIZE,
    },
    { id: "report", kind: "viewer", title: "", rect: [340, TOP + 8, 600, 602] },
  ],
  output: { video: "videos/cg-image-reconstruction-demo.mp4", poster: "videos/cg-image-reconstruction-poster.webp" },
  poster: { caption: 5 },

  async run({ caption, run, press, interrupt, waitFor, waitForPort, show, hold }) {
    caption("The same CG image reconstruction, served in Python and in Go");
    await run("python", "python3 server.py", { waitFor: /porta 5001/ });
    await waitForPort(5001);

    await run("client", "python client/client.py --size 30x30 --rounds 2 --seed 10", { waitFor: /Pressione ENTER/ });
    caption("The client draws two random signals and replays them on each server");
    await hold(1200);
    await press("client", "enter");

    await waitFor("client", /\[python\] algo=CGNR iter=/, { timeout: REQUEST_TIMEOUT });
    caption("Python, standard library only: over a minute per request");
    await waitFor("client", /DERRUBE o servidor/, { timeout: REQUEST_TIMEOUT });

    caption("One server at a time: stop Python, start Go");
    await interrupt("python");
    await run("go", "go run .", { waitFor: /porta 5002/, timeout: 120_000 });
    await waitForPort(5002);
    await press("client", "enter");

    await waitFor("client", /\[go\] algo=CGNR iter=/, { timeout: REQUEST_TIMEOUT });
    caption("Go replays the same signals: same iterations, a fraction of the time");
    const { match: comparative } = await waitFor("client", COMPARATIVE, { after: "start", timeout: REQUEST_TIMEOUT });
    const { match: report } = await waitFor("client", REPORT, { after: "start" });
    await hold(1500);

    caption("The report shows both reconstructions side by side");
    await show("report", report[1], { top: 40 });
    await hold(4500);
    caption("The comparative report sums up time, throughput and memory");
    await show("report", comparative[1], { top: 270 });
    await hold(4500);
  },
};
