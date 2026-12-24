# danisommer.github.io

Portfólio pessoal publicado em <https://danisommer.github.io>. HTML, CSS e JavaScript puros, sem build e sem dependências externas: as fontes (Schibsted Grotesk, IBM Plex Mono e, no currículo, Source Sans 3) ficam em `fonts/`, com as licenças OFL ao lado, e os ícones (do Font Awesome 6 free, CC BY 4.0) num sprite SVG em `images/icons.svg`.

O visual segue um grid de 12 colunas: nas seções, as 3 primeiras colunas guardam os metadados (número da seção, datas, empresa, rótulos) e as 9 restantes, o conteúdo. O tema acompanha o do sistema (escuro quando o sistema não diz) até a pessoa escolher um, a um clique ou pelo terminal (`theme`); a partir daí a escolha é lembrada e vale no lugar do sistema. A cor do site (automática, âmbar, verde, azul, violeta ou rosa) vale para os destaques e para o fundo de pontos, se escolhe nas preferências ou no terminal (`color`) e também é lembrada.

Todo o conteúdo — textos, experiências, habilidades, projetos e contatos — fica em arquivos JSON na pasta `data/`, com português e inglês lado a lado. O HTML é só o esqueleto; o JavaScript lê os JSON e monta a página. O currículo em PDF sai dos mesmos arquivos (ver [Currículo em PDF](#currículo-em-pdf)).

## Rodar localmente

O site carrega os JSON com `fetch`, que não funciona abrindo o `index.html` direto no navegador (`file://`). Sirva a pasta com um servidor estático:

- **VS Code:** extensão *Live Server* → botão **Go Live**.
- **Terminal:** `python3 -m http.server 8000` na raiz do repositório e abra <http://localhost:8000>.

## Testes

`tests/` abre o site num Chromium headless e confere o comportamento: preferências, terminal, pacote `fun` e modo Matrix, cores e contraste, efeitos do fundo, cliques e animação. Cada arquivo de `tests/suites/` é uma suíte independente; `tests/run.mjs` serve a raiz do repositório numa porta livre, roda as suítes uma de cada vez e termina com erro se alguma falhar. Os testes fixam o tema do sistema em escuro, para não depender da máquina. Node 18+:

```bash
cd tests
npm install                          # uma vez só
npx playwright install chromium      # uma vez só (pula se o navegador já estiver baixado)
npm test                             # todas as suítes
node run.mjs colors background-clicks  # só algumas, pelo nome do arquivo
```

## Onde mudar cada coisa

| Quero mudar… | Arquivo |
|---|---|
| Nome, linha de cima, texto, lista "Experiência com" e retrato do topo, "Sobre", contatos, frase do rodapé | `data/profile.json` |
| Experiência, empresa júnior, formação, voluntariado, cursos | `data/experience.json` |
| Competências (uma linha por categoria) e nomes dos níveis | `data/skills.json` |
| Projetos (destaque, índice e modal) | `data/projects.json` |
| Textos fixos da interface: menu, botões, títulos das seções, mensagens do formulário, dicas e respostas da linha de comando, registro da visita | `data/ui.json` |
| Comandos acima dos títulos das seções (`$ git log …`, `> SELECT …`), quais itens entram em cascata e os tempos das animações de entrada | constantes no início de `js/sections/reveal.js` |
| Comandos da linha de comando (aberta com `/` ou Ctrl/Cmd+K) | `COMMANDS` e `HELP` em `js/sections/palette.js` (descrições em `palette.help` do `data/ui.json`); os divertidos, liberados por `apt install fun` (e apagados, com o que salvaram, por `apt remove fun`), ficam em `FUN` e `funHelp()` (respostas em `palette.fun` e frases do `fortune` em `palette.fortunes`) |
| Título da aba, descrição e imagem do preview de link (LinkedIn, WhatsApp) | `<head>` do `index.html` |
| Ícone da aba | `images/favicon.svg` (a marca "D/", com as letras em Schibsted Grotesk convertidas em contorno); `images/favicon.png` (48 px) e `images/apple-touch-icon.png` (180 px) são versões em PNG dela, para navegadores sem SVG e para a tela inicial do iPhone |
| Cores dos temas claro e escuro (e do topo, que é sempre preto) | `css/tokens.css` |
| Cores do site: o tom de cada opção nos dois temas (`[data-color]`: preenchimento, texto, marcas e a cor do efeito do fundo), a lista de opções e os nomes delas | `css/tokens.css`; `COLORS` em `js/core/appearance.js`; `appearance.colors` do `data/ui.json` |
| Retrato de cada cor do site: o tom do fundo de cada variante e qual arquivo cada cor usa | `VARIANTS` em `tools/portrait/variants.html`; `portrait.variants` do `data/profile.json` (a cor automática usa `portrait.src`) |
| Transição ao trocar a cor do site: duração e curva, as mesmas para as cores de todos os elementos e para a cortina que desce no retrato; quais propriedades acompanham | `--color-fade-duration` e `--color-fade-easing` em `css/tokens.css`; `.is-color-switching` em `css/base.css`; `.hero-portrait-wipe` em `css/sections/hero.css` |
| Modo Matrix (comando `matrix`, depois de `apt install fun`; no layout mobile, até 992px, também pelo botão das preferências, que instala o pacote sem passar pelo terminal e liga ou desliga o modo): a aparência que ele aplica, as regras de saída e o que fica salvo; o verde da cor automática dentro dele; os avisos de entrada e saída; o que some ao remover o pacote | `MATRIX`, `enterMatrix`, `leaveMatrix` e `forgetMatrix` em `js/core/appearance.js`; `[data-matrix]` em `css/tokens.css`; `js/core/notice.js` e `appearance.matrix` do `data/ui.json`; o botão em `toggleMatrix` de `js/sections/settings.js`, com os textos em `settings.matrixOn`, `settings.matrixOff` e `settings.lockedHintMobile` |
| Fundo animado de pontos (um por seção, que é uma camada; rodapé e bordas ficam sem pontos): espaçamento, tamanho e brilho dos pontos no topo e no resto da página, raio do cursor, tamanho, frequência e duração dos focos, que acendem sozinhos no efeito Focos e também a cada clique (`DROP`; os dos diálogos em `FOCUS`), caracteres, brilho e ritmo da chuva (`RAIN`: letras de A a Z fora do modo Matrix, os caracteres do Matrix dentro dele), frequência, profundidade, ritmo e preferência pela borda das pulsações, que só apagam um pouco o ponto (`pulse` e `PULSE`), a altura de cada canvas além da janela (`OVERSCAN`), a folga desenhada além da parte visível de cada camada para a rolagem não alcançar a borda do desenho (`MARGIN`), a densidade máxima de pixels do desenho (`MAX_RATIO`), quantos degraus de brilho cada ponto tem (`SPRITE_STEPS`), as manchas grandes, que se comportam como uma lâmpada de lava: quantos grupos por área, chance de par, tamanhos, quanto e em que ritmo sobem e descem, quanto esticam, limiar da fusão, brilho, variação de brilho e entrada ao carregar (`PATCH`), a onda que sai do título de cada seção (`WAVE`) e o "calor" que o cursor deixa nos pontos (`HEAT`) | constantes no início de `js/core/dot-field.js` |
| Efeitos Galton Board e Sorting Algorithms do fundo, um por seção, do topo até onde ela para na tela: quanto a seção pode mudar de altura sem recomeçar o efeito (`SLACK`); altura do histograma, abertura do funil de pinos, ritmo das bolinhas e quantas um clique solta; comprimento e brilho das barras, duração de cada ordenação e a lista de algoritmos (`ALGORITHMS`) | constantes no início de `js/core/dot-scenes.js`, `js/core/galton-board.js` e `js/core/sorting-algorithms.js` |
| Efeitos do fundo disponíveis, a ordem deles e o padrão; nomes no menu. Um efeito novo em forma de cena (`step`, `paint` e `tap`) também entra em `STAGES` | `EFFECTS` e `DEFAULTS` em `js/core/appearance.js`; `appearance.effects` do `data/ui.json`; `js/core/dot-scenes.js` |
| Visual de uma seção | `css/sections/<seção>.css` |
| Estrutura ou comportamento de uma seção | `js/sections/<seção>.js` |
| Layout do currículo em PDF | `cv.html`, `css/cv.css`, `js/cv.js` |
| E-mail que recebe as mensagens do formulário, remetente e endereço do site aceito | `[vars]` de `worker/wrangler.toml` (vale depois do `npx wrangler deploy`, ver [Formulário de contato](#formulário-de-contato)) |

## Regras do conteúdo

- **Texto que muda entre idiomas** → objeto com os dois: `{ "pt": "Olá", "en": "Hello" }`.
- **Texto igual nos dois idiomas** → string simples: `"Elixir"`.
- **Datas** → `"AAAA-MM"` (`"2025-07"`) ou só `"AAAA"` (`"2022"`). O site e o currículo mostram `07/2025`. Sem data de fim, aparece "Presente".
- **Ordem** → a ordem dos itens no arquivo é a ordem na página e no currículo, com uma exceção no destaque do site: o `"work"` marcado com `"featured": true` em `data/experience.json` (sem nenhum marcado, o primeiro `"work"`) sobe para o topo da lista e sai com o primeiro tópico em corpo grande e os demais numerados em duas colunas; no currículo ele fica na posição do arquivo. O primeiro projeto de `data/projects.json` sai com imagem e ficha técnica, e os outros formam o índice.
- **Topo** → os blocos "Agora", "Antes" e "Formação" saem de `data/experience.json` (o item atual de `"work"` ou `"junior-enterprise"`, o primeiro `"work"` encerrado e a formação); "Base" sai de `location`.

### O VS Code ajuda enquanto você edita

Cada JSON aponta para um schema em `data/schemas/` (linha `"$schema"` no topo). Com isso, o VS Code:

- sublinha em vermelho campo obrigatório faltando (ex.: esqueceu o `"en"`), nome de campo errado e data em formato inválido;
- mostra o que cada campo faz ao passar o mouse;
- oferece o esqueleto de um item novo: dentro de uma lista, aperte **Ctrl+Espaço** e escolha *Novo projeto*, *Nova experiência*, *Nova habilidade*, *Nova categoria* ou *Novo contato*. **Tab** pula para o próximo campo.

## Receitas

### Adicionar um projeto

1. Em `data/projects.json`, dentro de `"items"`, coloque o cursor na posição de relevância do projeto (mais relevantes no topo) e use **Ctrl+Espaço → Novo projeto**.
2. `"links"` aceita `"github"`, `"demo"`, `"video"` (vídeo hospedado fora do site, ex.: YouTube) e `"download"` (executável ou release para baixar). Os que existirem aparecem no índice, no destaque, no modal e no currículo, sempre nessa ordem, qualquer que seja a ordem no JSON.
3. Se tiver uma imagem real do projeto (diagrama ou tela), salve em `images/projects/` (de preferência em WebP, que costuma sair com metade do tamanho de um JPG ou PNG) e aponte em `"image"`. Ela aparece inteira no destaque e no modal, e recortada (pelo centro) na miniatura do índice, que tem a altura do texto ao lado. A imagem fixa do destaque e da miniatura segue esta ordem:
   1. `"image"`;
   2. sem ela, o `"poster"` de `"media"` (item 4), um quadro do vídeo;
   3. sem os dois, o ícone de `"icon"`: o id de um `<symbol>` de `images/icons.svg`, ex.: `"guitar"` (padrão: `"code"`). Para um ícone novo, copie o `<path>` do SVG do [Font Awesome 6 free](https://fontawesome.com/search?ic=free) para um `<symbol>` com o mesmo `viewBox`; a validação acusa um id que não existe no sprite.

   No destaque, o `"preview"` de `"media"` vem antes de todos eles. O modal não usa o poster como imagem: ele já aparece no próprio vídeo, e a `"image"`, se houver, vem abaixo.
4. Para um vídeo hospedado no próprio site, salve os arquivos em `videos/` e preencha `"media"` (no lugar de `links.video`; o validador acusa os dois juntos):
   - `"video"`: o vídeo completo. Aparece no topo do modal, com controles, e só é baixado quando o visitante dá play. O "Vídeo" do destaque, do índice e do modal vira um botão que abre o modal já tocando, a miniatura do índice ganha um ícone de play e o currículo mostra o link "Vídeo" com o endereço completo (`https://danisommer.github.io/videos/...`).
   - `"poster"`: imagem mostrada antes do vídeo carregar (um quadro do vídeo, em WebP). Sem `"image"`, também é a miniatura do índice e a imagem do destaque (item 3).
   - `"preview"` (opcional, só vale para o projeto em destaque): trecho curto e sem som que toca em loop no lugar da imagem enquanto pelo menos metade dele está na tela. Com "reduzir movimento" ativado no sistema, fica parado no poster com um botão de play. Clicar no vídeo abre o modal tocando o vídeo completo.

   Para gravar o vídeo e o poster, use o kit da próxima receita. Se for montar à mão, use H.264 com `yuv420p` e `-movflags +faststart` (o vídeo começa a tocar antes de baixar inteiro). Ex.: prévia de 8 a 10 s, sem som, em 960x540, e poster em 1280x720 de um quadro do vídeo:

   ```bash
   ffmpeg -ss 20 -t 9 -i videos/projeto-demo.mp4 -an -vf scale=960:540,format=yuv420p -c:v libx264 -crf 28 -preset veryslow -movflags +faststart videos/projeto-preview.mp4
   ffmpeg -ss 25 -i videos/projeto-demo.mp4 -frames:v 1 -vf scale=1280:720 -c:v libwebp -quality 82 videos/projeto-poster.webp
   ```

`image`, `icon`, `media`, `details` e `status` são opcionais. Sem `details`, o modal mostra o resumo; `"status": "in-progress"` exibe "Em andamento" no destaque, ao lado do número no índice e no modal.

### Como gravar a demo de um projeto

O kit em `tools/demo/` grava o projeto rodando de verdade e entrega o vídeo e o poster no padrão dos que já estão em `videos/`: fundo escuro, janelas com a barra de três pontos e legendas curtas em inglês. Ele só ajusta o ritmo (encurta esperas e corta o início); toda saída, número e tela do vídeo vem da execução real.

**Instalar** (uma vez, no Linux ou WSL, com Node 18+ e `ffmpeg`):

```bash
cd tools/demo
npm install
npx playwright install --with-deps chromium   # no WSL, instala também libnss3 e as outras libs do Chromium (pede sudo)
```

**Gravar:** escreva um cenário em `tools/demo/scenarios/<projeto>.mjs` e rode, da raiz do site:

```bash
node tools/demo/demo.mjs tools/demo/scenarios/<projeto>.mjs
node tools/demo/demo.mjs tools/demo/scenarios/<projeto>.mjs --render-only   # refaz só o vídeo a partir da última captura
```

O kit clona o `"repo"` do cenário em `~/demos/<repositório>` (outra pasta: variável `DEMO_WORK`), roda o `"setup"` (instalar dependências; escreva-o para poder rodar de novo sem estragar nada) e o `"reset"` antes de cada gravação e o `"cleanup"` no fim, mesmo se der erro. A captura bruta fica em `~/demos/.captures/<id>.*`; com `--render-only`, dá para ajustar o visual (`tools/demo/lib/stage.css`), o ritmo (`maxIdle`) ou o poster sem rodar o projeto de novo; mudar legendas ou passos do roteiro exige gravar outra vez. Se um passo esperado não acontece (o texto não aparece, a janela não abre), a gravação para com erro e mostra as últimas linhas de cada janela, em vez de seguir com um vídeo incompleto.

**Saída** (o kit confere e avisa no fim): MP4 H.264 1280x720, 30 fps, sem som, `yuv420p`, `+faststart`; poster WebP 1280x720 (ou JPG, se o `output.poster` do cenário terminar em `.jpg`). Mire em 20 a 70 s e menos de 3 MB. Os arquivos vão em `videos/<projeto>-demo.mp4` e `videos/<projeto>-poster.webp`; depois preencha `"media"` no `projects.json` (receita anterior, item 4).

Todo cenário exporta um objeto com estes campos comuns:

| Campo | O que é |
|---|---|
| `id` | nome da captura em `~/demos/.captures/` |
| `mode` | `"terminal"`, `"browser"` ou `"desktop"` |
| `repo` | URL do GitHub do projeto; sem ele, o kit usa a raiz deste site |
| `setup`, `reset`, `cleanup` | listas de comandos bash, rodados na pasta do projeto |
| `env(dir)` | variáveis extras para os comandos e janelas (ex.: o `PATH` de um venv) |
| `output` | `{ video, poster }`, relativos à raiz do site |
| `poster` | quadro do poster: `{ at: 12 }` (segundos), `{ at: -1 }` (contando do fim) ou `{ caption: 2 }` (meio da 3ª legenda); padrão: meio da última legenda |
| `run(ctx)` | o roteiro; `ctx.caption(texto)` troca a legenda naquele momento |

Os modos:

- **Terminal** (`"mode": "terminal"`): para programas de linha de comando. Cada janela é um bash interativo real; o roteiro digita os comandos caractere a caractere e espera a saída de verdade antes do próximo passo, e o kit desenha as janelas e a legenda em faixa azul centralizada. Campos: `windows: [{ id, title, rect: [x, y, largura, altura], fontSize, cwd }]` (`cwd`: pasta onde o bash abre, relativa ao projeto) e `maxIdle` (pausa máxima sem nada acontecendo, padrão 1,5 s). Uma janela com `kind: "viewer"` fica escondida até mostrar um arquivo que a execução gerou (PNG, JPG ou uma página de PDF, como um relatório), por cima das outras. No `ctx`: `run(janela, comando, { waitFor: /regex/ })` (digita, aperta Enter e devolve o trecho encontrado), `waitFor(janelas, /regex/, { after })`, `checkpoint()`, `type`, `press(janela, "enter" | "ctrl-c")`, `interrupt(janela)` (Ctrl+C e espera o prompt), `show(viewer, arquivo, { page, fit, top, pixelated })` (`fit: "contain"` mostra o arquivo inteiro; o padrão ocupa a largura da janela a partir de `top` px), `hold(ms)` (pausa para o público ver a tela, mantida inteira no vídeo) e `sleep(ms)` (espera comum, encurtada como as outras). Exemplos: `scenarios/distributed-data-replication.mjs` e, com viewer, `scenarios/cg-image-reconstruction.mjs`.
- **Navegador** (`"mode": "browser"`): para sites e apps web. Grava a aba com o Playwright em 1280x720, com um cursor visível, e põe a legenda escura no canto inferior esquerdo. Os quadros vêm do screencast do Chrome, cada um com o horário em que foi desenhado, então uma página pesada (canvas, vídeo tocando) não atrasa a imagem em relação às legendas. Campos: `serve: { root, port }` (opcional, sobe um `python3 -m http.server` na pasta do projeto) e `context` (opções extras do Playwright, ex.: `colorScheme`). No `ctx`: `page` (a página do Playwright), `url` (do servidor local), `begin()` (o vídeo começa aqui, cortando o carregamento), `move(seletor)`, `click(seletor)`, `type(seletor, texto)` e `sleep(ms)`.
- **App desktop** (`"mode": "desktop"`): para apps com janela própria. Grava só a janela pelo título, com o `ffmpeg`, e a encaixa centralizada no fundo padrão com a barra desenhada, sem mostrar a área de trabalho nem outras janelas. Campos: `launch` (comando que abre o app; opcional se você abrir à mão), `window` (título exato da janela), `title` (texto da barra; padrão: `window`), `grabber` (`"x11grab"` no Linux/WSLg, o padrão quando há `DISPLAY`; `"gdigrab"` para apps Windows, que precisa do ffmpeg do Windows: `winget install Gyan.FFmpeg`, ou aponte `DEMO_FFMPEG_WINDOWS`), `scale` (zoom da janela; padrão: tamanho real, reduzido se não couber) e `chrome: false` (sem a barra desenhada, para apps que já têm a sua). Para o roteiro, use `run(ctx)` (com `caption`, `begin` e `sleep`) se o app anda sozinho; se for preciso clicar ou digitar, troque o `run` por `captions: [{ at: 3, text: "..." }]` e `duration` (segundos) ou nada (a gravação para com Enter) e use o app à mão enquanto grava. Para ver os títulos das janelas no Linux: `xwininfo -root -tree`.

### Adicionar uma experiência, formação ou curso

Em `data/experience.json`, dentro de `"items"`, use **Ctrl+Espaço → Nova experiência**. Enquanto for o emprego atual, não coloque `"end"`. `"organization"`, `"highlights"`, `"note"` (linha curta abaixo da empresa, ex.: "15 meses · meio período") e `"stack"` (tecnologias abaixo dos tópicos) são opcionais; `note` e `stack` só aparecem no site.

`"type"` classifica o item: `"work"` entra em Experiência no site e no currículo; `"junior-enterprise"` e `"education"` entram no bloco "Empresa júnior e formação" do site (e em Empresa Júnior e Formação no currículo); `"volunteering"` e `"courses"` entram no bloco "Voluntariado e cursos" e ficam só no site.

### Adicionar ou mudar uma habilidade

Em `data/skills.json`, cada item de `"categories"` é uma linha da seção Competências (e do currículo). Uma habilidade é `{ "name": "Elixir" }`. O `level` é opcional e vira uma etiqueta ao lado do nome (hoje só os idiomas usam); quando existe, precisa ser uma das chaves de `"levels"` no topo do arquivo (`basic`, `intermediate`, `advanced`, `fluent`, `professional`, `native`). Para criar um nível novo, adicione a chave em `"levels"` com o nome em pt e en.

No site, uma habilidade vira um botão sublinhado (o mouse destaca os projetos dela; o clique deixa só eles na lista, até "mostrar todos") quando algum projeto de `data/projects.json` tem uma tag igual ao nome dela (sem diferença de maiúsculas). Nomes com "/" valem por partes (`"gRPC / Protocol Buffers"` liga `gRPC` e `Protocol Buffers`) e nomes traduzidos usam o texto em inglês (`Microsserviços` liga a tag `Microservices`). Sem tag correspondente, a habilidade aparece como texto comum.

### Virar o semestre

O semestre aparece em três textos, nos dois idiomas:

- `data/profile.json` → `intro` e o item de `about.paragraphs` que fala da UTFPR;
- `data/experience.json` → item da UTFPR, em `highlights`.

### Adicionar um contato ou rede social

Em `data/profile.json`, dentro de `"contacts"`, use **Ctrl+Espaço → Novo contato**. Todos os contatos entram no cabeçalho do currículo; com `"featured": true`, o contato também aparece no topo, na seção Contato e no rodapé. O e-mail (`mailto:`) aparece pelo endereço; os demais, pelo nome, abrindo em nova aba.

### Trocar o retrato

O retrato muda com a cor do site: a cor automática mostra a versão âmbar (`portrait.src`), e cada outra cor mostra a sua em `portrait.variants`, sempre igual nos dois temas, no `data/profile.json`; o modo Matrix usa a verde. Uma cor sem variante cai no `portrait.src`. Ao trocar a cor, a foto nova desce como uma cortina; quando a troca vem junto com a do tema (como na entrada e na saída do modo Matrix), ela se espalha com o círculo do tema. Ele aparece recortado em 4:5, com o rosto na parte de cima.

As variantes saem de uma foto só, com fundo verde liso, por `tools/portrait/generate.sh`. Da raiz do site, no Linux ou WSL, com Python 3 e Chrome:

```bash
bash tools/portrait/generate.sh images/retrato.png   # no WSL com o Chrome do Windows: CHROME="/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" bash tools/portrait/generate.sh …
```

O script serve o site localmente, abre `tools/portrait/variants.html` no Chrome headless e grava `images/retrato-<variante>.jpg` (800 px de largura): `green` (a foto como está) e uma por cor, com o matiz do fundo girado para o tom definido em `VARIANTS`. O fundo é reconhecido pela cor (o tom medido no canto superior esquerdo), não por recorte: algo verde na roupa também mudaria de cor. O verde que o fundo deixa nas bordas do cabelo é trocado pela cor nova. A imagem do preview de link (LinkedIn, WhatsApp) é outra: fica nas tags `og:image` e `twitter:image` do `<head>` do `index.html`.

### Fundo, foto e vídeo de lançamento do LinkedIn

As peças do perfil do LinkedIn seguem o visual do site (fundo preto com a grade de pontos, âmbar, Schibsted Grotesk e IBM Plex Mono) e saem das páginas de `tools/linkedin/`:

| Peça | Página | Arquivos gerados |
|---|---|---|
| Fundo do perfil (1584x396), em português e inglês | `banner.html?part=banner&lang=pt` | `banner-pt.png`, `banner-en.png` |
| Foto do perfil (800x800): o retrato âmbar recortado em quadrado | `banner.html?part=photo` | `photo.png` |
| Vídeo de lançamento do portfólio (1080x1080, 17,6 s, sem som), com a lava de pontos ao fundo | `promo.html?lang=pt` | `launch-pt.mp4`, `launch-en.mp4` |

Da raiz do site, no Linux ou WSL, com Python 3, Chrome, Node 22 ou mais novo e, para o vídeo, ffmpeg:

```bash
bash tools/linkedin/generate.sh          # tudo; "banner" gera só o fundo e a foto, "video" só os vídeos
# no WSL com o Chrome do Windows, use também o Node do Windows:
CHROME="/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" NODE="/mnt/c/Program Files/nodejs/node.exe" bash tools/linkedin/generate.sh
```

Os arquivos vão para `~/linkedin` (outra pasta: variável `OUT`). O script serve o site localmente, abre cada página num Chrome headless e `tools/linkedin/capture.mjs` captura a tela pelo protocolo de depuração do Chrome; no vídeo, ele chama o `render(t)` da página quadro a quadro (30 fps, variável `FPS`) e o ffmpeg junta os quadros num MP4 H.264. O Node roda do mesmo lado do Chrome (os dois no Windows ou os dois no Linux), porque fala com a porta de depuração em `127.0.0.1`.

Para ajustar sem gerar, abra as páginas com o servidor local: `banner.html?part=preview` mostra o fundo com a foto redonda por cima, no lugar aproximado em que o LinkedIn a coloca, para conferir que ela não cobre o texto; `promo.html?t=5` mostra o vídeo parado no segundo 5.

- **Fundo:** textos em `TEXT` e brilho da grade em `GLOWS`, no `banner.html`. **Foto:** o recorte em `PHOTO.top` (ou `?part=photo&top=-30px`).
- **Vídeo:** textos e números das cenas em `COPY`, tempo de cada cena em `SCENES` e `DURATION`, ondas entre as cenas em `WAVE` e manchas em `LAVA`, no `promo.html`. A lava usa a mesma lógica do `PATCH` de `js/core/dot-field.js` (sobe e desce, estica e se funde acima de um limiar), mas cada mancha completa um ciclo exato em `DURATION`, para o vídeo repetir sem emenda.
- **Números da cena "A refatoração":** são uma fotografia do lançamento, contados no git entre o último commit antes do anúncio de 19/03/2025 (`db3cffd`, com 3 arquivos de código) e o `8568d11`: 35 arquivos `.js` em `js/`, 165 commits e, pelo `git diff --shortstat`, 204 arquivos alterados e +17.640 linhas. Não se atualizam sozinhos.
- **Cena "Projetos/em ação":** lida do `data/projects.json` a cada geração: o total de projetos, a grade com os pôsteres (`media.poster`) e os títulos dos 6 primeiros com pôster, na ordem do site (`PROJECTS.tiles`), e quantos têm vídeo (`media.video`), descrição detalhada (`details`) e demo (`links.demo`), em `PROJECT_COUNTS`. Adicionar um projeto e gerar de novo atualiza a cena; sem 6 projetos com pôster, a página falha com o motivo.

## Currículo em PDF

O botão **Currículo em PDF**, no topo e no fim da seção "Sobre", baixa o currículo no idioma em que o site está (`cv/pt.pdf` ou `cv/en.pdf`). Ninguém edita o PDF: ele é gerado a cada publicação a partir dos mesmos `data/*.json`, então atualizar o site atualiza o currículo.

O que entra, em uma página A4, uma coluna, texto selecionável (legível por sistemas de triagem/ATS):

| Seção do CV | De onde vem |
|---|---|
| Cabeçalho | `profile.json`: `name`, `headline`, `location`, `contacts` |
| Resumo | `profile.json`: `intro` (o texto do topo do site) |
| Experiência / Empresa Júnior / Formação | `experience.json`, pelo `type` de cada item (datas em `MM/AAAA`) |
| Projetos | os projetos de `projects.json` que têm `"cv"`, na ordem desse número, com tags, links e a frase de `"cvSummary"` |
| Habilidades | todas as categorias de `skills.json`, uma linha cada |

O layout foi calibrado para caber em uma página com 6 projetos; se o conteúdo crescer, o PDF continua certo, só passa para a segunda página.

**Escolher os projetos do currículo:** em `data/projects.json`, `"cv": 1` põe o projeto em primeiro no currículo, `"cv": 2` em segundo, e assim por diante; sem `"cv"`, ele fica só no site. Essa ordem é independente da ordem do site. Cada projeto do currículo ocupa duas linhas: título com tecnologias e links, e a frase de `"cvSummary"` (até ~105 caracteres; sem ela, entra o `"summary"`, que ocupa mais espaço). O validador acusa duas posições `"cv"` iguais.

**Ver localmente:** com o servidor rodando, abra <http://localhost:8000/cv.html> (ou `cv.html?lang=en`). Para gerar um PDF na mão: **Ctrl+P → Salvar como PDF**, com **Cabeçalhos e rodapés** desmarcado.

**Como é gerado:** o job `deploy` roda `scripts/build-cv.sh`, que serve o site localmente, confirma que o `cv.html` renderizou e imprime cada idioma com o Chrome headless do runner do GitHub. Se o currículo não renderizar, a publicação falha e o site anterior continua no ar. A pasta `cv/` não vai para o git (está no `.gitignore`).

## Publicação

Todo push dispara o workflow `.github/workflows/pages.yml`, que também roda sozinho uma vez por dia (06:17 UTC) para atualizar a atividade do GitHub:

1. **validate** — `scripts/validate-content.mjs` confere os JSON contra os schemas e também verifica o que o schema sozinho não pega: id de projeto repetido, posição `"cv"` repetida, nível de habilidade que não existe, ícone que não está em `images/icons.svg`, imagem ou vídeo que não está na pasta e `media` junto com `links.video`.
2. **deploy** — só na `main` e só se a validação passar: busca a atividade do GitHub, gera os PDFs do currículo, versiona as URLs de JS e CSS, roda `scripts/prepare-deploy.mjs` e publica o site no GitHub Pages. Esse script mexe só na cópia publicada do `index.html` e do `cv.html`: antes do `<script type="module">`, põe um `<link rel="modulepreload">` para cada módulo importado (seguindo os `import … from "./…"` estáticos; `import()` dinâmico fica de fora) e embute os JSON de `data/` num `<script type="application/json" id="site-content">`. Assim o navegador baixa todos os módulos em paralelo e o conteúdo já chega com a página, sem esperar o JavaScript para pedir os JSON. No repositório nada muda: sem o conteúdo embutido, `js/core/content.js` busca os arquivos de `data/` como antes.

**Atividade do GitHub:** `scripts/fetch-github-activity.mjs` lê o calendário de contribuições dos últimos 12 meses do dono do repositório pela API GraphQL do GitHub, com o token que o próprio Actions fornece, e grava `data/github-activity.json` (fora do git). O topo da página mostra esse calendário numa placa encaixada na grade do fundo de pontos (cada dia é um quadrado num ponto da grade); sem o arquivo (rodando localmente), o bloco não aparece. Para vê-lo localmente: `GITHUB_TOKEN=<token> node scripts/fetch-github-activity.mjs danisommer` (Node 18+; serve o token do `gh auth token`). Se a API falhar, o deploy falha e o site anterior continua no ar. O GitHub desliga o agendamento diário depois de 60 dias sem atividade no repositório; um push ou **Actions → Validate and deploy → Enable workflow** religa.

Se a validação falhar, o site no ar continua na versão anterior e o erro aparece na aba **Actions** do repositório, apontando arquivo e campo.

Para validar antes de fazer push (opcional, Node 18+):

```bash
npm install --no-save --no-package-lock ajv@8
node scripts/validate-content.mjs
```

> Pré-requisito (uma vez só): em **Settings → Pages → Build and deployment → Source**, selecione **GitHub Actions**. Com a opção antiga ("Deploy from a branch"), o GitHub também publica a branch direto, sem os PDFs do currículo, e as duas publicações concorrem.

## Formulário de contato

O formulário da seção Contato não envia e-mail pelo navegador: ele manda os campos para um Cloudflare Worker (pasta `worker/`), que guarda a chave do [Resend](https://resend.com) em segredo e envia a mensagem para o e-mail de `CONTACT_TO`. O "Responder" do e-mail já vai para quem escreveu.

O Worker só aceita envios vindos de `ALLOWED_ORIGIN` (o endereço do site), confere os campos e descarta quem preenche o campo escondido `_gotcha`, que só robôs enxergam. Se o Resend recusar, o site mostra a mensagem de erro de `data/ui.json`; nada some sem aviso.

O push não publica o Worker. O deploy é manual, de dentro de `worker/`, com Node 22 ou mais novo (exigência do Wrangler):

```bash
npx wrangler login                        # uma vez só
npx wrangler secret put RESEND_API_KEY    # uma vez, e de novo ao trocar a chave
npx wrangler deploy                       # a cada mudança em worker/
```

O endereço que o `deploy` imprime (`https://portfolio-contact.<sua-conta>.workers.dev`) é o `action` do `<form id="contact-form">` no `index.html`.

Sem domínio próprio verificado no Resend, o remetente é `onboarding@resend.dev` e o destino só pode ser o e-mail da conta do Resend. Para saber o que aconteceu com um envio: logs do Worker no painel da Cloudflare (**Workers & Pages → portfolio-contact → Logs**) e a lista de e-mails no painel do Resend.

## Estrutura do código

```
index.html            esqueleto da página; aplica o tema e a cor salvos (ou os padrões) antes da primeira pintura
cv.html               página do currículo (vira o PDF); css/cv.css e js/cv.js
data/                 conteúdo (JSON) + schemas de validação
css/tokens.css        cores, fontes e medidas (tema escuro padrão, tema claro e as cores do site)
css/fonts.css         @font-face das fontes locais de fonts/ (woff2 por faixa de caracteres)
css/base.css          reset, grid de 12 colunas, tipografia, links, botão, cabeçalho de seção
css/layout.css        header, menu mobile, rodapé
css/sections/         um arquivo por seção
css/terminal.css      camada "terminal": comandos, animações de entrada, métricas, registro, linha de comando
css/decode.css        efeito de decodificar o texto (troca de idioma), usado pelo site e pelo currículo
css/appearance.css    painel de preferências, listas de escolha (dropdown.js) e avisos (notice.js)
css/player.css        player dos vídeos de demo (barra própria no lugar dos controles nativos)
js/main.js            carrega data/*.json e monta cada seção
js/core/              idioma (i18n.js), tema, carga do conteúdo, criação de elementos (dom.js),
                      links compartilhados: currículo e contatos (links.js), fundo de pontos (dot-field.js),
                      cenas do fundo (dot-scenes.js: galton-board.js e sorting-algorithms.js),
                      player de vídeo (video-player.js), lista de escolha (dropdown.js), avisos (notice.js), atividade do GitHub (github-activity.js),
                      limite do layout mobile usado pelo JS (layout.js, o mesmo 992px dos @media do CSS),
                      eventos desta visita (visit.js) e aparência (appearance.js: tema, cor do site, efeito
                      e parâmetros do fundo, as regras de cada troca e o que fica salvo; terminal, menu e
                      cabeçalho só pedem mudanças a ele)
js/sections/          um módulo por seção: setup() liga os eventos uma vez; render() monta o HTML
                      e roda de novo quando o idioma muda; reveal.js (animações de entrada), visit-log.js
                      (registro da visita), palette.js (linha de comando) e activity.js (matriz de atividade
                      do GitHub no topo, encaixada na grade do fundo) seguem o mesmo formato
scripts/              validação do conteúdo, geração dos PDFs e preparo do HTML publicado, usados pelo workflow
tests/                testes de navegador (Playwright) do comportamento do site; rodam à parte, fora do workflow
tools/demo/           kit que grava os vídeos de demo dos projetos (fora do site e do workflow)
tools/linkedin/       fundo, foto e vídeo de lançamento do LinkedIn, no visual do site (fora do site e do workflow)
tools/portrait/       gerador das variantes do retrato por cor do site (fora do site e do workflow)
worker/               Cloudflare Worker do formulário de contato (envia pelo Resend); deploy à parte
```

Textos fixos do HTML usam `data-i18n="chave.do.ui"` (conteúdo) ou `data-i18n-aria-label="…"` (rótulo para leitores de tela), com as chaves de `data/ui.json`. Uma chave inexistente aparece na página como o próprio nome da chave e gera um aviso no console.
