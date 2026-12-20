// Gera o desenho do Brasil que o Início usa (D80): o contorno de cada estado e um ponto por município.
// Uso: npx tsx scripts/importar/ibge-malhas.ts <pasta com ufs.geojson e municipios.geojson>
//
// Fonte: API de malhas geográficas do IBGE (v3), qualidade mínima:
//   https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=UF&formato=application/vnd.geo+json&qualidade=minima
//   https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=municipio&formato=application/vnd.geo+json&qualidade=minima
//
// O que o script faz e o que não é do IBGE:
// - o ponto de cada município é o centro de área do maior polígono dele na malha, calculado aqui;
// - o contorno de cada estado é simplificado (tolerância de 0,04 grau) e perde as ilhas pequenas;
// - Brasília, que a malha traz como município, não vira ponto: o DF não se divide em municípios (CF, art. 32).
// Confere que todo município da malha está em dados/entes (DTB 2025) e falha se algum não estiver.
// Município de dados/entes que a malha ainda não traz (instalado depois dela) fica sem ponto e vai
// listado em "sem_ponto"; o número de municípios de cada estado vem de dados/entes, não da malha.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const [pasta] = process.argv.slice(2);
if (!pasta) throw new Error("Informe a pasta com ufs.geojson e municipios.geojson");

const RAIZ = join(import.meta.dirname, "..", "..");
const ENTES = join(RAIZ, "dados", "entes");
const SAIDA = join(RAIZ, "web", "src", "geo");

type Anel = [number, number][];
interface Feicao { properties: { codarea: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: Anel[] | Anel[][] } }
const ler = (nome: string) => (JSON.parse(readFileSync(join(pasta, nome), "utf8")) as { features: Feicao[] }).features;
/** Os anéis de fora de uma feição (os buracos, se houver, ficam de fora do desenho). */
const aneis = (f: Feicao): Anel[] => (f.geometry.type === "Polygon" ? [(f.geometry.coordinates as Anel[])[0]] : (f.geometry.coordinates as Anel[][]).map((p) => p[0]));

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

/** Douglas-Peucker: tira os pontos que se afastam menos que a tolerância da linha entre os vizinhos que ficam. */
function simplificar(anel: Anel, tolerancia: number): Anel {
  const manter = new Uint8Array(anel.length);
  manter[0] = manter[anel.length - 1] = 1;
  // O anel fecha no ponto em que começa: parte-se em dois no ponto mais distante do primeiro.
  let longe = 0;
  for (let i = 1; i < anel.length; i++) if (Math.hypot(anel[i][0] - anel[0][0], anel[i][1] - anel[0][1]) > Math.hypot(anel[longe][0] - anel[0][0], anel[longe][1] - anel[0][1])) longe = i;
  manter[longe] = 1;
  const pilha: [number, number][] = [[0, longe], [longe, anel.length - 1]];
  while (pilha.length) {
    const [a, b] = pilha.pop()!;
    const [ax, ay] = anel[a];
    const [bx, by] = anel[b];
    const comprimento = Math.hypot(bx - ax, by - ay) || 1e-9;
    let [maior, onde] = [0, -1];
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - anel[i][1]) - (ax - anel[i][0]) * (by - ay)) / comprimento;
      if (d > maior) [maior, onde] = [d, i];
    }
    if (maior > tolerancia && onde > 0) {
      manter[onde] = 1;
      pilha.push([a, onde], [onde, b]);
    }
  }
  return anel.filter((_, i) => manter[i]);
}

// Os entes de dados/: sigla e id de cada estado pelo código do IBGE, e os municípios de cada um.
const estados = new Map<string, { uf: string; id: string }>();
const municipios = new Map<string, string>();
const idDoMunicipio = new Map<string, { nome: string; uf: string }>();
for (const arquivo of readdirSync(ENTES)) {
  const e = JSON.parse(readFileSync(join(ENTES, arquivo), "utf8")) as { id: string; nome: string; tipo_ente?: string; uf?: string; codigo_ibge?: string };
  if (!e.codigo_ibge || !e.uf) continue;
  if (e.tipo_ente === "municipio") {
    municipios.set(e.codigo_ibge, e.uf);
    idDoMunicipio.set(e.codigo_ibge, { nome: e.nome, uf: e.uf });
  }
  else if (e.codigo_ibge.length === 2) estados.set(e.codigo_ibge, { uf: e.uf, id: e.id });
}

// Coordenadas em centésimos de grau a partir do canto noroeste (75° O, 6° N); o y cresce para o sul.
const X = (lon: number) => Math.round((lon + 75) * 100);
const Y = (lat: number) => Math.round((6 - lat) * 100);

const pontos = new Map<string, number[]>();
const vistos = new Set<string>();
for (const f of ler("municipios.geojson")) {
  const codigo = f.properties.codarea;
  // Brasília: o DF não tem municípios.
  if (codigo.startsWith("53")) continue;
  const uf = municipios.get(codigo);
  if (!uf) throw new Error(`Município ${codigo} está na malha e não em dados/entes`);
  vistos.add(codigo);
  const maior = aneis(f).map(centro).sort((a, b) => b.area - a.area)[0];
  if (!pontos.has(uf)) pontos.set(uf, []);
  pontos.get(uf)!.push(X(maior.x), Y(maior.y));
}
const semPonto = [...municipios.keys()].filter((codigo) => !vistos.has(codigo));
const quantos = new Map<string, number>();
for (const uf of municipios.values()) quantos.set(uf, (quantos.get(uf) ?? 0) + 1);

const ufs = ler("ufs.geojson")
  .map((f) => {
    const estado = estados.get(f.properties.codarea);
    if (!estado) throw new Error(`Estado ${f.properties.codarea} não está em dados/entes`);
    const todos = aneis(f).map((a) => ({ a, area: centro(a).area })).sort((x, y) => y.area - x.area);
    // Ficam o maior polígono e os que têm pelo menos um vigésimo dele (ilhas pequenas saem do desenho).
    const grandes = todos.filter((p) => p.area >= todos[0].area / 20).map((p) => simplificar(p.a, 0.04).flatMap(([lon, lat]) => [X(lon), Y(lat)]));
    const dele = pontos.get(estado.uf) ?? [];
    return { uf: estado.uf, id: estado.id, n: quantos.get(estado.uf) ?? 0, aneis: grandes, pontos: dele };
  })
  .sort((a, b) => a.uf.localeCompare(b.uf));
if (ufs.length !== 27) throw new Error(`Esperava 27 unidades da federação e achei ${ufs.length}`);

mkdirSync(SAIDA, { recursive: true });
writeFileSync(join(SAIDA, "brasil.json"), JSON.stringify({ fonte: "fonte:ibge-malhas", sem_ponto: semPonto.map((c) => idDoMunicipio.get(c)!), ufs }) + "\n");
const total = ufs.reduce((s, u) => s + u.n, 0);
console.log(`${ufs.length} unidades da federação, ${total} municípios (${total - semPonto.length} com ponto), ${ufs.reduce((s, u) => s + u.aneis.reduce((t, a) => t + a.length / 2, 0), 0)} pontos de contorno.`);
if (semPonto.length) console.log(`Sem ponto na malha: ${semPonto.map((c) => idDoMunicipio.get(c)!.nome).join(", ")}`);
