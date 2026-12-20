// Cena do Início (D80): a federação em três andares, desenhada em perspectiva num <canvas>, sem
// biblioteca. Embaixo, um ponto por município; no meio, cada estado é um bloco tão alto quanto o
// número de municípios que tem; em cima, a União, com uma coluna para cada Poder federal (a altura
// é o número de órgãos e cargos que o retrato registra). O leitor gira a cena arrastando ou com as
// setas; apontar para um estado diz o nome e o número, e o clique abre a página dele.
// As contas são poucas: girar o mapa em torno do eixo vertical, achatar o chão e subir cada andar.
// O contorno e os pontos vêm de geo/brasil.json (scripts/importar/ibge-malhas.ts, malha do IBGE).

export interface UF { uf: string; id: string; n: number; aneis: number[][]; pontos: number[] }
export interface Geo { ufs: UF[]; sem_ponto: { nome: string; uf: string }[] }
/** Uma coluna da União: a classe de cor da parte, o nome, o número e para onde o clique leva. */
export interface Torre { parte: string; nome: string; n: number; href: string }

interface Textos {
  /** "Minas Gerais: 853 municípios". */
  estado: (nome: string, n: number) => string;
  /** "Poder Executivo: 242 órgãos e cargos". */
  torre: (nome: string, n: number) => string;
}
interface Eventos {
  abrirEstado: (id: string) => void;
  abrirTorre: (href: string) => void;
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
/** Altura de cada andar e o quanto os blocos e as colunas mais altos sobem. */
const Z_ESTADOS = 0.92;
const Z_UNIAO = 1.78;
const BLOCO_MAX = 0.4;
const COLUNA_MAX = 0.5;

interface Estado {
  uf: UF;
  /** Anéis em unidades da cena: x0, y0, x1, y1… */
  aneis: Float32Array[];
  /** +1 ou −1: para que lado fica o lado de fora de cada anel. */
  fora: number[];
  pontos: Float32Array;
  centro: [number, number];
  topo?: Path2D;
  chao?: Path2D;
  fundo: number;
}

type Alvo = { tipo: "estado"; estado: Estado } | { tipo: "torre"; torre: Torre } | null;

const misturar = (cor: [number, number, number], com: [number, number, number], quanto: number) =>
  `rgb(${cor.map((c, i) => Math.round(c + (com[i] - c) * quanto)).join(",")})`;

function rgb(texto: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(texto.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [128, 128, 128];
}

export class Cena {
  private tela: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private andares: HTMLElement[];
  private dica: HTMLElement;
  private estados: Estado[];
  private brasilia: [number, number];
  private maxMunicipios: number;
  private maxTorre: number;
  private larg = 0;
  private alt = 0;
  private dpr = 1;
  /** Ângulo em torno do eixo vertical: o do leitor mais um vaivém lento. */
  private giro = -0.2;
  /** 0 = os andares juntos no chão; 1 = separados. */
  private abertura = 0;
  private inicio = 0;
  private quadro = 0;
  private visivel = false;
  private calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private alvo: Alvo = null;
  private ponteiro: { x: number; y: number } | null = null;
  private arrasto: { x: number; giro: number; andou: boolean } | null = null;
  private caixasTorres: { torre: Torre; x: number; y: number; l: number; a: number }[] = [];
  private cores = { fundo: [21, 20, 15] as [number, number, number], tinta: [255, 255, 255] as [number, number, number], entes: [238, 127, 172] as [number, number, number], partes: new Map<string, [number, number, number]>() };

  constructor(
    private el: HTMLElement,
    geo: Geo,
    private torres: Torre[],
    private nomeDe: (id: string) => string,
    private textos: Textos,
    private eventos: Eventos,
  ) {
    this.tela = el.querySelector("canvas")!;
    this.ctx = this.tela.getContext("2d")!;
    this.andares = [...el.querySelectorAll<HTMLElement>(".cena-andares > li")];
    this.dica = el.querySelector<HTMLElement>(".cena-dica")!;
    this.estados = geo.ufs.map((uf) => {
      const aneis = uf.aneis.map((a) => Float32Array.from(a, (v, i) => (i % 2 ? (v - CY) / ESCALA : ((v - CX) / ESCALA) * KX)));
      const fora = aneis.map((a) => {
        let area = 0;
        for (let i = 0; i < a.length; i += 2) {
          const j = (i + 2) % a.length;
          area += a[i] * a[j + 1] - a[j] * a[i + 1];
        }
        return area > 0 ? 1 : -1;
      });
      const maior = aneis[0];
      let [sx, sy] = [0, 0];
      for (let i = 0; i < maior.length; i += 2) {
        sx += maior[i];
        sy += maior[i + 1];
      }
      return { uf, aneis, fora, pontos: Float32Array.from(uf.pontos, (v, i) => (i % 2 ? (v - CY) / ESCALA : ((v - CX) / ESCALA) * KX)), centro: [sx / (maior.length / 2), sy / (maior.length / 2)] as [number, number], fundo: 0 };
    });
    this.brasilia = this.estados.find((e) => e.uf.uf === "DF")?.centro ?? [0, 0];
    this.maxMunicipios = Math.max(1, ...geo.ufs.map((u) => u.n));
    this.maxTorre = Math.max(1, ...torres.map((x) => x.n));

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
    void document.fonts?.ready.then(() => this.pedir());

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
      if (this.alvo?.tipo === "estado") this.eventos.abrirEstado(this.alvo.estado.uf.id);
      else if (this.alvo?.tipo === "torre") this.eventos.abrirTorre(this.alvo.torre.href);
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
    this.cores.fundo = v("--capa");
    this.cores.tinta = v("--capa-tinta");
    this.cores.entes = v("--entes");
    for (const x of this.torres) this.cores.partes.set(x.parte, v(`--${x.parte}`));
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

  /** Pede um quadro; a animação segue sozinha enquanto houver o que mover. */
  private pedir() {
    if (this.quadro) return;
    this.quadro = requestAnimationFrame((agora) => {
      this.quadro = 0;
      this.desenhar(agora);
      if (this.visivel && !this.calmo && this.larg) this.pedir();
    });
  }

  private desenhar(agora: number) {
    const { ctx, larg, alt } = this;
    if (!larg || !alt) return;
    if (!this.inicio) this.inicio = agora;
    // Os andares sobem nos primeiros instantes; depois a cena balança devagar, a menos que o leitor a segure.
    const passou = agora - this.inicio;
    this.abertura = this.calmo ? 1 : 1 - Math.pow(1 - Math.min(1, passou / 1600), 3);
    const vaivem = this.calmo || this.arrasto ? 0 : 0.2 * Math.sin(passou / 4200);
    const angulo = this.giro + vaivem;
    const [cos, sen] = [Math.cos(angulo), Math.sin(angulo)];
    const e = this.abertura;

    // Escala e origem: o mapa fica à direita (os nomes dos andares vão à esquerda) e o andar de baixo,
    // perto da base. Em tela estreita e alta (celular), os andares se afastam mais.
    const folga = alt > larg * 1.1 ? 1.3 : 1;
    const S = Math.min(larg * 0.35, alt / (Z_UNIAO * folga * ALTO + 1.3));
    const ox = larg * 0.62;
    const oy = alt - 8 - S * 0.46;
    const px = (x: number, y: number) => ox + S * (x * cos - y * sen);
    const py = (x: number, y: number, z: number) => oy + S * ((x * sen + y * cos) * CHAO - z * ALTO);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, larg, alt);
    const { fundo, tinta, entes } = this.cores;
    const z1 = Z_ESTADOS * folga * e;
    const z2 = Z_UNIAO * folga * e;

    // Onde cada andar fica na tela: os nomes ao lado (HTML) acompanham.
    [z2, z1, 0].forEach((z, i) => {
      if (this.andares[i]) this.andares[i].style.top = `${oy - S * z * ALTO}px`;
    });

    const caminho = (estado: Estado, z: number) => {
      const c = new Path2D();
      for (const a of estado.aneis) {
        for (let i = 0; i < a.length; i += 2) {
          const [x, y] = [px(a[i], a[i + 1]), py(a[i], a[i + 1], z)];
          if (i) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
        c.closePath();
      }
      return c;
    };

    // ---- Andar de baixo: os municípios ----
    const alvoEstado = this.alvo?.tipo === "estado" ? this.alvo.estado : null;
    ctx.lineWidth = 1;
    ctx.strokeStyle = misturar(entes, fundo, 0.72);
    for (const estado of this.estados) {
      estado.chao = caminho(estado, 0);
      ctx.stroke(estado.chao);
    }
    const lado = S > 200 ? 2 : 1.5;
    for (const estado of this.estados) {
      const vivo = estado === alvoEstado;
      ctx.fillStyle = vivo ? misturar(tinta, tinta, 0) : misturar(entes, fundo, 0.12);
      const p = estado.pontos;
      const t = vivo ? lado + 1 : lado;
      for (let i = 0; i < p.length; i += 2) ctx.fillRect(px(p[i], p[i + 1]) - t / 2, py(p[i], p[i + 1], 0) - t / 2, t, t);
    }

    // ---- Andar do meio: os estados, do mais distante ao mais próximo ----
    for (const estado of this.estados) estado.fundo = estado.centro[0] * sen + estado.centro[1] * cos;
    const ordem = [...this.estados].sort((a, b) => a.fundo - b.fundo);
    for (const estado of ordem) {
      const altura = (0.012 + BLOCO_MAX * (estado.uf.n / this.maxMunicipios)) * e;
      const vivo = estado === alvoEstado;
      const base = vivo ? tinta : entes;
      // Paredes: só as que olham para o leitor; as viradas para a esquerda ficam mais escuras.
      const paredes = [new Path2D(), new Path2D()];
      estado.aneis.forEach((a, k) => {
        for (let i = 0; i < a.length; i += 2) {
          const j = (i + 2) % a.length;
          const [dx, dy] = [a[j] - a[i], a[j + 1] - a[i + 1]];
          const [nx, ny] = [dy * estado.fora[k], -dx * estado.fora[k]];
          if (nx * sen + ny * cos <= 0) continue;
          const c = paredes[nx * cos - ny * sen < 0 ? 0 : 1];
          const [x0, x1] = [px(a[i], a[i + 1]), px(a[j], a[j + 1])];
          c.moveTo(x0, py(a[i], a[i + 1], z1));
          c.lineTo(x1, py(a[j], a[j + 1], z1));
          c.lineTo(x1, py(a[j], a[j + 1], z1 + altura));
          c.lineTo(x0, py(a[i], a[i + 1], z1 + altura));
          c.closePath();
        }
      });
      ctx.fillStyle = misturar(base, fundo, 0.62);
      ctx.fill(paredes[0]);
      ctx.fillStyle = misturar(base, fundo, 0.42);
      ctx.fill(paredes[1]);
      estado.topo = caminho(estado, z1 + altura);
      ctx.fillStyle = misturar(base, fundo, vivo ? 0 : 0.04);
      ctx.fill(estado.topo);
      ctx.strokeStyle = misturar(fundo, base, 0.25);
      ctx.stroke(estado.topo);
    }

    // ---- O eixo de Brasília, do chão à União ----
    const [bx, by] = this.brasilia;
    ctx.strokeStyle = misturar(tinta, fundo, 0.45);
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(px(bx, by), py(bx, by, 0));
    ctx.lineTo(px(bx, by), py(bx, by, z2));
    ctx.stroke();
    ctx.setLineDash([]);

    // ---- Andar de cima: a União, o país inteiro numa chapa ----
    const chapa = new Path2D();
    for (const estado of this.estados) chapa.addPath(caminho(estado, z2));
    ctx.fillStyle = `rgba(${tinta.join(",")},0.14)`;
    ctx.fill(chapa, "nonzero");
    ctx.strokeStyle = `rgba(${tinta.join(",")},0.3)`;
    ctx.stroke(chapa);

    // As colunas dos Poderes, em Brasília, sempre de frente para o leitor.
    const lc = S * 0.085;
    const vao = S * 0.028;
    const total = this.torres.length * lc + (this.torres.length - 1) * vao;
    const x0 = px(bx, by) - total / 2;
    const yBase = py(bx, by, z2);
    const [dxLado, dyLado] = [lc * 0.42, -lc * 0.26];
    const alvoTorre = this.alvo?.tipo === "torre" ? this.alvo.torre : null;
    this.caixasTorres = [];
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    this.torres.forEach((torre, i) => {
      const cor = this.cores.partes.get(torre.parte) ?? tinta;
      const a = S * COLUNA_MAX * ALTO * (torre.n / this.maxTorre) * e;
      const x = x0 + i * (lc + vao);
      const vivo = torre === alvoTorre;
      // Lado, topo e frente.
      ctx.fillStyle = misturar(cor, fundo, 0.45);
      ctx.beginPath();
      ctx.moveTo(x + lc, yBase);
      ctx.lineTo(x + lc + dxLado, yBase + dyLado);
      ctx.lineTo(x + lc + dxLado, yBase + dyLado - a);
      ctx.lineTo(x + lc, yBase - a);
      ctx.fill();
      ctx.fillStyle = misturar(cor, tinta, 0.35);
      ctx.beginPath();
      ctx.moveTo(x, yBase - a);
      ctx.lineTo(x + dxLado, yBase + dyLado - a);
      ctx.lineTo(x + lc + dxLado, yBase + dyLado - a);
      ctx.lineTo(x + lc, yBase - a);
      ctx.fill();
      ctx.fillStyle = vivo ? misturar(cor, tinta, 0.3) : misturar(cor, fundo, 0);
      ctx.fillRect(x, yBase - a, lc, a);
      if (e > 0.6) {
        ctx.globalAlpha = Math.min(1, (e - 0.6) / 0.3);
        ctx.fillStyle = misturar(tinta, fundo, 0);
        ctx.font = `900 extra-condensed ${Math.max(15, Math.round(S * 0.085))}px Archivo, system-ui, sans-serif`;
        ctx.fillText(String(torre.n), x + lc / 2 + dxLado / 2, yBase - a + dyLado - 6);
        ctx.globalAlpha = 1;
      }
      this.caixasTorres.push({ torre, x: x - vao / 2, y: yBase - a + dyLado - 24, l: lc + vao, a: a - dyLado + 24 });
    });

    this.apontar();
  }

  /** O que está sob o ponteiro: uma coluna, um estado (no andar do meio ou no de baixo) ou nada. */
  private apontar() {
    const p = this.ponteiro;
    let alvo: Alvo = null;
    if (p && !this.arrasto?.andou) {
      const caixa = this.caixasTorres.find((c) => p.x >= c.x && p.x <= c.x + c.l && p.y >= c.y && p.y <= c.y + c.a);
      if (caixa) alvo = { tipo: "torre", torre: caixa.torre };
      else {
        const [x, y] = [p.x * this.dpr, p.y * this.dpr];
        const perto = [...this.estados].sort((a, b) => b.fundo - a.fundo);
        const estado = perto.find((s) => s.topo && this.ctx.isPointInPath(s.topo, x, y)) ?? perto.find((s) => s.chao && this.ctx.isPointInPath(s.chao, x, y));
        if (estado) alvo = { tipo: "estado", estado };
      }
    }
    const mudou = (alvo?.tipo === "estado" ? alvo.estado.uf.id : alvo?.tipo === "torre" ? alvo.torre.href : "") !== (this.alvo?.tipo === "estado" ? this.alvo.estado.uf.id : this.alvo?.tipo === "torre" ? this.alvo.torre.href : "");
    this.alvo = alvo;
    this.tela.style.cursor = alvo ? "pointer" : "grab";
    if (alvo && p) {
      this.dica.textContent = alvo.tipo === "estado" ? this.textos.estado(this.nomeDe(alvo.estado.uf.id), alvo.estado.uf.n) : this.textos.torre(alvo.torre.nome, alvo.torre.n);
      this.dica.hidden = false;
      this.dica.style.left = `${Math.min(this.larg - 8, Math.max(8, p.x))}px`;
      this.dica.style.top = `${p.y}px`;
    } else this.dica.hidden = true;
    // O destaque aparece no quadro seguinte.
    if (mudou) this.pedir();
  }
}
