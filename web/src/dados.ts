// Carrega grafo.json (gerado por scripts/build-dados.ts) e oferece consultas sobre as entidades.
import { vigenteEm } from "../../scripts/lib/vigencia.ts";
import { LOCALE, emIngles, pacote, t, type PacoteIdioma } from "./i18n.ts";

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

export class Dados {
  readonly data: string;
  private porAlvo = new Map<string, Entidade[]>();
  private porOrigem = new Map<string, Entidade[]>();
  private orcamentos = new Map<string, Entidade>();
  private fluxos = new Map<string, Entidade>();
  private estruturas = new Map<string, Entidade>();
  // Índices montados uma vez (D69): as consultas do painel e do Dinheiro não varrem mais o grafo inteiro.
  private porTipo = new Map<string, Entidade[]>();
  private seriesOrcamento = new Map<string, Entidade[]>();
  private seriesFluxo = new Map<string, Entidade[]>();
  private titularesPorOrgao = new Map<string, Entidade[]>();
  private avisosPorAlvo = new Map<string, Entidade[]>();
  private cargosPorOrgao = new Map<string, Entidade[]>();
  /** Último exercício fechado antes da data de referência (D26). */
  readonly exercicio: number | null;

  constructor(readonly grafo: Grafo) {
    this.data = grafo.data_referencia;
    // Métricas e fluxos valem para o ano medido, não para a data de referência: o retrato usa o
    // último ano fechado (D26, D45).
    const ano = Number(this.data.slice(0, 4));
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
      if (!vigenteEm(e, this.data)) continue;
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

  get(id: string): Entidade | undefined {
    return this.grafo.entidades[id];
  }

  /** Entidades de um tipo, em vigor na data de referência. */
  todas(tipo?: string): Entidade[] {
    if (tipo) return this.porTipo.get(tipo) ?? [];
    return [...this.porTipo.values()].flat();
  }

  /** Cargos de um órgão, em vigor na data de referência. */
  cargosDe(orgaoId: string): Entidade[] {
    return this.cargosPorOrgao.get(orgaoId) ?? [];
  }

  vigente(x: { vigencia?: Vigencia }): boolean {
    return vigenteEm(x, this.data);
  }

  ehNo(id: string): boolean {
    return id in this.grafo.layout && !!this.grafo.regiao_de[id];
  }

  relacoesSaindo(id: string): Entidade[] {
    return (this.porOrigem.get(id) ?? []).filter((r) => vigenteEm(r, this.data));
  }

  relacoesChegando(id: string): Entidade[] {
    return (this.porAlvo.get(id) ?? []).filter((r) => vigenteEm(r, this.data));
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
    return (this.titularesPorOrgao.get(orgaoId) ?? [])
      .map((r) => ({ pessoa: this.get(r.de as string), cargo: this.get(r.para as string) }))
      .filter((t): t is { pessoa: Entidade; cargo: Entidade } => !!t.pessoa && !!t.cargo);
  }

  /** Orçamento executado da entidade no último ano fechado, se ela tiver unidade orçamentária própria. */
  orcamentoDe(id: string): Entidade | undefined {
    return this.orcamentos.get(id);
  }

  /** Série do orçamento executado da entidade, do exercício mais antigo ao último fechado (D57). */
  serieOrcamento(id: string): Entidade[] {
    return this.seriesOrcamento.get(id) ?? [];
  }

  /** Série dos valores pagos por uma relação repassa-recursos (D57). */
  serieFluxo(relacaoId: string): Entidade[] {
    return this.seriesFluxo.get(relacaoId) ?? [];
  }

  /** Árvore de unidades internas do órgão no SIORG (D62), se houver. */
  estruturaDe(id: string): Entidade | undefined {
    return this.estruturas.get(id);
  }

  todosOrcamentos(): Entidade[] {
    return [...this.orcamentos.values()];
  }

  /** Valores pagos no último ano fechado por uma relação repassa-recursos. */
  fluxoDe(relacaoId: string): Entidade | undefined {
    return this.fluxos.get(relacaoId);
  }

  todosFluxos(): Entidade[] {
    return [...this.fluxos.values()];
  }

  /** Avisos (lacunas e divergências das fontes) que apontam para a entidade. */
  avisosDe(id: string): Entidade[] {
    return this.avisosPorAlvo.get(id) ?? [];
  }

  /** Nó do mapa que melhor representa uma entidade (pessoa → cargo que ocupa; relação → origem). */
  noDe(id: string): string | undefined {
    if (this.ehNo(id)) return id;
    const e = this.get(id);
    if (!e) return undefined;
    if (e.tipo === "pessoa") {
      const ocupa = this.relacoesSaindo(id).find((r) => r.relacao === "ocupa");
      return ocupa ? this.noDe(ocupa.para as string) : undefined;
    }
    if (e.tipo === "relacao") return this.noDe(e.de as string);
    if (e.tipo === "variacao") return this.noDe((e.instancia as string) ?? (e.difere_de as string));
    return undefined;
  }

  termo(vocab: string, valor: string): Termo | undefined {
    if (vocab === "relacao") return this.grafo.vocabularios.relacoes[valor];
    if (vocab === "tipo_orgao") return this.grafo.vocabularios.tipos_orgao[valor];
    return this.grafo.vocabularios.gerais[vocab]?.[valor];
  }

  definicao(vocab: string, valor: string): string | undefined {
    return this.termo(vocab, valor)?.definicao;
  }

  /** Nome legível de um termo de vocabulário (com acentos); cai no próprio valor se não houver. */
  nomeDe(vocab: string, valor: string): string {
    return this.termo(vocab, valor)?.nome ?? valor;
  }

  grupoDe(relacao: string): string {
    return this.grafo.vocabularios.relacoes[relacao]?.grupo ?? "estrutura";
  }
}

export async function carregar(): Promise<Dados> {
  const resp = await fetch("./dados/grafo.json");
  if (!resp.ok) throw new Error(t("Não foi possível carregar os dados ({status}).", { status: resp.status }));
  const grafo = (await resp.json()) as Grafo;
  if (pacote) aplicarTraducao(grafo, pacote);
  return new Dados(grafo);
}

/**
 * Troca, no grafo carregado, o nome, o resumo e a ação das etapas das entidades traduzidas, e o nome
 * e a definição dos termos de vocabulário (D66). Detalhes, notas, fontes, normas, pessoas e avisos
 * ficam em português. O nome original fica em nome_pt, para a busca achar pelos dois.
 */
function aplicarTraducao(grafo: Grafo, p: PacoteIdioma) {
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
  if (!d) return "—";
  const [a, m, dia] = d.split("-");
  return [dia, m, a].filter(Boolean).join("/");
}
