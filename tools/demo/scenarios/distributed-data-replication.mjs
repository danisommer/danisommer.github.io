const NODES = ["n1", "n2", "n3", "n4"];
const LEFT = 12;
const RIGHT = 1268;
const TOP = 16;
const GAP = 10;
const CLIENT_WIDTH = 492;
const NODE_X = LEFT + CLIENT_WIDTH + GAP;
const NODE_HEIGHT = 147;
const FONT_SIZE = 12;
const OK = /^OK: [^\n]*\n/m;
const LAST_READ_LINE = /^N4: [^\n]*\n/m;

const nodeNumber = (window) => Number(window.slice(1));
const startNode = (window) => `python node.py --id ${nodeNumber(window)}`;

export default {
  id: "distributed-data-replication",
  mode: "terminal",
  repo: "https://github.com/danisommer/distributed-data-replication",
  setup: [
    "test -d .venv || python3 -m venv .venv",
    ".venv/bin/pip install --quiet --disable-pip-version-check -r requirements.txt",
  ],
  reset: ["pkill -f 'node[.]py --id' || true", "rm -rf data"],
  cleanup: ["pkill -f 'node[.]py --id' || true"],
  env: (dir) => ({ PATH: `${dir}/.venv/bin:${process.env.PATH}`, VIRTUAL_ENV: `${dir}/.venv` }),
  windows: [
    { id: "client", title: "cliente", rect: [LEFT, TOP, CLIENT_WIDTH, 618], fontSize: FONT_SIZE },
    ...NODES.map((id, index) => ({
      id,
      title: `nó ${index + 1}`,
      rect: [NODE_X, TOP + index * (NODE_HEIGHT + GAP), RIGHT - NODE_X, NODE_HEIGHT],
      fontSize: FONT_SIZE,
    })),
  ],
  output: { video: "videos/replication-demo.mp4", poster: "videos/replication-poster.webp" },
  poster: { at: -1 },

  async run(t) {
    t.caption("Four identical Python nodes over gRPC, with a quorum of 3");
    for (const node of NODES) await t.run(node, startNode(node), { waitFor: /iniciado/ });
    const { window: leader } = await t.waitFor(NODES, /virou LIDER/, { after: "start" });
    await t.sleep(1500);

    t.caption("A write commits only after a quorum, then every node serves it");
    await t.run("client", "python client.py write k1 v1", { waitFor: OK });
    await t.sleep(800);
    await t.run("client", "python client.py read k1", { waitFor: LAST_READ_LINE });
    await t.sleep(2500);

    t.caption("Leader down: the others elect a new one in a higher term");
    const beforeFailover = t.checkpoint();
    await t.interrupt(leader);
    const others = NODES.filter((node) => node !== leader);
    const { window: newLeader } = await t.waitFor(others, /virou LIDER/, { after: beforeFailover });
    await t.sleep(1500);
    await t.run("client", "python client.py write k2 v2", { waitFor: OK });
    await t.sleep(800);
    await t.run("client", "python client.py read k1", { waitFor: LAST_READ_LINE });
    await t.sleep(2000);

    t.caption("With 2 of 4 nodes alive, the write is rejected right away");
    const follower = others.find((node) => node !== newLeader);
    await t.interrupt(follower);
    await t.sleep(1500);
    const answer = await t.run("client", "python client.py write k3 v3", { waitFor: /^(OK|REJEITADO|FALHA)[^\n]*\n/m });
    if (!answer[0].startsWith("REJEITADO")) throw new Error(`esperava REJEITADO sem quórum, veio: ${answer[0].trim()}`);
    await t.sleep(2500);

    t.caption("A node comes back: the quorum returns and the write commits");
    await t.run(follower, startNode(follower), { waitFor: /iniciado/ });
    await t.sleep(1500);
    await t.run("client", "python client.py write k3 v3", { waitFor: OK });
    await t.sleep(1500);

    t.caption("The old leader comes back behind and pulls what it missed");
    const beforeRejoin = t.checkpoint();
    await t.run(leader, startNode(leader), { waitFor: /iniciado/ });
    await t.waitFor([leader], /commit avancou/, { after: beforeRejoin });
    await t.sleep(1000);
    await t.run("client", "python client.py read k3", { waitFor: LAST_READ_LINE });
    await t.sleep(3000);
  },
};
