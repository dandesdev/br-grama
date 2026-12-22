// Gera o núcleo e os arquivos de página do site (D70) e confere que cada página se desenha só com eles.
//
// Uso: tsx scripts/paginas.ts br|en   (depois de scripts/build-dados.ts; o build roda os dois,
// e o idioma que não está na lista de br-grama.config.json não gera nada, D91)
//
// Como funciona: o próprio painel do site (web/src/painel.ts) desenha, aqui em Node, cada página com o
// grafo inteiro, através de uma fonte que grava cada consulta (as primitivas de web/src/dados.ts) e cada
// campo lido de cada entidade. O arquivo da página leva essas respostas e esses campos. Depois, cada
// página é desenhada de novo só com o núcleo e o arquivo dela, e o HTML tem de sair igual.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const idioma = process.argv[2];
if (idioma !== "br" && idioma !== "en") {
  console.error("Uso: tsx scripts/paginas.ts br|en");
  process.exit(1);
}
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const { idiomas } = JSON.parse(readFileSync(join(RAIZ, "br-grama.config.json"), "utf8")) as { idiomas: string[] };
if (!idiomas.includes(idioma)) {
  console.log(`paginas.ts (${idioma}): fora do ar (br-grama.config.json).`);
  process.exit(0);
}
const DIR = join(RAIZ, "web", "public", "dados");

// O build de dados deixa grafo.json e en.json em dados/; aqui eles vão para dados/<build>/.
// O build é o hash do conteúdo, sem a hora de geração: os mesmos dados dão o mesmo build.
const ler = (arq: string) => {
  const solto = join(DIR, arq);
  if (existsSync(solto)) return readFileSync(solto, "utf8");
  // Segunda rodada (en): o arquivo já foi movido pela rodada br.
  const builds = readdirSync(DIR).filter((d) => /^b[0-9a-f]{10}$/.test(d) && existsSync(join(DIR, d, arq)));
  if (builds.length !== 1) throw new Error(`${arq} não encontrado em ${DIR}`);
  return readFileSync(join(DIR, builds[0], arq), "utf8");
};
const textoGrafo = ler("grafo.json");
const textoEn = idiomas.includes("en") ? ler("en.json") : "null";
const semHora = (s: string) => s.replace(/"gerado_em":"[^"]*"/, "");
// O build muda com os dados e com o código que desenha as páginas e o mapa: um arquivo de página
// com o mesmo endereço e outro conteúdo poderia vir de um cache antigo.
const hashBuild = createHash("sha1").update(semHora(textoGrafo)).update(semHora(textoEn));
for (const arq of [...readdirSync(join(RAIZ, "web", "src")).filter((a) => a.endsWith(".ts")).sort().map((a) => join(RAIZ, "web", "src", a)), fileURLToPath(import.meta.url)])
  hashBuild.update(readFileSync(arq));
// As contas de estados e municípios (D94) não passam pelo grafo: vão direto dos dados para arquivos próprios.
const DIR_CONTAS = join(RAIZ, "dados", "contas");
const arquivosContas = existsSync(DIR_CONTAS) ? readdirSync(DIR_CONTAS).filter((a) => a.endsWith(".json")).sort() : [];
const FUNCOES_DE_GOVERNO = join(RAIZ, "esquema", "vocabularios", "funcoes-de-governo.json");
for (const arq of [FUNCOES_DE_GOVERNO, ...arquivosContas.map((a) => join(DIR_CONTAS, a))]) hashBuild.update(readFileSync(arq));
const build = "b" + hashBuild.digest("hex").slice(0, 10);
const DIR_BUILD = join(DIR, build);

const pacoteEn = JSON.parse(textoEn);
// i18n.ts lê o pacote daqui fora do navegador; precisa estar definido antes de importar o site.
(globalThis as Record<string, unknown>).brGramaPacote = idioma === "en" ? pacoteEn : null;

const { Dados, FonteCompleta, FonteParcial, PRIMITIVAS, ORCAMENTO_POR_PODER, chaveResposta, aplicarTraducao, arquivoDaPagina, contagens } = await import("../web/src/dados.ts");
type Entidade = import("../web/src/dados.ts").Entidade;
type Fonte = import("../web/src/dados.ts").Fonte;
type ArquivoPagina = import("../web/src/dados.ts").ArquivoPagina;
type Registro = import("../web/src/dados.ts").Registro;
type Nucleo = import("../web/src/dados.ts").Nucleo;
type Geral = import("../web/src/dados.ts").Geral;
type Grafo = import("../web/src/dados.ts").Grafo;
type NoMapa = import("../web/src/dados.ts").NoMapa;
type ArquivoMapa = import("../web/src/dados.ts").ArquivoMapa;
const { Painel } = await import("../web/src/painel.ts");
const { chavesDaBusca, TIPOS_DA_BUSCA } = await import("../web/src/busca.ts");

const grafo = JSON.parse(textoGrafo) as Grafo;
if (idioma === "en") aplicarTraducao(grafo, pacoteEn);
const completa = new FonteCompleta(grafo);
// O que cada Poder pagou no último ano fechado (as mesmas contas da aba Dinheiro), para o gráfico do Início.
const pagoPorPoder: Record<string, number> = {};
for (const [id, poder] of ORCAMENTO_POR_PODER) {
  const m = completa.orcamento(id);
  if (m) pagoPorPoder[poder] = (pagoPorPoder[poder] ?? 0) + (m.valores as { pagamentos_totais: number }).pagamentos_totais;
}
const geral: Geral = { data_referencia: grafo.data_referencia, vocabularios: grafo.vocabularios, cobertura: grafo.cobertura, contagens: contagens(Object.values(grafo.entidades)), exercicio: completa.exercicio };
if (completa.exercicio && Object.keys(pagoPorPoder).length) geral.pago = { ano: completa.exercicio, partes: pagoPorPoder };

// ---------- Núcleo ----------
// O bastante para um link, a busca, o Início, a lista de processos e as raias do fluxo.
// O nome em português (inglês) só serve à busca: vai em busca.json, que chega na primeira tecla.
const CAMPOS_REGISTRO = ["id", "tipo", "nome", "sigla", "contido_em", "orgao", "poder", "tipo_orgao", "esfera", "arquetipo"];
const CAMPOS_PROCESSO = ["resumo", "forma"];
const dadosCompletos = Dados.doGrafo(grafo);
const registros: Registro[] = [];
for (const tipo of TIPOS_DA_BUSCA)
  for (const e of dadosCompletos.todas(tipo)) {
    const r: Record<string, unknown> = {};
    for (const c of [...CAMPOS_REGISTRO, ...(e.tipo === "processo" ? CAMPOS_PROCESSO : [])]) if (e[c] !== undefined) r[c] = e[c];
    registros.push(r as Registro);
  }
const chaves = chavesDaBusca(dadosCompletos);
for (const r of registros) r.b = chaves[r.id];

/**
 * Poderes que agem num processo (D72), o principal primeiro: o de mais etapas; no empate, a ordem
 * de PODERES. O ator sobe de cargo para órgão e de órgão para quem o contém até achar o Poder; um
 * ente federativo conta como "ente". A aba Processos agrupa e filtra por isto sem o grafo inteiro.
 */
const PODERES = ["legislativo", "executivo", "judiciario", "funcoes-essenciais-a-justica", "povo", "ente", "nao-estatal"];
function poderDoAtor(id: string): string | null {
  const ator = grafo.entidades[id];
  if (!ator) return null;
  if (ator.tipo === "ente") return "ente";
  const vistos = new Set<string>();
  for (let x: Entidade | undefined = ator.tipo === "cargo" ? grafo.entidades[ator.orgao as string] : ator; x && !vistos.has(x.id); x = grafo.entidades[x.contido_em as string]) {
    vistos.add(x.id);
    if (x.poder) return x.poder as string;
  }
  return null;
}
for (const r of registros) {
  if (r.tipo !== "processo") continue;
  const etapas = (grafo.entidades[r.id].etapas as { atores: string[] }[] | undefined) ?? [];
  const n = new Map<string, number>();
  for (const et of etapas) for (const p of new Set(et.atores.map(poderDoAtor).filter((x): x is string => !!x))) n.set(p, (n.get(p) ?? 0) + 1);
  r.poderes = [...n.keys()].sort((a, b) => n.get(b)! - n.get(a)! || PODERES.indexOf(a) - PODERES.indexOf(b));
  // Quantas etapas o processo tem e em quantas cada Poder age (na ordem de `poderes`): a faixa de cada cartão da lista (D77).
  r.etapas_n = etapas.length;
  r.poderes_n = (r.poderes as string[]).map((p) => n.get(p)!);
  // A sequência do processo, uma letra por etapa (D81): o número do Poder que age nela (posição em
  // `poderes`), "m" quando agem Poderes diferentes e "-" quando a etapa não tem ator com Poder.
  r.seq = etapas
    .map((et) => {
      const ps = [...new Set(et.atores.map(poderDoAtor).filter((x): x is string => !!x))];
      return ps.length === 1 ? String((r.poderes as string[]).indexOf(ps[0])) : ps.length ? "m" : "-";
    })
    .join("");
}
const nucleo: Nucleo = { build, ...geral, registros };
const porId = new Map(registros.map((r) => [r.id, r as Record<string, unknown>]));

// ---------- Gravação ----------
type Leitura = { campos: Set<string>; todos: boolean };
let atual: { leituras: Map<string, Leitura>; respostas: Map<string, unknown> } | null = null;

const proxies = new Map<string, Entidade>();
function vigiada(e: Entidade): Entidade {
  let p = proxies.get(e.id);
  if (!p) {
    const id = e.id;
    const leitura = () => {
      let l = atual!.leituras.get(id);
      if (!l) atual!.leituras.set(id, (l = { campos: new Set(), todos: false }));
      return l;
    };
    p = new Proxy(e, {
      get(alvo, campo, rec) {
        if (typeof campo === "string" && atual) leitura().campos.add(campo);
        return Reflect.get(alvo, campo, rec);
      },
      has(alvo, campo) {
        if (typeof campo === "string" && atual) leitura().campos.add(campo);
        return Reflect.has(alvo, campo);
      },
      ownKeys(alvo) {
        if (atual) leitura().todos = true;
        return Reflect.ownKeys(alvo);
      },
    });
    proxies.set(id, p);
  }
  if (atual && !atual.leituras.has(e.id)) atual.leituras.set(e.id, { campos: new Set(), todos: false });
  return p;
}

/** Fonte que responde pela completa e grava cada resposta e cada entidade tocada. */
const gravadora = new Proxy(completa as unknown as Fonte, {
  get(alvo, nome) {
    const metodo = Reflect.get(alvo, nome) as unknown;
    if (typeof metodo !== "function") return metodo;
    return (arg: string) => {
      const r = (metodo as (a: string) => unknown).call(alvo, arg);
      if (nome === "get") return r ? vigiada(r as Entidade) : r;
      if (!(PRIMITIVAS as readonly string[]).includes(nome as string)) return r;
      let guardar: unknown = r;
      let devolver: unknown = r;
      if (Array.isArray(r) && (r.length === 0 || (r[0] as Entidade).vigencia !== undefined || (r[0] as Entidade).tipo !== undefined) && nome !== "processosCom") {
        guardar = (r as Entidade[]).map((e) => e.id);
        devolver = (r as Entidade[]).map(vigiada);
      } else if (r && typeof r === "object" && (r as Entidade).tipo !== undefined) {
        guardar = (r as Entidade).id;
        devolver = vigiada(r as Entidade);
      } else if (r === undefined) guardar = null;
      atual?.respostas.set(chaveResposta(nome as string, arg), guardar);
      return devolver;
    };
  },
});

// Elemento falso: o painel só escreve innerHTML e lê scrollTop/querySelector.
const elementoFalso = () => ({ innerHTML: "", scrollTop: 0, addEventListener() {}, querySelector: () => null }) as unknown as HTMLElement;
const eventos = { selecionar() {}, selecionarEtapa() {}, alternarRegime() {} };

/** Desenha tudo o que a página de um id pode mostrar; devolve o HTML concatenado. */
function desenhar(dados: InstanceType<typeof Dados>, id: string): string {
  const el = elementoFalso();
  const painel = new Painel(el, dados, eventos);
  const partes: string[] = [];
  // O conteúdo dos balões (definições e fontes) também entra na conferência.
  const tela = () => partes.push(el.innerHTML, ...(painel as unknown as { pops: string[] }).pops);
  const e = dados.get(id);
  if (!e) return "";
  if (e.tipo === "processo") {
    const regimes = [null, ...((e.regimes as { id: string }[] | undefined) ?? []).map((r) => r.id)];
    for (const rg of regimes) {
      painel.mostrarProcesso(dados.get(id)!, rg);
      tela();
      for (const et of e.etapas as { id: string }[]) {
        painel.mostrarEtapa(dados.get(id)!, et.id, rg);
        tela();
      }
    }
  }
  // Toda entidade abre também pela ficha (um processo, pelo link "←" das etapas ou pela busca no mapa).
  painel.mostrar(id);
  const adiadas = (painel as unknown as { adiadas: Map<string, () => string> }).adiadas;
  // As partes adiadas criam balões: desenha todas antes de juntar o conteúdo deles.
  const resto = [...adiadas.values()].map((f) => f());
  tela();
  partes.push(...resto);
  return partes.join("\n<!-- -->\n");
}

// Que páginas existem: tudo o que o painel abre, e tudo o que alguma página liga (data-id). Relações
// "ocupa" não têm página (nenhuma tela as abre; Neon, revisão da D70).
const TIPOS_COM_PAGINA = new Set(["orgao", "cargo", "objeto", "processo", "ente", "pessoa", "aviso", "variacao", "relacao"]);
const temPagina = (e: Entidade) => TIPOS_COM_PAGINA.has(e.tipo) && !(e.tipo === "relacao" && e.relacao === "ocupa");
const fila = Object.values(grafo.entidades)
  .filter(temPagina)
  .map((e) => e.id);
const vistas = new Set(fila);

const dadosGravando = Dados.doGrafo(grafo);
dadosGravando.trocarFonte(gravadora);
const arquivos = new Map<string, ArquivoPagina>();
const htmlCompleto = new Map<string, string>();
const linksSemPagina = new Map<string, string>();

for (let i = 0; i < fila.length; i++) {
  const id = fila[i];
  atual = { leituras: new Map(), respostas: new Map() };
  const html = desenhar(dadosGravando, id);
  const gravado = atual;
  atual = null;
  htmlCompleto.set(id, html);
  for (const m of html.matchAll(/data-id="([^"]+)"/g)) {
    const alvo = m[1].replaceAll("&amp;", "&");
    if (vistas.has(alvo)) continue;
    const e = grafo.entidades[alvo];
    // Um link para algo fora dos tipos com página (ex.: uma norma afetada por um aviso) também ganha página.
    if (e) {
      vistas.add(alvo);
      fila.push(alvo);
    } else linksSemPagina.set(alvo, id);
  }
  // Campos lidos de cada entidade; o que o núcleo já traz igual fica de fora.
  const e: ArquivoPagina["e"] = {};
  for (const [eid, l] of gravado.leituras) {
    const original = grafo.entidades[eid] as Record<string, unknown>;
    const reg = porId.get(eid);
    const campos = l.todos ? Object.keys(original) : [...l.campos].filter((c) => c in original);
    const falta: Record<string, unknown> = {};
    for (const c of campos) if (c !== "id" && (!reg || JSON.stringify(reg[c]) !== JSON.stringify(original[c]))) falta[c] = original[c];
    if (Object.keys(falta).length || !reg) e[eid] = falta;
  }
  arquivos.set(id, { e, r: Object.fromEntries(gravado.respostas) });
}

// ---------- Conferência de completude ----------
let erros = 0;
const amostraErros: string[] = [];
for (const [id, arquivo] of arquivos) {
  const parcial = new FonteParcial(nucleo.registros);
  parcial.juntar(structuredClone(arquivo));
  const dados = new Dados(parcial, geral, nucleo.registros);
  const html = desenhar(dados, id);
  if (html !== htmlCompleto.get(id) || parcial.faltas.length) {
    erros++;
    if (amostraErros.length < 8) {
      const a = htmlCompleto.get(id)!;
      let k = 0;
      while (k < a.length && a[k] === html[k]) k++;
      amostraErros.push(`${id}: ${parcial.faltas.length ? `consultas sem resposta: ${parcial.faltas.slice(0, 3).join(", ")}` : `difere em ${k}: «${a.slice(k, k + 80)}» × «${html.slice(k, k + 80)}»`}`);
    }
  }
}
if (erros) {
  console.error(`paginas.ts (${idioma}): ${erros} páginas não se desenham iguais só com o núcleo e o arquivo delas.`);
  for (const a of amostraErros) console.error(`  ${a}`);
  process.exit(1);
}

// ---------- Gravação em disco ----------
if (idioma === "br") {
  // Builds antigos saem; o grafo e as traduções inteiras vão para a pasta do build.
  for (const d of readdirSync(DIR)) if (/^b[0-9a-f]{10}$/.test(d) && d !== build) rmSync(join(DIR, d), { recursive: true, force: true });
  mkdirSync(DIR_BUILD, { recursive: true });
  for (const arq of ["grafo.json", "en.json"]) if (existsSync(join(DIR, arq))) renameSync(join(DIR, arq), join(DIR_BUILD, arq));
}
const dirPaginas = join(DIR_BUILD, idioma, "e");
rmSync(join(DIR_BUILD, idioma), { recursive: true, force: true });
mkdirSync(dirPaginas, { recursive: true });
let maior = { id: "", gz: 0 };
let totalGz = 0;
const LIMITE_GZ = 40 * 1024;
const grandes: string[] = [];
for (const [id, arquivo] of arquivos) {
  const texto = JSON.stringify(arquivo);
  writeFileSync(join(DIR_BUILD, idioma, arquivoDaPagina(id)), texto);
  const gz = gzipSync(texto).length;
  totalGz += gz;
  if (gz > maior.gz) maior = { id, gz };
  if (gz > LIMITE_GZ) grandes.push(`${id} (${(gz / 1024).toFixed(0)} KB)`);
}

// Unidades do SIORG para a busca (D63): as que já são nós do mapa ficam de fora.
const unidades: [string, string, string, string, number, string, string][] = [];
for (const est of dadosCompletos.todas("estrutura").length ? dadosCompletos.todas("estrutura") : Object.values(grafo.entidades).filter((x) => x.tipo === "estrutura")) {
  const dono = grafo.entidades[est.de as string];
  if (!dono) continue;
  for (const u of est.unidades as { codigo: string; nome: string; sigla?: string; colegiada?: boolean; mapa?: string }[]) {
    if (u.mapa) continue;
    unidades.push([est.id, u.codigo, u.nome, u.sigla ?? "", u.colegiada ? 1 : 0, (dono.sigla as string) ?? dono.nome, dono.id]);
  }
}
const nomesPt = Object.fromEntries(registros.map((r) => [r.id, grafo.entidades[r.id].nome_pt]).filter(([, n]) => n));
writeFileSync(join(DIR_BUILD, idioma, "busca.json"), JSON.stringify({ unidades, nomes_pt: nomesPt }));

// ---------- Mapa por níveis (D73) ----------
// Cada nó com o que o mapa desenha; as relações entre nós; os nós com aviso. O cliente monta um
// nível de cada vez (no máximo umas 150 caixas) e não precisa do grafo inteiro.
const regiaoDe = grafo.regiao_de;
const ehNoMapa = (id: string) => id in regiaoDe;
const nosMapa: Record<string, NoMapa> = {};
for (const id of Object.keys(regiaoDe)) {
  const e = grafo.entidades[id];
  const pai = (e.tipo === "cargo" ? e.orgao : e.contido_em) as string | undefined;
  const orgao = e.tipo === "cargo" ? grafo.entidades[e.orgao as string] : e;
  const no: NoMapa = { n: e.nome, t: e.tipo, r: regiaoDe[id] };
  if (e.sigla) no.s = e.sigla as string;
  if (e.tipo_orgao) no.f = e.tipo_orgao as string;
  // O organograma junta irmãos por tipo (D74): objetos pelo tipo de objeto; entes, primeiro pela esfera.
  if (e.tipo === "objeto" && e.tipo_objeto) no.f = e.tipo_objeto as string;
  // A esfera de todo nó que não é federal: o organograma reparte cada parte do Estado por nível (D86).
  // Sem esfera registrada (alguns objetos, comuns a todos os níveis), "-".
  const esfera = (orgao?.esfera ?? e.esfera) as string | undefined;
  if (esfera !== "federal") no.e = esfera ?? "-";
  if (orgao?.poder) no.p = orgao.poder as string;
  // Órgão (ou cargo de órgão) de um estado ou município específico: de quem é e que órgão típico ele é ali (D83).
  if (orgao?.ente && orgao.ente !== "ente:uniao" && !orgao.arquetipo) {
    no.en = orgao.ente as string;
    if (e.instancia_de && ehNoMapa(e.instancia_de as string)) no.i = e.instancia_de as string;
  }
  if (pai && ehNoMapa(pai)) no.pai = pai;
  if (e.tipo === "cargo") {
    const q = e.quantidade as number | null;
    if (q && q > 1) no.q = q;
    const ocup = dadosCompletos.ocupantes(id);
    if (q === 1 && ocup.length === 1) no.o = `${ocup[0].pessoa.nome}${ocup[0].partido?.sigla ? ` (${ocup[0].partido.sigla})` : ""}`;
  }
  nosMapa[id] = no;
}
const relMapa: ArquivoMapa["rel"] = [];
for (const r of dadosCompletos.todas("relacao"))
  if (r.relacao !== "ocupa" && ehNoMapa(r.de as string) && ehNoMapa(r.para as string)) relMapa.push([r.id, r.de as string, r.para as string, r.relacao as string]);
for (const v of dadosCompletos.todas("variacao")) {
  const de = v.instancia as string | undefined;
  if (de && ehNoMapa(de) && ehNoMapa(v.difere_de as string)) relMapa.push([v.id, de, v.difere_de as string, "variacao"]);
}
const avisosMapa = new Set<string>();
for (const a of dadosCompletos.todas("aviso"))
  for (const alvo of a.afeta as string[]) {
    const no = dadosCompletos.noDe(alvo);
    if (no) avisosMapa.add(no);
  }
// Quantos nós o organograma tem em cada parte: o Início mostra sem baixar o mapa (D77).
// A parte é a do nó mais alto: fora de "entes", a região; dentro, o Poder do órgão (D86, igual a web/src/mapa.ts).
nucleo.partes = {};
const PODERES_DO_MAPA = new Set(["povo", "legislativo", "executivo", "judiciario"]);
for (const id of Object.keys(nosMapa)) {
  let alto = nosMapa[id];
  while (alto.pai) alto = nosMapa[alto.pai];
  const parte = alto.r !== "entes" ? alto.r : alto.t === "objeto" ? "objetos" : PODERES_DO_MAPA.has(alto.p ?? "") ? alto.p! : "funcoes";
  nucleo.partes[parte] = (nucleo.partes[parte] ?? 0) + 1;
}
// As exceções de estados e municípios, para o organograma de um ente específico (D83).
const variacoesMapa: NonNullable<ArquivoMapa["variacoes"]> = dadosCompletos.todas("variacao").map((v) => {
  const [de, por] = [v.difere_de as string | undefined, v.instancia as string | undefined];
  return { id: v.id, n: v.nome, ...(de && ehNoMapa(de) ? { de } : {}), ...(por && ehNoMapa(por) ? { por } : {}), entes: (v.entes as string[]) ?? [], ab: (v.abrangencia as string) ?? "ente" };
});
const textoMapa = JSON.stringify({ nos: nosMapa, rel: relMapa, avisos: [...avisosMapa], variacoes: variacoesMapa } satisfies ArquivoMapa);
// Os municípios de cada estado, para escolher um no organograma: a lista inteira vem do build dos dados
// (a maioria não tem página no site), e o nome é o mesmo nos dois idiomas.
const municipiosPorUf = (grafo as unknown as { municipios?: Record<string, [string, string][]> }).municipios;
if (!municipiosPorUf) throw new Error("grafo.json sem a lista de municípios: rode scripts/build-dados.ts.");
writeFileSync(join(DIR_BUILD, "municipios.json"), JSON.stringify(municipiosPorUf));

// ---------- Contas de estados e municípios (D94) ----------
// Um arquivo com os estados (e a soma dos municípios de cada um) e um por estado com os municípios dele.
if (arquivosContas.length) {
  type Conta = import("../web/src/dados.ts").Conta;
  type ContasEstados = import("../web/src/dados.ts").ContasEstados;
  interface ContasUf { exercicio: number; de: string; contas: Record<string, Conta>; sem_declaracao?: string[]; nao_confere?: string[] }
  const { funcoes: oficiais, nomes_no_site, subfuncoes } = JSON.parse(readFileSync(FUNCOES_DE_GOVERNO, "utf8")) as Record<"funcoes" | "nomes_no_site" | "subfuncoes", Record<string, string>>;
  const funcoes = { ...oficiais, ...nomes_no_site };
  const lidas = arquivosContas.map((a) => JSON.parse(readFileSync(join(DIR_CONTAS, a), "utf8")) as ContasUf);
  const ano = Math.max(...lidas.map((c) => c.exercicio));
  const geralContas: ContasEstados = { ano, funcoes, subfuncoes, estados: {}, municipios: {} };
  const dirContas = join(DIR_BUILD, "contas");
  mkdirSync(dirContas, { recursive: true });
  const somar = (a: Record<string, number>, b: Record<string, number>) => {
    for (const [k, v] of Object.entries(b)) a[k] = (a[k] ?? 0) + v;
  };
  let maiorContas = 0;
  for (const c of lidas.filter((x) => x.exercicio === ano)) {
    const uf = c.de.slice(5);
    const { [c.de]: doEstado, ...dosMunicipios } = c.contas;
    if (doEstado) {
      // Para os estados serem comparáveis, a parte dos municípios no ICMS e no IPVA sai do gasto e da receita de quem a declarou como gasto.
      const rep = doEstado.repasse_aos_municipios;
      if (rep) {
        doEstado.pago -= rep.total;
        doEstado.funcoes["28"] -= rep.total;
        if (doEstado.subfuncoes?.["28.845"]) doEstado.subfuncoes["28.845"] -= rep.total;
        doEstado.receita -= rep.total;
        doEstado.receitas.icms -= rep.icms;
        doEstado.receitas.ipva -= rep.ipva;
      }
      geralContas.estados[uf] = doEstado;
    }
    if (uf === "df") continue;
    const soma = { populacao: 0, pago: 0, funcoes: {}, receita: 0, receitas: {} } as Conta;
    // Em milhares de reais e só com o fim do id: o arquivo de Minas Gerais tem 853 municípios.
    const mil = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v / 1000)]).filter(([, v]) => v));
    const compactas: Record<string, unknown> = {};
    for (const [id, m] of Object.entries(dosMunicipios)) {
      soma.populacao += m.populacao;
      soma.pago += m.pago;
      soma.receita += m.receita;
      somar(soma.funcoes, m.funcoes);
      somar(soma.receitas, m.receitas);
      compactas[id.slice(c.de.length + 1)] = [m.populacao, Math.round(m.pago / 1000), Math.round(m.receita / 1000), mil(m.funcoes), mil(m.receitas)];
    }
    geralContas.municipios[uf] = { ...soma, n: Object.keys(dosMunicipios).length };
    const resto = (ids?: string[]) => (ids ?? []).filter((x) => x !== c.de).map((x) => x.slice(c.de.length + 1));
    const texto = JSON.stringify({ contas: compactas, sem: resto(c.sem_declaracao), naoConfere: resto(c.nao_confere) });
    writeFileSync(join(dirContas, `${uf}.json`), texto);
    maiorContas = Math.max(maiorContas, gzipSync(texto).length);
  }
  const texto = JSON.stringify(geralContas);
  writeFileSync(join(dirContas, "estados.json"), texto);
  console.log(`contas de ${ano}: ${Object.keys(geralContas.estados).length} estados, ${Object.values(geralContas.municipios).reduce((s, m) => s + m.n, 0)} municípios; estados.json ${(gzipSync(texto).length / 1024).toFixed(1)} KB, maior ${(maiorContas / 1024).toFixed(1)} KB comprimido`);
}
writeFileSync(join(DIR_BUILD, idioma, "mapa.json"), textoMapa);
const gzMapa = gzipSync(textoMapa).length;

const textoNucleo = JSON.stringify(nucleo);
writeFileSync(join(DIR, idioma === "en" ? "nucleo-en.json" : "nucleo.json"), textoNucleo);
const gzNucleo = gzipSync(textoNucleo).length;
console.log(
  `paginas.ts (${idioma}): build ${build}; núcleo ${registros.length} registros, ${(gzNucleo / 1024).toFixed(1)} KB comprimido; ${arquivos.size} páginas, todas conferidas; maior ${maior.id} ${(maior.gz / 1024).toFixed(1)} KB; média ${(totalGz / arquivos.size / 1024).toFixed(1)} KB; ${unidades.length} unidades do SIORG; mapa ${Object.keys(nosMapa).length} nós e ${relMapa.length} ligações, ${(gzMapa / 1024).toFixed(1)} KB comprimido.`,
);
if (linksSemPagina.size) console.log(`  ${linksSemPagina.size} links para entidades sem página (ex.: ${[...linksSemPagina].slice(0, 3).map(([a, de]) => `${a} em ${de}`).join("; ")})`);
if (grandes.length) console.log(`  aviso: ${grandes.length} páginas passam de 40 KB comprimidos: ${grandes.slice(0, 5).join(", ")}`);
// O limite era 60 KB (D67); passou a 70 KB quando entraram os órgãos próprios de estados e municípios (D83).
if (gzNucleo > 70 * 1024) {
  console.error(`paginas.ts: o núcleo passou de 70 KB comprimidos (${(gzNucleo / 1024).toFixed(1)} KB; D67, D83).`);
  process.exit(1);
}
void statSync;
