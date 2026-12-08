"use strict";

window.stage = (() => {
  const FONTS = ["600 19px Inter", "400 13px 'JetBrains Mono'", "700 13px 'JetBrains Mono'"];
  const THEME = {
    background: "#0c0f18",
    foreground: "#d6d9e2",
    cursor: "#d6d9e2",
    cursorAccent: "#0c0f18",
    selectionBackground: "#0c0f18",
    black: "#1b1f2a",
    red: "#ff6b5f",
    green: "#63ba64",
    yellow: "#e5b84f",
    blue: "#6cb6ff",
    magenta: "#c792ea",
    cyan: "#5ccfe6",
    white: "#d6d9e2",
    brightBlack: "#5c6370",
    brightRed: "#ff8a80",
    brightGreen: "#7fd07f",
    brightYellow: "#f2cc6b",
    brightBlue: "#8cc8ff",
    brightMagenta: "#d7aefb",
    brightCyan: "#7fe0f0",
    brightWhite: "#ffffff",
  };
  const TERMINAL_LINE_HEIGHT = 1.06;

  const terminals = new Map();
  let caption = null;

  async function setup({ windows = [], frame = null, captionVariant = "band", transparent = false }) {
    await loadFonts();
    document.body.classList.toggle("is-transparent", transparent);
    if (frame) document.body.append(createFrame(frame));
    for (const config of windows) terminals.set(config.id, createTerminalWindow(config));

    caption = element("div", `caption caption--${captionVariant}`);
    caption.hidden = true;
    document.body.append(caption);

    return Object.fromEntries(
      [...terminals].map(([id, { term, fit }]) => {
        fit.fit();
        return [id, { cols: term.cols, rows: term.rows }];
      })
    );
  }

  async function loadFonts() {
    const missing = [];
    for (const font of FONTS) {
      const faces = await document.fonts.load(font);
      if (faces.length === 0) missing.push(font);
    }
    if (missing.length > 0) {
      throw new Error(`Fontes não carregaram: ${missing.join(", ")}. O palco usa o Google Fonts; confira a internet.`);
    }
  }

  function createTerminalWindow({ id, title, rect, fontSize = 13 }) {
    const root = createWindowShell("window", title, rect);
    const screen = element("div", "screen");
    root.append(screen);
    document.body.append(root);

    const term = new Terminal({
      fontFamily: "'JetBrains Mono', monospace",
      fontSize,
      lineHeight: TERMINAL_LINE_HEIGHT,
      theme: THEME,
      cursorBlink: false,
      cursorStyle: "block",
      cursorInactiveStyle: "none",
      disableStdin: true,
      drawBoldTextInBrightColors: false,
      scrollback: 1000,
    });
    const fit = new FitAddon.FitAddon();
    term.loadAddon(fit);
    term.open(screen);
    term.focus();
    term.blur();
    return { id, root, term, fit };
  }

  function createFrame({ rect, title }) {
    return createWindowShell("window window--frame", title, rect);
  }

  function createWindowShell(className, title, [x, y, width, height]) {
    const root = element("section", className);
    Object.assign(root.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    const dots = element("div", "dots");
    dots.append(element("span"), element("span"), element("span"));
    const label = element("div", "title");
    label.textContent = title ?? "";
    const titlebar = element("div", "titlebar");
    titlebar.append(dots, label);
    root.append(titlebar);
    return root;
  }

  /** Aplica um quadro: texto novo de cada terminal, janela ativa e legenda; resolve depois de desenhar. */
  async function apply({ writes = [], focus, caption: captionState }) {
    await Promise.all(writes.map(([id, data]) => new Promise((done) => terminalFor(id).term.write(data, done))));
    if (focus !== undefined) setFocus(focus);
    if (captionState !== undefined) setCaption(captionState);
    await nextPaint();
  }

  function terminalFor(id) {
    const terminal = terminals.get(id);
    if (!terminal) throw new Error(`Janela "${id}" não existe no palco`);
    return terminal;
  }

  function setFocus(focusedId) {
    for (const [id, { root, term }] of terminals) {
      const active = id === focusedId;
      root.classList.toggle("is-active", active);
      term.options.cursorInactiveStyle = active ? "block" : "none";
      term.refresh(0, term.rows - 1);
    }
  }

  function setCaption({ text, opacity }) {
    caption.hidden = !text || opacity <= 0;
    caption.textContent = text ?? "";
    caption.style.opacity = String(opacity);
  }

  function nextPaint() {
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }

  function element(tag, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  return { setup, apply };
})();
