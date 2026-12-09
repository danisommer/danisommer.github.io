export default {
  id: "knights-quest",
  mode: "desktop",
  repo: "https://github.com/danisommer/knights-quest",
  setup: ["cmake -S game -B build-linux -DCMAKE_BUILD_TYPE=Release", "cmake --build build-linux -j\"$(nproc)\""],
  launch: "cd build-linux && ./JOGO_2D",
  window: "Knight's Quest",
  segments: [
    { from: 2, to: 13, caption: "Knight's Quest: a 2D platformer built from scratch in C++ with SFML" },
    { from: 106, to: 117, caption: "Local co-op: two knights play the same phase" },
    { from: 127.5, to: 134.5, caption: "Each phase has its own scenery" },
    { from: 192, to: 209, caption: "Phase 5 is a boss fight" },
    { from: 214.9, to: 218.0, caption: "Pausing opens the skill tree, where earned points buy upgrades" },
    { from: 219.6, to: 227, caption: "Game over: each player enters a name to record the score" },
  ],
  output: { video: "videos/knights-quest-demo.mp4", poster: "videos/knights-quest-poster.webp" },
  poster: { caption: 3 },
};
