// Cena do Início (D80, D84): a federação em três andares, desenhada em perspectiva num <canvas>, sem
// biblioteca. Embaixo, o mapa dos municípios, com as divisas entre eles e um ponto em cada capital;
// no meio, cada estado é um bloco tão alto quanto o número de municípios que tem; em cima, a União,
// o país numa peça só. A cena gira sem parar; o leitor a segura e gira arrastando ou com as setas.
// Apontar para um estado, uma capital ou a União diz o nome, e o clique abre a página.
// As contas são poucas: girar o mapa em torno do eixo vertical, achatar o chão e subir cada andar.
// Cada desenho é montado uma vez, no plano do mapa, e levado à tela por uma matriz a cada quadro.
// O desenho vem de geo/brasil.json (scripts/importar/ibge-malhas.ts, malha do IBGE).

export interface UF { uf: string; id: string; n: number; capital: { id: string; x: number; y: number }; aneis: number[][] }
export interface Geo { ufs: UF[]; pais: number[][]; limites: number[][]; sem_malha: { nome: string; uf: string }[] }

interface Textos {
  /** "Minas Gerais: 853 municípios". */
  estado: (id: string, n: number) => string;
  /** "Capital: Belo Horizonte". */
  capital: (id: string) => string;
  uniao: string;
}
interface Eventos {
  abrir: (id: string) => void;
}

// O mapa, de centésimos de grau para a unidade da cena (o Brasil cabe em mais ou menos −1…1).
const CX = 2090;
const CY = 2050;
const ESCALA = 1950;
/** Na latitude média do país, um grau de longitude mede um pouco menos que um de latitude. */
const KX = 0.97;
/** O chão aparece achatado (visto de cima e de frente) e a altura quase inteira. */
const CHAO = 0.42;
const ALTO = 0.9;
/** Altura de cada andar, o quanto os blocos mais altos sobem e a espessura da chapa da União. */
const Z_ESTADOS = 0.8;
const Z_UNIAO = 1.62;
const BLOCO_MAX = 0.4;
const CHAPA = 0.035;
/** Uma volta a cada 50 segundos. */
const VOLTA = (2 * Math.PI) / 50000;
const UNIAO = "ente:uniao";

const X = (v: number) => ((v - CX) / ESCALA) * KX;
const Y = (v: number) => (v - CY) / ESCALA;

interface Estado {
  uf: UF;
  /** Anéis em unidades da cena: x0, y0, x1, y1… */
  aneis: Float32Array[];
  /** +1 ou −1: para que lado fica o lado de fora de cada anel. */
  fora: number[];
  plano: Path2D;
  centro: [number, number];
  capital: [number, number];
  topo?: Path2D;
  chao?: Path2D;
  fundo: number;
}

type Alvo = { tipo: "estado"; estado: Estado } | { tipo: "capital"; estado: Estado } | { tipo: "uniao" } | null;
type Cor = [number, number, number];

const misturar = (cor: Cor, com: Cor, quanto: number) => `rgb(${cor.map((c, i) => Math.round(c + (com[i] - c) * quanto)).join(",")})`;
const transparente = (cor: Cor, alfa: number) => `rgba(${cor.join(",")},${alfa})`;

function rgb(texto: string): Cor {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(texto.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [128, 128, 128];
}

/** Anéis fechados (x0, y0, x1, y1…) num caminho, no plano do mapa. */
function caminhoDeAneis(aneis: ArrayLike<number>[]): Path2D {
  const c = new Path2D();
  for (const a of aneis) {
    for (let i = 0; i < a.length; i += 2) {
      if (i) c.lineTo(a[i], a[i + 1]);
      else c.moveTo(a[i], a[i + 1]);
    }
    c.closePath();
  }
  return c;
}

/** Linhas abertas, guardadas como o primeiro ponto e as diferenças para o anterior (em centésimos de grau). */
function caminhoDeLinhas(linhas: number[][]): Path2D {
  const c = new Path2D();
  for (const l of linhas) {
    let [x, y] = [0, 0];
    for (let i = 0; i < l.length; i += 2) {
      x += l[i];
      y += l[i + 1];
      if (i) c.lineTo(X(x), Y(y));
      else c.moveTo(X(x), Y(y));
    }
  }
  return c;
}

const idDe = (alvo: Alvo) => (!alvo ? "" : alvo.tipo === "uniao" ? UNIAO : alvo.tipo === "capital" ? `c:${alvo.estado.uf.id}` : alvo.estado.uf.id);

export class Cena {
  private tela: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private andares: HTMLElement[];
  private dica: HTMLElement;
  private estados: Estado[];
  private pais: { aneis: Float32Array[]; fora: number[]; plano: Path2D };
  /** As divisas municipais chegam depois da cena, em lotes; cada lote vira um caminho quando é pintado. */
  private divisas: { linhas: number[][]; caminho?: Path2D }[] = [];
  /** Quantos lotes de divisas já estão na imagem do chão. */
  private pintadas = 0;
  private limites: Path2D;
  private brasilia: [number, number];
  private maxMunicipios: number;
  /** A maior distância de um ponto do país ao eixo: o espaço de que a cena precisa para dar a volta. */
  private raio: number;
  private larg = 0;
  private alt = 0;
  private dpr = 1;
  /** Ângulo em torno do eixo vertical. */
  private giro = -0.2;
  /** Quanto da velocidade de giro está valendo (0 parado, 1 inteira): muda aos poucos. */
  private embalo = 1;
  /** 0 = os andares juntos no chão; 1 = separados. */
  private abertura = 0;
  private inicio = 0;
  private antes = 0;
  private quadro = 0;
  /** Alguém pediu um quadro (não foi só o giro): desenha no próximo, sem esperar. */
  private pedido = false;
  private visivel = false;
  private calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private alvo: Alvo = null;
  private chapa?: Path2D;
  /** O andar dos municípios visto de cima, já pintado: a cada quadro ele só é girado e deitado. */
  private chao?: { imagem: HTMLCanvasElement; chave: string; lado: number };
  /** Escala, origem e giro do último quadro desenhado. */
  private vista = { S: 0, ox: 0, oy: 0, cos: 1, sen: 0 };
  private ponteiro: { x: number; y: number } | null = null;
  private arrasto: { x: number; giro: number; andou: boolean } | null = null;
  private cores = { fundo: [21, 20, 15] as Cor, tinta: [255, 255, 255] as Cor, uniao: [76, 195, 240] as Cor, estados: [255, 214, 10] as Cor, municipios: [255, 138, 115] as Cor };

  constructor(
    private el: HTMLElement,
    geo: Geo,
    private textos: Textos,
    private eventos: Eventos,
  ) {
    this.tela = el.querySelector("canvas")!;
    this.ctx = this.tela.getContext("2d")!;
    this.andares = [...el.querySelectorAll<HTMLElement>(".cena-andares > li")];
    this.dica = el.querySelector<HTMLElement>(".cena-dica")!;
    const emCena = (a: number[]) => Float32Array.from(a, (v, i) => (i % 2 ? Y(v) : X(v)));
    const ladoDeFora = (a: Float32Array) => {
      let area = 0;
      for (let i = 0; i < a.length; i += 2) {
        const j = (i + 2) % a.length;
        area += a[i] * a[j + 1] - a[j] * a[i + 1];
      }
      return area > 0 ? 1 : -1;
    };
    this.estados = geo.ufs.map((uf) => {
      const aneis = uf.aneis.map(emCena);
      const maior = aneis[0];
      let [sx, sy] = [0, 0];
      for (let i = 0; i < maior.length; i += 2) {
        sx += maior[i];
        sy += maior[i + 1];
      }
      return { uf, aneis, fora: aneis.map(ladoDeFora), plano: caminhoDeAneis(aneis), centro: [sx / (maior.length / 2), sy / (maior.length / 2)] as [number, number], capital: [X(uf.capital.x), Y(uf.capital.y)] as [number, number], fundo: 0 };
    });
    const aneisDoPais = geo.pais.map(emCena);
    this.pais = { aneis: aneisDoPais, fora: aneisDoPais.map(ladoDeFora), plano: caminhoDeAneis(aneisDoPais) };
    this.limites = caminhoDeLinhas(geo.limites);
    this.brasilia = this.estados.find((e) => e.uf.uf === "DF")?.capital ?? [0, 0];
    this.maxMunicipios = Math.max(1, ...geo.ufs.map((u) => u.n));
    this.raio = 0;
    for (const a of aneisDoPais) for (let i = 0; i < a.length; i += 2) this.raio = Math.max(this.raio, Math.hypot(a[i], a[i + 1]));

    this.lerCores();
    // O tema troca as cores: a cena lê de novo as variáveis do CSS.
    new MutationObserver(() => this.lerCores()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.lerCores());
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (ev) => {
      this.calmo = ev.matches;
      this.pedir();
    });
    new ResizeObserver(() => this.medir()).observe(this.tela);
    // Só anima enquanto está na tela.
    new IntersectionObserver((entradas) => {
      this.visivel = entradas.some((e) => e.isIntersecting);
      if (this.visivel) this.pedir();
    }).observe(this.tela);

    const t = this.tela;
    t.addEventListener("pointerdown", (ev) => {
      this.arrasto = { x: ev.clientX, giro: this.giro, andou: false };
      t.setPointerCapture(ev.pointerId);
    });
    t.addEventListener("pointermove", (ev) => {
      const r = t.getBoundingClientRect();
      this.ponteiro = { x: ev.clientX - r.left, y: ev.clientY - r.top };
      if (this.arrasto) {
        const dx = ev.clientX - this.arrasto.x;
        if (Math.abs(dx) > 4) this.arrasto.andou = true;
        if (this.arrasto.andou) this.giro = this.arrasto.giro + dx * 0.008;
      }
      this.pedir();
    });
    t.addEventListener("pointerup", (ev) => {
      const arrasto = this.arrasto;
      this.arrasto = null;
      if (arrasto?.andou) return;
      // Um toque sem arrasto: abre o que estiver sob o dedo.
      const r = t.getBoundingClientRect();
      this.ponteiro = { x: ev.clientX - r.left, y: ev.clientY - r.top };
      this.desenhar(performance.now());
      const alvo = this.alvo;
      if (ev.pointerType !== "mouse") this.ponteiro = null;
      if (alvo?.tipo === "uniao") this.eventos.abrir(UNIAO);
      else if (alvo?.tipo === "capital") this.eventos.abrir(alvo.estado.uf.capital.id);
      else if (alvo) this.eventos.abrir(alvo.estado.uf.id);
    });
    t.addEventListener("pointercancel", () => {
      this.arrasto = null;
    });
    t.addEventListener("pointerleave", () => {
      if (this.arrasto) return;
      this.ponteiro = null;
      this.pedir();
    });
    t.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      ev.preventDefault();
      this.giro += ev.key === "ArrowLeft" ? -0.12 : 0.12;
      this.pedir();
    });
    this.medir();
  }

  private lerCores() {
    const estilo = getComputedStyle(this.el);
    const v = (nome: string) => rgb(estilo.getPropertyValue(nome));
    this.cores = { fundo: v("--capa"), tinta: v("--capa-tinta"), uniao: v("--uniao"), estados: v("--estados"), municipios: v("--municipios") };
    this.pedir();
  }

  private medir() {
    const r = this.tela.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.dpr = Math.min(2, devicePixelRatio || 1);
    [this.larg, this.alt] = [r.width, r.height];
    this.tela.width = Math.round(r.width * this.dpr);
    this.tela.height = Math.round(r.height * this.dpr);
    this.pedir();
  }

  /** Pede um quadro; a animação segue sozinha enquanto a cena está na tela. */
  private pedir(doGiro = false) {
    if (!doGiro) this.pedido = true;
    if (this.quadro) return;
    this.quadro = requestAnimationFrame((agora) => {
      this.quadro = 0;
      // Girando sozinha, a cena anda devagar: 30 quadros por segundo bastam e poupam a bateria.
      // Quando alguém pede o quadro (ponteiro, tamanho, tema) ou no arrasto, ela desenha na hora.
      const sozinha = !this.pedido && !this.arrasto && this.abertura === 1;
      if (!sozinha || agora - this.antes > 30) {
        this.pedido = false;
        this.desenhar(agora);
      }
      const faltaPintar = this.pintadas < this.divisas.length;
      if (this.visivel && this.larg && (!this.calmo || faltaPintar)) this.pedir(true);
    });
  }

  private desenhar(agora: number) {
    const { ctx, larg, alt, dpr } = this;
    if (!larg || !alt) return;
    if (!this.inicio) this.inicio = this.antes = agora;
    // Os andares sobem nos primeiros instantes. A cena gira sem parar; quando o leitor aponta para
    // alguma coisa ou a segura, o giro perde o embalo e para, e retoma quando ele solta.
    const passou = agora - this.inicio;
    const dt = Math.min(100, agora - this.antes);
    this.antes = agora;
    this.abertura = this.calmo ? 1 : 1 - Math.pow(1 - Math.min(1, passou / 1600), 3);
    const livre = !this.calmo && !this.arrasto && !this.alvo;
    this.embalo += ((livre ? 1 : 0) - this.embalo) * Math.min(1, dt / 350);
    if (!this.arrasto && !this.calmo) this.giro += VOLTA * dt * this.embalo;
    const [cos, sen] = [Math.cos(this.giro), Math.sin(this.giro)];
    const e = this.abertura;

    // Escala e origem: a cena cabe dando a volta inteira. Em tela larga o mapa fica um pouco à direita
    // (os nomes dos andares vão à esquerda, por cima do desenho); em tela estreita (celular), no meio.
    // Os andares se afastam para ocupar a altura que houver, até um limite.
    const estreita = larg < 560;
    const R = this.raio;
    const base = (Z_UNIAO + CHAPA) * ALTO + 2 * R * CHAO;
    const S = Math.min((larg * (estreita ? 0.47 : 0.43)) / R, (alt - 16) / base);
    const folga = Math.max(1, Math.min(1.45, ((alt - 16) / S - 2 * R * CHAO - CHAPA * ALTO) / (Z_UNIAO * ALTO)));
    const ox = larg * (estreita ? 0.5 : 0.56);
    const oy = alt - 8 - S * R * CHAO;
    this.vista = { S, ox, oy, cos, sen };
    const px = (x: number, y: number) => ox + S * (x * cos - y * sen);
    const py = (x: number, y: number, z: number) => oy + S * ((x * sen + y * cos) * CHAO - z * ALTO);
    /** A matriz que leva o plano do mapa, na altura z, à tela (em pixels do canvas). */
    const matriz = (z: number) => new DOMMatrix([S * cos * dpr, S * sen * CHAO * dpr, -S * sen * dpr, S * cos * CHAO * dpr, ox * dpr, (oy - S * z * ALTO) * dpr]);
    const naTela = (plano: Path2D, z: number) => {
      const c = new Path2D();
      c.addPath(plano, matriz(z));
      return c;
    };

    // Os caminhos já saem em pixels do canvas; o resto (traços soltos, pontos) usa a escala do aparelho.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.tela.width, this.tela.height);
    const { fundo, tinta, uniao, estados, municipios } = this.cores;
    const z1 = Z_ESTADOS * folga * e;
    const z2 = Z_UNIAO * folga * e;

    // Onde cada andar fica na tela: os nomes ao lado (HTML) acompanham.
    [z2, z1, 0].forEach((z, i) => {
      if (this.andares[i]) this.andares[i].style.top = `${oy - S * z * ALTO}px`;
    });

    /**
     * As paredes de um bloco que olham para o leitor: [as viradas para a esquerda, as viradas para a direita].
     * Os segmentos seguidos do mesmo lado viram uma faixa só (vai por baixo, volta por cima): um polígono
     * por segmento custava milhares de caminhos fechados a cada quadro.
     */
    const paredes = (aneis: Float32Array[], fora: number[], base: number, altura: number) => {
      const lados = [new Path2D(), new Path2D()];
      const sobe = S * altura * ALTO * dpr;
      aneis.forEach((a, k) => {
        const n = a.length / 2;
        const xs = new Float32Array(n);
        const ys = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          xs[i] = px(a[2 * i], a[2 * i + 1]) * dpr;
          ys[i] = py(a[2 * i], a[2 * i + 1], base) * dpr;
        }
        /** O lado do segmento que sai do ponto i: 0 esquerda, 1 direita, -1 de costas. */
        const lado = (i: number) => {
          const j = (i + 1) % n;
          const [dx, dy] = [a[2 * j] - a[2 * i], a[2 * j + 1] - a[2 * i + 1]];
          const [nx, ny] = [dy * fora[k], -dx * fora[k]];
          if (nx * sen + ny * cos <= 0) return -1;
          return nx * cos - ny * sen < 0 ? 0 : 1;
        };
        let i = 0;
        while (i < n) {
          const qual = lado(i);
          let fim = i + 1;
          while (fim < n && lado(fim) === qual) fim++;
          if (qual >= 0) {
            const c = lados[qual];
            c.moveTo(xs[i], ys[i]);
            for (let v = i + 1; v <= fim; v++) c.lineTo(xs[v % n], ys[v % n]);
            for (let v = fim; v >= i; v--) c.lineTo(xs[v % n], ys[v % n] - sobe);
            c.closePath();
          }
          i = fim;
        }
      });
      return lados;
    };

    // ---- Andar de baixo: os municípios, com as divisas, e as capitais ----
    // São 40 mil pontos de divisa: riscá-los a cada quadro custava caro. O andar é pintado uma vez,
    // de cima, numa imagem; o quadro só a gira e deita (a mesma conta da matriz, feita pelo canvas).
    const alvoEstado = this.alvo && this.alvo.tipo !== "uniao" ? this.alvo.estado : null;
    const chao = this.pintarChao(S);
    this.pintarDivisas(S);
    ctx.setTransform(cos, sen * CHAO, -sen, cos * CHAO, ox * dpr, oy * dpr);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(chao.imagem, -chao.lado / 2, -chao.lado / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // O contorno de cada estado no chão só serve para saber onde o ponteiro está.
    if (this.ponteiro) for (const estado of this.estados) estado.chao = naTela(estado.plano, 0);
    if (alvoEstado?.chao) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = misturar(municipios, fundo, 0);
      ctx.fill(alvoEstado.chao);
      ctx.globalAlpha = 1;
    }
    // As capitais: um quadrado claro em cada uma; o da que está sob o ponteiro cresce.
    const alvoCapital = this.alvo?.tipo === "capital" ? this.alvo.estado : null;
    for (const estado of this.estados) {
      const lado = (estado === alvoCapital ? 9 : S > 260 ? 5 : 4) * dpr;
      const [x, y] = [px(...estado.capital) * dpr, py(...estado.capital, 0) * dpr];
      ctx.fillStyle = misturar(fundo, fundo, 0);
      ctx.fillRect(x - lado / 2 - dpr, y - lado / 2 - dpr, lado + 2 * dpr, lado + 2 * dpr);
      ctx.fillStyle = misturar(tinta, tinta, 0);
      ctx.fillRect(x - lado / 2, y - lado / 2, lado, lado);
    }

    // ---- Andar do meio: os estados, do mais distante ao mais próximo ----
    ctx.lineWidth = dpr;
    for (const estado of this.estados) estado.fundo = estado.centro[0] * sen + estado.centro[1] * cos;
    const ordem = [...this.estados].sort((a, b) => a.fundo - b.fundo);
    for (const estado of ordem) {
      const altura = (0.012 + BLOCO_MAX * (estado.uf.n / this.maxMunicipios)) * e;
      const vivo = this.alvo?.tipo === "estado" && this.alvo.estado === estado;
      const base = vivo ? tinta : estados;
      const [esquerda, direita] = paredes(estado.aneis, estado.fora, z1, altura);
      ctx.fillStyle = misturar(base, fundo, 0.6);
      ctx.fill(esquerda);
      ctx.fillStyle = misturar(base, fundo, 0.38);
      ctx.fill(direita);
      estado.topo = naTela(estado.plano, z1 + altura);
      ctx.fillStyle = misturar(base, fundo, 0);
      ctx.fill(estado.topo);
      ctx.strokeStyle = misturar(base, fundo, 0.45);
      ctx.stroke(estado.topo);
    }

    // ---- O eixo de Brasília, do chão à União ----
    const [bx, by] = this.brasilia;
    ctx.strokeStyle = misturar(tinta, fundo, 0.4);
    ctx.lineWidth = dpr;
    ctx.setLineDash([3 * dpr, 5 * dpr]);
    ctx.beginPath();
    ctx.moveTo(px(bx, by) * dpr, py(bx, by, 0) * dpr);
    ctx.lineTo(px(bx, by) * dpr, py(bx, by, z2) * dpr);
    ctx.stroke();
    ctx.setLineDash([]);

    // ---- Andar de cima: a União, o país inteiro numa chapa só ----
    const espessura = CHAPA * e;
    const corUniao = this.alvo?.tipo === "uniao" ? tinta : uniao;
    const [esquerda, direita] = paredes(this.pais.aneis, this.pais.fora, z2, espessura);
    ctx.fillStyle = misturar(corUniao, fundo, 0.6);
    ctx.fill(esquerda);
    ctx.fillStyle = misturar(corUniao, fundo, 0.38);
    ctx.fill(direita);
    this.chapa = naTela(this.pais.plano, z2 + espessura);
    ctx.fillStyle = misturar(corUniao, fundo, 0);
    ctx.fill(this.chapa);

    this.apontar();
  }

  /** A imagem do andar dos municípios na escala S; refeita só quando a escala ou as cores mudam. */
  private pintarChao(S: number) {
    const { dpr } = this;
    const { fundo, tinta, municipios } = this.cores;
    const escala = S * dpr;
    const chave = [escala.toFixed(2), fundo, tinta, municipios].join("|");
    if (this.chao?.chave === chave) return this.chao;
    const lado = Math.ceil(2 * this.raio * escala) + 4;
    const imagem = this.chao?.imagem ?? document.createElement("canvas");
    imagem.width = imagem.height = lado;
    const c = imagem.getContext("2d")!;
    const m = new DOMMatrix([escala, 0, 0, escala, lado / 2, lado / 2]);
    const posto = (plano: Path2D) => {
      const caminho = new Path2D();
      caminho.addPath(plano, m);
      return caminho;
    };
    c.fillStyle = misturar(municipios, fundo, 0.86);
    c.fill(posto(this.pais.plano));
    c.lineJoin = "round";
    c.lineWidth = 1.8 * dpr;
    c.strokeStyle = misturar(municipios, tinta, 0.25);
    c.stroke(posto(this.limites));
    // As divisas entram depois, aos poucos (pintarDivisas).
    this.pintadas = 0;
    return (this.chao = { imagem, chave, lado });
  }

  /** Recebe as divisas municipais (cada linha em passos, como no arquivo) e as reparte em lotes. */
  porDivisas(linhas: number[][]) {
    const LOTE = 700;
    this.divisas = [];
    for (let i = 0; i < linhas.length; i += LOTE) this.divisas.push({ linhas: linhas.slice(i, i + LOTE) });
    this.pintadas = 0;
    this.pedir();
  }

  /**
   * Risca mais um pouco das divisas na imagem do chão: dois lotes por quadro, para o quadro não pesar
   * (são 40 mil pontos; de uma vez, travavam a abertura no celular). Os limites dos estados são riscados
   * de novo por cima, para continuarem na frente.
   */
  private pintarDivisas(S: number) {
    const chao = this.chao;
    if (!chao || this.pintadas >= this.divisas.length) return;
    const { dpr } = this;
    const { fundo, tinta, municipios } = this.cores;
    const c = chao.imagem.getContext("2d")!;
    const m = new DOMMatrix([S * dpr, 0, 0, S * dpr, chao.lado / 2, chao.lado / 2]);
    const posto = (plano: Path2D) => {
      const caminho = new Path2D();
      caminho.addPath(plano, m);
      return caminho;
    };
    c.lineJoin = "round";
    // A imagem é deitada depois (a altura cai a menos da metade): o traço sai um pouco mais grosso aqui.
    c.lineWidth = (S > 260 ? 1 : 0.8) * dpr;
    c.strokeStyle = misturar(municipios, fundo, 0.3);
    for (let n = 0; n < 2 && this.pintadas < this.divisas.length; n++) {
      const lote = this.divisas[this.pintadas++];
      c.stroke(posto((lote.caminho ??= caminhoDeLinhas(lote.linhas))));
    }
    c.lineWidth = 1.8 * dpr;
    c.strokeStyle = misturar(municipios, tinta, 0.25);
    c.stroke(posto(this.limites));
  }

  /** O que está sob o ponteiro: a União, um estado (no andar do meio), uma capital, um estado no chão ou nada. */
  private apontar() {
    const p = this.ponteiro;
    let alvo: Alvo = null;
    if (p && !this.arrasto?.andou) {
      const [x, y] = [p.x * this.dpr, p.y * this.dpr];
      if (this.chapa && this.ctx.isPointInPath(this.chapa, x, y)) alvo = { tipo: "uniao" };
      else {
        const perto = [...this.estados].sort((a, b) => b.fundo - a.fundo);
        const noBloco = perto.find((s) => s.topo && this.ctx.isPointInPath(s.topo, x, y));
        if (noBloco) alvo = { tipo: "estado", estado: noBloco };
        else {
          const capital = this.capitalPerto(p.x, p.y);
          const noChao = capital ? null : perto.find((s) => s.chao && this.ctx.isPointInPath(s.chao, x, y));
          if (capital) alvo = { tipo: "capital", estado: capital };
          else if (noChao) alvo = { tipo: "estado", estado: noChao };
        }
      }
    }
    const mudou = idDe(alvo) !== idDe(this.alvo);
    this.alvo = alvo;
    this.tela.style.cursor = alvo ? "pointer" : "grab";
    if (alvo && p) {
      this.dica.textContent = alvo.tipo === "uniao" ? this.textos.uniao : alvo.tipo === "capital" ? this.textos.capital(alvo.estado.uf.capital.id) : this.textos.estado(alvo.estado.uf.id, alvo.estado.uf.n);
      this.dica.hidden = false;
      this.dica.style.left = `${Math.min(this.larg - 8, Math.max(8, p.x))}px`;
      this.dica.style.top = `${p.y}px`;
    } else this.dica.hidden = true;
    // O destaque aparece no quadro seguinte.
    if (mudou) this.pedir();
  }

  /** A capital a até 10 px do ponteiro, no andar de baixo, com a escala e o giro do último quadro. */
  private capitalPerto(x: number, y: number): Estado | null {
    const { S, ox, oy, cos, sen } = this.vista;
    let [melhor, distancia] = [null as Estado | null, 10];
    for (const estado of this.estados) {
      const [cx, cy] = estado.capital;
      const d = Math.hypot(ox + S * (cx * cos - cy * sen) - x, oy + S * (cx * sen + cy * cos) * CHAO - y);
      if (d < distancia) [melhor, distancia] = [estado, d];
    }
    return melhor;
  }
}
