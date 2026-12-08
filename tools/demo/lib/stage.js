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
  const WINDOW_KINDS = { terminal: createTerminalWindow, viewer: createViewerWindow };

  const windows = new Map();
  let caption = null;

  async function setup({ windows: configs = [], frame = null, captionVariant = "band", transparent = false }) {
    await loadFonts();
    document.body.classList.toggle("is-transparent", transparent);
    if (frame) document.body.append(createFrame(frame));
    for (const config of configs) {
      const create = WINDOW_KINDS[config.kind ?? "terminal"];
      if (!create) throw new Error(`Janela "${config.id}": kind "${config.kind}" não existe (use terminal ou viewer)`);
      windows.set(config.id, create(config));
    }

    caption = element("div", `caption caption--${captionVariant}`);
    caption.hidden = true;
    document.body.append(caption);

    return Object.fromEntries(
      [...windows]
        .filter(([, entry]) => entry.term)
        .map(([id, { term, fit }]) => {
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

  function createViewerWindow({ id, title, rect }) {
    const root = createWindowShell("window", title, rect);
    const view = element("div", "viewer");
    root.append(view);
    root.hidden = true;
    document.body.append(root);
    return { id, root, view };
  }

  const FITS = {
    width: (box, size, top) => ({ scale: 1, x: 0, y: -top }),
    contain: (box, size) => {
      const scale = Math.min(1, box.height / size.height);
      return { scale, x: (box.width - size.width * scale) / 2, y: (box.height - size.height * scale) / 2 };
    },
  };

  /**
   * Mostra um arquivo real numa janela viewer: imagem ou uma página de PDF.
   * `fit: "width"` ocupa a largura da janela a partir de `top` px; `fit: "contain"` mostra o arquivo inteiro, centralizado.
   */
  async function show(id, { title, type, data, page = 1, top = 0, fit = "width", pixelated = false }) {
    const entry = windowFor(id);
    if (!entry.view) throw new Error(`Janela "${id}" não é um viewer`);
    const place = FITS[fit];
    if (!place) throw new Error(`fit "${fit}" não existe (use ${Object.keys(FITS).join(" ou ")})`);
    entry.root.querySelector(".title").textContent = title ?? "";
    entry.root.hidden = false;
    const box = { width: entry.view.clientWidth, height: entry.view.clientHeight };
    const content =
      type === "application/pdf" ? await renderPdfPage(data, page, box.width) : await loadImage(type, data, box.width);
    const { scale, x, y } = place(box, content.size, top);
    content.node.classList.toggle("is-pixelated", pixelated);
    content.node.style.width = `${content.size.width * scale}px`;
    content.node.style.transform = `translate(${x}px, ${y}px)`;
    entry.view.replaceChildren(content.node);
  }

  async function renderPdfPage(base64, pageNumber, width) {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const pdf = await pdfjsLib.getDocument({
      data: bytes,
      isEvalSupported: false,
      useSystemFonts: false,
      standardFontDataUrl: new URL("../node_modules/pdfjs-dist/standard_fonts/", document.baseURI).href,
    }).promise;
    try {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const canvas = element("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      return { node: canvas, size: { width: canvas.width, height: canvas.height } };
    } finally {
      await pdf.destroy();
    }
  }

  async function loadImage(type, base64, width) {
    const image = element("img");
    image.src = `data:${type};base64,${base64}`;
    await image.decode();
    return { node: image, size: { width, height: (image.naturalHeight * width) / image.naturalWidth } };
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

  /** Aplica um quadro: texto novo de cada terminal, arquivos dos viewers, janela ativa e legenda; resolve depois de desenhar. */
  async function apply({ writes = [], shows = [], focus, caption: captionState }) {
    await Promise.all(writes.map(([id, data]) => new Promise((done) => terminalFor(id).term.write(data, done))));
    for (const [id, file] of shows) await show(id, file);
    if (focus !== undefined) setFocus(focus);
    if (captionState !== undefined) setCaption(captionState);
    await nextPaint();
  }

  function windowFor(id) {
    const entry = windows.get(id);
    if (!entry) throw new Error(`Janela "${id}" não existe no palco`);
    return entry;
  }

  function terminalFor(id) {
    const entry = windowFor(id);
    if (!entry.term) throw new Error(`Janela "${id}" não é um terminal`);
    return entry;
  }

  function setFocus(focusedId) {
    for (const [id, { root, term }] of windows) {
      const active = id === focusedId;
      root.classList.toggle("is-active", active);
      if (!term) continue;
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
