// Busca do site (D68): índice montado uma vez e resultados ordenados pelo que o leitor mais
// provavelmente procura (a instituição principal antes de comissões internas e estruturas típicas).
// Os casos de scripts/medir/busca-esperada.json são o teste de aceitação.
import { normalizar, type Dados, type Entidade } from "./dados.ts";
import { t } from "./i18n.ts";

export interface Achado {
  /** Entidade que o resultado abre (para uma unidade do SIORG, o órgão dono). */
  id: string;
  rotulo: string;
  tipo: string;
  /** Unidade do SIORG achada, para abrir a árvore nela (D63). */
  unidade?: { est: string; codigo: string };
}

interface Item extends Achado {
  nomes: string[];
  sigla: string;
  camada: number;
  destaque: boolean;
  arquetipo: boolean;
  profundidade: number;
  ordemTipo: number;
  relacoes: number;
  tamanho: number;
}

/** Texto comparável: sem acentos, minúsculo, só letras, números e espaços simples. */
const comparavel = (s: string | undefined) =>
  normalizar(s ?? "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Camada 1: o que o leitor procura pelo nome; 2: objetos de competência; 3: unidades do SIORG.
const CAMADA: Record<string, number> = { orgao: 1, cargo: 1, processo: 1, ente: 1, pessoa: 1, objeto: 2 };
const ORDEM_TIPO: Record<string, number> = { orgao: 0, processo: 1, cargo: 2, ente: 3, pessoa: 4, objeto: 5 };

export class Busca {
  private itens: Item[] = [];

  constructor(dados: Dados) {
    const nomeTipo: Record<string, string> = {
      orgao: t("órgão"),
      cargo: t("cargo"),
      pessoa: t("pessoa"),
      processo: t("processo"),
      objeto: t("objeto"),
      ente: t("ente federativo"),
    };
    const pai = (e: Entidade) => (e.tipo === "cargo" ? e.orgao : e.contido_em) as string | undefined;
    // Profundidade na hierarquia: um Poder é 0; quem não tem pai nem é Poder conta como 3, para
    // processos e órgãos soltos não passarem à frente dos órgãos de cúpula.
    const memo = new Map<string, number>();
    const profundidade = (e: Entidade, n = 0): number => {
      if (memo.has(e.id)) return memo.get(e.id)!;
      const p = pai(e);
      const pe = p ? dados.get(p) : undefined;
      const r = pe && n < 12 ? profundidade(pe, n + 1) + 1 : e.tipo_orgao === "poder" ? 0 : 3;
      memo.set(e.id, r);
      return r;
    };
    const sobPoder = (e: Entidade, n = 0): boolean => {
      const p = pai(e);
      const pe = p ? dados.get(p) : undefined;
      if (!pe || n > 12) return false;
      return pe.tipo_orgao === "poder" || sobPoder(pe, n + 1);
    };
    const arquetipo = (e: Entidade) => e.id.includes("arquetipo") || (e.esfera !== undefined && e.esfera !== "federal");

    for (const e of dados.todas()) {
      const camada = CAMADA[e.tipo];
      if (!camada) continue;
      const dono = e.tipo === "cargo" ? dados.get(e.orgao as string) : e;
      const relacoes = dados.relacoesSaindo(e.id).filter((r) => r.relacao !== "ocupa").length + dados.relacoesChegando(e.id).filter((r) => r.relacao !== "ocupa").length;
      // O nome pode já trazer a sigla, como "Ação direta de inconstitucionalidade (ADI)".
      const comSigla = e.sigla && !e.nome.includes(`(${e.sigla})`) ? `${e.nome} (${e.sigla})` : e.nome;
      this.itens.push({
        id: e.id,
        rotulo: comSigla,
        tipo: nomeTipo[e.tipo],
        nomes: [comparavel(e.nome), ...(e.nome_pt ? [comparavel(e.nome_pt)] : [])],
        sigla: comparavel(e.sigla),
        camada,
        destaque: !!dono && dono.tipo === "orgao" && !arquetipo(dono) && sobPoder(dono) && profundidade(dono) <= 2,
        arquetipo: arquetipo(dono ?? e),
        profundidade: profundidade(e),
        ordemTipo: ORDEM_TIPO[e.tipo],
        relacoes,
        tamanho: e.nome.length,
      });
    }
    // Unidades internas do SIORG (D63): levam ao órgão, com a árvore aberta na unidade. As que já são nós do mapa ficam de fora.
    for (const est of dados.todas("estrutura")) {
      const dono = dados.get(est.de as string);
      if (!dono) continue;
      for (const u of est.unidades as { codigo: string; nome: string; sigla?: string; colegiada?: boolean; mapa?: string }[]) {
        if (u.mapa) continue;
        const orgao = dono.sigla ?? dono.nome;
        this.itens.push({
          id: dono.id,
          rotulo: `${u.nome}${u.sigla ? ` (${u.sigla})` : ""}`,
          tipo: u.colegiada ? t("colegiado em {orgao}", { orgao }) : t("unidade em {orgao}", { orgao }),
          unidade: { est: est.id, codigo: u.codigo },
          nomes: [comparavel(u.nome)],
          sigla: comparavel(u.sigla),
          camada: 3,
          destaque: false,
          arquetipo: false,
          profundidade: 9,
          ordemTipo: 6,
          relacoes: 0,
          tamanho: u.nome.length,
        });
      }
    }
  }

  /** 0 sigla exata, 1 nome exato, 2 começo do nome, 3 começo de palavras, 4 só no meio; null se não acha. */
  private acerto(it: Item, q: string, palavras: string[]): number | null {
    if (it.sigla && it.sigla === q) return 0;
    let melhor: number | null = null;
    const menor = (c: number) => (melhor = melhor === null ? c : Math.min(melhor, c));
    for (const n of it.nomes) {
      if (n === q) menor(1);
      else if (n.startsWith(q)) menor(2);
      else {
        const doNome = n.split(" ");
        if (palavras.every((p) => doNome.some((x) => x.startsWith(p)))) menor(3);
        else if (n.includes(q)) menor(4);
      }
    }
    if (melhor === null && it.sigla && it.sigla.startsWith(q)) menor(3);
    return melhor;
  }

  buscar(texto: string, limite = 10): Achado[] {
    const q = comparavel(texto);
    if (!q) return [];
    const palavras = q.split(" ");
    const achados: { it: Item; c: number }[] = [];
    for (const it of this.itens) {
      const c = this.acerto(it, q, palavras);
      if (c !== null) achados.push({ it, c });
    }
    const siglasExatas = achados.filter((a) => a.c === 0).length;
    const chave = ({ it, c }: { it: Item; c: number }) => [
      c === 0 && siglasExatas === 1 ? 0 : 1,
      c === 4 ? 1 : 0,
      it.camada,
      it.destaque ? 0 : 1,
      c,
      it.arquetipo ? 1 : 0,
      it.profundidade,
      it.ordemTipo,
      -it.relacoes,
      it.tamanho,
    ];
    const chaves = new Map(achados.map((a) => [a, chave(a)]));
    achados.sort((a, b) => {
      const ka = chaves.get(a)!;
      const kb = chaves.get(b)!;
      for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
      return 0;
    });
    return achados.slice(0, limite).map(({ it }) => ({ id: it.id, rotulo: it.rotulo, tipo: it.tipo, unidade: it.unidade }));
  }
}
