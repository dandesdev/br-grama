// Organograma recolhível (D74). Uma árvore em HTML: começa com o Estado e as suas partes, e cada
// ramo abre no lugar quando o leitor pede. No desktop os níveis vão da esquerda para a direita,
// ligados por fios; no celular, a mesma lista fica recuada (o CSS troca a disposição). Listas
// grandes não aparecem inteiras: os irmãos se juntam por tipo ("Autarquia · 29") e, dentro de um
// tipo, vêm os primeiros e um "Ver mais". Os dados vêm de mapa.json, não do grafo inteiro.
// O Estado não é só a União (D86): cada parte (Povo, os três Poderes, as funções essenciais, os
// objetos) se reparte pelos níveis da federação, e uma barra no alto filtra a árvore por nível e
// escolhe um estado e um município (D83). Com um ente escolhido, os órgãos próprios dele entram no
// lugar dos típicos que eles são ali. A última parte lista as relações que cruzam os níveis.
import { classeDoPoder } from "./cores.ts";
import { Dados, numero, type ArquivoMapa, type Entidade, type Etapa, type Municipios, type NoMapa } from "./dados.ts";
import { t } from "./i18n.ts";

/** A raiz de costume; as outras são "regiao:<parte>", "andar:<parte>:<nível>" ou o id de um nó que contém outros. */
export const TOPO = "topo";

const PARTES = ["povo", "legislativo", "executivo", "judiciario", "funcoes", "objetos"];
const NOME_PARTE: Record<string, () => string> = {
  povo: () => t("Povo"),
  legislativo: () => t("Poder Legislativo"),
  executivo: () => t("Poder Executivo"),
  judiciario: () => t("Poder Judiciário"),
  funcoes: () => t("Funções essenciais e outros"),
  objetos: () => t("Objetos de competência"),
};
/** Os níveis da federação, na ordem da árvore; "nacional" é o que fica acima da divisão entre os três. */
export type Andar = "uniao" | "estados" | "municipios" | "nacional";
export type Filtro = Andar | "tudo";
const ANDARES: Andar[] = ["uniao", "estados", "municipios", "nacional"];
const NOME_ANDAR: Record<Andar, () => string> = {
  uniao: () => t("União"),
  estados: () => t("Estados"),
  municipios: () => t("Municípios"),
  nacional: () => t("Nacional"),
};
/** A parte que lista as relações entre órgãos de níveis diferentes. */
const LIGAS = "regiao:ligacoes";

/** Quantos filhos aparecem de uma vez; acima disso os irmãos se agrupam por tipo ou ficam atrás de "Ver mais". */
const LIMITE = 12;
/** Um tipo só vira grupo com pelo menos este número de irmãos. */
const MINIMO_DO_GRUPO = 3;

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export { classeDoPoder };

/** Forma da marca de um nó: órgão, cargo, tribunal ou objeto (D23: forma = tipo). */
export const formaDoNo = (no: NoMapa) => (no.t === "cargo" ? "m-cargo" : no.t === "objeto" ? "m-objeto" : no.f === "judiciario-tribunal" || no.f === "tribunal-de-contas" ? "m-tribunal" : "m-orgao");

/** O nível de um nó, pela esfera: sem esfera no arquivo é federal; "-" é um objeto sem esfera, comum a todos. */
const andarDe = (no: NoMapa): Andar => (no.e === "municipal" ? "municipios" : no.e === "estadual" || no.e === "distrital" ? "estados" : no.e ? "nacional" : "uniao");
/** A parte de um nó sem pai: fora de "entes", a região; dentro, o Poder do órgão. */
const parteDe = (no: NoMapa): string => (no.r !== "entes" ? no.r : no.t === "objeto" ? "objetos" : ["povo", "legislativo", "executivo", "judiciario"].includes(no.p ?? "") ? no.p! : "funcoes");
const ehFiltro = (v: string | null | undefined): v is Filtro => v === "tudo" || ANDARES.includes(v as Andar);

interface Eventos {
  /** Abre a entidade (ou nenhuma) com a árvore a partir de uma raiz; raiz nula é a de costume. O ente é o estado ou município escolhido, se houver; o nível é o filtro da barra. */
  ir: (entidade: string | null, raiz: string | null, ente: string | null, andar: Filtro) => void;
  /** Busca a lista de municípios de cada estado. */
  municipios: () => Promise<Municipios>;
}

/** Tira "Estado de", "Município de" e os equivalentes em inglês do nome de um ente, para as listas. */
const nomeCurto = (nome: string) => nome.replace(/^(Estado|Município) d[eoa]s? |^(State|Municipality) of /, "");

/** O sinal de "abre a página": uma janela com o painel do lado cheio (no celular, o de baixo). O mesmo da legenda. */
const PAGINA = `<span class="sinal-pagina" aria-hidden="true"></span>`;

interface Grupo {
  nome: string;
  membros: string[];
  pai: string;
}

/** Uma relação entre órgãos de níveis diferentes: quem age, o verbo e sobre quem. */
interface Liga {
  id: string;
  de: string;
  para: string;
  verbo: string;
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
  /** O nível que a barra filtra; "tudo" mostra os níveis dentro de cada parte. */
  private filtro: Filtro = "tudo";
  private grau = new Map<string, number>();
  private destaque = new Map<string, number>();
  private previa = new Map<string, string[]>();
  /** Parte que é um só órgão com outros dentro, de vários níveis (o Poder Judiciário): o nó da parte é esse órgão. */
  private orgaoDaParte = new Map<string, string>();
  private parteDoOrgao = new Map<string, string>();
  /** O nível do ramo em que cada nó fica no arquivo (o do nó mais alto dele), sem ente escolhido. */
  private faixas = new Map<string, Andar>();
  /** Órgão da União que faz, num ente, o papel de um típico (o TJDFT): os entes em que isso vale. */
  private donosPorExcecao = new Map<string, string[]>();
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
  /** O estado ou município escolhido na barra (D83); nulo é a estrutura típica de todos. */
  private ente: string | null = null;
  /** O estado escolhido (ou o do município escolhido) e o município escolhido. */
  private estado: string | null = null;
  private municipio: string | null = null;
  /** A árvore com o ente escolhido: os nós sem pai de cada parte e nível, quem fica abaixo de quem e onde cada nó está. */
  private altos = new Map<string, string[]>();
  private filhosDe = new Map<string, string[]>();
  private paiNo = new Map<string, string>();
  private lugar = new Map<string, { parte: string; andar: Andar }>();
  /** Órgão típico → órgão próprio do ente que fica no lugar dele, e o contrário. */
  private troca = new Map<string, string>();
  private trocaDe = new Map<string, string>();
  /** Nós em que o ente escolhido difere da estrutura típica (têm uma exceção registrada). */
  private comExcecao = new Set<string>();
  /** Os órgãos próprios do ente escolhido e os nós que têm algum dentro. */
  private comProprios = new Set<string>();
  private ligas: [string, Liga[]][] | null = null;
  private municipios: Municipios | null = null;
  private pedindoMunicipios = false;
  /** A barra dos níveis, acima do caminho. */
  private barra: HTMLElement;

  constructor(
    private el: HTMLElement,
    private trilha: HTMLElement,
    private dados: Dados,
    private arq: ArquivoMapa,
    private eventos: Eventos,
    /** Os blocos do Início: os órgãos e cargos que vêm primeiro entre os irmãos e na prévia de cada parte. */
    blocos: { ids: string[] }[],
  ) {
    const { nos } = arq;
    for (const r of arq.rel) for (const ponta of [r[1], r[2]]) this.grau.set(ponta, (this.grau.get(ponta) ?? 0) + 1);
    let ordem = 0;
    for (const b of blocos)
      for (const id of b.ids) {
        const no = nos[id];
        if (!no) continue;
        this.destaque.set(id, ordem++);
        this.previa.set(no.r, [...(this.previa.get(no.r) ?? []), id]);
      }
    // Uma parte é um órgão só quando, na estrutura típica, ela tem um único nó sem pai e ele contém outros.
    const semPai = new Map<string, string[]>();
    const comFilhos = new Set<string>();
    for (const [id, no] of Object.entries(nos)) {
      if (no.pai) comFilhos.add(no.pai);
      else if (!no.en) semPai.set(parteDe(no), [...(semPai.get(parteDe(no)) ?? []), id]);
    }
    for (const [parte, ids] of semPai)
      if (ids.length === 1 && comFilhos.has(ids[0])) {
        this.orgaoDaParte.set(parte, ids[0]);
        this.parteDoOrgao.set(ids[0], parte);
      }
    for (const v of arq.variacoes ?? []) if (v.por && nos[v.por] && !nos[v.por].en) this.donosPorExcecao.set(v.por, v.entes);
    this.avisos = new Set(arq.avisos);
    this.montar();
    this.barra = document.createElement("div");
    this.barra.className = "niveis so-estrutura";
    trilha.before(this.barra);
    this.barra.addEventListener("click", (ev) => {
      const andar = (ev.target as HTMLElement).closest<HTMLElement>("[data-andar]")?.dataset.andar;
      if (!ehFiltro(andar) || andar === this.filtro) return;
      // A seleção continua se ela aparece no nível pedido.
      const fica = this.selecionado && (andar === "tudo" || this.lugar.get(this.selecionado)?.andar === andar) ? this.selecionado : null;
      this.eventos.ir(fica, null, this.ente, andar);
    });
    this.barra.addEventListener("change", (ev) => this.escolher(ev));
    el.dataset.rola = "";
    el.addEventListener("click", (ev) => this.clicar(ev));
    el.addEventListener("keydown", (ev) => this.teclar(ev));
    trilha.addEventListener("click", (ev) => {
      const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-raiz]");
      if (!alvo) return;
      ev.preventDefault();
      const raiz = alvo.dataset.raiz!;
      this.eventos.ir(this.selecionado && this.caminho(this.selecionado).includes(raiz) ? this.selecionado : null, raiz === TOPO ? null : raiz, this.ente, this.filtro);
    });
  }

  // ---------- O ente escolhido (D83) e a árvore por nível (D86) ----------

  private ehMunicipio(ente: string) {
    return /^ente:[a-z]{2}-/.test(ente);
  }

  /** O estado de um ente: o próprio, ou o do município. */
  private estadoDe(ente: string) {
    return this.ehMunicipio(ente) ? ente.slice(0, 7) : ente;
  }

  /** Nome curto de um ente: o dos dados ou, num município que não tem página, o da lista de municípios. */
  private nomeDoEnte(ente: string): string {
    const e = this.dados.get(ente);
    if (e) return nomeCurto(e.nome);
    const [uf, resto] = [ente.slice(5, 7), ente.slice(8)];
    const m = this.municipios?.[uf]?.find((x) => x[0] === resto);
    return m ? `${m[1]} (${uf.toUpperCase()})` : "…";
  }

  /** O nível do ramo em que um nó fica no arquivo: o do nó mais alto acima dele (abaixo do órgão da parte, se houver). */
  private faixa(id: string): Andar {
    let f = this.faixas.get(id);
    if (!f) {
      const { nos } = this.arq;
      let alto = id;
      while (nos[alto].pai && nos[nos[alto].pai!] && !this.parteDoOrgao.has(nos[alto].pai!)) alto = nos[alto].pai!;
      f = andarDe(nos[alto]);
      this.faixas.set(id, f);
    }
    return f;
  }

  /** O nó é do ente escolhido: próprio dele, ou posto no lugar de um típico por uma exceção. */
  private ehProprio(id: string): boolean {
    const en = this.arq.nos[id]?.en;
    return this.trocaDe.has(id) || (!!en && (en === this.estado || en === this.municipio));
  }

  /** Um nó aparece com o ente escolhido? Sem ente, a estrutura típica e os órgãos que o arquivo já lista por estado. */
  private visivel(id: string): boolean {
    const no = this.arq.nos[id];
    if (this.parteDoOrgao.has(id)) return false;
    const faixa = this.faixa(id);
    // O Distrito Federal não tem municípios (CF, art. 32).
    if (faixa === "municipios" && this.estado === "ente:df") return false;
    const donos = no.en ? [no.en] : this.donosPorExcecao.get(id);
    if (!donos || (faixa !== "estados" && faixa !== "municipios")) return !this.troca.has(id);
    if (this.trocaDe.has(id)) return true;
    const escolhido = faixa === "municipios" ? this.municipio : this.estado;
    if (!escolhido) return no.r !== "entes";
    return donos.includes(escolhido);
  }

  /**
   * Monta a árvore para o ente escolhido: cada parte repartida por nível, com cada órgão próprio no
   * lugar do típico que ele é ali, e os demais órgãos próprios onde se encaixam.
   */
  private montar() {
    const { nos } = this.arq;
    const [estado, municipio] = [this.estado, this.municipio];
    this.troca.clear();
    this.trocaDe.clear();
    this.comExcecao.clear();
    const trocar = (tipico: string, proprio: string) => {
      if (this.troca.has(tipico) || this.trocaDe.has(proprio) || !nos[tipico] || !nos[proprio]) return;
      this.troca.set(tipico, proprio);
      this.trocaDe.set(proprio, tipico);
    };
    if (estado) {
      for (const [id, no] of Object.entries(nos)) if (no.i && (no.en === estado || no.en === municipio)) trocar(no.i, id);
      for (const v of this.arq.variacoes ?? []) {
        const vale = v.ab === "municipios-do-estado" ? v.entes.includes(estado) : v.entes.includes(estado) || (!!municipio && v.entes.includes(municipio));
        if (!vale) continue;
        // O órgão real só toma o lugar do típico se é do ente ou já fica no mesmo nível; um órgão da União (o MPDFT) continua onde está.
        if (v.de && v.por && nos[v.de] && nos[v.por] && (nos[v.por].en || this.faixa(v.por) === this.faixa(v.de))) trocar(v.de, v.por);
        const marcado = v.por && (this.trocaDe.has(v.por) || nos[v.por]?.en) ? v.por : v.de;
        if (marcado) this.comExcecao.add(marcado);
      }
    }
    this.altos.clear();
    this.filhosDe.clear();
    this.paiNo.clear();
    this.lugar.clear();
    const visiveis = Object.keys(nos).filter((id) => this.visivel(id));
    const naArvore = new Set(visiveis);
    for (const id of visiveis) {
      // O lugar de um órgão próprio que troca um típico é o do típico; o que ficava dentro de um típico
      // trocado passa para o órgão próprio.
      const molde = nos[this.trocaDe.get(id) ?? id];
      let pai = molde.pai;
      if (pai && this.troca.has(pai)) pai = this.troca.get(pai);
      const parteDoPai = pai ? this.parteDoOrgao.get(pai) : undefined;
      if (pai && !parteDoPai && naArvore.has(pai)) {
        this.filhosDe.set(pai, [...(this.filhosDe.get(pai) ?? []), id]);
        this.paiNo.set(id, pai);
        continue;
      }
      const onde = { parte: parteDoPai ?? parteDe(molde), andar: andarDe(molde) };
      const chave = `${onde.parte}|${onde.andar}`;
      this.altos.set(chave, [...(this.altos.get(chave) ?? []), id]);
      this.lugar.set(id, onde);
    }
    // Cada nó fica na parte e no nível do nó mais alto do ramo dele.
    const descer = (id: string, onde: { parte: string; andar: Andar }) => {
      for (const f of this.filhosDe.get(id) ?? []) {
        this.lugar.set(f, onde);
        descer(f, onde);
      }
    };
    for (const ids of [...this.altos.values()]) for (const id of ids) descer(id, this.lugar.get(id)!);
    this.comProprios.clear();
    for (const id of visiveis) {
      if (!this.ehProprio(id)) continue;
      for (let x: string | undefined = id; x && !this.comProprios.has(x); x = this.paiNo.get(x)) this.comProprios.add(x);
    }
    this.limparListas();
  }

  /** O que depende do ente e do filtro e se calcula quando a árvore pede. */
  private limparListas() {
    this.grupos.clear();
    this.listas.clear();
    this.dentro.clear();
    this.ligas = null;
  }

  /** Abre os ramos até cada órgão próprio do ente escolhido: o que é dele fica à vista. */
  private revelarProprios() {
    const pontas = [...this.comProprios].filter((id) => {
      const pai = this.paiNo.get(id);
      return this.ehProprio(id) && (!pai || !this.ehProprio(pai)) && this.naArvore(id);
    });
    // Com muitos, a árvore abriria inteira: ficam fechados, com a marca cheia a indicar onde estão.
    if (pontas.length <= 6) for (const id of pontas) this.revelar(id);
  }

  /** Troca o ente escolhido; devolve se mudou. */
  private definirEnte(ente: string | null): boolean {
    if (ente === this.ente) return false;
    this.ente = ente;
    this.estado = ente ? this.estadoDe(ente) : null;
    this.municipio = ente && this.ehMunicipio(ente) ? ente : null;
    this.montar();
    if (this.municipio && !this.dados.get(this.municipio)) this.pedirMunicipios();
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

  /** A barra dos níveis: o filtro (tudo ou um nível) e, onde há estados e municípios, as duas listas para escolher um. */
  private desenharBarra() {
    const ativo = document.activeElement instanceof HTMLElement && this.barra.contains(document.activeElement) ? document.activeElement : null;
    const foco = ativo?.dataset.andar ? `[data-andar="${ativo.dataset.andar}"]` : ativo?.dataset.escolha ? `[data-escolha="${ativo.dataset.escolha}"]` : null;
    const botao = (f: Filtro, nome: string) => `<button type="button" class="nv-${f}" data-andar="${f}" aria-pressed="${f === this.filtro}"><span class="nv-cor" aria-hidden="true"></span>${esc(nome)}</button>`;
    const botoes = `<div class="niveis-botoes" role="group" aria-label="${esc(t("Nível da federação"))}">${botao("tudo", t("Tudo"))}${ANDARES.map((a) => botao(a, NOME_ANDAR[a]())).join("")}</div>`;
    let listas = "";
    let legenda = "";
    if (this.filtro === "tudo" || this.filtro === "estados" || this.filtro === "municipios") {
      const estado = this.estado ?? "";
      const estados = this.dados.registros
        .filter((r) => r.tipo === "ente" && /^ente:[a-z]{2}$/.test(r.id))
        .map((r) => [r.id, nomeCurto(r.nome)] as const)
        .sort((a, b) => a[1].localeCompare(b[1]));
      const opcoes = (lista: readonly (readonly [string, string])[], atual: string) => lista.map(([id, nome]) => `<option value="${esc(id)}"${id === atual ? " selected" : ""}>${esc(nome)}</option>`).join("");
      // O Distrito Federal não tem municípios (CF, art. 32).
      const uf = estado.slice(5);
      const lista = estado && estado !== "ente:df" ? this.municipios?.[uf] : undefined;
      if (estado && estado !== "ente:df" && !this.municipios) this.pedirMunicipios();
      const municipio =
        estado === "ente:df"
          ? ""
          : `<label><span>${t("Município")}</span><select data-escolha="municipio"${lista ? "" : " disabled"}><option value="${esc(estado)}">${estado ? (lista ? t("Estrutura típica") : t("Carregando…")) : t("Escolha o estado")}</option>${lista ? opcoes(lista.map(([resto, nome]) => [`ente:${uf}-${resto}`, nome] as const), this.municipio ?? "") : ""}</select></label>`;
      listas = `<label><span>${t("Estado")}</span><select data-escolha="estado"><option value="">${t("Estrutura típica")}</option>${opcoes(estados, estado)}</select></label>${municipio}`;
      const itens = [`<li><span class="forma m-orgao tipica" aria-hidden="true"></span>${t("Estrutura típica")}</li>`];
      if (this.ente) {
        const proprios = [...this.lugar.keys()].filter((id) => this.ehProprio(id)).length;
        itens.push(`<li><span class="forma m-orgao" aria-hidden="true"></span>${proprios ? t("Órgãos e cargos próprios neste site: {n}", { n: numero(proprios) }) : t("Este site não traz órgãos próprios deste ente")}</li>`);
        if (this.dados.get(this.ente)) itens.push(`<li><a class="link" href="#/e/${esc(this.ente)}">${t("Página do ente")}</a></li>`);
      }
      legenda = `<ul class="niveis-legenda">${itens.join("")}</ul>`;
    }
    this.barra.innerHTML = botoes + listas + legenda;
    if (foco) this.barra.querySelector<HTMLElement>(foco)?.focus({ preventScroll: true });
  }

  private escolher(ev: Event) {
    const lista = (ev.target as HTMLElement).closest<HTMLSelectElement>("select[data-escolha]");
    if (!lista) return;
    const ente = lista.value || null;
    // Quem escolhe um município vendo só os estados quer ver o município.
    const andar = ente && this.ehMunicipio(ente) && this.filtro === "estados" ? "municipios" : this.filtro;
    this.eventos.ir(null, null, ente, andar);
  }

  // ---------- Hierarquia ----------

  /** O nível filtrado e o ente escolhido agora: mostrar() pode trocá-los para a seleção aparecer, e o endereço acompanha. */
  get escolha(): { andar: Filtro; ente: string | null } {
    return { andar: this.filtro, ente: this.ente };
  }

  ehNo(id: string): boolean {
    return id in this.arq.nos;
  }

  /** O nó da árvore que mostra uma entidade: ela mesma ou, se ela é o órgão único de uma parte, a parte. */
  private noDaArvore(id: string): string {
    const parte = this.parteDoOrgao.get(id);
    return parte ? `regiao:${parte}` : id;
  }

  /** A entidade que um nó da árvore abre, se abre alguma. */
  private entidadeDe(id: string): string | null {
    if (id.startsWith("regiao:")) return this.orgaoDaParte.get(id.slice(7)) ?? null;
    return id in this.arq.nos ? id : null;
  }

  /** Um nó de verdade está na árvore de agora: aparece com o ente escolhido e no nível filtrado. */
  private naArvore(id: string): boolean {
    const onde = this.lugar.get(id);
    return !!onde && (this.filtro === "tudo" || onde.andar === this.filtro);
  }

  /** Um nó qualquer da árvore (parte, nível, par de níveis ou nó de verdade) existe agora? */
  private existe(id: string): boolean {
    if (id === TOPO) return true;
    if (id === LIGAS) return this.pares().length > 0;
    if (id.startsWith("regiao:")) return PARTES.includes(id.slice(7));
    if (id.startsWith("andar:")) return this.filtro === "tudo" && this.reais(id).length > 0;
    if (id.startsWith("liga:")) return this.pares().some(([par]) => `liga:${par}` === id);
    return this.naArvore(id);
  }

  /** Os nós sem pai de uma parte num nível. */
  private altosDe(parte: string, andar: Andar): string[] {
    return this.altos.get(`${parte}|${andar}`) ?? [];
  }

  /** Filhos reais de um nó da árvore, sem agrupar. */
  private reais(id: string): string[] {
    if (id === TOPO) return [...PARTES.map((p) => `regiao:${p}`), ...(this.pares().length ? [LIGAS] : [])];
    const grupo = this.grupos.get(id);
    if (grupo) return grupo.membros;
    if (id === LIGAS || id.startsWith("liga:")) return [];
    if (id.startsWith("regiao:")) {
      const parte = id.slice(7);
      if (this.filtro !== "tudo") return this.altosDe(parte, this.filtro);
      return ANDARES.filter((a) => this.altosDe(parte, a).length).map((a) => `andar:${parte}:${a}`);
    }
    if (id.startsWith("andar:")) {
      const [, parte, andar] = id.split(":");
      return this.altosDe(parte, andar as Andar);
    }
    return this.filhosDe.get(id) ?? [];
  }

  /** O nó que contém outro na árvore, conforme o ente escolhido. */
  private paiDe(id: string): string | undefined {
    return this.paiNo.get(id);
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

  /** Tipo de um nó, para juntar irmãos: o tipo de órgão ou de objeto, ou "cargo". */
  private especie(id: string): [string, string] {
    const no = this.arq.nos[id];
    if (no.t === "cargo") return ["cargo", t("Cargo")];
    if (no.t === "objeto") return [`o:${no.f ?? ""}`, no.f ? this.dados.nomeDe("tipo_objeto", no.f) : t("Objeto de competência")];
    return [`f:${no.f ?? ""}`, no.f ? this.dados.nomeDe("tipo_orgao", no.f) : t("Órgão")];
  }

  /**
   * Ordem entre irmãos: os do Início na ordem de lá, depois os cargos (os de mais relações antes), depois por nome.
   * Com um ente escolhido, vem antes de tudo o que é dele ou tem dentro algo dele.
   */
  private ordenar(ids: string[]): string[] {
    const chave = (id: string) => {
      const no = this.arq.nos[id];
      const primeiro = this.comProprios.has(id) ? -1 : (this.destaque.get(id) ?? 1e6);
      // No alto de uma parte, o que contém outros (o Poder Executivo estadual) vem antes dos órgãos soltos.
      const contem = !this.paiNo.has(id) && this.filhosDe.get(id)?.length ? 0 : 1;
      return [primeiro, contem, no.t === "cargo" ? 0 : 1, no.t === "cargo" ? -(this.grau.get(id) ?? 0) : 0] as const;
    };
    return [...ids].sort((a, b) => {
      const [ka, kb] = [chave(a), chave(b)];
      return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2] || ka[3] - kb[3] || this.arq.nos[a].n.localeCompare(this.arq.nos[b].n);
    });
  }

  /** Junta irmãos por tipo quando passam do limite; devolve os que ficam soltos e, depois, os grupos. */
  private agrupar(pai: string, ids: string[], porTipo = true): string[] {
    if (!porTipo || ids.length <= LIMITE) return this.ordenar(ids);
    // Os órgãos e cargos do Início ficam sempre à vista, fora dos grupos: são os que mais se procura.
    // Com um ente escolhido, o que é dele (ou tem algo dele dentro) também fica fora dos grupos.
    const solto = (id: string) => this.destaque.has(id) || this.comProprios.has(id);
    const soltos = ids.filter(solto);
    const baldes = new Map<string, { nome: string; membros: string[] }>();
    for (const id of ids) {
      if (solto(id)) continue;
      const [chave, nome] = this.especie(id);
      if (!baldes.has(chave)) baldes.set(chave, { nome, membros: [] });
      baldes.get(chave)!.membros.push(id);
    }
    // Todos do mesmo tipo: a lista fica como está (com "Ver mais").
    if (baldes.size === 1 && !soltos.length) return this.ordenar(ids);
    const grupos: string[] = [];
    for (const [chave, b] of [...baldes].sort((a, b) => b[1].membros.length - a[1].membros.length || a[1].nome.localeCompare(b[1].nome))) {
      if (b.membros.length < MINIMO_DO_GRUPO) {
        soltos.push(...b.membros);
        continue;
      }
      const id = `grupo:${pai.replace(/^grupo:/, "")}|${chave}`;
      this.grupos.set(id, { nome: b.nome, membros: b.membros, pai });
      this.listas.set(id, this.agrupar(id, b.membros, false));
      grupos.push(id);
    }
    return [...this.ordenar(soltos), ...grupos];
  }

  /** O que aparece abaixo de um nó aberto: filhos e grupos de filhos, na ordem da tela. */
  private itens(id: string): string[] {
    let lista = this.listas.get(id);
    if (!lista) {
      const reais = this.reais(id);
      // As partes e os níveis não se agrupam: só os nós de verdade.
      lista = reais.some((x) => !(x in this.arq.nos)) ? reais : this.agrupar(id, reais);
      this.listas.set(id, lista);
    }
    return lista;
  }

  /** O nó abre alguma coisa: filhos na árvore ou, na parte das ligações, as listas de relações. */
  private abre(id: string): boolean {
    return id === LIGAS || id.startsWith("liga:") || this.itens(id).length > 0;
  }

  /** Caminho de nós da árvore, do topo até a entidade (sem os grupos); fora da árvore de agora, só o topo. */
  private caminho(id: string): string[] {
    id = this.noDaArvore(id);
    if (id === TOPO) return [TOPO];
    if (id.startsWith("regiao:")) return [TOPO, id];
    if (id.startsWith("liga:")) return [TOPO, LIGAS, id];
    if (id.startsWith("andar:")) return [TOPO, `regiao:${id.split(":")[1]}`, id];
    const onde = this.lugar.get(id);
    if (!onde || !this.naArvore(id)) return [TOPO];
    const acima: string[] = [];
    for (let x: string | undefined = id; x; x = this.paiDe(x)) acima.unshift(x);
    return [TOPO, `regiao:${onde.parte}`, ...(this.filtro === "tudo" ? [`andar:${onde.parte}:${onde.andar}`] : []), ...acima];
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

  /** O nome de um nível: o do estado ou do município escolhido, se houver, por extenso (há estado e capital de mesmo nome). */
  private nomeDoAndar(andar: Andar): string {
    if (andar === "estados" && this.estado) return this.dados.get(this.estado)?.nome ?? this.nomeDoEnte(this.estado);
    if (andar === "municipios" && this.municipio) return this.dados.get(this.municipio)?.nome ?? t("Município de {nome}", { nome: this.nomeDoEnte(this.municipio) });
    return NOME_ANDAR[andar]();
  }

  private nomeDe(id: string): string {
    if (id === TOPO) return t("Estado brasileiro");
    if (id === LIGAS) return t("Entre os níveis");
    if (id.startsWith("liga:")) return id.slice(5).split(">").map((a) => this.nomeDoAndar(a as Andar)).join(" → ");
    if (id.startsWith("andar:")) return this.nomeDoAndar(id.split(":")[2] as Andar);
    if (id.startsWith("regiao:")) return NOME_PARTE[id.slice(7)]?.() ?? id;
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

  // ---------- Entre os níveis: as relações que cruzam a federação ----------

  /** Os entes de que um nó depende, se ele ou um nó acima dele é de um ente só (próprio dele, ou órgão da União que só age ali). */
  private donosDoRamo(id: string): string[] | undefined {
    for (let x: string | undefined = id; x; x = this.paiNo.get(x)) {
      const no = this.arq.nos[x];
      const donos = no.en ? [no.en] : this.donosPorExcecao.get(x);
      if (donos) return donos;
    }
    return undefined;
  }

  /**
   * As relações entre um órgão, cargo ou objeto de um nível e outro de outro nível, por par de níveis
   * ("União → Estados"). Com um estado escolhido, o órgão próprio aparece no lugar do típico. Ficam de
   * fora as que apontam para um objeto sem nível (uma ação, um ato comum a todos), que não ligam níveis,
   * e as de um órgão que é de um ente só quando esse ente não é o escolhido.
   */
  private pares(): [string, Liga[]][] {
    if (this.ligas) return this.ligas;
    const { nos } = this.arq;
    const porPar = new Map<string, Liga[]>();
    for (const [id, a, b, relacao] of this.arq.rel) {
      if (relacao === "variacao" || !nos[a] || !nos[b]) continue;
      const [na, nb] = [andarDe(nos[a]), andarDe(nos[b])];
      if (na === nb) continue;
      if ((nos[a].t === "objeto" && na === "nacional") || (nos[b].t === "objeto" && nb === "nacional")) continue;
      if (this.filtro !== "tudo" && na !== this.filtro && nb !== this.filtro) continue;
      const [de, para] = [this.troca.get(a) ?? a, this.troca.get(b) ?? b];
      if (!this.lugar.has(de) || !this.lugar.has(para)) continue;
      if ([de, para].some((x) => this.donosDoRamo(x)?.every((e) => e !== this.estado && e !== this.municipio))) continue;
      const par = `${na}>${nb}`;
      porPar.set(par, [...(porPar.get(par) ?? []), { id, de, para, verbo: this.dados.nomeDe("relacao", relacao) }]);
    }
    const ordem = ANDARES.flatMap((a) => ANDARES.filter((b) => b !== a).map((b) => `${a}>${b}`));
    this.ligas = ordem
      .filter((par) => porPar.has(par))
      .map((par) => [par, porPar.get(par)!.sort((x, y) => nos[x.de].n.localeCompare(nos[y.de].n) || nos[x.para].n.localeCompare(nos[y.para].n))] as [string, Liga[]]);
    return this.ligas;
  }

  /** A parte "Entre os níveis": um grupo por par de níveis e, em cada um, uma linha por relação, com as duas pontas para abrir. */
  private ramoDasLigas(): string {
    const pares = this.pares();
    const total = pares.reduce((s, [, l]) => s + l.length, 0);
    const aberto = this.abertos.has(LIGAS);
    const curto = (id: string) => this.arq.nos[id].s ?? this.arq.nos[id].n;
    const ponta = (id: string) => {
      const no = this.arq.nos[id];
      return `<button type="button" class="no-nome ${classeDoPoder(no.p)}${id === this.selecionado ? " sel" : ""}" data-sel="${esc(id)}" aria-current="${id === this.selecionado}" title="${esc(t("Abrir a página"))}"><span class="forma ${formaDoNo(no)}" aria-hidden="true"></span><span class="txt"><span class="nome">${esc(no.n)}</span></span>${PAGINA}</button>`;
    };
    const grupo = ([par, ligas]: [string, Liga[]]) => {
      const id = `liga:${par}`;
      const [a, b] = par.split(">");
      const abertoAqui = this.abertos.has(id);
      const caixa = `<div class="no no-par no-titulo"><button type="button" class="no-nome" data-abrir="${esc(id)}" aria-expanded="${abertoAqui}" title="${esc(this.rotuloAbrir(id, abertoAqui))}"><span class="par-cores" aria-hidden="true"><i class="nv-${a}"></i><i class="nv-${b}"></i></span><span class="txt"><span class="nome">${esc(this.nomeDe(id))}</span></span><span class="n">${numero(ligas.length)}</span><span class="sinal" aria-hidden="true"></span></button></div>`;
      if (!abertoAqui) return `<li class="ramo" data-no="${esc(id)}">${caixa}</li>`;
      const inteiro = this.completos.has(id) || ligas.length <= LIMITE + 1;
      const linhas = (inteiro ? ligas : ligas.slice(0, LIMITE))
        .map((l) => `<li class="ramo"><div class="no no-liga">${ponta(l.de)}<span class="liga-verbo">${esc(l.verbo.toLowerCase())}</span>${ponta(l.para)}</div></li>`)
        .join("");
      const mais = inteiro ? "" : `<li class="ramo"><button type="button" class="no-mais" data-mais="${esc(id)}">${t("Ver mais {n}", { n: ligas.length - LIMITE })}</button></li>`;
      return `<li class="ramo aberto" data-no="${esc(id)}">${caixa}<ul class="filhos">${linhas}${mais}</ul></li>`;
    };
    // Dois exemplos no fechado, de pares diferentes: o leitor vê do que a parte trata.
    const amostra = pares
      .map(([, l]) => l.find((x) => this.arq.nos[x.de].t !== "objeto" && this.arq.nos[x.para].t !== "objeto") ?? l[0])
      .slice(0, 2)
      .map((l) => `${curto(l.de)} ${l.verbo.toLowerCase()} ${curto(l.para)}`)
      .join(" · ");
    const caixa = `<div class="no no-regiao no-ligas no-titulo"><button type="button" class="no-nome" data-abrir="${LIGAS}" aria-expanded="${aberto}" title="${esc(this.rotuloAbrir(LIGAS, aberto))}"><span class="txt"><span class="nome">${esc(this.nomeDe(LIGAS))}</span>${amostra ? `<span class="sub">${esc(amostra)}</span>` : ""}</span><span class="n">${numero(total)}</span><span class="sinal" aria-hidden="true"></span></button></div>`;
    if (!aberto) return `<li class="ramo p-ligas" data-no="${LIGAS}">${caixa}</li>`;
    return `<li class="ramo aberto p-ligas" data-no="${LIGAS}">${caixa}<ul class="filhos">${pares.map(grupo).join("")}</ul></li>`;
  }

  // ---------- Desenho ----------

  private poderDe(id: string): string | undefined {
    if (id.startsWith("regiao:")) return id.slice(7);
    if (id.startsWith("andar:")) return id.split(":")[1];
    const g = this.grupos.get(id);
    if (g) return this.poderDe(g.membros[0]);
    return this.arq.nos[id]?.p;
  }

  private rotuloAbrir(id: string, aberto: boolean): string {
    return aberto ? t("Recolher {nome}", { nome: this.nomeDe(id) }) : t("Mostrar o que há em {nome}", { nome: this.nomeDe(id) });
  }

  private ramo(id: string): string {
    if (id === LIGAS) return this.ramoDasLigas();
    const lista = this.itens(id);
    const aberto = this.abertos.has(id) && lista.length > 0;
    const no = this.arq.nos[id] as NoMapa | undefined;
    const entidade = this.entidadeDe(id);
    const grupo = this.grupos.get(id);
    const ehParte = id.startsWith("regiao:");
    const andar = id.startsWith("andar:") ? (id.split(":")[2] as Andar) : null;
    const cor = classeDoPoder(this.poderDe(id));
    const classes = ["no", cor];
    if (id === TOPO) classes.push("no-topo");
    else if (ehParte) classes.push("no-regiao");
    else if (andar) classes.push("no-andar", `nv-${andar}`);
    else if (grupo) classes.push("no-grupo");
    // Uma parte sem nada no nível filtrado fica, vazada: a falta também informa (o município não tem Judiciário).
    const vazio = ehParte && !lista.length;
    if (vazio) classes.push("vazio");
    // A forma diz o que a caixa faz: com moldura, é uma entidade e abre a página dela; faixa cheia sem
    // moldura, é um título que abre e fecha o ramo. O topo e a parte vazia não fazem nada e não são nem uma nem outra.
    if (entidade) classes.push("no-pagina");
    else if (id !== TOPO && lista.length) classes.push("no-titulo");
    // Vazado: estrutura típica, igual em todo estado ou município. Cheio: órgão de um ente de verdade.
    const nivel = no ? this.lugar.get(id)?.andar : undefined;
    const tipico = !!no && (nivel === "estados" || nivel === "municipios") && !no.en && !this.trocaDe.has(id) && !this.donosPorExcecao.has(id);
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
    else if (ehParte || andar) {
      const parte = id.split(":")[1];
      // Na árvore inteira, a parte se apresenta pelos órgãos do Início; num nível, pelos primeiros dele.
      const amostra = ehParte && this.filtro === "tudo" ? (this.previa.get(parte) ?? []).filter((x) => this.lugar.has(x)) : this.ordenar(andar ? this.altosDe(parte, andar) : this.reais(id));
      const nomes = amostra.filter((x) => x !== entidade).slice(0, 3).map((x) => this.arq.nos[x].s ?? this.arq.nos[x].n);
      sub = nomes.join(" · ") || (vazio ? t("Este site não traz nada neste nível") : parte === "objetos" ? t("Atos, leis e contas sobre os quais os órgãos agem") : "");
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
    const marca = id === TOPO || ehParte || andar || grupo ? "" : `<span class="forma ${no ? formaDoNo(no) : "m-orgao"}${tipico ? " tipica" : ""}" aria-hidden="true"></span>`;

    const n = ehParte || andar || id === TOPO ? this.quantosDentro(id) : this.reais(id).length;
    const rotuloAbrir = this.rotuloAbrir(id, aberto);
    const abrir = lista.length && id !== TOPO ? `<button type="button" class="no-abrir" data-abrir="${esc(id)}" aria-expanded="${aberto}" aria-label="${esc(rotuloAbrir)}" title="${esc(rotuloAbrir)}"><span class="n">${numero(n)}</span><span class="sinal" aria-hidden="true"></span></button>` : "";
    // Com entidade, o nome abre a página dela e o botão ao lado abre o ramo; sem entidade (parte, nível, grupo), a caixa inteira abre o ramo.
    const caixa = entidade
      ? `<div class="${classes.join(" ")}"><button type="button" class="no-nome" data-sel="${esc(entidade)}" aria-current="${entidade === this.selecionado}" title="${esc(t("Abrir a página"))}">${marca}${texto}${PAGINA}</button>${abrir}</div>`
      : id === TOPO || !lista.length
        ? `<div class="${classes.join(" ")}"><span class="no-nome">${marca}${texto}</span></div>`
        : `<div class="${classes.join(" ")}"><button type="button" class="no-nome" data-abrir="${esc(id)}" aria-expanded="${aberto}" title="${esc(rotuloAbrir)}">${marca}${texto}<span class="n">${numero(n)}</span><span class="sinal" aria-hidden="true"></span></button></div>`;
    // A cor vai também no ramo: os fios que chegam à caixa são desenhados nele.
    if (!aberto) return `<li class="ramo ${cor}" data-no="${esc(id)}">${caixa}</li>`;

    // "Ver mais" só corta listas de irmãos soltos; uma lista já agrupada por tipo aparece inteira, para nenhum tipo ficar escondido.
    const inteiro = this.completos.has(id) || lista.length <= LIMITE + 1 || lista.some((x) => this.grupos.has(x));
    const visiveis = inteiro ? lista : lista.slice(0, LIMITE);
    const mais = inteiro ? "" : `<li class="ramo"><button type="button" class="no-mais" data-mais="${esc(id)}">${t("Ver mais {n}", { n: lista.length - LIMITE })}</button></li>`;
    return `<li class="ramo aberto ${cor}" data-no="${esc(id)}">${caixa}<ul class="filhos">${visiveis.map((f) => this.ramo(f)).join("")}${mais}</ul></li>`;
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
    this.desenharBarra();
    this.desenharTrilha();
    if (ramoAtivo) {
      const caixa = this.el.querySelector<HTMLElement>(`[data-no="${CSS.escape(ramoAtivo)}"] > .no`);
      (caixa?.querySelector<HTMLElement>(eraAbrir ? ".no-abrir" : "button") ?? caixa?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    }
  }

  /** O caminho da seleção (ou da raiz) no alto; cada passo mostra a árvore só daquela parte. */
  private desenharTrilha() {
    const alvo = this.selecionado && this.naArvore(this.selecionado) ? this.selecionado : this.raiz !== TOPO ? (this.entidadeDe(this.raiz) ?? this.raiz) : this.selecionado && this.parteDoOrgao.has(this.selecionado) ? this.selecionado : null;
    if (!alvo) {
      this.trilha.innerHTML = "";
      return;
    }
    const passos = this.caminho(alvo);
    const ultimo = passos[passos.length - 1];
    const link = (id: string) => `<a class="link" href="#/mapa" data-raiz="${esc(id)}"${id === this.raiz ? ' aria-current="true"' : ""}>${esc(this.nomeDe(id))}</a>`;
    const itens = passos.slice(0, -1).map(link);
    itens.push(`<span class="atual">${esc(this.nomeDe(ultimo))}</span>`);
    const soEsta = ultimo !== this.raiz && this.abre(ultimo) ? ` <a class="link so-esta" href="#/mapa" data-raiz="${esc(ultimo)}">${t("Ver só esta parte")}</a>` : "";
    this.trilha.innerHTML = itens.join(` <span class="sep" aria-hidden="true">›</span> `) + soEsta;
  }

  /**
   * Mostra a árvore a partir de uma raiz (sem raiz, o Estado inteiro) e a seleção nela, com o estado
   * ou município escolhido (se houver) e o nível filtrado (sem ele, todos).
   */
  mostrar(raizPedida: string | null, selecionado: string | null, centralizar = false, entePedido: string | null = null, andarPedido: string | null = null) {
    if (selecionado && !this.ehNo(selecionado)) selecionado = null;
    // Endereços antigos: "Estados e municípios" era uma parte da árvore.
    if (raizPedida === "regiao:entes") {
      raizPedida = null;
      andarPedido ??= entePedido && this.ehMunicipio(entePedido) ? "municipios" : "estados";
    }
    // O ente: o pedido (se existe). Uma seleção que não aparece com ele decide: vale o dono dela.
    const ente = entePedido && (this.ehMunicipio(entePedido) || (/^ente:[a-z]{2}$/.test(entePedido) && this.dados.get(entePedido)?.tipo === "ente")) ? entePedido : null;
    let mudouEnte = this.definirEnte(ente);
    if (selecionado && !this.lugar.has(selecionado) && !this.parteDoOrgao.has(selecionado)) mudouEnte = this.definirEnte(this.arq.nos[selecionado].en ?? null) || mudouEnte;
    // O nível: o pedido. Uma seleção de outro nível, vinda de fora da árvore, leva o filtro ao nível dela;
    // tocada numa linha de "Entre os níveis", abre a página sem mexer na árvore.
    let filtro: Filtro = ehFiltro(andarPedido) ? andarPedido : "tudo";
    const onde = selecionado ? this.lugar.get(selecionado) : undefined;
    if (onde && filtro !== "tudo" && onde.andar !== filtro && !this.el.querySelector(`[data-sel="${CSS.escape(selecionado!)}"]`)) filtro = onde.andar;
    const mudouFiltro = filtro !== this.filtro;
    if (mudouFiltro) {
      this.filtro = filtro;
      this.limparListas();
    }
    if (mudouEnte && this.ente) this.revelarProprios();
    let raiz = raizPedida ? this.noDaArvore(raizPedida) : TOPO;
    if (raiz !== TOPO && (!this.existe(raiz) || !this.abre(raiz))) raiz = TOPO;
    if (selecionado && this.naArvore(selecionado) && !this.caminho(selecionado).includes(raiz)) raiz = TOPO;
    const mudou = raiz !== this.raiz || selecionado !== this.selecionado || mudouEnte || mudouFiltro;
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
    if (abrir) {
      this.abertos.add(id);
      // Um ramo com um filho só abre junto com ele: poupa um toque.
      for (let x = id; ; ) {
        const lista = this.itens(x);
        if (lista.length !== 1 || !this.itens(lista[0]).length) break;
        x = lista[0];
        this.abertos.add(x);
      }
    } else this.abertos.delete(id);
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
    else if (d.sel) this.eventos.ir(d.sel, this.raiz === TOPO ? null : this.raiz, this.ente, this.filtro);
  }

  /** Setas: para baixo e para cima andam pelos nós à vista; para a direita abre o ramo; para a esquerda fecha ou sobe ao pai. */
  private teclar(ev: KeyboardEvent) {
    if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(ev.key)) return;
    const botao = (ev.target as HTMLElement).closest<HTMLElement>(".no button");
    const ramo = botao?.closest<HTMLElement>(".ramo");
    if (!botao || !ramo) return;
    ev.preventDefault();
    const id = ramo.dataset.no;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      const todos = [...this.el.querySelectorAll<HTMLElement>(".no-nome:is(button), .no-mais")];
      const i = todos.indexOf(botao.classList.contains("no-nome") ? botao : ramo.querySelector<HTMLElement>(".no-nome")!);
      todos[i + (ev.key === "ArrowDown" ? 1 : -1)]?.focus();
    } else if (ev.key === "ArrowRight") {
      if (!id || !this.abre(id)) return;
      if (!this.abertos.has(id)) this.alternar(id);
      else ramo.querySelector<HTMLElement>(":scope > .filhos button")?.focus();
    } else if (id && this.abertos.has(id) && this.abre(id) && id !== this.raiz) this.alternar(id);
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
