// Organograma recolhível (D74). Uma árvore em HTML: começa com o Estado e as suas partes, e cada
// ramo abre no lugar quando o leitor pede. No desktop os níveis vão da esquerda para a direita,
// ligados por fios; no celular, a mesma lista fica recuada (o CSS troca a disposição). Listas
// grandes não aparecem inteiras: os irmãos se juntam por tipo ("Autarquia · 29") e, dentro de um
// tipo, vêm os primeiros e um "Ver mais". Os dados vêm de mapa.json, não do grafo inteiro.
import { Dados, numero, type ArquivoMapa, type Entidade, type Etapa, type NoMapa } from "./dados.ts";
import { t } from "./i18n.ts";

/** A raiz de costume; as outras são "regiao:<nome>" ou o id de um nó que contém outros. */
export const TOPO = "topo";

const REGIOES = ["povo", "legislativo", "executivo", "judiciario", "funcoes", "entes", "objetos"];
const NOME_REGIAO: Record<string, () => string> = {
  povo: () => t("Povo"),
  legislativo: () => t("Poder Legislativo"),
  executivo: () => t("Poder Executivo"),
  judiciario: () => t("Poder Judiciário"),
  funcoes: () => t("Funções essenciais e outros"),
  entes: () => t("Estados e municípios"),
  objetos: () => t("Objetos de competência"),
};
/** Uma linha sobre as partes que não têm órgãos em destaque para mostrar de prévia. */
const SOBRE_REGIAO: Record<string, () => string> = {
  entes: () => t("Estrutura típica e exceções"),
  objetos: () => t("Atos, leis e contas sobre os quais os órgãos agem"),
};

/** Quantos filhos aparecem de uma vez; acima disso os irmãos se agrupam por tipo ou ficam atrás de "Ver mais". */
const LIMITE = 12;
/** Um tipo só vira grupo com pelo menos este número de irmãos. */
const MINIMO_DO_GRUPO = 3;

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Classe de cor de um Poder: só os três Poderes têm cor própria (D23). */
export const classeDoPoder = (poder: string | undefined) => (poder === "executivo" || poder === "legislativo" || poder === "judiciario" ? `p-${poder}` : "p-neutro");

/** Forma da marca de um nó: órgão, cargo, tribunal ou objeto (D23: forma = tipo). */
export const formaDoNo = (no: NoMapa) => (no.t === "cargo" ? "m-cargo" : no.t === "objeto" ? "m-objeto" : no.f === "judiciario-tribunal" || no.f === "tribunal-de-contas" ? "m-tribunal" : "m-orgao");

interface Eventos {
  /** Abre a entidade (ou nenhuma) com a árvore a partir de uma raiz; raiz nula é a de costume. */
  ir: (entidade: string | null, raiz: string | null) => void;
}

interface Grupo {
  nome: string;
  membros: string[];
  pai: string;
}

/** Números de etapa em faixas ("1, 7–10, 12"); com muitas faixas, só quantas etapas são. */
function listaDeEtapas(numeros: number[]): string {
  const ord = [...new Set(numeros)].sort((a, b) => a - b);
  const faixas: string[] = [];
  for (let i = 0; i < ord.length; ) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1] === ord[j] + 1) j++;
    faixas.push(j > i ? `${ord[i]}–${ord[j]}` : String(ord[i]));
    i = j + 1;
  }
  return faixas.length > 4 ? t("{n} etapas", { n: ord.length }) : t("etapa {lista}", { lista: faixas.join(", ") });
}

export class Mapa {
  /** Raiz mostrada agora. */
  raiz = TOPO;
  private filhos = new Map<string, string[]>();
  private grau = new Map<string, number>();
  private destaque = new Map<string, number>();
  private previa = new Map<string, string[]>();
  /** Região que é um só órgão com outros dentro (ex.: Poder Judiciário): o nó da região é esse órgão. */
  private orgaoDaRegiao = new Map<string, string>();
  private regiaoDoOrgao = new Map<string, string>();
  private grupos = new Map<string, Grupo>();
  private listas = new Map<string, string[]>();
  private dentro = new Map<string, number>();
  private abertos = new Set<string>([TOPO]);
  private completos = new Set<string>();
  private avisos: Set<string>;
  private comAvisos = false;
  private processo: Entidade | null = null;
  private etapasDoAtor = new Map<string, number[]>();
  private atoresDaEtapa = new Set<string>();
  private selecionado: string | null = null;

  constructor(
    private el: HTMLElement,
    private trilha: HTMLElement,
    private dados: Dados,
    private arq: ArquivoMapa,
    private eventos: Eventos,
    /** Os blocos do Início: os órgãos e cargos que vêm primeiro entre os irmãos e na prévia de cada parte. */
    blocos: { ids: string[] }[],
  ) {
    for (const [id, no] of Object.entries(arq.nos)) {
      const pai = no.pai ?? `regiao:${no.r}`;
      this.filhos.set(pai, [...(this.filhos.get(pai) ?? []), id]);
    }
    for (const r of arq.rel) for (const ponta of [r[1], r[2]]) this.grau.set(ponta, (this.grau.get(ponta) ?? 0) + 1);
    let ordem = 0;
    for (const b of blocos)
      for (const id of b.ids) {
        const no = arq.nos[id];
        if (!no) continue;
        this.destaque.set(id, ordem++);
        this.previa.set(no.r, [...(this.previa.get(no.r) ?? []), id]);
      }
    for (const regiao of REGIOES) {
      const raizes = this.filhos.get(`regiao:${regiao}`) ?? [];
      if (raizes.length === 1 && this.filhos.get(raizes[0])?.length) {
        this.orgaoDaRegiao.set(regiao, raizes[0]);
        this.regiaoDoOrgao.set(raizes[0], `regiao:${regiao}`);
      }
    }
    this.avisos = new Set(arq.avisos);
    el.dataset.rola = "";
    el.addEventListener("click", (ev) => this.clicar(ev));
    el.addEventListener("keydown", (ev) => this.teclar(ev));
    trilha.addEventListener("click", (ev) => {
      const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-raiz]");
      if (!alvo) return;
      ev.preventDefault();
      const raiz = alvo.dataset.raiz!;
      this.eventos.ir(this.selecionado && this.caminho(this.selecionado).includes(raiz) ? this.selecionado : null, raiz === TOPO ? null : raiz);
    });
  }

  // ---------- Hierarquia ----------

  ehNo(id: string): boolean {
    return id in this.arq.nos;
  }

  /** O nó da árvore que mostra uma entidade: ela mesma ou, se ela é o órgão único de uma região, a região. */
  private noDaArvore(id: string): string {
    return this.regiaoDoOrgao.get(id) ?? id;
  }

  /** A entidade que um nó da árvore abre, se abre alguma. */
  private entidadeDe(id: string): string | null {
    if (id.startsWith("regiao:")) return this.orgaoDaRegiao.get(id.slice(7)) ?? null;
    return id in this.arq.nos ? id : null;
  }

  /** Filhos reais de um nó da árvore, sem agrupar. */
  private reais(id: string): string[] {
    if (id === TOPO) return REGIOES.filter((r) => this.filhos.get(`regiao:${r}`)?.length).map((r) => `regiao:${r}`);
    const grupo = this.grupos.get(id);
    if (grupo) return grupo.membros;
    if (id.startsWith("regiao:")) {
      const orgao = this.orgaoDaRegiao.get(id.slice(7));
      return this.filhos.get(orgao ?? id) ?? [];
    }
    return this.filhos.get(id) ?? [];
  }

  /** Quantos órgãos, cargos e objetos há abaixo de um nó, em qualquer profundidade. */
  private quantosDentro(id: string): number {
    let n = this.dentro.get(id);
    if (n === undefined) {
      n = 0;
      for (const f of this.reais(id)) n += (f in this.arq.nos ? 1 : 0) + this.quantosDentro(f);
      this.dentro.set(id, n);
    }
    return n;
  }

  /** Tipo de um nó, para juntar irmãos: a esfera (só entre os entes), o tipo de órgão ou de objeto, ou "cargo". */
  private especies(pai: string): ((id: string) => [string, string])[] {
    const porTipo = (id: string): [string, string] => {
      const no = this.arq.nos[id];
      if (no.t === "cargo") return ["cargo", t("Cargo")];
      if (no.t === "objeto") return [`o:${no.f ?? ""}`, no.f ? this.dados.nomeDe("tipo_objeto", no.f) : t("Objeto de competência")];
      return [`f:${no.f ?? ""}`, no.f ? this.dados.nomeDe("tipo_orgao", no.f) : t("Órgão")];
    };
    if (pai !== "regiao:entes") return [porTipo];
    return [
      (id) => {
        const e = this.arq.nos[id].e;
        return [`e:${e ?? ""}`, e ? this.dados.nomeDe("esfera", e) : t("Outros")];
      },
      porTipo,
    ];
  }

  /** Ordem entre irmãos: os do Início na ordem de lá, depois os cargos (os de mais relações antes), depois por nome. */
  private ordenar(ids: string[]): string[] {
    const chave = (id: string) => {
      const no = this.arq.nos[id];
      return [this.destaque.get(id) ?? 1e6, no.t === "cargo" ? 0 : 1, no.t === "cargo" ? -(this.grau.get(id) ?? 0) : 0] as const;
    };
    return [...ids].sort((a, b) => {
      const [ka, kb] = [chave(a), chave(b)];
      return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2] || this.arq.nos[a].n.localeCompare(this.arq.nos[b].n);
    });
  }

  /** Junta irmãos por tipo quando passam do limite; devolve os que ficam soltos e, depois, os grupos. */
  private agrupar(pai: string, ids: string[], especies: ((id: string) => [string, string])[]): string[] {
    const [especie, ...resto] = especies;
    if (!especie || ids.length <= LIMITE) return this.ordenar(ids);
    // Os órgãos e cargos do Início ficam sempre à vista, fora dos grupos: são os que mais se procura.
    const soltos = ids.filter((id) => this.destaque.has(id));
    const baldes = new Map<string, { nome: string; membros: string[] }>();
    for (const id of ids) {
      if (this.destaque.has(id)) continue;
      const [chave, nome] = especie(id);
      if (!baldes.has(chave)) baldes.set(chave, { nome, membros: [] });
      baldes.get(chave)!.membros.push(id);
    }
    // Todos do mesmo tipo: tenta o critério seguinte; sem outro, a lista fica como está (com "Ver mais").
    if (baldes.size === 1 && !soltos.length) return this.agrupar(pai, ids, resto);
    const grupos: string[] = [];
    for (const [chave, b] of [...baldes].sort((a, b) => b[1].membros.length - a[1].membros.length || a[1].nome.localeCompare(b[1].nome))) {
      if (b.membros.length < MINIMO_DO_GRUPO) {
        soltos.push(...b.membros);
        continue;
      }
      const id = `grupo:${pai.replace(/^grupo:/, "")}|${chave}`;
      this.grupos.set(id, { nome: b.nome, membros: b.membros, pai });
      this.listas.set(id, this.agrupar(id, b.membros, resto));
      grupos.push(id);
    }
    return [...this.ordenar(soltos), ...grupos];
  }

  /** O que aparece abaixo de um nó aberto: filhos e grupos de filhos, na ordem da tela. */
  private itens(id: string): string[] {
    let lista = this.listas.get(id);
    if (!lista) {
      lista = id === TOPO ? this.reais(id) : this.agrupar(id, this.reais(id), this.especies(id));
      this.listas.set(id, lista);
    }
    return lista;
  }

  /** Caminho de nós da árvore, do topo até a entidade (sem os grupos). */
  private caminho(id: string): string[] {
    id = this.noDaArvore(id);
    if (id === TOPO) return [TOPO];
    if (id.startsWith("regiao:")) return [TOPO, id];
    const no = this.arq.nos[id];
    if (!no) return [TOPO];
    const acima: string[] = [];
    for (let x: string | undefined = id; x && !this.regiaoDoOrgao.has(x); x = this.arq.nos[x]?.pai) acima.unshift(x);
    return [TOPO, `regiao:${no.r}`, ...acima];
  }

  /** Abre os ramos (e os grupos, e o "Ver mais") no caminho até uma entidade. */
  private revelar(id: string) {
    const passos = this.caminho(id);
    for (let i = 0; i < passos.length - 1; i++) {
      let pai = passos[i];
      const alvo = passos[i + 1];
      for (;;) {
        this.abertos.add(pai);
        const lista = this.itens(pai);
        const k = lista.indexOf(alvo);
        if (k >= 0) {
          if (k >= LIMITE) this.completos.add(pai);
          break;
        }
        const g = lista.findIndex((x) => this.contem(x, alvo));
        if (g < 0) break;
        if (g >= LIMITE) this.completos.add(pai);
        pai = lista[g];
      }
    }
  }

  /** Um grupo de dentro reparte os membros do de fora: basta olhar os membros. */
  private contem(grupo: string, alvo: string): boolean {
    return !!this.grupos.get(grupo)?.membros.includes(alvo);
  }

  private nomeDe(id: string): string {
    if (id === TOPO) return t("Estado brasileiro");
    if (id.startsWith("regiao:")) return NOME_REGIAO[id.slice(7)]?.() ?? id;
    return this.grupos.get(id)?.nome ?? this.arq.nos[id]?.n ?? id;
  }

  /** Todos os nós reais abaixo de um nó da árvore (para somar avisos e etapas de um ramo fechado). */
  private descendentes(id: string, saida: string[] = []): string[] {
    for (const f of this.reais(id)) {
      if (f in this.arq.nos) saida.push(f);
      this.descendentes(f, saida);
    }
    return saida;
  }

  // ---------- Desenho ----------

  private poderDe(id: string): string | undefined {
    if (id.startsWith("regiao:")) return id.slice(7);
    const g = this.grupos.get(id);
    if (g) return this.poderDe(g.membros[0]);
    return this.arq.nos[id]?.p;
  }

  private ramo(id: string): string {
    const lista = this.itens(id);
    const aberto = this.abertos.has(id) && lista.length > 0;
    const no = this.arq.nos[id] as NoMapa | undefined;
    const entidade = this.entidadeDe(id);
    const grupo = this.grupos.get(id);
    const classes = ["no", classeDoPoder(this.poderDe(id))];
    if (id === TOPO) classes.push("no-topo");
    else if (id.startsWith("regiao:")) classes.push("no-regiao");
    else if (grupo) classes.push("no-grupo");
    // O que há dentro de um ramo fechado conta para ele: a seleção, os avisos e as etapas do processo ativo.
    const meus = entidade ? [entidade] : [];
    const alcance = aberto ? meus : [...meus, ...this.descendentes(id)];
    if (entidade && entidade === this.selecionado) classes.push("sel");
    else if (this.selecionado && alcance.includes(this.selecionado)) classes.push("tem-sel");
    const avisos = this.comAvisos ? alcance.filter((x) => this.avisos.has(x)).length : 0;
    const etapas = this.processo ? alcance.flatMap((x) => this.etapasDoAtor.get(x) ?? []) : [];
    if (etapas.length) classes.push("estacao");
    if (alcance.some((x) => this.atoresDaEtapa.has(x))) classes.push("estacao-ativa");

    let sub = "";
    if (id === TOPO) sub = t("{n} órgãos, cargos e objetos", { n: numero(this.quantosDentro(id)) });
    else if (id.startsWith("regiao:")) {
      const nomes = (this.previa.get(id.slice(7)) ?? []).filter((x) => x !== entidade).slice(0, 3).map((x) => this.arq.nos[x].s ?? this.arq.nos[x].n);
      sub = nomes.join(" · ") || (SOBRE_REGIAO[id.slice(7)]?.() ?? "");
    } else if (grupo) {
      // Um grupo diz o que tem dentro pelos primeiros nomes.
      const nomes = this.ordenar(grupo.membros).slice(0, 3).map((x) => this.arq.nos[x].s ?? this.arq.nos[x].n);
      sub = nomes.join(" · ") + (grupo.membros.length > 3 ? "…" : "");
    } else if (no?.o) sub = no.o;
    else if (no?.q && no.q > 1) sub = t("{n} vagas", { n: numero(no.q) });
    else if (no?.s) sub = no.s;
    const marcas = `${avisos ? `<span class="no-aviso" title="${esc(t("Aviso: lacuna ou divergência nas fontes"))}">⚠${avisos > 1 || !entidade || !this.avisos.has(entidade) ? ` ${avisos}` : ""}</span>` : ""}${
      etapas.length ? `<span class="no-etapas">${esc(listaDeEtapas(etapas))}</span>` : ""
    }`;
    const texto = `<span class="txt"><span class="nome">${esc(this.nomeDe(id))}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ""}${marcas ? `<span class="marcas">${marcas}</span>` : ""}</span>`;
    const marca = id === TOPO ? "" : `<span class="forma ${no ? formaDoNo(no) : grupo ? "m-grupo" : "m-orgao"}" aria-hidden="true"></span>`;

    const n = id.startsWith("regiao:") || id === TOPO ? this.quantosDentro(id) : this.reais(id).length;
    const rotuloAbrir = aberto ? t("Recolher {nome}", { nome: this.nomeDe(id) }) : t("Mostrar o que há em {nome}", { nome: this.nomeDe(id) });
    const abrir = lista.length && id !== TOPO ? `<button type="button" class="no-abrir" data-abrir="${esc(id)}" aria-expanded="${aberto}" aria-label="${esc(rotuloAbrir)}" title="${esc(rotuloAbrir)}"><span class="n">${numero(n)}</span><span class="sinal" aria-hidden="true"></span></button>` : "";
    // Com entidade, o nome abre a página dela e o botão ao lado abre o ramo; sem entidade (região, grupo), a caixa inteira abre o ramo.
    const caixa = entidade
      ? `<div class="${classes.join(" ")}"><button type="button" class="no-nome" data-sel="${esc(entidade)}" aria-current="${entidade === this.selecionado}">${marca}${texto}</button>${abrir}</div>`
      : id === TOPO
        ? `<div class="${classes.join(" ")}"><span class="no-nome">${texto}</span></div>`
        : `<div class="${classes.join(" ")}"><button type="button" class="no-nome" data-abrir="${esc(id)}" aria-expanded="${aberto}">${marca}${texto}<span class="n">${numero(n)}</span><span class="sinal" aria-hidden="true"></span></button></div>`;
    if (!aberto) return `<li class="ramo" data-no="${esc(id)}">${caixa}</li>`;

    // "Ver mais" só corta listas de irmãos soltos; uma lista já agrupada por tipo aparece inteira, para nenhum tipo ficar escondido.
    const inteiro = this.completos.has(id) || lista.length <= LIMITE + 1 || lista.some((x) => this.grupos.has(x));
    const visiveis = inteiro ? lista : lista.slice(0, LIMITE);
    const mais = inteiro ? "" : `<li class="ramo"><button type="button" class="no-mais" data-mais="${esc(id)}">${t("Ver mais {n}", { n: lista.length - LIMITE })}</button></li>`;
    return `<li class="ramo aberto" data-no="${esc(id)}">${caixa}<ul class="filhos">${visiveis.map((f) => this.ramo(f)).join("")}${mais}</ul></li>`;
  }

  /** O ramo que acabou de abrir: os filhos dele entram com uma transição. */
  private ultimoAberto: string | null = null;

  private desenhar() {
    // Redesenhar troca os botões: o foco volta para o mesmo nó.
    const ativo = document.activeElement instanceof HTMLElement && this.el.contains(document.activeElement) ? document.activeElement : null;
    const ramoAtivo = ativo?.closest<HTMLElement>(".ramo")?.dataset.no;
    const eraAbrir = ativo?.classList.contains("no-abrir");
    this.el.innerHTML = `<ul class="org${this.processo ? " com-processo" : ""}">${this.ramo(this.raiz)}</ul>`;
    if (this.ultimoAberto) this.el.querySelector(`[data-no="${CSS.escape(this.ultimoAberto)}"] > .filhos`)?.classList.add("novo");
    this.ultimoAberto = null;
    this.desenharTrilha();
    if (ramoAtivo) {
      const caixa = this.el.querySelector<HTMLElement>(`[data-no="${CSS.escape(ramoAtivo)}"] > .no`);
      (caixa?.querySelector<HTMLElement>(eraAbrir ? ".no-abrir" : "button") ?? caixa?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    }
  }

  /** O caminho da seleção (ou da raiz) no alto; cada passo mostra a árvore só daquela parte. */
  private desenharTrilha() {
    const alvo = this.selecionado ?? (this.raiz !== TOPO ? (this.entidadeDe(this.raiz) ?? this.raiz) : null);
    if (!alvo) {
      this.trilha.innerHTML = "";
      return;
    }
    const passos = this.caminho(alvo);
    const ultimo = passos[passos.length - 1];
    const link = (id: string) => `<a class="link" href="#/mapa" data-raiz="${esc(id)}"${id === this.raiz ? ' aria-current="true"' : ""}>${esc(this.nomeDe(id))}</a>`;
    const itens = passos.slice(0, -1).map(link);
    itens.push(`<span class="atual">${esc(this.nomeDe(ultimo))}</span>`);
    const soEsta = ultimo !== this.raiz && this.itens(ultimo).length ? ` <a class="link so-esta" href="#/mapa" data-raiz="${esc(ultimo)}">${t("Ver só esta parte")}</a>` : "";
    this.trilha.innerHTML = itens.join(` <span class="sep" aria-hidden="true">›</span> `) + soEsta;
  }

  /** Mostra a árvore a partir de uma raiz (sem raiz, o Estado inteiro) e a seleção nela. */
  mostrar(raizPedida: string | null, selecionado: string | null, centralizar = false) {
    let raiz = raizPedida ? this.noDaArvore(raizPedida) : TOPO;
    if (raiz !== TOPO && !this.itens(raiz).length) raiz = TOPO;
    if (selecionado && !this.ehNo(selecionado)) selecionado = null;
    if (selecionado && !this.caminho(selecionado).includes(raiz)) raiz = TOPO;
    const mudou = raiz !== this.raiz || selecionado !== this.selecionado;
    if (raiz !== this.raiz) {
      this.raiz = raiz;
      this.abertos.add(raiz);
      this.el.scrollTo(0, 0);
    }
    const escondido = !!selecionado && !this.el.querySelector(`[data-sel="${CSS.escape(selecionado)}"]`);
    this.selecionado = selecionado;
    if (selecionado && (centralizar || escondido)) this.revelar(selecionado);
    if (!mudou && this.el.childElementCount && !centralizar) return;
    this.desenhar();
    // Vinda de fora (busca, link, outra aba), a seleção vai para o meio; tocada na árvore, só rola se ficou coberta.
    if (selecionado) this.trazer(selecionado, centralizar || escondido);
  }

  /** Rola até a seleção ficar no meio da parte visível; no celular, a folha da página cobre a parte de baixo. */
  private trazer(id: string, sempre: boolean) {
    const rolar = (sempre: boolean) => {
      if (id !== this.selecionado) return;
      const alvo = this.el.querySelector<HTMLElement>(`[data-sel="${CSS.escape(id)}"]`)?.closest<HTMLElement>(".no");
      if (!alvo) return;
      const area = this.el.getBoundingClientRect();
      const folha = document.getElementById("folha");
      const cobre = folha && getComputedStyle(folha).position === "fixed" && document.body.dataset.painel === "sim";
      const baixo = cobre ? Math.max(area.top + 80, Math.min(area.bottom, folha.getBoundingClientRect().top)) : area.bottom;
      const r = alvo.getBoundingClientRect();
      if (!sempre && r.top >= area.top && r.bottom <= baixo && r.left >= area.left && r.right <= area.right) return;
      this.el.scrollBy({ top: r.top + r.height / 2 - (area.top + baixo) / 2, left: r.left + r.width / 2 - (area.left + area.right) / 2 });
    };
    rolar(sempre);
    // O painel (ou a folha, no celular) abre junto com a seleção e muda a área visível: confere de novo depois.
    requestAnimationFrame(() => rolar(false));
    setTimeout(() => rolar(false), 400);
  }

  /** Fecha todos os ramos. */
  recolher() {
    this.abertos = new Set([this.raiz]);
    this.completos.clear();
    this.desenhar();
    this.el.scrollTo(0, 0);
  }

  /** Quantas caixas estão à vista (para as medições). */
  contar(): number {
    return this.el.querySelectorAll(".no").length;
  }

  // ---------- Toque e teclado ----------

  private alternar(id: string) {
    const abrir = !this.abertos.has(id);
    if (abrir) this.abertos.add(id);
    else this.abertos.delete(id);
    this.ultimoAberto = abrir ? id : null;
    this.desenhar();
    // Os filhos que acabaram de abrir ficam à vista (a árvore rola para o lado e para baixo).
    if (abrir) this.el.querySelector(`[data-no="${CSS.escape(id)}"] > .filhos`)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  private clicar(ev: Event) {
    const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-abrir],[data-sel],[data-mais]");
    if (!alvo) return;
    const d = alvo.dataset;
    if (d.mais) {
      this.completos.add(d.mais);
      const pai = d.mais;
      this.desenhar();
      // O foco vai para o primeiro dos que entraram.
      this.el.querySelectorAll<HTMLElement>(`[data-no="${CSS.escape(pai)}"] > .filhos > .ramo`)[LIMITE]?.querySelector<HTMLElement>("button")?.focus();
    } else if (d.abrir) this.alternar(d.abrir);
    else if (d.sel) this.eventos.ir(d.sel, this.raiz === TOPO ? null : this.raiz);
  }

  /** Setas: para baixo e para cima andam pelos nós à vista; para a direita abre o ramo; para a esquerda fecha ou sobe ao pai. */
  private teclar(ev: KeyboardEvent) {
    if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(ev.key)) return;
    const botao = (ev.target as HTMLElement).closest<HTMLElement>(".no button");
    const ramo = botao?.closest<HTMLElement>(".ramo");
    if (!botao || !ramo) return;
    ev.preventDefault();
    const id = ramo.dataset.no!;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      const todos = [...this.el.querySelectorAll<HTMLElement>(".no-nome:is(button), .no-mais")];
      const i = todos.indexOf(ramo.querySelector<HTMLElement>(".no-nome")!);
      todos[i + (ev.key === "ArrowDown" ? 1 : -1)]?.focus();
    } else if (ev.key === "ArrowRight") {
      if (!this.itens(id).length) return;
      if (!this.abertos.has(id)) this.alternar(id);
      else ramo.querySelector<HTMLElement>(":scope > .filhos button")?.focus();
    } else if (this.abertos.has(id) && this.itens(id).length && id !== this.raiz) this.alternar(id);
    else ramo.parentElement?.closest<HTMLElement>(".ramo")?.querySelector<HTMLElement>(":scope > .no button")?.focus();
  }

  // ---------- Camadas ----------

  /** Camada de avisos: ⚠ nos nós afetados e, num ramo fechado, quantos há dentro. */
  mostrarAvisos(visivel: boolean) {
    this.comAvisos = visivel;
    if (this.el.childElementCount) this.desenhar();
  }

  /** Processo ativo: quem age ganha os números das etapas; os ramos até os atores se abrem. */
  mostrarProcesso(processo: Entidade | null) {
    this.processo = processo;
    this.etapasDoAtor.clear();
    this.atoresDaEtapa.clear();
    ((processo?.etapas as Etapa[] | undefined) ?? []).forEach((etapa, i) => {
      for (const ator of etapa.atores) if (ator in this.arq.nos) this.etapasDoAtor.set(ator, [...(this.etapasDoAtor.get(ator) ?? []), i + 1]);
    });
    if (this.etapasDoAtor.size <= LIMITE) for (const ator of this.etapasDoAtor.keys()) if (this.caminho(ator).includes(this.raiz)) this.revelar(ator);
    if (this.el.childElementCount) this.desenhar();
  }

  /** Destaca os atores de uma etapa do processo ativo. */
  focarEtapa(etapa: Etapa | null) {
    this.atoresDaEtapa = new Set((etapa?.atores ?? []).filter((a) => a in this.arq.nos));
    if (this.el.childElementCount) this.desenhar();
  }
}
