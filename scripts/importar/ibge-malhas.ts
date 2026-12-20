// Gera o desenho do Brasil que o Início usa (D80, D84): o contorno de cada estado, o contorno do
// país numa peça só, as divisas entre os municípios e o lugar das capitais.
// Uso: npx tsx scripts/importar/ibge-malhas.ts <pasta com ufs.geojson e municipios.geojson>
//
// Fonte: API de malhas geográficas do IBGE (v3), qualidade mínima:
//   https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=UF&formato=application/vnd.geo+json&qualidade=minima
//   https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=municipio&formato=application/vnd.geo+json&qualidade=minima
//
// O que o script faz e o que não é do IBGE:
// - as divisas: cada trecho de linha da malha municipal entra uma vez só (o que separa dois municípios
//   aparece nos dois polígonos); os trechos são emendados em linhas e simplificados (0,03 grau);
// - "limites" são as linhas que separam estados ou ficam na borda do país; "divisas", as que separam
//   municípios do mesmo estado;
// - o contorno do país é a borda de fora da malha dos estados, simplificada (0,03 grau), sem as ilhas pequenas;
// - o contorno de cada estado é simplificado (0,04 grau) e perde as ilhas pequenas;
// - o ponto de cada capital é o centro de área do maior polígono do município na malha, calculado aqui;
//   o de Brasília é o centro de área do Distrito Federal, que não se divide em municípios (CF, art. 32).
// Confere que todo município da malha está em dados/entes (DTB 2025) e falha se algum não estiver.
// Município de dados/entes que a malha ainda não traz (instalado depois dela) vai listado em
// "sem_malha": o território dele aparece dentro dos municípios de que saiu. O número de municípios de
// cada estado vem de dados/entes, não da malha.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const [pasta] = process.argv.slice(2);
if (!pasta) throw new Error("Informe a pasta com ufs.geojson e municipios.geojson");

const RAIZ = join(import.meta.dirname, "..", "..");
const ENTES = join(RAIZ, "dados", "entes");
const SAIDA = join(RAIZ, "web", "src", "geo");

type Ponto = [number, number];
type Anel = Ponto[];
interface Feicao { properties: { codarea: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: Anel[] | Anel[][] } }
const ler = (nome: string) => (JSON.parse(readFileSync(join(pasta, nome), "utf8")) as { features: Feicao[] }).features;
/** Os anéis de fora de uma feição (os buracos, se houver, ficam de fora do desenho). */
const aneis = (f: Feicao): Anel[] => (f.geometry.type === "Polygon" ? [(f.geometry.coordinates as Anel[])[0]] : (f.geometry.coordinates as Anel[][]).map((p) => p[0]));
/** Todos os anéis de uma feição, com os buracos (para as divisas). */
const todosOsAneis = (f: Feicao): Anel[] => (f.geometry.type === "Polygon" ? (f.geometry.coordinates as Anel[]) : (f.geometry.coordinates as Anel[][]).flat());

/** Área com sinal e centro de área de um anel. */
function centro(anel: Anel): { area: number; x: number; y: number } {
  let [a, x, y] = [0, 0, 0];
  for (let i = 0; i < anel.length - 1; i++) {
    const [x0, y0] = anel[i];
    const [x1, y1] = anel[i + 1];
    const k = x0 * y1 - x1 * y0;
    a += k;
    x += (x0 + x1) * k;
    y += (y0 + y1) * k;
  }
  if (!a) return { area: 0, x: anel[0][0], y: anel[0][1] };
  return { area: Math.abs(a / 2), x: x / (3 * a), y: y / (3 * a) };
}

/** Douglas-Peucker num trecho aberto: tira os pontos que se afastam menos que a tolerância da linha entre os vizinhos que ficam. */
function simplificarLinha(linha: Ponto[], tolerancia: number, fixos: number[] = []): Ponto[] {
  const manter = new Uint8Array(linha.length);
  manter[0] = manter[linha.length - 1] = 1;
  for (const i of fixos) manter[i] = 1;
  const marcos = [0, ...fixos.filter((i) => i > 0 && i < linha.length - 1).sort((a, b) => a - b), linha.length - 1];
  const pilha: [number, number][] = [];
  for (let i = 0; i < marcos.length - 1; i++) pilha.push([marcos[i], marcos[i + 1]]);
  while (pilha.length) {
    const [a, b] = pilha.pop()!;
    const [ax, ay] = linha[a];
    const [bx, by] = linha[b];
    const comprimento = Math.hypot(bx - ax, by - ay) || 1e-9;
    let [maior, onde] = [0, -1];
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - linha[i][1]) - (ax - linha[i][0]) * (by - ay)) / comprimento;
      if (d > maior) [maior, onde] = [d, i];
    }
    if (maior > tolerancia && onde > 0) {
      manter[onde] = 1;
      pilha.push([a, onde], [onde, b]);
    }
  }
  return linha.filter((_, i) => manter[i]);
}

/** O mesmo num anel, que fecha no ponto em que começa: parte-se em dois no ponto mais distante do primeiro. */
function simplificar(anel: Anel, tolerancia: number): Anel {
  let longe = 0;
  for (let i = 1; i < anel.length; i++) if (Math.hypot(anel[i][0] - anel[0][0], anel[i][1] - anel[0][1]) > Math.hypot(anel[longe][0] - anel[0][0], anel[longe][1] - anel[0][1])) longe = i;
  return simplificarLinha(anel, tolerancia, [longe]);
}

/**
 * Emenda trechos soltos em linhas: de um ponto onde se encontram três linhas ou mais (ou onde uma
 * acaba) até o próximo; o que sobra são anéis fechados (ilhas). Cada trecho entra numa linha só.
 */
function emendar(trechos: [Ponto, Ponto][]): Ponto[][] {
  const chave = (p: Ponto) => `${p[0]},${p[1]}`;
  const vizinhos = new Map<string, { p: Ponto; trechos: number[] }>();
  trechos.forEach(([a, b], i) => {
    for (const p of [a, b]) {
      const k = chave(p);
      if (!vizinhos.has(k)) vizinhos.set(k, { p, trechos: [] });
      vizinhos.get(k)!.trechos.push(i);
    }
  });
  const usado = new Uint8Array(trechos.length);
  const seguir = (inicio: Ponto, primeiro: number): Ponto[] => {
    const linha: Ponto[] = [inicio];
    let [aqui, t] = [inicio, primeiro];
    for (;;) {
      usado[t] = 1;
      const [a, b] = trechos[t];
      aqui = chave(a) === chave(aqui) ? b : a;
      linha.push(aqui);
      const no = vizinhos.get(chave(aqui))!;
      if (no.trechos.length !== 2) break;
      const proximo = no.trechos.find((x) => !usado[x]);
      if (proximo === undefined) break;
      t = proximo;
    }
    return linha;
  };
  const linhas: Ponto[][] = [];
  for (const no of vizinhos.values()) if (no.trechos.length !== 2) for (const t of no.trechos) if (!usado[t]) linhas.push(seguir(no.p, t));
  trechos.forEach(([a], i) => {
    if (!usado[i]) linhas.push(seguir(a, i));
  });
  return linhas;
}

// Os entes de dados/: sigla e id de cada estado pelo código do IBGE, a capital dele e os municípios de cada um.
const estados = new Map<string, { uf: string; id: string; capital?: string }>();
const municipios = new Map<string, string>();
const idDoMunicipio = new Map<string, { id: string; nome: string; uf: string }>();
for (const arquivo of readdirSync(ENTES)) {
  const e = JSON.parse(readFileSync(join(ENTES, arquivo), "utf8")) as { id: string; nome: string; tipo_ente?: string; uf?: string; codigo_ibge?: string; capital?: string };
  if (!e.codigo_ibge || !e.uf) continue;
  if (e.tipo_ente === "municipio") {
    municipios.set(e.codigo_ibge, e.uf);
    idDoMunicipio.set(e.codigo_ibge, { id: e.id, nome: e.nome, uf: e.uf });
  }
  else if (e.codigo_ibge.length === 2) estados.set(e.codigo_ibge, { uf: e.uf, id: e.id, capital: e.capital });
}

// Coordenadas em centésimos de grau a partir do canto noroeste (75° O, 6° N); o y cresce para o sul.
const X = (lon: number) => Math.round((lon + 75) * 100);
const Y = (lat: number) => Math.round((6 - lat) * 100);
/** Uma linha em centésimos de grau: o primeiro ponto inteiro e, depois, a diferença para o anterior. */
function emDiferencas(linha: Ponto[]): number[] {
  const saida: number[] = [];
  let [px, py] = [0, 0];
  for (const [lon, lat] of linha) {
    const [x, y] = [X(lon), Y(lat)];
    if (saida.length && x === px && y === py) continue;
    saida.push(x - px, y - py);
    [px, py] = [x, y];
  }
  return saida;
}

// ---- Municípios: as divisas, o lugar das capitais e a conferência com dados/entes ----
const feicoes = ler("municipios.geojson");
const vistos = new Set<string>();
const centros = new Map<string, Ponto>();
/** Cada trecho de linha, uma vez, com os estados dos polígonos em que aparece. */
const trechos = new Map<string, { a: Ponto; b: Ponto; ufs: string[] }>();
for (const f of feicoes) {
  const codigo = f.properties.codarea;
  const uf = codigo.slice(0, 2);
  if (!codigo.startsWith("53")) {
    if (!municipios.has(codigo)) throw new Error(`Município ${codigo} está na malha e não em dados/entes`);
    vistos.add(codigo);
  }
  const maior = aneis(f).map(centro).sort((a, b) => b.area - a.area)[0];
  centros.set(codigo.startsWith("53") ? "53" : codigo, [maior.x, maior.y]);
  for (const anel of todosOsAneis(f))
    for (let i = 0; i < anel.length - 1; i++) {
      const [a, b] = [anel[i], anel[i + 1]];
      const [ka, kb] = [`${a[0]},${a[1]}`, `${b[0]},${b[1]}`];
      if (ka === kb) continue;
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (!trechos.has(k)) trechos.set(k, { a, b, ufs: [] });
      trechos.get(k)!.ufs.push(uf);
    }
}
const semMalha = [...municipios.keys()].filter((codigo) => !vistos.has(codigo));
const quantos = new Map<string, number>();
for (const uf of municipios.values()) quantos.set(uf, (quantos.get(uf) ?? 0) + 1);

const deLimite = (t: { ufs: string[] }) => t.ufs.length === 1 || t.ufs[0] !== t.ufs[1];
const linhasDe = (lista: { a: Ponto; b: Ponto }[]) =>
  emendar(lista.map((t) => [t.a, t.b] as [Ponto, Ponto]))
    .map((l) => emDiferencas(simplificarLinha(l, 0.03)))
    .filter((l) => l.length >= 4);
const divisas = linhasDe([...trechos.values()].filter((t) => !deLimite(t)));
const limites = linhasDe([...trechos.values()].filter(deLimite));

// ---- Estados: o contorno de cada um, a capital e o contorno do país ----
const feicoesUf = ler("ufs.geojson");
const borda = new Map<string, { a: Ponto; b: Ponto; n: number }>();
for (const f of feicoesUf)
  for (const anel of todosOsAneis(f))
    for (let i = 0; i < anel.length - 1; i++) {
      const [a, b] = [anel[i], anel[i + 1]];
      const [ka, kb] = [`${a[0]},${a[1]}`, `${b[0]},${b[1]}`];
      if (ka === kb) continue;
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (!borda.has(k)) borda.set(k, { a, b, n: 0 });
      borda.get(k)!.n++;
    }
// A borda de fora: os trechos que aparecem num estado só. Emendados, dão anéis fechados.
const aneisDoPais = emendar([...borda.values()].filter((t) => t.n === 1).map((t) => [t.a, t.b] as [Ponto, Ponto]))
  .filter((l) => l.length > 3 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1])
  .map((a) => ({ a, area: centro(a).area }))
  .sort((x, y) => y.area - x.area);
if (!aneisDoPais.length) throw new Error("Não achei a borda do país na malha dos estados");
const pais = aneisDoPais.filter((p) => p.area >= aneisDoPais[0].area / 2000).map((p) => simplificar(p.a, 0.03).flatMap(([lon, lat]) => [X(lon), Y(lat)]));

const ufs = feicoesUf
  .map((f) => {
    const codigo = f.properties.codarea;
    const estado = estados.get(codigo);
    if (!estado) throw new Error(`Estado ${codigo} não está em dados/entes`);
    const todos = aneis(f).map((a) => ({ a, area: centro(a).area })).sort((x, y) => y.area - x.area);
    // Ficam o maior polígono e os que têm pelo menos um vigésimo dele (ilhas pequenas saem do desenho).
    const grandes = todos.filter((p) => p.area >= todos[0].area / 20).map((p) => simplificar(p.a, 0.04).flatMap(([lon, lat]) => [X(lon), Y(lat)]));
    // A capital: o município que dados/entes aponta; no DF, o próprio Distrito Federal.
    let capital: { id: string; x: number; y: number };
    if (codigo === "53") {
      const c = centros.get("53");
      if (!c) throw new Error("O Distrito Federal não está na malha municipal");
      capital = { id: estado.id, x: X(c[0]), y: Y(c[1]) };
    } else {
      const municipio = [...idDoMunicipio.entries()].find(([, m]) => m.id === estado.capital);
      if (!municipio) throw new Error(`${estado.uf}: sem capital em dados/entes (rode scripts/importar/ibge-capitais.ts)`);
      const c = centros.get(municipio[0]);
      if (!c) throw new Error(`${estado.uf}: a capital não está na malha`);
      capital = { id: municipio[1].id, x: X(c[0]), y: Y(c[1]) };
    }
    return { uf: estado.uf, id: estado.id, n: quantos.get(estado.uf) ?? 0, capital, aneis: grandes };
  })
  .sort((a, b) => a.uf.localeCompare(b.uf));
if (ufs.length !== 27) throw new Error(`Esperava 27 unidades da federação e achei ${ufs.length}`);

mkdirSync(SAIDA, { recursive: true });
writeFileSync(join(SAIDA, "brasil.json"), JSON.stringify({ fonte: "fonte:ibge-malhas", sem_malha: semMalha.map((c) => ({ nome: idDoMunicipio.get(c)!.nome, uf: idDoMunicipio.get(c)!.uf })), ufs, pais, limites }) + "\n");
// As divisas municipais pesam três vezes o resto: vão num arquivo à parte, que o site busca depois que
// a cena já está na tela (D84).
writeFileSync(join(SAIDA, "divisas.json"), JSON.stringify({ fonte: "fonte:ibge-malhas", divisas }) + "\n");
const total = ufs.reduce((s, u) => s + u.n, 0);
const pontos = (linhas: number[][]) => linhas.reduce((s, l) => s + l.length / 2, 0);
console.log(`${ufs.length} unidades da federação, ${total} municípios (${total - semMalha.length} na malha).`);
console.log(`Contorno dos estados: ${pontos(ufs.flatMap((u) => u.aneis))} pontos; do país: ${pais.length} anéis, ${pontos(pais)} pontos.`);
console.log(`Limites de estado e do país: ${limites.length} linhas, ${pontos(limites)} pontos; divisas municipais: ${divisas.length} linhas, ${pontos(divisas)} pontos.`);
if (semMalha.length) console.log(`Fora da malha: ${semMalha.map((c) => idDoMunicipio.get(c)!.nome).join(", ")}`);
