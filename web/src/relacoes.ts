// Relações de uma entidade (D75): ela no centro, quem age sobre ela à esquerda e sobre quem ela
// age à direita, um cartão por verbo ("Nomeia 45", "Quem julga 3"). Cada cartão mostra os primeiros
// nomes e o resto a pedido; tocar num nome põe esse órgão ou cargo no centro. No celular, as três
// colunas viram uma só. As fontes de cada relação ficam na página ao lado. Lê só mapa.json.
import { Dados, GRUPOS_RELACAO, numero, type ArquivoMapa } from "./dados.ts";
import { LOCALE, t } from "./i18n.ts";
import { classeDoPoder } from "./cores.ts";
import { formaDoNo } from "./mapa.ts";
import { emblema } from "./emblema.ts";

/** Quantos nomes um cartão mostra antes do "Ver mais". */
const PRIMEIROS = 4;

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Eventos {
  /** Põe outra entidade no centro. */
  ir: (id: string) => void;
  /** Mostra a entidade na árvore. */
  verEstrutura: (id: string) => void;
}

interface Cartao {
  chave: string;
  sai: boolean;
  grupo: string;
  titulo: string;
  /** Outras pontas, sem repetir; n conta as relações. */
  outros: string[];
  n: number;
}

export class Relacoes {
  private porNo = new Map<string, ArquivoMapa["rel"]>();
  private ocultos = new Set<string>();
  private abertos = new Set<string>();
  private atual: string | null | undefined;
  private quadro = 0;

  constructor(
    private el: HTMLElement,
    private dados: Dados,
    private arq: ArquivoMapa,
    private eventos: Eventos,
    /** Por onde começar, quando nada está escolhido: os órgãos e cargos do Início. */
    private sugestoes: string[],
  ) {
    for (const r of arq.rel) for (const ponta of new Set([r[1], r[2]])) this.porNo.set(ponta, [...(this.porNo.get(ponta) ?? []), r]);
    el.dataset.rola = "";
    el.addEventListener("click", (ev) => {
      const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-sel],[data-mais],[data-estrutura]");
      if (!alvo) return;
      if (alvo.dataset.sel) this.eventos.ir(alvo.dataset.sel);
      else if (alvo.dataset.estrutura) this.eventos.verEstrutura(alvo.dataset.estrutura);
      else if (alvo.dataset.mais) {
        this.abertos.add(alvo.dataset.mais);
        const chave = alvo.dataset.mais;
        this.desenhar();
        this.el.querySelectorAll<HTMLElement>(`[data-cartao="${CSS.escape(chave)}"] .rel-item`)[PRIMEIROS]?.focus();
      }
    });
    // Os fios seguem as caixas: redesenha quando a área muda de tamanho ou rola (o centro fica preso à tela).
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.pedirFios()).observe(el);
    el.addEventListener("scroll", () => this.pedirFios(), { passive: true });
  }

  private nome(id: string): string {
    return this.arq.nos[id]?.n ?? this.dados.get(id)?.nome ?? id;
  }

  private marca(id: string): string {
    const no = this.arq.nos[id];
    return no ? `<span class="forma ${formaDoNo(no)} ${classeDoPoder(no.p)}" aria-hidden="true"></span>` : "";
  }

  /** Um cartão por verbo e sentido, na ordem dos grupos de relação e, dentro do grupo, do mais numeroso ao menos. */
  private cartoes(id: string): Cartao[] {
    const mapa = new Map<string, Cartao>();
    for (const r of this.porNo.get(id) ?? []) {
      const variacao = r[3] === "variacao";
      const grupo = variacao ? "estrutura" : this.dados.grupoDe(r[3]);
      if (!variacao && this.ocultos.has(grupo)) continue;
      for (const sai of r[1] === r[2] ? [true] : [r[1] === id]) {
        const chave = `${sai ? ">" : "<"}${r[3]}`;
        let c = mapa.get(chave);
        if (!c) {
          const verbo = variacao ? t("exceção a") : this.dados.nomeDe("relacao", r[3]);
          const titulo = sai ? verbo.charAt(0).toLocaleUpperCase(LOCALE) + verbo.slice(1) : variacao ? t("Exceções") : t("Quem {verbo}", { verbo });
          mapa.set(chave, (c = { chave, sai, grupo, titulo, outros: [], n: 0 }));
        }
        const outro = sai ? r[2] : r[1];
        if (!c.outros.includes(outro)) c.outros.push(outro);
        c.n++;
      }
    }
    const ordem = Object.keys(GRUPOS_RELACAO);
    const lista = [...mapa.values()].sort((a, b) => ordem.indexOf(a.grupo) - ordem.indexOf(b.grupo) || b.n - a.n || a.titulo.localeCompare(b.titulo));
    for (const c of lista) c.outros.sort((a, b) => this.nome(a).localeCompare(this.nome(b)));
    return lista;
  }

  private cartao(c: Cartao): string {
    const inteiro = this.abertos.has(c.chave) || c.outros.length <= PRIMEIROS + 1;
    const visiveis = inteiro ? c.outros : c.outros.slice(0, PRIMEIROS);
    return `<section class="rel-cartao" data-cartao="${esc(c.chave)}" data-n="${c.n}">
      <p class="rel-tipo">${esc(GRUPOS_RELACAO[c.grupo] ?? "")}</p>
      <h3>${esc(c.titulo)}${c.n > 1 ? ` <span class="n">${numero(c.n)}</span>` : ""}</h3>
      <ul>${visiveis.map((o) => `<li><button type="button" class="rel-item" data-sel="${esc(o)}">${this.marca(o)}<span>${esc(this.nome(o))}</span></button></li>`).join("")}</ul>
      ${inteiro ? "" : `<button type="button" class="ver-mais" data-mais="${esc(c.chave)}">${t("Ver mais {n}", { n: c.outros.length - PRIMEIROS })}</button>`}
    </section>`;
  }

  /** Onde a entidade fica: os nomes de quem a contém, de fora para dentro. */
  private onde(id: string): string {
    const acima: string[] = [];
    for (let x = this.arq.nos[id]?.pai; x && this.arq.nos[x]; x = this.arq.nos[x].pai) acima.unshift(this.arq.nos[x].s ?? this.arq.nos[x].n);
    return acima.join(" › ");
  }

  private desenhar() {
    const id = this.atual;
    const no = id ? this.arq.nos[id] : undefined;
    if (!id || !no) {
      this.el.innerHTML = `<div class="rel-vazio">
        <h2>${t("Quem age sobre quem")}</h2>
        <p class="intro">${t("Escolha um órgão ou cargo para ver as relações dele: quem o nomeia, julga ou fiscaliza, e sobre quem ele age. Comece por um destes ou pela busca.")}</p>
        <ul class="rel-sugestoes">${this.sugestoes.filter((s) => this.arq.nos[s]).map((s) => `<li><button type="button" class="rel-item" data-sel="${esc(s)}">${this.marca(s)}<span>${esc(this.nome(s))}</span></button></li>`).join("")}</ul>
      </div>`;
      return;
    }
    const cartoes = this.cartoes(id);
    const entra = cartoes.filter((c) => !c.sai);
    const sai = cartoes.filter((c) => c.sai);
    const tipo = no.t === "cargo" ? t("Cargo") : no.t === "objeto" ? (no.f ? this.dados.nomeDe("tipo_objeto", no.f) : t("Objeto de competência")) : no.f ? this.dados.nomeDe("tipo_orgao", no.f) : t("Órgão");
    const onde = this.onde(id);
    const sub = no.o ?? (no.q && no.q > 1 ? t("{n} vagas", { n: numero(no.q) }) : (no.s ?? ""));
    const coluna = (lista: Cartao[], classe: string, titulo: string, vazio: string) =>
      `<div class="rel-col ${classe}"><p class="rel-cabeca">${esc(titulo)}</p>${lista.map((c) => this.cartao(c)).join("") || `<p class="rel-nada">${esc(vazio)}</p>`}</div>`;
    this.el.innerHTML = `<div class="rel">
      <svg class="rel-fios" aria-hidden="true"></svg>
      ${coluna(entra, "rel-entra", t("Recebe a ação de"), t("Este site não traz relações neste sentido."))}
      <div class="rel-centro"><div class="rel-foco ${classeDoPoder(no.p)}">
        ${emblema(id, 4, 3)}
        ${onde ? `<p class="rel-onde">${esc(onde)}</p>` : ""}
        <p class="rel-nome">${this.marca(id)}<span>${esc(no.n)}</span></p>
        ${sub ? `<p class="rel-sub">${esc(sub)}</p>` : ""}
        <p class="rel-sub">${esc(tipo)}</p>
        <button type="button" class="link" data-estrutura="${esc(id)}">${t("Ver na estrutura")}</button>
      </div></div>
      ${coluna(sai, "rel-sai", t("Age sobre"), t("Este site não traz relações neste sentido."))}
    </div>`;
    this.pedirFios();
  }

  private pedirFios() {
    cancelAnimationFrame(this.quadro);
    this.quadro = requestAnimationFrame(() => this.fios());
  }

  /** Um fio de cada cartão até o centro; a espessura cresce com o número de relações. */
  private fios() {
    const svg = this.el.querySelector<SVGSVGElement>(".rel-fios");
    const quadro = this.el.querySelector<HTMLElement>(".rel");
    const foco = this.el.querySelector<HTMLElement>(".rel-foco");
    if (!svg || !quadro || !foco) return;
    // No celular as colunas se empilham e não há fios.
    if (getComputedStyle(svg).display === "none") return;
    const base = quadro.getBoundingClientRect();
    const f = foco.getBoundingClientRect();
    const [fy, fe, fd] = [f.top + f.height / 2 - base.top, f.left - base.left, f.right - base.left];
    svg.setAttribute("width", String(quadro.scrollWidth));
    svg.setAttribute("height", String(quadro.scrollHeight));
    const caminhos: string[] = [];
    for (const cartao of quadro.querySelectorAll<HTMLElement>(".rel-cartao")) {
      const r = cartao.getBoundingClientRect();
      const sai = !!cartao.closest(".rel-sai");
      const y = r.top - base.top + Math.min(28, r.height / 2);
      const [x1, x2] = sai ? [fd, r.left - base.left] : [r.right - base.left, fe];
      const [y1, y2] = sai ? [fy, y] : [y, fy];
      const meio = (x1 + x2) / 2;
      const largura = Math.min(7, 1.5 + Math.sqrt(Number(cartao.dataset.n)) - 1);
      caminhos.push(`<path d="M${x1.toFixed(1)},${y1.toFixed(1)} C${meio.toFixed(1)},${y1.toFixed(1)} ${meio.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" stroke-width="${largura.toFixed(1)}"/>`);
      // A seta fica na ponta de quem sofre a ação: no cartão (à direita) ou no centro (à esquerda).
      if (sai) caminhos.push(`<path class="seta" d="M${(x2 - 7).toFixed(1)},${(y2 - 5).toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} L${(x2 - 7).toFixed(1)},${(y2 + 5).toFixed(1)}"/>`);
    }
    if (quadro.querySelector(".rel-entra .rel-cartao")) caminhos.push(`<path class="seta" d="M${(fe - 7).toFixed(1)},${(fy - 5).toFixed(1)} L${fe.toFixed(1)},${fy.toFixed(1)} L${(fe - 7).toFixed(1)},${(fy + 5).toFixed(1)}"/>`);
    svg.innerHTML = caminhos.join("");
  }

  /** Mostra as relações de uma entidade (um nó do mapa); sem entidade, as sugestões de começo. */
  mostrar(id: string | null) {
    if (id === this.atual && this.el.childElementCount) return this.pedirFios();
    this.atual = id;
    this.abertos.clear();
    this.desenhar();
    this.el.scrollTo(0, 0);
  }

  /** Liga ou desliga um grupo de relações (estrutura, controle, recursos…). */
  mostrarGrupo(grupo: string, visivel: boolean) {
    if (visivel) this.ocultos.delete(grupo);
    else this.ocultos.add(grupo);
    if (this.el.childElementCount) this.desenhar();
  }

  /** Quantos cartões e nomes estão à vista (para as medições). */
  contar(): { cartoes: number; nomes: number } {
    return { cartoes: this.el.querySelectorAll(".rel-cartao").length, nomes: this.el.querySelectorAll(".rel-cartao .rel-item").length };
  }
}
