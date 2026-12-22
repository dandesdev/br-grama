// Importa as contas anuais dos estados e dos municípios (D94) do Siconfi, do Tesouro Nacional: a
// Declaração de Contas Anuais (DCA), que cada ente envia todo ano (LRF, art. 51). Duas etapas:
//   npx tsx scripts/importar/siconfi-dca.ts baixar          → baixa o que falta e grava um resumo por estado em pesquisa/brutos/siconfi-dca/
//   npx tsx scripts/importar/siconfi-dca.ts gerar "<notas>" → confere as somas e cria as contas (contas:) em dados/contas/
//
// De cada ente saem dois anexos: o I-E (despesa por função e subfunção) e o I-C (receita). As respostas
// inteiras passam de 1 GB; guardamos o valor pago de cada função e subfunção e a receita até o nível
// que separa os impostos e os repasses, que basta para refazer todas as contas (D17).
// "baixar" pode ser interrompido e chamado de novo: ele pula o que já está no resumo.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dirname, "..", "..");
const EXERCICIO = Number(process.env.EXERCICIO ?? 2025);
const HOJE = new Date().toISOString().slice(0, 10);
const TAREFA = "importacao-siconfi-dca";
const FONTE = "fonte:siconfi-dca";
const API = "https://apidatalake.tesouro.gov.br/ords/siconfi/tt/dca";
const DIR_BRUTO = join(RAIZ, "pesquisa", "brutos", "siconfi-dca", String(EXERCICIO));
const DIR_CONTAS = join(RAIZ, "dados", "contas");
const ENTES = join(RAIZ, "dados", "entes");
/** A documentação da API pede no máximo um pedido por segundo: cada pedido espera a vez. */
const INTERVALO = 1050;
const PARALELO = 3;
/** PARCIAL=1 em "gerar": usa só o que já baixou, para ver a tela antes de o download acabar. */
const PARCIAL = process.env.PARCIAL === "1";
let proximaVez = 0;
async function esperarAVez() {
  const agora = Date.now();
  proximaVez = Math.max(agora, proximaVez + INTERVALO);
  await new Promise((ok) => setTimeout(ok, proximaVez - agora));
}

interface Item { coluna: string; cod_conta: string; conta: string; valor: number | null; populacao: number }
/** O resumo de um ente: `d` é o pago por função ("10") e subfunção ("10.301"), `r` a receita bruta e as deduções por conta. */
interface Resumo { pop: number; total: number; intra: number; d: Record<string, number>; r: Record<string, [bruta: number, deducoes: number]>; rt: [bruta: number, deducoes: number] }
/** null: o ente não entregou a declaração do ano (a API responde vazio). */
type Resumos = Record<string, Resumo | null>;
interface Ente { id: string; codigo: string; uf: string; estado: boolean }

function entes(): Ente[] {
  const lista: Ente[] = [];
  for (const arq of readdirSync(ENTES)) {
    const e = JSON.parse(readFileSync(join(ENTES, arq), "utf8")) as { id: string; uf?: string; codigo_ibge?: string; tipo_ente?: string; arquetipo?: string };
    if (!e.uf || !e.codigo_ibge || e.arquetipo) continue;
    lista.push({ id: e.id, codigo: e.codigo_ibge, uf: e.uf.toLowerCase(), estado: e.tipo_ente !== "municipio" });
  }
  return lista;
}

async function pedir(codigo: string, anexo: string): Promise<Item[]> {
  const url = `${API}?an_exercicio=${EXERCICIO}&no_anexo=${encodeURIComponent(anexo)}&id_ente=${codigo}`;
  for (let tentativa = 0; ; tentativa++) {
    try {
      await esperarAVez();
      const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { items: Item[]; hasMore: boolean };
      if (j.hasMore) throw new Error("resposta em mais de uma página");
      return j.items;
    } catch (erro) {
      if (tentativa >= 6) throw new Error(`${codigo} ${anexo}: ${(erro as Error).message}`);
      await new Promise((ok) => setTimeout(ok, 2000 * 2 ** tentativa));
    }
  }
}

/** As contas de receita que guardamos: até o quarto nível e, abaixo dele, os impostos e as cotas-partes. */
const CONTA_GUARDADA = /^\d\.\d\.\d\.\d\.00\.0\.0$|^1\.1\.1\.[234]\.\d\d\.0\.0$|^1\.7\.[12]\.1\.\d\d\.0\.0$/;

function resumir(despesa: Item[], receita: Item[]): Resumo | null {
  if (!despesa.length || !receita.length) return null;
  const res: Resumo = { pop: despesa[0].populacao, total: 0, intra: 0, d: {}, r: {}, rt: [0, 0] };
  let intra = false;
  for (const i of despesa) {
    if (i.coluna !== "Despesas Pagas" || i.valor === null) continue;
    if (/^Despesas Exceto Intra/i.test(i.conta)) res.total = i.valor;
    else if (/^Despesas Intra/i.test(i.conta)) {
      res.intra = i.valor;
      intra = true;
    }
    // As funções vêm antes da linha das intraorçamentárias; se um dia vierem depois dela, a conferência da soma acusa.
    const m = /^(\d\d(?:\.\d{3})?) - /.exec(i.conta);
    if (m && !intra) res.d[m[1]] = (res.d[m[1]] ?? 0) + i.valor;
  }
  for (const i of receita) {
    if (i.valor === null) continue;
    const k = /^Receitas Brutas/i.test(i.coluna) ? 0 : 1;
    if (i.cod_conta === "ReceitasExcetoIntraOrcamentarias") res.rt[k] += i.valor;
    const m = /^RO([\d.]+)$/.exec(i.cod_conta);
    if (m && CONTA_GUARDADA.test(m[1])) (res.r[m[1]] ??= [0, 0])[k] += i.valor;
  }
  return res;
}

const arquivoBruto = (uf: string) => join(DIR_BRUTO, `${uf}.json`);
function lerBruto(uf: string): Resumos {
  return existsSync(arquivoBruto(uf)) ? (JSON.parse(readFileSync(arquivoBruto(uf), "utf8")).entes as Resumos) : {};
}
function gravarBruto(uf: string, r: Resumos) {
  const linhas = Object.keys(r).sort().map((c) => `${JSON.stringify(c)}:${JSON.stringify(r[c])}`);
  writeFileSync(arquivoBruto(uf), `{"fonte":${JSON.stringify(API)},"exercicio":${EXERCICIO},"baixado_em":"${HOJE}","entes":{\n${linhas.join(",\n")}\n}}\n`);
}

async function baixar() {
  mkdirSync(DIR_BRUTO, { recursive: true });
  const todos = entes();
  const porUf = new Map<string, Resumos>();
  for (const e of todos) if (!porUf.has(e.uf)) porUf.set(e.uf, lerBruto(e.uf));
  // Os estados primeiro; depois, os municípios, do mais populoso ao menos.
  const lista = (await (await fetch(API.replace(/dca$/, "entes"), { signal: AbortSignal.timeout(60_000) })).json()) as { items: { cod_ibge: number; populacao: number }[] };
  const pop = new Map(lista.items.map((i) => [String(i.cod_ibge), i.populacao]));
  const fila = todos
    .filter((e) => !(e.codigo in porUf.get(e.uf)!))
    .sort((a, b) => Number(b.estado) - Number(a.estado) || (pop.get(b.codigo) ?? 0) - (pop.get(a.codigo) ?? 0));
  console.log(`${todos.length} entes, ${fila.length} a baixar.`);
  let feitos = 0;
  const falhas: string[] = [];
  const sujos = new Set<string>();
  const gravar = () => {
    for (const uf of sujos) gravarBruto(uf, porUf.get(uf)!);
    sujos.clear();
  };
  const trabalhar = async () => {
    for (let e = fila.shift(); e; e = fila.shift()) {
      try {
        const [d, r] = [await pedir(e.codigo, "DCA-Anexo I-E"), await pedir(e.codigo, "DCA-Anexo I-C")];
        porUf.get(e.uf)![e.codigo] = resumir(d, r);
        sujos.add(e.uf);
      } catch (erro) {
        falhas.push((erro as Error).message);
      }
      if (++feitos % 100 === 0) {
        gravar();
        console.log(`${new Date().toISOString().slice(11, 19)} ${feitos} feitos, ${fila.length} na fila, ${falhas.length} falhas`);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALELO }, trabalhar));
  gravar();
  console.log(`Fim: ${feitos} feitos, ${falhas.length} falhas.`);
  for (const f of falhas.slice(0, 20)) console.log(`  ${f}`);
  if (falhas.length) process.exit(1);
}

/**
 * De onde veio a receita, em partes que não se sobrepõem. Cada conta é [código, o que somar ou tirar].
 * Os valores são líquidos das deduções (a parte que vai ao Fundeb, restituições, repasses constitucionais).
 */
const PARTES_RECEITA: [string, string[], string[]?][] = [
  ["icms", ["1.1.1.4.50.0.0"]],
  ["iss", ["1.1.1.4.51.0.0"]],
  ["ipva", ["1.1.1.2.51.0.0"]],
  ["iptu", ["1.1.1.2.50.0.0"]],
  ["itcmd", ["1.1.1.2.52.0.0"]],
  ["itbi", ["1.1.1.2.53.0.0"]],
  ["irrf", ["1.1.1.3.03.0.0"]],
  ["taxas", ["1.1.0.0.00.0.0"], ["1.1.1.4.50.0.0", "1.1.1.4.51.0.0", "1.1.1.2.51.0.0", "1.1.1.2.50.0.0", "1.1.1.2.52.0.0", "1.1.1.2.53.0.0", "1.1.1.3.03.0.0"]],
  ["contribuicoes", ["1.2.0.0.00.0.0"]],
  ["fundo_participacao", ["1.7.1.1.50.0.0", "1.7.1.1.51.0.0"]],
  ["uniao", ["1.7.1.0.00.0.0", "2.4.1.0.00.0.0"], ["1.7.1.1.50.0.0", "1.7.1.1.51.0.0", "1.7.1.5.00.0.0"]],
  ["estado", ["1.7.2.0.00.0.0", "2.4.2.0.00.0.0"]],
  // A redistribuição do fundo e a complementação da União.
  ["fundeb", ["1.7.5.1.00.0.0", "1.7.1.5.00.0.0"]],
  ["outras_transferencias", ["1.7.0.0.00.0.0", "2.4.0.0.00.0.0"], ["1.7.1.0.00.0.0", "2.4.1.0.00.0.0", "1.7.2.0.00.0.0", "2.4.2.0.00.0.0", "1.7.5.1.00.0.0"]],
  ["emprestimos", ["2.1.0.0.00.0.0"]],
];

/**
 * A parte do ICMS (25%) e do IPVA (50%) que é dos municípios (CF, art. 158, III e IV, "a"). Quase todo estado a
 * desconta da receita (as deduções do ICMS passam de 37%). Quem não desconta (deduções só do Fundeb, de uns
 * 15%) a declara como gasto, na subfunção 28.845: guardamos o valor para o site tirá-lo dos dois lados.
 * O que passar dos 25% e dos 50% é outra transferência e continua como gasto.
 */
function repasseDeclarado(r: Resumo): { total: number; icms: number; ipva: number } | undefined {
  const [icms, dedIcms] = r.r["1.1.1.4.50.0.0"] ?? [0, 0];
  const [ipva] = r.r["1.1.1.2.51.0.0"] ?? [0, 0];
  const cota = 0.25 * icms + 0.5 * ipva;
  const total = Math.round(Math.min(r.d["28.845"] ?? 0, cota));
  if (!icms || Math.abs(dedIcms) / icms > 0.25 || !total) return undefined;
  const doIcms = Math.round((total * 0.25 * icms) / cota);
  return { total, icms: doIcms, ipva: total - doIcms };
}

function gerar(notas: string | undefined) {
  mkdirSync(DIR_CONTAS, { recursive: true });
  const todos = entes();
  const ufs = [...new Set(todos.map((e) => e.uf))].sort();
  const problemas: string[] = [];
  let entregues = 0;
  const faltam: string[] = [];
  for (const uf of ufs) {
    const bruto = lerBruto(uf);
    const daUf = todos.filter((e) => e.uf === uf);
    const contas: Record<string, unknown> = {};
    const semDeclaracao: string[] = [];
    const naoConfere: string[] = [];
    for (const e of daUf) {
      if (!(e.codigo in bruto) && PARCIAL) continue;
      if (!(e.codigo in bruto)) throw new Error(`${e.id} (${e.codigo}) não foi baixado: rode "baixar" de novo.`);
      const r = bruto[e.codigo];
      const soma = r ? Object.entries(r.d).reduce((s, [k, v]) => s + (k.length === 2 ? v : 0), 0) : 0;
      if (!r) {
        semDeclaracao.push(e.id);
        continue;
      }
      const totalReceita = Math.round(r.rt[0] - Math.abs(r.rt[1]));
      // Declaração pela metade ou com erro evidente: receita e despesa a mais de 2,5 vezes uma da outra (ou zeradas, ou
      // negativas), ou saúde e educação abaixo de 15% do gasto (a Constituição manda aplicar 15% e 25% dos impostos).
      if (r.total <= 0 || totalReceita <= 0 || totalReceita < r.total / 2.5 || r.total < totalReceita / 2.5 || (r.d["10"] ?? 0) + (r.d["12"] ?? 0) < 0.15 * r.total) {
        problemas.push(`${e.id}: declaração incompleta (pago ${r.total.toFixed(0)}, receita ${totalReceita})`);
        naoConfere.push(e.id);
        continue;
      }
      // O total por função tem de bater com o total declarado; o que não bate não entra.
      if (Math.abs(soma - r.total) > 1) {
        problemas.push(`${e.id}: funções somam ${soma.toFixed(2)}, total declarado ${r.total.toFixed(2)}`);
        naoConfere.push(e.id);
        continue;
      }
      const liquida = (c: string) => (r.r[c] ? r.r[c][0] - Math.abs(r.r[c][1]) : 0);
      const partes: Record<string, number> = {};
      for (const [nome, mais, menos] of PARTES_RECEITA) {
        const v = Math.round(mais.reduce((s, c) => s + liquida(c), 0) - (menos ?? []).reduce((s, c) => s + liquida(c), 0));
        if (v) partes[nome] = v;
      }
      const resto = totalReceita - Object.values(partes).reduce((s, v) => s + v, 0);
      if (resto) partes.outras = resto;
      const funcoes = Object.fromEntries(Object.entries(r.d).filter(([k, v]) => k.length === 2 && Math.round(v)).map(([k, v]) => [k, Math.round(v)]));
      // As subfunções ficam só nos estados e no DF: nos municípios, dobrariam o arquivo.
      const sub = e.estado ? Object.fromEntries(Object.entries(r.d).filter(([k, v]) => k.length > 2 && Math.round(v)).map(([k, v]) => [k, Math.round(v)])) : undefined;
      const repasse = e.estado && e.uf !== "df" ? repasseDeclarado(r) : undefined;
      contas[e.id] = { populacao: r.pop, pago: Math.round(r.total), funcoes, ...(sub ? { subfuncoes: sub } : {}), receita: totalReceita, receitas: partes, ...(repasse ? { repasse_aos_municipios: repasse } : {}) };
      entregues++;
    }
    faltam.push(...semDeclaracao);
    const id = `contas:${uf}-${EXERCICIO}`;
    const entidade = {
      id,
      tipo: "contas",
      nome: `Contas de ${EXERCICIO} declaradas pelo ${uf === "df" ? "Distrito Federal" : `estado (${uf.toUpperCase()}) e pelos municípios dele`}`,
      de: `ente:${uf}`,
      exercicio: EXERCICIO,
      moeda: "BRL",
      contas,
      ...(semDeclaracao.length ? { sem_declaracao: semDeclaracao } : {}),
      ...(naoConfere.length ? { nao_confere: naoConfere } : {}),
      vigencia: { de: `${EXERCICIO}-01-01`, ate: `${EXERCICIO}-12-31` },
      fontes: [{ ref: FONTE, dispositivo: `DCA ${EXERCICIO}, anexos I-E (despesas pagas por função, exceto intraorçamentárias) e I-C (receitas, exceto intraorçamentárias)` }],
      confianca: "oficial",
      verificacao: { status: notas ? "verificado" : "coletado", em: HOJE, tarefa: TAREFA, ...(notas ? { notas } : {}) },
    };
    writeFileSync(join(DIR_CONTAS, `${uf}-${EXERCICIO}.json`), `${JSON.stringify(entidade, null, 1)}\n`);
  }
  console.log(`${ufs.length} arquivos, ${entregues} entes com contas, ${faltam.length} sem.`);
  console.log(`Contas que não fecham ou incompletas (ficaram de fora): ${problemas.length}`);
  for (const p of problemas.slice(0, 30)) console.log(`  ${p}`);
}

const etapa = process.argv[2];
if (etapa === "baixar") await baixar();
else if (etapa === "gerar") gerar(process.argv[3]);
else {
  console.error('Uso: npx tsx scripts/importar/siconfi-dca.ts baixar | gerar ["<notas da verificação>"]');
  process.exit(1);
}
