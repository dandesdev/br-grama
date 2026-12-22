// Dados do site: o núcleo, os arquivos de página e o grafo inteiro (gerados no build), e as consultas sobre eles.
import { vigenteEm } from "../../scripts/lib/vigencia.ts";
import { LOCALE, emIngles, idioma, pacote, t, type PacoteIdioma } from "./i18n.ts";

export interface Vigencia { de: string | null; ate: string | null; incerta?: boolean; nota?: string }
export interface FonteRef { ref: string; dispositivo?: string | null; nota?: string }
export interface Link { titulo: string; url: string }

export interface Entidade {
  id: string;
  tipo: string;
  nome: string;
  /** Nome original em português, quando a interface está em outro idioma (D66). */
  nome_pt?: string;
  sigla?: string;
  resumo?: string;
  detalhes?: string;
  vigencia: Vigencia;
  fontes?: FonteRef[];
  campos?: Record<string, { fontes?: FonteRef[]; confianca?: string; nota?: string }>;
  confianca: string;
  mais_informacoes?: Link[];
  [campo: string]: unknown;
}

export interface Etapa {
  id: string;
  atores: string[];
  /** Pasta de cada ator que é cargo agregado (D42), preenchida pelo build. */
  atores_exercicio?: Record<string, string>;
  acao: string;
  detalhes?: string;
  tipo_etapa?: string;
  prazo?: Prazo;
  quorum?: Quorum;
  fontes: FonteRef[];
  remete_a?: string;
  /** Ocorrências da etapa em 2026 e 2027 (D55). */
  datas?: { de: string; ate?: string; nota?: string }[];
  seguintes: { para: string; quando?: string | null }[];
}

export interface Regime {
  id: string;
  nome: string;
  resumo: string;
  detalhes?: string;
  quem_aciona?: string[];
  fontes: FonteRef[];
  efeitos: { etapa: string; prazo?: Prazo; nota?: string }[];
}

export interface Termo { nome: string; definicao: string }
export interface Quorum { regra: string; votacao?: string; nota?: string }
export interface Prazo { texto: string; valor?: number; unidade?: string; conta_de?: string; efeito?: string }

export interface Caixa { x: number; y: number; w: number; h: number }

export interface Grafo {
  data_referencia: string;
  vocabularios: {
    relacoes: Record<string, Termo & { grupo: string }>;
    tipos_orgao: Record<string, Termo>;
    gerais: Record<string, Record<string, Termo>>;
  };
  regioes: Record<string, Caixa>;
  regiao_de: Record<string, string>;
  layout: Record<string, Caixa>;
  entidades: Record<string, Entidade>;
  cobertura?: Cobertura;
}

export const GRUPOS_RELACAO: Record<string, string> = {
  estrutura: t("Estrutura"),
  pessoas: t("Escolha de pessoas"),
  normas: t("Normas"),
  controle: t("Controle"),
  "poderes-administrativos": t("Poderes administrativos"),
  recursos: t("Recursos"),
  representacao: t("Representação"),
  competencias: t("Competências"),
};

export const NOMES_TIPO: Record<string, string> = {
  ente: t("Ente federativo"),
  orgao: t("Órgão"),
  cargo: t("Cargo"),
  pessoa: t("Pessoa"),
  norma: t("Norma"),
  fonte: t("Fonte"),
  relacao: t("Relação"),
  processo: t("Processo"),
  objeto: t("Objeto de competência"),
  aviso: t("Aviso"),
  variacao: t("Variação"),
  metrica: t("Métrica"),
  fluxo: t("Fluxo de recursos"),
  estrutura: t("Estrutura interna (SIORG)"),
};

export interface ValoresOrcamento {
  pagamentos_totais: number;
  despesas_pagas?: number;
  restos_a_pagar_pagos?: number;
  pagamentos_primarios?: number;
  pagamentos_financeiros?: number;
  dotacao_inicial?: number;
  dotacao_atualizada?: number;
}

// ---------- Fontes de dados (D70) ----------
// Todas as consultas do site passam por estas primitivas. A fonte completa responde a partir do grafo
// inteiro; a parcial, a partir do núcleo e dos arquivos de página já baixados. No build, uma fonte que
// grava (scripts/paginas.ts) registra o que cada página consulta: é isso que vai no arquivo dela.

/** Processo em que uma entidade age (número de etapas) ou que a produz. */
export interface ProcessoCom { id: string; etapas: number; produz: boolean }

export interface Fonte {
  get(id: string): Entidade | undefined;
  /** Entidades de um tipo em vigor na data de referência. */
  todasDoTipo(tipo: string): Entidade[];
  saindo(id: string): Entidade[];
  chegando(id: string): Entidade[];
  /** Relações "ocupa" exercidas no órgão (cargo agregado, D42). */
  titulares(orgaoId: string): Entidade[];
  avisos(id: string): Entidade[];
  cargos(orgaoId: string): Entidade[];
  serieOrcamento(id: string): Entidade[];
  serieFluxo(relacaoId: string): Entidade[];
  orcamento(id: string): Entidade | undefined;
  fluxo(relacaoId: string): Entidade | undefined;
  estrutura(id: string): Entidade | undefined;
  ehNo(id: string): boolean;
  processosCom(id: string): ProcessoCom[];
  variacoesDe(id: string): Entidade[];
}

/** Nomes das primitivas, na ordem da interface: a gravação e a reprodução usam a mesma lista. */
export const PRIMITIVAS = ["todasDoTipo", "saindo", "chegando", "titulares", "avisos", "cargos", "serieOrcamento", "serieFluxo", "orcamento", "fluxo", "estrutura", "ehNo", "processosCom", "variacoesDe"] as const;
export type Primitiva = (typeof PRIMITIVAS)[number];

/** Nó do mapa que melhor representa uma entidade (pessoa → cargo que ocupa; relação → origem). */
function noDe(f: Fonte, id: string): string | undefined {
  if (f.ehNo(id)) return id;
  const e = f.get(id);
  if (!e) return undefined;
  if (e.tipo === "pessoa") {
    const ocupa = f.saindo(id).find((r) => r.relacao === "ocupa");
    return ocupa ? noDe(f, ocupa.para as string) : undefined;
  }
  if (e.tipo === "relacao") return noDe(f, e.de as string);
  if (e.tipo === "variacao") return noDe(f, (e.instancia as string) ?? (e.difere_de as string));
  return undefined;
}

/** O grafo inteiro, com índices montados uma vez (D69). */
export class FonteCompleta implements Fonte {
  private porAlvo = new Map<string, Entidade[]>();
  private porOrigem = new Map<string, Entidade[]>();
  private orcamentos = new Map<string, Entidade>();
  private fluxos = new Map<string, Entidade>();
  private estruturas = new Map<string, Entidade>();
  private porTipo = new Map<string, Entidade[]>();
  private seriesOrcamento = new Map<string, Entidade[]>();
  private seriesFluxo = new Map<string, Entidade[]>();
  private titularesPorOrgao = new Map<string, Entidade[]>();
  private avisosPorAlvo = new Map<string, Entidade[]>();
  private cargosPorOrgao = new Map<string, Entidade[]>();
  /** Último exercício fechado antes da data de referência (D26). */
  readonly exercicio: number | null;

  constructor(readonly grafo: Grafo) {
    const data = grafo.data_referencia;
    // Métricas e fluxos valem para o ano medido, não para a data de referência: o retrato usa o
    // último ano fechado (D26, D45).
    const ano = Number(data.slice(0, 4));
    const ultimo = (mapa: Map<string, Entidade>, chave: string, e: Entidade) => {
      const atual = mapa.get(chave);
      if ((e.exercicio as number) < ano && (!atual || (atual.exercicio as number) < (e.exercicio as number))) mapa.set(chave, e);
    };
    const juntar = (mapa: Map<string, Entidade[]>, chave: string, e: Entidade) => {
      const lista = mapa.get(chave);
      if (lista) lista.push(e);
      else mapa.set(chave, [e]);
    };
    for (const e of Object.values(grafo.entidades)) {
      if (e.tipo === "metrica" && e.medida === "orcamento-executado") {
        ultimo(this.orcamentos, e.de as string, e);
        if ((e.exercicio as number) < ano) juntar(this.seriesOrcamento, e.de as string, e);
      }
      if (e.tipo === "fluxo") {
        ultimo(this.fluxos, e.repasse as string, e);
        if ((e.exercicio as number) < ano) juntar(this.seriesFluxo, e.repasse as string, e);
      }
      if (e.tipo === "estrutura") this.estruturas.set(e.de as string, e);
      if (!vigenteEm(e, data)) continue;
      juntar(this.porTipo, e.tipo, e);
      if (e.tipo === "relacao") {
        juntar(this.porOrigem, e.de as string, e);
        juntar(this.porAlvo, e.para as string, e);
        if (e.relacao === "ocupa" && e.orgao_exercicio) juntar(this.titularesPorOrgao, e.orgao_exercicio as string, e);
      }
      if (e.tipo === "aviso") for (const alvo of e.afeta as string[]) juntar(this.avisosPorAlvo, alvo, e);
      if (e.tipo === "cargo") juntar(this.cargosPorOrgao, e.orgao as string, e);
    }
    const porExercicio = (a: Entidade, b: Entidade) => (a.exercicio as number) - (b.exercicio as number);
    for (const serie of [...this.seriesOrcamento.values(), ...this.seriesFluxo.values()]) serie.sort(porExercicio);
    this.exercicio = Math.max(0, ...[...this.orcamentos.values()].map((m) => m.exercicio as number)) || null;
  }

  get(id: string) {
    return this.grafo.entidades[id];
  }
  todasDoTipo(tipo: string) {
    return this.porTipo.get(tipo) ?? [];
  }
  saindo(id: string) {
    return this.porOrigem.get(id) ?? [];
  }
  chegando(id: string) {
    return this.porAlvo.get(id) ?? [];
  }
  titulares(orgaoId: string) {
    return this.titularesPorOrgao.get(orgaoId) ?? [];
  }
  avisos(id: string) {
    return this.avisosPorAlvo.get(id) ?? [];
  }
  cargos(orgaoId: string) {
    return this.cargosPorOrgao.get(orgaoId) ?? [];
  }
  serieOrcamento(id: string) {
    return this.seriesOrcamento.get(id) ?? [];
  }
  serieFluxo(relacaoId: string) {
    return this.seriesFluxo.get(relacaoId) ?? [];
  }
  orcamento(id: string) {
    return this.orcamentos.get(id);
  }
  fluxo(relacaoId: string) {
    return this.fluxos.get(relacaoId);
  }
  estrutura(id: string) {
    return this.estruturas.get(id);
  }
  ehNo(id: string) {
    return id in this.grafo.layout && !!this.grafo.regiao_de[id];
  }
  processosCom(id: string): ProcessoCom[] {
    const itens: ProcessoCom[] = [];
    for (const p of this.todasDoTipo("processo")) {
      const etapas = (p.etapas as Etapa[]).filter((et) => et.atores.some((a) => a === id || noDe(this, a) === id)).length;
      if (etapas || p.produz === id) itens.push({ id: p.id, etapas, produz: p.produz === id });
    }
    return itens;
  }
  variacoesDe(id: string) {
    return this.todasDoTipo("variacao").filter((v) => v.difere_de === id || v.instancia === id);
  }
  todosOrcamentos() {
    return [...this.orcamentos.values()];
  }
  todosFluxos() {
    return [...this.fluxos.values()];
  }
}

/** Chaves de ordem da busca (D68): [destaque, arquétipo, profundidade, relações]. */
export type ChavesBusca = [number, number, number, number];

/** Registro de uma entidade no núcleo: o bastante para um link, a busca e o Início (D70); b = chaves da busca. */
export type Registro = Pick<Entidade, "id" | "tipo" | "nome"> & Partial<Entidade> & { b?: ChavesBusca };

/** O que um arquivo de página traz: as entidades (só os campos que a página lê) e as respostas das primitivas. */
export interface ArquivoPagina {
  e: Record<string, Partial<Entidade>>;
  r: Record<string, unknown>;
}

/** Chave de uma resposta gravada: "saindo|org:stf". */
export const chaveResposta = (metodo: string, arg: string) => `${metodo}|${arg}`;

/** O núcleo mais os arquivos de página já baixados. Sem a resposta, devolve vazio (e avisa, se estrito). */
export class FonteParcial implements Fonte {
  private entidades = new Map<string, Entidade>();
  private respostas = new Map<string, unknown>();
  /** Na conferência do build, uma consulta sem resposta é erro; no site, só não mostra. */
  faltas: string[] = [];

  constructor(registros: Registro[]) {
    for (const r of registros) this.entidades.set(r.id, { ...r } as Entidade);
  }

  /** Junta um arquivo de página: campos novos entram no objeto que já existe (get devolve sempre o mesmo). */
  juntar(arquivo: ArquivoPagina) {
    for (const [id, campos] of Object.entries(arquivo.e)) {
      const atual = this.entidades.get(id);
      if (atual) Object.assign(atual, campos);
      else this.entidades.set(id, { id, ...campos } as Entidade);
    }
    for (const [k, v] of Object.entries(arquivo.r)) this.respostas.set(k, v);
  }

  private resposta<T>(metodo: Primitiva, arg: string, vazio: T): T {
    const k = chaveResposta(metodo, arg);
    if (this.respostas.has(k)) return this.respostas.get(k) as T;
    this.faltas.push(k);
    return vazio;
  }
  private lista(metodo: Primitiva, arg: string): Entidade[] {
    return this.resposta<string[]>(metodo, arg, []).map((id) => this.get(id)!).filter(Boolean);
  }
  private uma(metodo: Primitiva, arg: string): Entidade | undefined {
    const id = this.resposta<string | null>(metodo, arg, null);
    return id ? this.get(id) : undefined;
  }

  get(id: string) {
    return this.entidades.get(id);
  }
  todasDoTipo(tipo: string) {
    return this.lista("todasDoTipo", tipo);
  }
  saindo(id: string) {
    return this.lista("saindo", id);
  }
  chegando(id: string) {
    return this.lista("chegando", id);
  }
  titulares(orgaoId: string) {
    return this.lista("titulares", orgaoId);
  }
  avisos(id: string) {
    return this.lista("avisos", id);
  }
  cargos(orgaoId: string) {
    return this.lista("cargos", orgaoId);
  }
  serieOrcamento(id: string) {
    return this.lista("serieOrcamento", id);
  }
  serieFluxo(relacaoId: string) {
    return this.lista("serieFluxo", relacaoId);
  }
  orcamento(id: string) {
    return this.uma("orcamento", id);
  }
  fluxo(relacaoId: string) {
    return this.uma("fluxo", relacaoId);
  }
  estrutura(id: string) {
    return this.uma("estrutura", id);
  }
  ehNo(id: string) {
    return this.resposta("ehNo", id, false);
  }
  processosCom(id: string) {
    return this.resposta<ProcessoCom[]>("processosCom", id, []);
  }
  variacoesDe(id: string) {
    return this.lista("variacoesDe", id);
  }
}

/** Informações gerais que vêm no núcleo e, no modo completo, do grafo. */
export interface Geral {
  data_referencia: string;
  vocabularios: Grafo["vocabularios"];
  cobertura?: Cobertura;
  contagens: Record<string, number>;
  exercicio: number | null;
  /** Quantos órgãos, cargos e objetos o organograma tem em cada parte (região), para o Início (D77). */
  partes?: Record<string, number>;
  /** O que cada Poder federal pagou no último ano fechado, para o gráfico do Início (D84). */
  pago?: { ano: number; partes: Record<string, number> };
}

/** Os órgãos cujo orçamento soma em cada coluna de "dinheiro por Poder" (D48): [id, Poder]. */
export const ORCAMENTO_POR_PODER: [string, string][] = [
  ["org:poder-executivo-federal", "executivo"],
  ["org:poder-judiciario", "judiciario"],
  ["org:poder-legislativo-federal", "legislativo"],
  ["org:ministerio-publico-da-uniao", "funcoes"],
  ["org:dpu", "funcoes"],
  ["org:cnmp", "funcoes"],
];

export interface Cobertura { cf: string | null; adct: string | null; leis: number; artigos_leis: number | null; leis_pct: string | null; verificadas?: number; total_entidades?: number }

/** Núcleo do site (D70): o build atual, as informações gerais, os registros e as chaves da busca. */
export interface Nucleo extends Geral {
  build: string;
  registros: Registro[];
}

export function contagens(entidades: Iterable<Entidade>): Record<string, number> {
  const c: Record<string, number> = {};
  for (const e of entidades) c[e.tipo] = (c[e.tipo] ?? 0) + 1;
  return c;
}

export class Dados {
  readonly data: string;
  readonly exercicio: number | null;
  readonly cobertura?: Cobertura;
  readonly contagens: Record<string, number>;
  readonly partes: Record<string, number>;
  readonly pago?: { ano: number; partes: Record<string, number> };
  private vocabularios: Grafo["vocabularios"];
  /** O grafo inteiro, quando já carregado (o mapa e as abas de vistas precisam dele). */
  grafo: Grafo | null = null;
  completa: FonteCompleta | null = null;

  constructor(
    private fonte: Fonte,
    geral: Geral,
    /** Registros do núcleo (links, busca, Início); vazio quando os dados vêm do grafo inteiro. */
    readonly registros: Registro[] = [],
  ) {
    this.data = geral.data_referencia;
    this.exercicio = geral.exercicio;
    this.cobertura = geral.cobertura;
    this.contagens = geral.contagens;
    this.partes = geral.partes ?? {};
    this.pago = geral.pago;
    this.vocabularios = geral.vocabularios;
    if (fonte instanceof FonteCompleta) this.usarGrafo(fonte);
  }

  static doGrafo(grafo: Grafo): Dados {
    const f = new FonteCompleta(grafo);
    return new Dados(f, { data_referencia: grafo.data_referencia, vocabularios: grafo.vocabularios, cobertura: grafo.cobertura, contagens: contagens(Object.values(grafo.entidades)), exercicio: f.exercicio });
  }

  /** Passa a responder pelo grafo inteiro (ao abrir o mapa ou uma aba de vista). */
  usarGrafo(f: FonteCompleta) {
    this.fonte = f;
    this.completa = f;
    this.grafo = f.grafo;
    this.vocabularios = f.grafo.vocabularios;
  }

  /** Troca a fonte (a gravação do build usa isto). */
  trocarFonte(f: Fonte) {
    this.fonte = f;
  }

  get(id: string): Entidade | undefined {
    return this.fonte.get(id);
  }

  /** Entidades de um tipo, em vigor na data de referência. */
  todas(tipo: string): Entidade[] {
    return this.fonte.todasDoTipo(tipo);
  }

  /** Registros do núcleo de um tipo (listas e Início); sem núcleo, as entidades do grafo. */
  registrosDo(tipo: string): Entidade[] {
    return this.registros.length ? (this.registros.filter((r) => r.tipo === tipo).map((r) => this.get(r.id)!) as Entidade[]) : this.todas(tipo);
  }

  /** Cargos de um órgão, em vigor na data de referência. */
  cargosDe(orgaoId: string): Entidade[] {
    return this.fonte.cargos(orgaoId);
  }

  vigente(x: { vigencia?: Vigencia }): boolean {
    return vigenteEm(x, this.data);
  }

  ehNo(id: string): boolean {
    return this.fonte.ehNo(id);
  }

  relacoesSaindo(id: string): Entidade[] {
    return this.fonte.saindo(id);
  }

  relacoesChegando(id: string): Entidade[] {
    return this.fonte.chegando(id);
  }

  /** Quem ocupa o cargo na data de referência, com o partido vigente. */
  ocupantes(cargoId: string): { pessoa: Entidade; partido?: Entidade; orgao?: Entidade; interino: boolean }[] {
    return this.relacoesChegando(cargoId)
      .filter((r) => r.relacao === "ocupa")
      .map((r) => ({ pessoa: this.get(r.de as string), orgao: r.orgao_exercicio ? this.get(r.orgao_exercicio as string) : undefined, interino: r.interino === true }))
      .filter((o): o is { pessoa: Entidade; orgao: Entidade | undefined; interino: boolean } => !!o.pessoa)
      .map(({ pessoa, orgao, interino }) => {
        const filiacoes = (pessoa.filiacoes as { partido: string; vigencia: Vigencia }[] | undefined) ?? [];
        const f = filiacoes.find((x) => vigenteEm(x, this.data));
        return { pessoa, partido: f ? this.get(f.partido) : undefined, orgao, interino };
      });
  }

  /** Quem exerce um cargo agregado neste órgão (ex.: o ministro de uma pasta). */
  titularesEm(orgaoId: string): { pessoa: Entidade; cargo: Entidade }[] {
    return this.fonte
      .titulares(orgaoId)
      .map((r) => ({ pessoa: this.get(r.de as string), cargo: this.get(r.para as string) }))
      .filter((t): t is { pessoa: Entidade; cargo: Entidade } => !!t.pessoa && !!t.cargo);
  }

  /** Orçamento executado da entidade no último ano fechado, se ela tiver unidade orçamentária própria. */
  orcamentoDe(id: string): Entidade | undefined {
    return this.fonte.orcamento(id);
  }

  /** Série do orçamento executado da entidade, do exercício mais antigo ao último fechado (D57). */
  serieOrcamento(id: string): Entidade[] {
    return this.fonte.serieOrcamento(id);
  }

  /** Série dos valores pagos por uma relação repassa-recursos (D57). */
  serieFluxo(relacaoId: string): Entidade[] {
    return this.fonte.serieFluxo(relacaoId);
  }

  /** Árvore de unidades internas do órgão no SIORG (D62), se houver. */
  estruturaDe(id: string): Entidade | undefined {
    return this.fonte.estrutura(id);
  }

  /** Valores pagos no último ano fechado por uma relação repassa-recursos. */
  fluxoDe(relacaoId: string): Entidade | undefined {
    return this.fonte.fluxo(relacaoId);
  }

  /** Só com o grafo inteiro (aba Dinheiro e camada Orçamento do mapa). */
  todosOrcamentos(): Entidade[] {
    return this.completa?.todosOrcamentos() ?? [];
  }

  todosFluxos(): Entidade[] {
    return this.completa?.todosFluxos() ?? [];
  }

  /** Avisos (lacunas e divergências das fontes) que apontam para a entidade. */
  avisosDe(id: string): Entidade[] {
    return this.fonte.avisos(id);
  }

  /** Processos em que a entidade age, ou que a produzem. */
  processosCom(id: string): ProcessoCom[] {
    return this.fonte.processosCom(id);
  }

  /** Exceções (D05) a esta entidade, ou das quais ela é a instância. */
  variacoesDe(id: string): Entidade[] {
    return this.fonte.variacoesDe(id);
  }

  /** Nó do mapa que melhor representa uma entidade (pessoa → cargo que ocupa; relação → origem). */
  noDe(id: string): string | undefined {
    return noDe(this.fonte, id);
  }

  termo(vocab: string, valor: string): Termo | undefined {
    if (vocab === "relacao") return this.vocabularios.relacoes[valor];
    if (vocab === "tipo_orgao") return this.vocabularios.tipos_orgao[valor];
    return this.vocabularios.gerais[vocab]?.[valor];
  }

  definicao(vocab: string, valor: string): string | undefined {
    return this.termo(vocab, valor)?.definicao;
  }

  /** Nome legível de um termo de vocabulário (com acentos); cai no próprio valor se não houver. */
  nomeDe(vocab: string, valor: string): string {
    return this.termo(vocab, valor)?.nome ?? valor;
  }

  grupoDe(relacao: string): string {
    return this.vocabularios.relacoes[relacao]?.grupo ?? "estrutura";
  }
}

// ---------- Carga (D70) ----------
// dados/nucleo.json (ou nucleo-en.json) vem sempre revalidado e diz qual é o build atual; o resto mora
// em dados/<build>/: o grafo inteiro, as traduções e um arquivo por página (e/<id com ~ no lugar de :>.json).

/** Pedidos que index.html já começou antes do JavaScript chegar (mesmas opções, para não pedir duas vezes). */
const pedidosAntecipados = (globalThis as { brGramaPedidos?: Record<string, Promise<Response>> }).brGramaPedidos ?? {};

async function buscarJson<T>(url: string, opcoes?: RequestInit): Promise<T> {
  const resp = await (pedidosAntecipados[url] ?? fetch(url, opcoes));
  delete pedidosAntecipados[url];
  // Servidores que devolvem a página inicial para qualquer endereço (vite preview) contam como 404.
  if (resp.ok && !(resp.headers.get("content-type") ?? "").includes("json")) throw Object.assign(new Error(t("Não foi possível carregar os dados ({status}).", { status: 404 })), { status: 404 });
  if (!resp.ok) throw Object.assign(new Error(t("Não foi possível carregar os dados ({status}).", { status: resp.status })), { status: resp.status });
  return (await resp.json()) as T;
}

export const urlNucleo = () => `./dados/${emIngles ? "nucleo-en" : "nucleo"}.json`;
export const arquivoDaPagina = (id: string) => `e/${id.replaceAll(":", "~")}.json`;

/** Dados do site: começa com o núcleo; páginas e o grafo inteiro chegam sob demanda. */
export class Carga {
  private paginas = new Map<string, Promise<boolean>>();
  private tudo: Promise<void> | null = null;
  private extras: Promise<ExtrasBusca> | null = null;

  private constructor(
    readonly dados: Dados,
    private parcial: FonteParcial,
    private build: string,
  ) {}

  static async iniciar(): Promise<Carga> {
    const nucleo = await buscarJson<Nucleo>(urlNucleo(), { cache: "no-cache" });
    const parcial = new FonteParcial(nucleo.registros);
    const dados = new Dados(parcial, nucleo, nucleo.registros);
    return new Carga(dados, parcial, nucleo.build);
  }

  private base() {
    return `./dados/${this.build}`;
  }

  /** A página já pode ser mostrada sem esperar a rede? */
  pronta(id: string): boolean {
    return !!this.dados.completa || this.paginasProntas.has(id);
  }
  private paginasProntas = new Set<string>();

  /**
   * Baixa o arquivo da página, uma vez. Devolve false se ele não existe neste build (id antigo ou errado).
   * Num 404, confere se o site mudou de build (deploy novo com a página aberta): se mudou, recarrega uma vez.
   */
  garantir(id: string): Promise<boolean> {
    if (this.pronta(id)) return Promise.resolve(true);
    let p = this.paginas.get(id);
    if (!p) {
      p = buscarJson<ArquivoPagina>(`${this.base()}/${idioma}/${arquivoDaPagina(id)}`)
        .then((arq) => {
          this.parcial.juntar(arq);
          this.paginasProntas.add(id);
          return true;
        })
        .catch(async (erro: Error & { status?: number }) => {
          this.paginas.delete(id); // um novo pedido tenta de novo
          if (erro.status !== 404) throw erro;
          await this.conferirBuild();
          return false;
        });
      this.paginas.set(id, p);
    }
    return p;
  }

  /** Recarrega a página, no máximo uma vez por build, se o núcleo publicado for de outro build (D67, mudança 19). */
  private async conferirBuild() {
    const atual = await buscarJson<Nucleo>(urlNucleo(), { cache: "no-cache" }).catch(() => null);
    if (!atual || atual.build === this.build) return;
    const chave = `br-grama:recarregou:${atual.build}`;
    try {
      if (sessionStorage.getItem(chave)) return;
      sessionStorage.setItem(chave, "1");
    } catch {
      return;
    }
    location.reload();
    await new Promise(() => {}); // a página vai recarregar
  }

  /** O grafo inteiro (mapa, fluxo, Competências, Dinheiro, Calendário). */
  garantirTudo(): Promise<void> {
    this.tudo ??= Promise.all([buscarJson<Grafo>(`${this.base()}/grafo.json`), emIngles ? buscarJson<PacoteIdioma>(`${this.base()}/en.json`) : null])
      .then(([grafo, en]) => {
        if (en) aplicarTraducao(grafo, en);
        this.dados.usarGrafo(new FonteCompleta(grafo));
      })
      .catch((erro) => {
        this.tudo = null;
        throw erro;
      });
    return this.tudo;
  }

  private arquivosContas = new Map<string, Promise<unknown>>();
  private pedirContas<T>(nome: string, abrir: (x: never) => T): Promise<T> {
    let p = this.arquivosContas.get(nome) as Promise<T> | undefined;
    if (!p) {
      p = buscarJson<never>(`${this.base()}/contas/${nome}.json`).then(abrir);
      p.catch(() => this.arquivosContas.delete(nome));
      this.arquivosContas.set(nome, p);
    }
    return p;
  }
  /** As contas dos estados e a soma dos municípios de cada um (D94). */
  contasEstados(): Promise<ContasEstados> {
    return this.pedirContas("estados", (x: ContasEstados) => x);
  }
  /** As contas dos municípios de um estado (D94); o arquivo vem em milhares de reais. */
  contasMunicipios(uf: string): Promise<ContasMunicipios> {
    type Compacta = [number, number, number, Record<string, number>, Record<string, number>];
    const mil = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * 1000]));
    return this.pedirContas(uf, (x: { contas: Record<string, Compacta>; sem: string[]; naoConfere: string[] }) => ({
      ...x,
      contas: Object.fromEntries(Object.entries(x.contas).map(([id, [populacao, pago, receita, funcoes, receitas]]) => [id, { populacao, pago: pago * 1000, receita: receita * 1000, funcoes: mil(funcoes), receitas: mil(receitas) }])),
    }));
  }

  private arquivoMapa: Promise<ArquivoMapa> | null = null;
  /** O mapa por níveis (D73). */
  private arquivoMunicipios: Promise<Municipios> | null = null;
  /** A lista de municípios de cada estado, para escolher um no organograma (D83). Chega só quando pedem. */
  municipios(): Promise<Municipios> {
    this.arquivoMunicipios ??= buscarJson<Municipios>(`${this.base()}/municipios.json`).catch((erro) => {
      this.arquivoMunicipios = null;
      throw erro;
    });
    return this.arquivoMunicipios;
  }
  mapa(): Promise<ArquivoMapa> {
    this.arquivoMapa ??= buscarJson<ArquivoMapa>(`${this.base()}/${idioma}/mapa.json`).catch((erro) => {
      this.arquivoMapa = null;
      throw erro;
    });
    return this.arquivoMapa;
  }

  /** O que a busca só precisa depois da primeira tecla: as unidades do SIORG e, em inglês, os nomes em português. */
  extrasBusca(): Promise<ExtrasBusca> {
    this.extras ??= buscarJson<ExtrasBusca>(`${this.base()}/${idioma}/busca.json`).catch(() => {
      this.extras = null;
      return { unidades: [], nomes_pt: {} };
    });
    return this.extras;
  }
}

/** Um nó do mapa por níveis em mapa.json (D73). */
export interface NoMapa {
  /** Nome, sigla, tipo e tipo de órgão (num objeto, o tipo de objeto). */
  n: string;
  s?: string;
  t: string;
  f?: string;
  /** Esfera, quando não é federal: o organograma reparte cada parte por nível (D86). "-" é sem esfera registrada. */
  e?: string;
  /** Poder, para a cor (o do órgão; num cargo, o do órgão dele). */
  p?: string;
  /** Nó que o contém e região do mapa. */
  pai?: string;
  r: string;
  /** Cargo de uma vaga com um ocupante: "Nome (PARTIDO)". Vagas, quando passam de uma. */
  o?: string;
  q?: number;
  /** Só em órgão ou cargo de um estado ou município específico (D83): de quem ele é e, se for o caso, o órgão típico que ele é ali. */
  en?: string;
  i?: string;
}

/** Uma exceção (variação) no arquivo do mapa: onde vale, o órgão típico de que difere e o órgão real que fica no lugar. */
export interface VariacaoMapa { id: string; n: string; de?: string; por?: string; entes: string[]; ab: string }
/** municipios.json: os municípios de cada estado, por sigla em minúsculas: [resto do id depois de "ente:<uf>-", nome]. */
export type Municipios = Record<string, [string, string][]>;

/** As contas de um ano de um estado ou município (D94), em reais. */
export interface Conta {
  populacao: number;
  pago: number;
  /** Código da função ("10") → valor pago. */
  funcoes: Record<string, number>;
  /** Código da função e da subfunção ("10.301") → valor pago; só nos estados. */
  subfuncoes?: Record<string, number>;
  receita: number;
  receitas: Record<string, number>;
  /** O estado declarou como gasto a parte do ICMS e do IPVA dos municípios; aqui ela já saiu do pago e da receita. */
  repasse_aos_municipios?: { total: number; icms: number; ipva: number };
}
/** Arquivo contas/estados.json: os estados e, por estado, a soma dos municípios que declararam (`n` deles). */
export interface ContasEstados {
  ano: number;
  funcoes: Record<string, string>;
  subfuncoes: Record<string, string>;
  estados: Record<string, Conta>;
  municipios: Record<string, Conta & { n: number }>;
}
/** Arquivo contas/<uf>.json, já em reais: o fim do id de cada município → as contas dele. */
export interface ContasMunicipios {
  contas: Record<string, Conta>;
  sem: string[];
  naoConfere: string[];
}

/** Arquivo mapa.json de cada idioma (D73): o mapa por níveis sem o grafo inteiro. */
export interface ArquivoMapa {
  nos: Record<string, NoMapa>;
  /** Relações entre nós: [id, de, para, relação]; as exceções (variações) levam "variacao". */
  rel: [string, string, string, string][];
  /** As exceções de estados e municípios (D83), para o organograma de um ente específico. */
  variacoes?: VariacaoMapa[];
  /** Nós com aviso. */
  avisos: string[];
}

/** Unidade do SIORG na busca: [estrutura, código, nome, sigla, colegiada (0/1), sigla ou nome do órgão, id do órgão]. */
export type UnidadeBusca = [string, string, string, string, number, string, string];

/** Arquivo busca.json de cada idioma (D70). */
export interface ExtrasBusca {
  unidades: UnidadeBusca[];
  /** Em inglês: nome original em português de cada registro traduzido, para a busca achar pelos dois (D66). */
  nomes_pt: Record<string, string>;
}

/**
 * Troca, no grafo carregado, o nome, o resumo e a ação das etapas das entidades traduzidas, e o nome
 * e a definição dos termos de vocabulário (D66). Detalhes, notas, fontes, normas, pessoas e avisos
 * ficam em português. O nome original fica em nome_pt, para a busca achar pelos dois.
 */
export function aplicarTraducao(grafo: Grafo, p: PacoteIdioma) {
  const trocar = (alvo: Record<string, Termo> | undefined, origem: Record<string, { nome?: string; definicao?: string }> | undefined) => {
    for (const [valor, tr] of Object.entries(origem ?? {})) {
      const termo = alvo?.[valor];
      if (!termo) continue;
      if (tr.nome) termo.nome = tr.nome;
      if (tr.definicao) termo.definicao = tr.definicao;
    }
  };
  const vocab = p.vocabularios ?? {};
  trocar(grafo.vocabularios.relacoes, vocab.relacoes);
  trocar(grafo.vocabularios.tipos_orgao, vocab.tipos_orgao);
  for (const [nome, termos] of Object.entries(vocab.gerais ?? {})) trocar(grafo.vocabularios.gerais[nome], termos);
  for (const [id, tr] of Object.entries(p.entidades ?? {})) {
    const e = grafo.entidades[id];
    if (!e) continue;
    if (tr.nome) {
      e.nome_pt = e.nome;
      e.nome = tr.nome;
    }
    if (tr.resumo) e.resumo = tr.resumo;
    for (const etapa of (e.etapas as Etapa[] | undefined) ?? []) {
      const acao = tr.etapas?.[etapa.id];
      if (acao) etapa.acao = acao;
    }
  }
}

// Formatadores criados uma vez: toLocaleString cria um a cada chamada, e a aba Dinheiro faz centenas.
let fmtDecimal: Intl.NumberFormat | undefined;
let fmtInteiro: Intl.NumberFormat | undefined;

/** Valor em reais, abreviado: "R$ 251,8 bilhões" (ou "R$ 251,8 bi" com curto); em inglês, "R$ 251.8 billion" ("R$ 251.8 bn"). */
export function reais(x: number, curto = false): string {
  const [n, longo, abrev] = Math.abs(x) >= 1e12 ? [x / 1e12, "trilh", "tri"] : Math.abs(x) >= 1e9 ? [x / 1e9, "bilh", "bi"] : [x / 1e6, "milh", "mi"];
  fmtDecimal ??= new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const numero = fmtDecimal.format(n as number);
  if (emIngles) {
    const [palavra, curta] = longo === "trilh" ? ["trillion", "tn"] : longo === "bilh" ? ["billion", "bn"] : ["million", "m"];
    return `R$ ${numero} ${curto ? curta : palavra}`;
  }
  // "1,8 bilhão", "2,0 bilhões": o plural começa em 2.
  const unidade = curto ? abrev : `${longo}${Math.abs(n as number) < 2 ? "ão" : "ões"}`;
  return `R$ ${numero} ${unidade}`;
}

/** Número inteiro no formato do idioma ("1.234" ou "1,234"). */
export const numero = (x: number) => (fmtInteiro ??= new Intl.NumberFormat(LOCALE)).format(x);

/** Remove acentos e caixa, para busca. */
export const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function formatarData(d: string | null): string {
  if (!d) return t("sem data");
  const [a, m, dia] = d.split("-");
  return [dia, m, a].filter(Boolean).join("/");
}
