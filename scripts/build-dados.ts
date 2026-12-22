// Gera web/public/dados/grafo.json: todas as entidades, vocabulários e o layout pré-calculado (D29).
// Uso: npm run build:dados
//
// O layout tem posições semânticas (D21): cada região (povo, Poderes, objetos de competência,
// entes subnacionais) é diagramada separadamente pelo ELK e depois posicionada numa grade fixa.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ELK, { type ElkNode, type ElkExtendedEdge } from "elkjs/lib/elk.bundled.js";
import { RAIZ, lerArquivos, lerJson, vigenteEm, type Entidade } from "./lib/dados.ts";

type Regiao = "povo" | "legislativo" | "executivo" | "judiciario" | "funcoes" | "objetos" | "entes";

// Grade de regiões: linhas de cima para baixo, regiões da esquerda para a direita.
const GRADE: Regiao[][] = [["povo"], ["legislativo", "executivo", "judiciario", "funcoes"], ["objetos"], ["entes"]];
const SUBNACIONAIS = new Set(["estadual", "distrital", "municipal"]);
const ESPACO_REGIOES = 120;

const DATA_REFERENCIA = lerJson<{ data_referencia: string }>("br-grama.config.json").data_referencia;

const entidades = new Map<string, Entidade>();
for (const arq of lerArquivos()) {
  // As contas de estados e municípios têm arquivos próprios (D94, scripts/paginas.ts).
  if (arq.tipoPelaPasta === "contas") continue;
  const e = arq.conteudo as Entidade | null;
  if (e && typeof e.id === "string") entidades.set(e.id, e);
}

// Atores de etapa com orgao_exercicio (D42) viram id simples; a pasta vai em atores_exercicio.
type Ator = string | { ator: string; orgao_exercicio: string };
for (const e of entidades.values()) {
  if (e.tipo !== "processo") continue;
  for (const etapa of e.etapas as { atores: Ator[]; atores_exercicio?: Record<string, string> }[]) {
    const pastas = etapa.atores.filter((a): a is Exclude<Ator, string> => typeof a === "object");
    if (!pastas.length) continue;
    etapa.atores_exercicio = Object.fromEntries(pastas.map((a) => [a.ator, a.orgao_exercicio]));
    etapa.atores = etapa.atores.map((a) => (typeof a === "string" ? a : a.ator));
  }
}
const vocabRelacoes = lerJson<Record<string, { grupo: string }>>("esquema/vocabularios/relacoes.json");

// Nós do mapa, em vigor na data de referência: órgãos (exceto partidos, que aparecem só no
// painel), cargos e objetos de competência.
const ehNo = (e: Entidade | undefined): e is Entidade =>
  !!e &&
  vigenteEm(e as Parameters<typeof vigenteEm>[0], DATA_REFERENCIA) &&
  (e.tipo === "cargo" ||
    (e.tipo === "objeto" && e.tipo_objeto !== "materia") || // matérias aparecem na matriz de competências (D38)
    (e.tipo === "orgao" && e.tipo_orgao !== "partido-politico"));

const paiDe = (e: Entidade): string | undefined => {
  const pai = (e.tipo === "cargo" ? e.orgao : e.contido_em) as string | undefined;
  return pai && ehNo(entidades.get(pai)) ? pai : undefined;
};

const raizDe = (id: string): Entidade => {
  let e = entidades.get(id)!;
  for (let p = paiDe(e); p; p = paiDe(e)) e = entidades.get(p)!;
  return e;
};

const ancestrais = (id: string): Set<string> => {
  const s = new Set<string>();
  for (let p = paiDe(entidades.get(id)!); p; p = paiDe(entidades.get(p)!)) s.add(p);
  return s;
};

function regiaoDe(id: string): Regiao {
  const r = raizDe(id);
  if (r.arquetipo || SUBNACIONAIS.has(r.esfera as string)) return "entes";
  if (r.tipo === "objeto") return "objetos";
  switch (r.poder) {
    case "povo": return "povo";
    case "legislativo": return "legislativo";
    case "executivo": return "executivo";
    case "judiciario": return "judiciario";
    default: return "funcoes";
  }
}

// Tamanho estimado de um nó folha (o rótulo quebra em linhas no navegador).
function tamanho(e: Entidade, temOcupante: boolean) {
  const largura = Math.min(220, Math.max(120, e.nome.length * 6.4 + 28));
  const linhas = Math.ceil((e.nome.length * 6.4) / (largura - 24));
  return { width: Math.round(largura), height: 22 + linhas * 15 + (temOcupante ? 16 : 0) };
}

const nos = [...entidades.values()].filter(ehNo);
const filhos = new Map<string, Entidade[]>();
for (const n of nos) {
  const p = paiDe(n);
  if (p) filhos.set(p, [...(filhos.get(p) ?? []), n]);
}
const ocupados = new Set(
  [...entidades.values()].filter((e) => e.tipo === "relacao" && e.relacao === "ocupa").map((e) => e.para as string),
);

// Arestas que entram no layout: entre nós da mesma região, sem ligar um nó ao próprio contêiner.
function arestasDaRegiao(regiao: Regiao): ElkExtendedEdge[] {
  return [...entidades.values()]
    .filter((e) => e.tipo === "relacao" && e.relacao !== "ocupa" && vocabRelacoes[e.relacao as string])
    .filter((e) => vigenteEm(e as Parameters<typeof vigenteEm>[0], DATA_REFERENCIA))
    .filter((e) => ehNo(entidades.get(e.de as string)) && ehNo(entidades.get(e.para as string)))
    .filter((e) => regiaoDe(e.de as string) === regiao && regiaoDe(e.para as string) === regiao)
    .filter((e) => !ancestrais(e.de as string).has(e.para as string) && !ancestrais(e.para as string).has(e.de as string))
    .map((e) => ({ id: e.id, sources: [e.de as string], targets: [e.para as string] }));
}

function elkNo(e: Entidade): ElkNode {
  const f = filhos.get(e.id);
  if (!f) return { id: e.id, ...tamanho(e, ocupados.has(e.id)) };
  return {
    id: e.id,
    layoutOptions: { "elk.padding": "[top=36,left=18,bottom=18,right=18]" },
    children: f.map(elkNo),
  };
}

const elk = new ELK();
const layout: Record<string, { x: number; y: number; w: number; h: number }> = {};

function registrar(no: ElkNode, dx: number, dy: number) {
  const x = dx + (no.x ?? 0);
  const y = dy + (no.y ?? 0);
  layout[no.id] = { x, y, w: no.width ?? 0, h: no.height ?? 0 };
  for (const c of no.children ?? []) registrar(c, x, y);
}

const caixas: Partial<Record<Regiao, ElkNode>> = {};
for (const regiao of GRADE.flat()) {
  const raizes = nos.filter((n) => !paiDe(n) && regiaoDe(n.id) === regiao);
  if (!raizes.length) continue;
  caixas[regiao] = await elk.layout({
    id: `regiao:${regiao}`,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.spacing.nodeNode": "28",
      "elk.layered.spacing.nodeNodeBetweenLayers": "48",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    },
    children: raizes.map(elkNo),
    edges: arestasDaRegiao(regiao),
  });
}

// Posiciona as regiões na grade, cada linha centralizada.
const larguraLinha = (linha: Regiao[]) =>
  linha.reduce((s, r) => s + (caixas[r] ? caixas[r]!.width! + ESPACO_REGIOES : 0), -ESPACO_REGIOES);
const larguraTotal = Math.max(...GRADE.map(larguraLinha));
const regioes: Record<string, { x: number; y: number; w: number; h: number }> = {};
let y = 0;
for (const linha of GRADE) {
  let x = (larguraTotal - larguraLinha(linha)) / 2;
  let alturaLinha = 0;
  for (const r of linha) {
    const c = caixas[r];
    if (!c) continue;
    regioes[r] = { x, y, w: c.width!, h: c.height! };
    for (const filho of c.children ?? []) registrar(filho, x, y);
    x += c.width! + ESPACO_REGIOES;
    alturaLinha = Math.max(alturaLinha, c.height!);
  }
  if (alturaLinha) y += alturaLinha + ESPACO_REGIOES;
}

// Os 5.570 municípios ficam fora do arquivo do site, exceto os citados por outra entidade
// (ex.: São Paulo, que tem tribunal de contas próprio). Quando o site precisar de todos,
// eles irão num arquivo à parte, carregado sob demanda (D29).
const referenciados = new Set<string>();
for (const e of entidades.values()) {
  JSON.stringify(e, (chave, valor) => {
    if (chave !== "id" && typeof valor === "string" && valor.startsWith("ente:")) referenciados.add(valor);
    return valor;
  });
}

// Números de cobertura para a aba "Sobre" (D59), lidos dos relatórios gerados em pesquisa/.
function lerCobertura() {
  const ler = (arq: string) => {
    try {
      return readFileSync(join(RAIZ, arq), "utf8");
    } catch {
      return "";
    }
  };
  const cf = ler("pesquisa/fila/f0-cobertura.md").match(/^\| CF \(arts\. 1º a 250\).*\*\*([\d,]+%)\*\*/m)?.[1] ?? null;
  const adct = ler("pesquisa/fila/f0-cobertura.md").match(/^\| ADCT .*\*\*([\d,]+%)\*\*/m)?.[1] ?? null;
  const leisTxt = ler("pesquisa/cobertura-leis.md");
  const total = leisTxt.match(/Total: (\d+) artigos classificados; cobertura ([\d,]+%)/);
  const leis = leisTxt.split("\n").filter((l) => /^\| .*\| [\d,]+%\s*\|$/.test(l)).length;
  return { cf, adct, leis, artigos_leis: total ? Number(total[1]) : null, leis_pct: total?.[2] ?? null };
}

// O site não mostra a verificação de cada entidade (só a contagem, no Sobre) nem as notas de pesquisa,
// exceto as da estrutura do SIORG, que o painel exibe (D69 f). Ficam fora do pacote: 2,3 MB de 8,8 MB.
const noSite = [...entidades].filter(([id, e]) => e.tipo !== "ente" || e.tipo_ente !== "municipio" || referenciados.has(id));
const verificadas = noSite.filter(([, e]) => (e.verificacao as { status?: string } | undefined)?.status === "verificado").length;
function paraOSite(e: Entidade): Entidade {
  const { verificacao: _v, notas, ...resto } = e as Entidade & { verificacao?: unknown; notas?: unknown };
  return (e.tipo === "estrutura" && notas !== undefined ? { ...resto, notas } : resto) as Entidade;
}

// Os municípios que ninguém cita não têm página no site, mas o organograma deixa escolher qualquer um
// (D83): a lista inteira segue à parte, só com o fim do id e o nome, por estado.
const municipios: Record<string, [string, string][]> = {};
for (const [id, e] of entidades) {
  if (e.tipo !== "ente" || e.tipo_ente !== "municipio" || e.arquetipo || typeof e.uf !== "string") continue;
  const uf = e.uf.toLowerCase();
  const prefixo = `ente:${uf}-`;
  if (!id.startsWith(prefixo)) throw new Error(`Município com id fora do padrão: ${id}`);
  (municipios[uf] ??= []).push([id.slice(prefixo.length), e.nome.replace(/^Município d[eoa]s? /, "")]);
}
for (const lista of Object.values(municipios)) lista.sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));

const saida = {
  gerado_em: new Date().toISOString(),
  data_referencia: DATA_REFERENCIA,
  cobertura: { ...lerCobertura(), verificadas, total_entidades: noSite.length },
  vocabularios: {
    relacoes: vocabRelacoes,
    tipos_orgao: lerJson("esquema/vocabularios/tipos-orgao.json"),
    gerais: lerJson("esquema/vocabularios/gerais.json"),
  },
  regioes,
  regiao_de: Object.fromEntries(nos.map((n) => [n.id, regiaoDe(n.id)])),
  layout,
  entidades: Object.fromEntries(noSite.map(([id, e]) => [id, paraOSite(e)])),
  municipios,
};

const dir = join(RAIZ, "web", "public", "dados");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "grafo.json"), JSON.stringify(saida));
console.log(`grafo.json: ${entidades.size} entidades, ${nos.length} nós no mapa, ${Object.keys(regioes).length} regiões.`);

// Traduções (D66): junta as sobreposições de i18n/<idioma>/ (interface.json, vocabularios.json e os
// entidades/<pasta>.json que existirem) em web/public/dados/<idioma>.json, que o site carrega com
// ?lang=<idioma>. Só entram os idiomas da lista de br-grama.config.json (D91). Avisa ids, etapas e termos que não existem; arquivo ilegível é pulado com aviso.
type Termo = { nome?: string; definicao?: string };
type Traducao = { nome?: string; resumo?: string; etapas?: Record<string, string> };

function juntarTraducoes(idioma: string) {
  const base = join(RAIZ, "i18n", idioma);
  if (!existsSync(base)) return;
  const avisos: string[] = [];
  const lerSe = (arq: string): unknown => {
    if (!existsSync(join(base, arq))) return undefined;
    try {
      return JSON.parse(readFileSync(join(base, arq), "utf8"));
    } catch (erro) {
      avisos.push(`${arq}: não é JSON válido (${(erro as Error).message}); ficou de fora`);
      return undefined;
    }
  };
  const textoOk = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";

  const interfaceTxt = Object.fromEntries(Object.entries((lerSe("interface.json") ?? {}) as Record<string, unknown>).filter((par): par is [string, string] => textoOk(par[1])));

  // Vocabulários: só nome e definição, e só de termos que existem.
  const vocabEn = (lerSe("vocabularios.json") ?? {}) as { relacoes?: Record<string, Termo>; tipos_orgao?: Record<string, Termo>; gerais?: Record<string, Record<string, Termo>> };
  const filtrarTermos = (origem: Record<string, unknown>, trad: Record<string, Termo> | undefined, onde: string) => {
    const saida: Record<string, Termo> = {};
    for (const [valor, termo] of Object.entries(trad ?? {})) {
      if (valor.startsWith("_")) continue;
      if (!(valor in origem)) {
        avisos.push(`vocabularios.json: o termo ${onde}.${valor} não existe`);
        continue;
      }
      saida[valor] = { ...(textoOk(termo.nome) ? { nome: termo.nome } : {}), ...(textoOk(termo.definicao) ? { definicao: termo.definicao } : {}) };
    }
    return saida;
  };
  const vocabularios = {
    relacoes: filtrarTermos(saida.vocabularios.relacoes, vocabEn.relacoes, "relacoes"),
    tipos_orgao: filtrarTermos(saida.vocabularios.tipos_orgao as Record<string, unknown>, vocabEn.tipos_orgao, "tipos_orgao"),
    gerais: {} as Record<string, Record<string, Termo>>,
  };
  const gerais = saida.vocabularios.gerais as Record<string, Record<string, unknown>>;
  for (const [vocab, termos] of Object.entries(vocabEn.gerais ?? {})) {
    if (!gerais[vocab]) avisos.push(`vocabularios.json: o vocabulário ${vocab} não existe`);
    else vocabularios.gerais[vocab] = filtrarTermos(gerais[vocab], termos, vocab);
  }

  // Entidades: nome, resumo e a ação de cada etapa.
  const traduzidas: Record<string, Traducao> = {};
  const dirEntidades = join(base, "entidades");
  const arquivos = existsSync(dirEntidades) ? readdirSync(dirEntidades).filter((a) => a.endsWith(".json")).sort() : [];
  for (const arq of arquivos) {
    const conteudo = lerSe(`entidades/${arq}`) as Record<string, Traducao> | undefined;
    for (const [id, tr] of Object.entries(conteudo ?? {})) {
      if (id.startsWith("_")) continue;
      const e = entidades.get(id);
      if (!e) {
        avisos.push(`entidades/${arq}: o id ${id} não existe`);
        continue;
      }
      const item: Traducao = {};
      if (textoOk(tr.nome)) item.nome = tr.nome;
      if (textoOk(tr.resumo)) item.resumo = tr.resumo;
      if (tr.etapas) {
        const ids = new Set(((e.etapas as { id: string }[] | undefined) ?? []).map((et) => et.id));
        const etapas = Object.entries(tr.etapas).filter(([etapa, acao]) => {
          if (!ids.has(etapa)) avisos.push(`entidades/${arq}: ${id} não tem a etapa ${etapa}`);
          return ids.has(etapa) && textoOk(acao);
        });
        if (etapas.length) item.etapas = Object.fromEntries(etapas);
      }
      // O mesmo id em dois arquivos: junta, e o que vem depois (ordem alfabética) prevalece campo a campo.
      if (Object.keys(item).length) traduzidas[id] = { ...traduzidas[id], ...item, ...(item.etapas ? { etapas: { ...traduzidas[id]?.etapas, ...item.etapas } } : {}) };
    }
  }

  writeFileSync(join(dir, `${idioma}.json`), JSON.stringify({ idioma, gerado_em: saida.gerado_em, interface: interfaceTxt, vocabularios, entidades: traduzidas }));
  // Só os textos da interface, para a primeira tela (D70): as traduções das entidades vão no núcleo e nas páginas.
  writeFileSync(join(dir, `${idioma}-interface.json`), JSON.stringify({ idioma, interface: interfaceTxt, vocabularios: {}, entidades: {} }));
  const nosTraduzidos = nos.filter((n) => traduzidas[n.id]?.nome).length;
  const termos = Object.keys(vocabularios.relacoes).length + Object.keys(vocabularios.tipos_orgao).length + Object.values(vocabularios.gerais).reduce((s, v) => s + Object.keys(v).length, 0);
  console.log(`${idioma}.json: ${Object.keys(interfaceTxt).length} textos da interface, ${termos} termos de vocabulário, ${Object.keys(traduzidas).length} entidades (${nosTraduzidos} de ${nos.length} nós do mapa com nome traduzido; arquivos: ${arquivos.join(", ") || "nenhum"}).`);
  for (const a of avisos.slice(0, 30)) console.log(`  aviso: ${a}`);
  if (avisos.length > 30) console.log(`  ... e mais ${avisos.length - 30} avisos.`);
}

const pastasI18n = existsSync(join(RAIZ, "i18n")) ? readdirSync(join(RAIZ, "i18n"), { withFileTypes: true }).filter((d) => d.isDirectory()) : [];
const { idiomas } = lerJson<{ idiomas: string[] }>("br-grama.config.json");
for (const { name: idioma } of pastasI18n) {
  if (idiomas.includes(idioma)) juntarTraducoes(idioma);
  else {
    // Idioma fora do ar (D91): as traduções ficam em i18n/, e o que um build anterior gravou sai.
    for (const arq of [`${idioma}.json`, `${idioma}-interface.json`, `nucleo-${idioma}.json`]) rmSync(join(dir, arq), { force: true });
    console.log(`${idioma}: fora do ar (br-grama.config.json).`);
  }
}
