// Organograma recolhível (D74). Uma árvore em HTML: começa com o Estado e as suas partes, e cada
// ramo abre no lugar quando o leitor pede. No desktop os níveis vão da esquerda para a direita,
// ligados por fios; no celular, a mesma lista fica recuada (o CSS troca a disposição). Listas
// grandes não aparecem inteiras: os irmãos se juntam por tipo ("Autarquia · 29") e, dentro de um
// tipo, vêm os primeiros e um "Ver mais". Os dados vêm de mapa.json, não do grafo inteiro.
// Em "Estados e municípios" o leitor escolhe um ente (D83): a árvore mostra a estrutura típica com
// os órgãos próprios daquele estado ou município no lugar dos típicos que eles são ali.
import { classeDoPoder } from "./cores.ts";
import { Dados, numero, type ArquivoMapa, type Entidade, type Etapa, type Municipios, type NoMapa } from "./dados.ts";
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
  entes: () => t("Estrutura típica; escolha um estado ou município"),
  objetos: () => t("Atos, leis e contas sobre os quais os órgãos agem"),
};

/** Quantos filhos aparecem de uma vez; acima disso os irmãos se agrupam por tipo ou ficam atrás de "Ver mais". */
const LIMITE = 12;
/** Um tipo só vira grupo com pelo menos este número de irmãos. */
const MINIMO_DO_GRUPO = 3;

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export { classeDoPoder };

/** Forma da marca de um nó: órgão, cargo, tribunal ou objeto (D23: forma = tipo). */
export const formaDoNo = (no: NoMapa) => (no.t === "cargo" ? "m-cargo" : no.t === "objeto" ? "m-objeto" : no.f === "judiciario-tribunal" || no.f === "tribunal-de-contas" ? "m-tribunal" : "m-orgao");

interface Eventos {
  /** Abre a entidade (ou nenhuma) com a árvore a partir de uma raiz; raiz nula é a de costume. O ente é o estado ou município escolhido, se houver. */
  ir: (entidade: string | null, raiz: string | null, ente: string | null) => void;
  /** Busca a lista de municípios de cada estado. */
  municipios: () => Promise<Municipios>;
}

const ENTES = "regiao:entes";
/** Tira "Estado de", "Município de" e os equivalentes em inglês do nome de um ente, para as listas. */
const nomeCurto = (nome: string) => nome.replace(/^(Estado|Município) d[eoa]s? |^(State|Municipality) of /, "");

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
  /** O estado ou município escolhido em "Estados e municípios" (D83); nulo é a estrutura típica de todos. */
  private ente: string | null = null;
  /** Dentro de "Estados e municípios", quem fica abaixo de quem e o pai de cada nó, com o ente escolhido. */
  private filhosEntes = new Map<string, string[]>();
  private paiEntes = new Map<string, string>();
  /** Órgão típico → órgão próprio do ente que fica no lugar dele, e o contrário. */
  private troca = new Map<string, string>();
  private trocaDe = new Map<string, string>();
  /** Nós em que o ente escolhido difere da estrutura típica (têm uma exceção registrada). */
  private comExcecao = new Set<string>();
  /** Os órgãos próprios do ente escolhido e os nós típicos que têm algum dentro. */
  private comProprios = new Set<string>();
  private municipios: Municipios | null = null;
  private pedindoMunicipios = false;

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
    this.montarEntes();
    el.dataset.rola = "";
    el.addEventListener("change", (ev) => this.escolher(ev));
    el.addEventListener("click", (ev) => this.clicar(ev));
    el.addEventListener("keydown", (ev) => this.teclar(ev));
    trilha.addEventListener("click", (ev) => {
      const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-raiz]");
      if (!alvo) return;
      ev.preventDefault();
      const raiz = alvo.dataset.raiz!;
      this.eventos.ir(this.selecionado && this.caminho(this.selecionado).includes(raiz) ? this.selecionado : null, raiz === TOPO ? null : raiz, this.ente);
    });
  }

  // ---------- Estados e municípios: o ente escolhido (D83) ----------

  private ehMunicipio(ente: string) {
    return /^ente:[a-z]{2}-/.test(ente);
  }

  /** O estado de um ente: o próprio, ou o do município. */
  private estadoDe(ente: string) {
    return this.ehMunicipio(ente) ? ente.slice(0, 7) : ente;
  }

  /** Nome do ente escolhido: o dos dados ou, num município que não tem página, o da lista de municípios. */
  private nomeDoEnte(ente: string): string {
    const e = this.dados.get(ente);
    if (e) return e.nome;
    const [uf, resto] = [ente.slice(5, 7), ente.slice(8)];
    const m = this.municipios?.[uf]?.find((x) => x[0] === resto);
    return m ? `${m[1]} (${uf.toUpperCase()})` : "…";
  }

  /** Um nó de "Estados e municípios" aparece com o ente escolhido? Sem ente, só a estrutura típica. */
  private visivel(id: string): boolean {
    const no = this.arq.nos[id];
    if (!no || no.r !== "entes") return true;
    if (!this.ente) return !no.en;
    if (no.en) return no.en === this.ente || this.trocaDe.has(id);
    return no.e === (this.ehMunicipio(this.ente) ? "municipal" : "estadual") && !this.troca.has(id);
  }

  /**
   * Monta a árvore de "Estados e municípios" para o ente escolhido: a estrutura típica da esfera dele,
   * com cada órgão próprio no lugar do típico que ele é ali, e os demais órgãos próprios onde se encaixam.
   */
  private montarEntes() {
    const { nos } = this.arq;
    const ente = this.ente;
    this.troca.clear();
    this.trocaDe.clear();
    this.comExcecao.clear();
    const trocar = (tipico: string, proprio: string) => {
      if (this.troca.has(tipico) || this.trocaDe.has(proprio) || !nos[tipico] || !nos[proprio]) return;
      this.troca.set(tipico, proprio);
      this.trocaDe.set(proprio, tipico);
    };
    if (ente) {
      for (const [id, no] of Object.entries(nos)) if (no.en === ente && no.i) trocar(no.i, id);
      const estado = this.estadoDe(ente);
      for (const v of this.arq.variacoes ?? []) {
        const vale = v.ab === "municipios-do-estado" ? this.ehMunicipio(ente) && v.entes.includes(estado) : v.entes.includes(ente);
        if (!vale) continue;
        if (v.de && v.por) trocar(v.de, v.por);
        const marcado = v.por && this.trocaDe.has(v.por) ? v.por : v.de;
        if (marcado) this.comExcecao.add(marcado);
      }
    }
    this.filhosEntes.clear();
    this.paiEntes.clear();
    const visiveis = Object.keys(nos).filter((id) => nos[id].r === "entes" && this.visivel(id));
    const naArvore = new Set(visiveis);
    for (const id of visiveis) {
      // O lugar de um órgão próprio que troca um típico é o do típico; o que ficava dentro de um típico
      // trocado passa para o órgão próprio.
      let pai = nos[this.trocaDe.get(id) ?? id].pai;
      if (pai && this.troca.has(pai)) pai = this.troca.get(pai);
      if (pai && !naArvore.has(pai)) pai = undefined;
      const onde = pai ?? ENTES;
      this.filhosEntes.set(onde, [...(this.filhosEntes.get(onde) ?? []), id]);
      if (pai) this.paiEntes.set(id, pai);
    }
    this.comProprios.clear();
    for (const id of visiveis) {
      if (!nos[id].en) continue;
      for (let x: string | undefined = id; x && !this.comProprios.has(x); x = this.paiEntes.get(x)) this.comProprios.add(x);
    }
    this.grupos.clear();
    this.listas.clear();
    this.dentro.clear();
  }

  /** Abre os ramos típicos até cada órgão próprio do ente escolhido: o que é dele fica à vista. */
  private revelarProprios() {
    for (const id of this.comProprios) {
      const pai = this.paiEntes.get(id);
      if (this.arq.nos[id].en && (!pai || !this.arq.nos[pai].en)) this.revelar(id);
    }
  }

  /** Troca o ente escolhido; devolve se mudou. */
  private definirEnte(ente: string | null): boolean {
    if (ente === this.ente) return false;
    this.ente = ente;
    this.montarEntes();
    if (ente && this.ehMunicipio(ente) && !this.dados.get(ente)) this.pedirMunicipios();
    return true;
  }

  /** Busca a lista de municípios (uma vez) e redesenha quando ela chega. */
  private pedirMunicipios() {
    if (this.municipios || this.pedindoMunicipios) return;
    this.pedindoMunicipios = true;
    this.eventos.municipios().then(
      (m) => {
        this.municipios = m;
        this.pedindoMunicipios = false;
        if (this.el.childElementCount) this.desenhar();
      },
      () => {
        this.pedindoMunicipios = false;
      },
    );
  }

  /** As duas listas no alto de "Estados e municípios": o estado e, dentro dele, o município. */
  private escolha(): string {
    const ente = this.ente;
    const estado = ente ? this.estadoDe(ente) : "";
    const estados = this.dados.registros
      .filter((r) => r.tipo === "ente" && /^ente:[a-z]{2}$/.test(r.id))
      .map((r) => [r.id, nomeCurto(r.nome)] as const)
      .sort((a, b) => a[1].localeCompare(b[1]));
    const opcoes = (lista: readonly (readonly [string, string])[], atual: string) => lista.map(([id, nome]) => `<option value="${esc(id)}"${id === atual ? " selected" : ""}>${esc(nome)}</option>`).join("");
    // O Distrito Federal não tem municípios (CF, art. 32).
    const uf = estado.slice(5);
    const lista = estado && estado !== "ente:df" ? this.municipios?.[uf] : undefined;
    if (estado && estado !== "ente:df" && !this.municipios) this.pedirMunicipios();
    const municipio = estado === "ente:df" ? "" : `<label><span>${t("Município")}</span><select data-escolha="municipio"${lista ? "" : " disabled"}><option value="${esc(estado)}">${estado ? (lista ? t("O estado") : t("Carregando…")) : t("Escolha o estado")}</option>${lista ? opcoes(lista.map(([resto, nome]) => [`ente:${uf}-${resto}`, nome] as const), ente ?? "") : ""}</select></label>`;
    let legenda = "";
    if (ente) {
      const proprios = Object.entries(this.arq.nos).filter(([id, no]) => no.r === "entes" && no.en && this.visivel(id)).length;
      const pagina = this.dados.get(ente) ? `<li><a class="link" href="#/e/${esc(ente)}">${t("Página do ente")}</a></li>` : "";
      legenda = `<ul class="escolha-legenda"><li><span class="forma m-orgao" aria-hidden="true"></span>${proprios ? t("Órgãos e cargos próprios no retrato: {n}", { n: numero(proprios) }) : t("Nenhum órgão próprio no retrato ainda")}</li><li><span class="forma m-orgao tipica" aria-hidden="true"></span>${this.ehMunicipio(ente) ? t("Estrutura típica, igual em todo município") : t("Estrutura típica, igual em todo estado")}</li>${pagina}</ul>`;
    }
    return `<li class="ramo ramo-escolha"><div class="escolha"><label><span>${t("Estado")}</span><select data-escolha="estado"><option value="">${t("Estrutura típica")}</option>${opcoes(estados, estado)}</select></label>${municipio}${legenda}</div></li>`;
  }

  private escolher(ev: Event) {
    const lista = (ev.target as HTMLElement).closest<HTMLSelectElement>("select[data-escolha]");
    if (!lista) return;
    this.eventos.ir(null, this.raiz === TOPO ? null : this.raiz, lista.value || null);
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
    if (id === ENTES) return this.filhosEntes.get(id) ?? [];
    if (id.startsWith("regiao:")) {
      const orgao = this.orgaoDaRegiao.get(id.slice(7));
      return this.filhos.get(orgao ?? id) ?? [];
    }
    if (this.arq.nos[id]?.r === "entes") return this.filhosEntes.get(id) ?? [];
    return this.filhos.get(id) ?? [];
  }

  /** O nó que contém outro na árvore (em "Estados e municípios", conforme o ente escolhido). */
  private paiDe(id: string): string | undefined {
    const no = this.arq.nos[id];
    return no?.r === "entes" ? this.paiEntes.get(id) : no?.pai;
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

  /**
   * Ordem entre irmãos: os do Início na ordem de lá, depois os cargos (os de mais relações antes), depois por nome.
   * Com um ente escolhido, vem antes de tudo o que é dele ou tem dentro algo dele.
   */
  private ordenar(ids: string[]): string[] {
    const chave = (id: string) => {
      const no = this.arq.nos[id];
      const primeiro = this.ente && this.comProprios.has(id) ? -1 : (this.destaque.get(id) ?? 1e6);
      return [primeiro, no.t === "cargo" ? 0 : 1, no.t === "cargo" ? -(this.grau.get(id) ?? 0) : 0] as const;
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
    // Com um ente escolhido, o que é dele (ou tem algo dele dentro) também fica fora dos grupos.
    const solto = (id: string) => this.destaque.has(id) || (!!this.ente && this.comProprios.has(id));
    const soltos = ids.filter(solto);
    const baldes = new Map<string, { nome: string; membros: string[] }>();
    for (const id of ids) {
      if (solto(id)) continue;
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
    for (let x: string | undefined = id; x && !this.regiaoDoOrgao.has(x); x = this.paiDe(x)) acima.unshift(x);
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
    if (id === ENTES && this.ente) return this.nomeDoEnte(this.ente);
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
    const cor = classeDoPoder(this.poderDe(id));
    const classes = ["no", cor];
    if (id === TOPO) classes.push("no-topo");
    else if (id.startsWith("regiao:")) classes.push("no-regiao");
    else if (grupo) classes.push("no-grupo");
    // Com um ente escolhido, o que é só estrutura típica fica vazado; o que é dele fica cheio.
    const tipico = !!this.ente && !!no && no.r === "entes" && !no.en;
    if (tipico) classes.push("no-tipico");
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
      sub = nomes.join(" · ") || (id === ENTES && this.ente ? "" : (SOBRE_REGIAO[id.slice(7)]?.() ?? ""));
    } else if (grupo) {
      // Um grupo diz o que tem dentro pelos primeiros nomes.
      const nomes = this.ordenar(grupo.membros).slice(0, 3).map((x) => this.arq.nos[x].s ?? this.arq.nos[x].n);
      sub = nomes.join(" · ") + (grupo.membros.length > 3 ? "…" : "");
    } else if (no?.o) sub = no.o;
    else if (no?.q && no.q > 1) sub = t("{n} vagas", { n: numero(no.q) });
    else if (no?.s) sub = no.s;
    const marcas = `${avisos ? `<span class="no-aviso" title="${esc(t("Aviso: lacuna ou divergência nas fontes"))}">⚠${avisos > 1 || !entidade || !this.avisos.has(entidade) ? ` ${avisos}` : ""}</span>` : ""}${
      etapas.length ? `<span class="no-etapas">${esc(listaDeEtapas(etapas))}</span>` : ""
    }${entidade && this.comExcecao.has(entidade) ? `<span class="no-excecao">${t("exceção")}</span>` : ""}`;
    const texto = `<span class="txt"><span class="nome">${esc(this.nomeDe(id))}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ""}${marcas ? `<span class="marcas">${marcas}</span>` : ""}</span>`;
    const marca = id === TOPO ? "" : `<span class="forma ${no ? formaDoNo(no) : grupo ? "m-grupo" : "m-orgao"}${tipico ? " tipica" : ""}" aria-hidden="true"></span>`;

    const n = id.startsWith("regiao:") || id === TOPO ? this.quantosDentro(id) : this.reais(id).length;
    const rotuloAbrir = aberto ? t("Recolher {nome}", { nome: this.nomeDe(id) }) : t("Mostrar o que há em {nome}", { nome: this.nomeDe(id) });
    const abrir = lista.length && id !== TOPO ? `<button type="button" class="no-abrir" data-abrir="${esc(id)}" aria-expanded="${aberto}" aria-label="${esc(rotuloAbrir)}" title="${esc(rotuloAbrir)}"><span class="n">${numero(n)}</span><span class="sinal" aria-hidden="true"></span></button>` : "";
    // Com entidade, o nome abre a página dela e o botão ao lado abre o ramo; sem entidade (região, grupo), a caixa inteira abre o ramo.
    const caixa = entidade
      ? `<div class="${classes.join(" ")}"><button type="button" class="no-nome" data-sel="${esc(entidade)}" aria-current="${entidade === this.selecionado}">${marca}${texto}</button>${abrir}</div>`
      : id === TOPO
        ? `<div class="${classes.join(" ")}"><span class="no-nome">${texto}</span></div>`
        : `<div class="${classes.join(" ")}"><button type="button" class="no-nome" data-abrir="${esc(id)}" aria-expanded="${aberto}">${marca}${texto}<span class="n">${numero(n)}</span><span class="sinal" aria-hidden="true"></span></button></div>`;
    // A cor vai também no ramo: os fios que chegam à caixa são desenhados nele.
    if (!aberto) return `<li class="ramo ${cor}" data-no="${esc(id)}">${caixa}</li>`;

    // "Ver mais" só corta listas de irmãos soltos; uma lista já agrupada por tipo aparece inteira, para nenhum tipo ficar escondido.
    const inteiro = this.completos.has(id) || lista.length <= LIMITE + 1 || lista.some((x) => this.grupos.has(x));
    const visiveis = inteiro ? lista : lista.slice(0, LIMITE);
    const mais = inteiro ? "" : `<li class="ramo"><button type="button" class="no-mais" data-mais="${esc(id)}">${t("Ver mais {n}", { n: lista.length - LIMITE })}</button></li>`;
    return `<li class="ramo aberto ${cor}" data-no="${esc(id)}">${caixa}<ul class="filhos">${id === ENTES ? this.escolha() : ""}${visiveis.map((f) => this.ramo(f)).join("")}${mais}</ul></li>`;
  }

  /** O ramo que acabou de abrir: os filhos dele entram com uma transição. */
  private ultimoAberto: string | null = null;

  private desenhar() {
    // Redesenhar troca os botões: o foco volta para o mesmo nó.
    const ativo = document.activeElement instanceof HTMLElement && this.el.contains(document.activeElement) ? document.activeElement : null;
    const ramoAtivo = ativo?.closest<HTMLElement>(".ramo")?.dataset.no;
    const eraAbrir = ativo?.classList.contains("no-abrir");
    const listaAtiva = ativo instanceof HTMLSelectElement ? ativo.dataset.escolha : undefined;
    this.el.innerHTML = `<ul class="org${this.processo ? " com-processo" : ""}">${this.ramo(this.raiz)}</ul>`;
    if (this.ultimoAberto) this.el.querySelector(`[data-no="${CSS.escape(this.ultimoAberto)}"] > .filhos`)?.classList.add("novo");
    this.ultimoAberto = null;
    this.desenharTrilha();
    if (ramoAtivo) {
      const caixa = this.el.querySelector<HTMLElement>(`[data-no="${CSS.escape(ramoAtivo)}"] > .no`);
      (caixa?.querySelector<HTMLElement>(eraAbrir ? ".no-abrir" : "button") ?? caixa?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    }
    if (listaAtiva) this.el.querySelector<HTMLElement>(`select[data-escolha="${listaAtiva}"]`)?.focus({ preventScroll: true });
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

  /** Mostra a árvore a partir de uma raiz (sem raiz, o Estado inteiro) e a seleção nela, com o estado ou município escolhido (se houver). */
  mostrar(raizPedida: string | null, selecionado: string | null, centralizar = false, entePedido: string | null = null) {
    if (selecionado && !this.ehNo(selecionado)) selecionado = null;
    // O ente: o pedido (se existe), senão o dono da seleção. Uma seleção que não aparece com ele decide.
    let ente = entePedido && (this.ehMunicipio(entePedido) || (/^ente:[a-z]{2}$/.test(entePedido) && this.dados.get(entePedido)?.tipo === "ente")) ? entePedido : null;
    const dono = selecionado ? (this.arq.nos[selecionado].en ?? null) : null;
    if (!ente || (dono && dono !== ente)) ente = dono;
    let mudouEnte = this.definirEnte(ente);
    if (selecionado && !this.visivel(selecionado) && !this.trocaDe.has(selecionado)) mudouEnte = this.definirEnte(dono) || mudouEnte;
    if (mudouEnte && this.ente) {
      this.abertos.add(ENTES);
      this.revelarProprios();
    }
    let raiz = raizPedida ? this.noDaArvore(raizPedida) : TOPO;
    if (raiz !== TOPO && !this.itens(raiz).length) raiz = TOPO;
    if (selecionado && !this.caminho(selecionado).includes(raiz)) raiz = TOPO;
    const mudou = raiz !== this.raiz || selecionado !== this.selecionado || mudouEnte;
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
    else if (d.sel) this.eventos.ir(d.sel, this.raiz === TOPO ? null : this.raiz, this.ente);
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
