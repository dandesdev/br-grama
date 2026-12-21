// Mede a interface publicada por um servidor local (ex.: `npx vite preview --port 4173`).
// Uso: node scripts/medir/medir.mjs [--url http://127.0.0.1:4173/] [--n 5] [--perfis celular,desktop]
//        [--so carga,busca,entidade,abas,rotas,interacao,mapa,desenhos] [--rotulo nome]
// Grava relatorio.json, resumo.md e capturas em .medicoes/<rotulo>/ (fora do git).
//
// Contrato com o site (ver web/src/main.ts): globalThis.brGrama aparece quando a tela inicial está
// usável; brGrama.dados.get(id) devolve a entidade; brGrama.abrir(id), se existir, abre a página
// da entidade (senão o script mostra o nó no organograma). A busca é #busca com resultados em
// #busca-resultados li[data-id]; as abas são botões [data-aba].
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { abrir, espera, PERFIS } from "./cdp.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..", "..");
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, v) => (a.startsWith("--") ? [...acc, [a.slice(2), v[i + 1]?.startsWith("--") ? "1" : v[i + 1] ?? "1"]] : acc), []),
);
const URL_BASE = args.url ?? "http://127.0.0.1:4173/";
// Só os idiomas no ar (D91).
const { idiomas: IDIOMAS } = JSON.parse(readFileSync(join(raiz, "br-grama.config.json"), "utf8"));
const N = Number(args.n ?? 5);
const PERFIS_USADOS = (args.perfis ?? "celular,desktop").split(",");
const CENARIOS = new Set((args.so ?? "carga,busca,entidade,abas,rotas,interacao,mapa,desenhos").split(","));
let rotulo = args.rotulo;
if (!rotulo) {
  try {
    rotulo = execSync("git rev-parse --short HEAD", { cwd: raiz }).toString().trim();
  } catch {
    rotulo = "sem-git";
  }
}
const saida = join(raiz, ".medicoes", rotulo);
mkdirSync(saida, { recursive: true });

const ENTIDADES = ["cargo:presidente-da-republica", "org:stf", "cargo:deputado-federal", "org:ministerio-da-saude"];
const ABAS = ["mapa", "processos", "fluxo", "matriz", "dinheiro", "calendario", "sobre", "inicio"];

// Injetado antes de qualquer script do site: hora em que a tela fica usável e tarefas longas.
const SONDA = `(() => {
  globalThis.__tarefas = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) __tarefas.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask", buffered: true }); } catch {}
  const t = setInterval(() => { if (globalThis.brGrama) { globalThis.__pronto = Math.round(performance.now()); clearInterval(t); } }, 20);
})()`;

// Espera dois quadros e uma volta do laço de eventos: o navegador já pintou o que mudou.
const PINTOU = `await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));`;

const mediana = (v) => {
  const s = v.filter((x) => x != null).sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};

async function esperarPronto(b, limite = 180000) {
  const t0 = Date.now();
  while (Date.now() - t0 < limite) {
    const v = await b.avaliar("globalThis.__pronto || 0").catch(() => 0);
    if (v) return v;
    await espera(100);
  }
  return null;
}

async function carga(perfilNome, lang) {
  const perfil = PERFIS[perfilNome];
  const rodadas = [];
  for (let i = 0; i < N; i++) {
    const b = await abrir(perfil);
    try {
      await b.antesDeCarregar(SONDA);
      await b.navegar(URL_BASE + (lang === "en" ? "?lang=en" : ""));
      const pronto = await esperarPronto(b);
      await espera(500);
      const info = await b.avaliar(`({
        fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0),
        tarefas: __tarefas,
        heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
      })`);
      const ate = (pronto ?? Infinity) + 50;
      const maiorTarefa = Math.max(0, ...info.tarefas.filter(([ini]) => ini <= ate).map(([, d]) => d));
      const transf = b.transferencias();
      rodadas.push({ pronto, fcp: info.fcp, maiorTarefa, kb: Math.round(transf.reduce((s, x) => s + x.bytes, 0) / 1024), heap: info.heap, arquivos: transf.map((x) => ({ arquivo: x.url.replace(URL_BASE, ""), kb: +(x.bytes / 1024).toFixed(1) })), erros: [...b.erros] });
      if (i === 0) await b.captura(join(saida, `inicio-${perfilNome}${lang === "en" ? "-en" : ""}.png`));
    } finally {
      await b.fechar();
    }
  }
  return {
    perfil: perfilNome,
    lang: lang ?? "br",
    pronto_ms: mediana(rodadas.map((r) => r.pronto)),
    fcp_ms: mediana(rodadas.map((r) => r.fcp)),
    maior_tarefa_ms: mediana(rodadas.map((r) => r.maiorTarefa)),
    transferido_kb: mediana(rodadas.map((r) => r.kb)),
    rodadas,
  };
}

/** Abre o site uma vez no perfil e roda `f` com a página pronta. */
async function comPagina(perfilNome, lang, f) {
  const b = await abrir(PERFIS[perfilNome]);
  try {
    await b.antesDeCarregar(SONDA);
    await b.navegar(URL_BASE + (lang === "en" ? "?lang=en" : ""));
    await esperarPronto(b);
    await espera(500);
    return await f(b);
  } finally {
    await b.fechar();
  }
}

async function busca() {
  const { casos } = JSON.parse(readFileSync(join(aqui, "busca-esperada.json"), "utf8"));
  const res = [];
  for (const lang of IDIOMAS) {
    const meus = casos.filter((c) => (c.lang ?? "br") === lang);
    if (!meus.length) continue;
    await comPagina("desktop", lang, async (b) => {
      for (const c of meus) {
        const r = await b.avaliar(`(async () => {
          const inp = document.getElementById("busca");
          const lista = document.getElementById("busca-resultados");
          inp.focus(); inp.value = ""; inp.dispatchEvent(new Event("input", { bubbles: true }));
          ${PINTOU}
          const t0 = performance.now();
          inp.value = ${JSON.stringify(c.q)};
          inp.dispatchEvent(new Event("input", { bubbles: true }));
          for (let i = 0; i < 150 && (lista.hidden || !lista.querySelector("li")); i++) await new Promise((r) => setTimeout(r, 20));
          ${PINTOU}
          const ms = Math.round(performance.now() - t0);
          const itens = [...lista.querySelectorAll("li[data-id]")].map((li) => ({ id: li.dataset.id, rotulo: li.textContent.trim() }));
          return { ms, itens };
        })()`);
        const ate = c.ate ?? 1;
        const pos = r.itens.findIndex((it) => it.id === c.primeiro && (!c.rotulo || it.rotulo.includes(c.rotulo)));
        res.push({ q: c.q, lang, esperado: c.primeiro, posicao: pos < 0 ? null : pos + 1, passou: pos >= 0 && pos < ate, ms: r.ms, primeiros: r.itens.slice(0, 3).map((it) => it.id) });
      }
    });
  }
  return res;
}

const ABRIR = (id) => `(async () => {
  const id = ${JSON.stringify(id)};
  const nome = brGrama.dados.get(id).nome;
  const achou = () => [...document.querySelectorAll("h1, h2")].some((h) => h.offsetParent !== null && h.textContent.trim().startsWith(nome));
  const t0 = performance.now();
  if (brGrama.abrir) brGrama.abrir(id); else brGrama.mapa.mostrar(null, id, true);
  for (let i = 0; i < 1500 && !achou(); i++) await new Promise((r) => setTimeout(r, 20));
  ${PINTOU}
  return { ms: Math.round(performance.now() - t0), achou: achou(), altura: Math.max(...[...document.querySelectorAll("#painel, #pagina, main")].map((e) => e.scrollHeight)) };
})()`;

async function entidade(perfilNome) {
  return comPagina(perfilNome, "br", async (b) => {
    const res = [];
    for (const id of ENTIDADES) {
      const r = await b.avaliar(ABRIR(id), 120000);
      res.push({ id, ...r });
      await b.captura(join(saida, `entidade-${perfilNome}-${id.replace(/[:]/g, "_")}.png`));
    }
    // Segunda vez, com o arquivo da página já baixado (fase C: ≤ 300 ms no celular).
    for (const x of res) {
      await b.avaliar(`location.hash = "#/"; new Promise((r) => setTimeout(r, 300))`);
      x.ms_cache = (await b.avaliar(ABRIR(x.id), 120000)).ms;
    }
    return { perfil: perfilNome, entidades: res };
  });
}

async function abas(perfilNome) {
  return comPagina(perfilNome, "br", async (b) => {
    const res = [];
    for (const aba of ABAS) {
      const r = await b.avaliar(`(async () => {
        const bt = document.querySelector('[data-aba="${aba}"]');
        if (!bt || bt.disabled) return { existe: !!bt, desabilitada: !!bt?.disabled };
        const t0 = performance.now();
        bt.click();
        ${PINTOU}
        const ms = Math.round(performance.now() - t0);
        const larg = document.documentElement.clientWidth;
        const transborda = [...document.querySelectorAll("body *")].filter((e) => e.offsetParent !== null && e.getBoundingClientRect().right > larg + 1 && !e.closest(".abas, [data-rola], .chip")).length;
        return { existe: true, ms, transborda };
      })()`);
      res.push({ aba, ...r });
      if (r.existe && !r.desabilitada) await b.captura(join(saida, `aba-${perfilNome}-${aba}.png`));
    }
    return { perfil: perfilNome, abas: res };
  });
}

/** Endereços: um link compartilhado abre a entidade; Voltar retorna à anterior. */
async function rotas() {
  let b = await abrir(PERFIS.desktop);
  const res = {};
  try {
    await b.antesDeCarregar(SONDA);
    await b.navegar(URL_BASE + "#/e/org:stf");
    await esperarPronto(b);
    await espera(1500);
    res.link_compartilhado = await b.avaliar(`[...document.querySelectorAll("h1, h2")].some((h) => h.offsetParent !== null && h.textContent.trim().startsWith(brGrama.dados.get("org:stf").nome))`);
    await b.avaliar(ABRIR("org:senado-federal"));
    await b.avaliar(`(async () => { history.back(); await new Promise((r) => setTimeout(r, 800)); })()`);
    res.voltar = await b.avaliar(`[...document.querySelectorAll("h1, h2")].some((h) => h.offsetParent !== null && h.textContent.trim().startsWith(brGrama.dados.get("org:stf").nome)) && location.href.startsWith(${JSON.stringify(URL_BASE)})`);
    // Arquivo de página que falta (D70): id inexistente mostra "não encontrado"; falha de rede mostra "tentar de novo", que funciona.
    if (await b.avaliar(`!!globalThis.brGrama?.carga`)) {
      // Página nova: a anterior ainda monta o mapa e ocupa o processador.
      await b.fechar();
      b = await abrir(PERFIS.desktop);
      await b.antesDeCarregar(SONDA);
      await b.navegar(URL_BASE + "#/inicio/e/org:nao-existe");
      await esperarPronto(b);
      await espera(1500);
      res.id_inexistente = await b.avaliar(`document.querySelector("#painel h2")?.textContent.trim() === ${JSON.stringify("Não encontrado")}`);
      await b.cmd("Network.setBlockedURLs", { urls: ["*org~senado-federal.json"] });
      await b.avaliar(`location.hash = "#/inicio/e/org:senado-federal"`);
      await espera(1500);
      const comBotao = await b.avaliar(`!!document.querySelector("#painel [data-tentar]")`);
      await b.cmd("Network.setBlockedURLs", { urls: [] });
      await b.avaliar(`document.querySelector("#painel [data-tentar]")?.click()`);
      await espera(1500);
      res.falha_de_rede = comBotao && (await b.avaliar(`document.querySelector("#painel h2")?.textContent.trim().startsWith(brGrama.dados.get("org:senado-federal").nome) === true`));
    }
  } finally {
    await b.fechar();
  }
  return res;
}

/** Metas da fase A (D67): painel do Presidente sem o mapa; Dinheiro ao abrir e a cada tecla. */
async function interacao() {
  return comPagina("desktop", "br", async (b) =>
    b.avaliar(`(async () => {
      const P = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
      const med = (v) => v.sort((a, b) => a - b)[Math.floor((v.length - 1) / 2)];
      const out = {};
      if (brGrama.painel) {
        // Desde a fase B, o arquivo da página chega antes (D70); mede-se só o desenho.
        await brGrama.carga?.garantir("cargo:presidente-da-republica");
        const v = [];
        for (let i = 0; i < 5; i++) { const t0 = performance.now(); brGrama.painel.mostrar("cargo:presidente-da-republica"); await P(); v.push(performance.now() - t0); }
        out.painel_presidente_ms = Math.round(med(v));
      }
      const aba = document.querySelector('[data-aba="dinheiro"]');
      // O grafo inteiro chega antes (D70): mede-se o desenho da aba, não o download.
      await brGrama.carga?.garantirTudo();
      let t0 = performance.now(); aba.click(); await P(); out.dinheiro_abrir_ms = Math.round(performance.now() - t0);
      const campo = document.getElementById("dinheiro-busca");
      if (campo) {
        const v = [];
        for (const q of ["s", "sa", "sau", "saud"]) { const t1 = performance.now(); campo.value = q; campo.dispatchEvent(new Event("input", { bubbles: true })); await P(); v.push(performance.now() - t1); }
        out.dinheiro_tecla_ms = Math.round(med(v));
      }
      return out;
    })()`),
  );
}

/**
 * Organograma (D74, D75): tempo até a árvore aparecer ao abrir #/mapa (desde o início da navegação, com a
 * rede e o processador do perfil); na primeira rodada, também o tempo de mostrar uma seleção funda, de abrir
 * um ramo e de trocar a entidade das relações, a maior lista de irmãos e o menor corpo de letra.
 */
async function mapa(perfilNome) {
  const rodadas = [];
  let detalhes = null;
  for (let i = 0; i < N; i++) {
    const b = await abrir(PERFIS[perfilNome]);
    try {
      await b.antesDeCarregar(SONDA);
      await b.navegar(URL_BASE + "#/mapa");
      const ms = await b.avaliar(`(async () => {
        for (let i = 0; i < 6000 && !globalThis.brGrama?.mapa?.contar(); i++) await new Promise((r) => setTimeout(r, 20));
        ${PINTOU}
        return Math.round(performance.now());
      })()`, 180000);
      rodadas.push(ms);
      if (i === 0) {
        await b.captura(join(saida, `mapa-${perfilNome}.png`));
        detalhes = await b.avaliar(`(async () => {
          const P = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
          const med = (v) => v.sort((a, b) => a - b)[Math.floor((v.length - 1) / 2)];
          const m = brGrama.mapa, rel = brGrama.relacoes;
          const tempo = async (f) => { const t0 = performance.now(); f(); await P(); return Math.round(performance.now() - t0); };
          const ids = ["cargo:presidente-da-republica", "org:stf", "org:congresso-nacional", "org:tcu", "cargo:senador"];
          const selecao = [];
          for (const id of ids) selecao.push(await tempo(() => m.mostrar(null, id, true)));
          // Com os cinco caminhos abertos: quantas caixas há na tela e o menor corpo de letra entre elas.
          const caixas = m.contar();
          const letras = [...document.querySelectorAll("#mapa .nome, #mapa .sub, #mapa .n")].map((e) => parseFloat(getComputedStyle(e).fontSize));
          m.recolher();
          await P();
          const abrir = [];
          for (let k = 0; k < 5; k++) {
            const botao = document.querySelectorAll("#mapa .filhos > .ramo > .no [data-abrir]")[k];
            if (botao) abrir.push(await tempo(() => botao.click()));
          }
          const relacoes = [];
          for (const id of ids) relacoes.push(await tempo(() => rel.mostrar(id)));
          // A maior lista de irmãos depois de agrupar (o que um ramo mostra de uma vez, antes do "Ver mais").
          let maior = ["", 0];
          for (const id of ["topo", ...m.filhos.keys()]) { const k = m.itens(id).length; if (k > maior[1]) maior = [id, k]; }
          m.recolher();
          return { selecao_ms: med(selecao), abrir_ms: med(abrir), relacoes_ms: med(relacoes), caixas, cartoes: rel.contar().cartoes, maior_lista: maior, menor_letra_px: Math.min(...letras) };
        })()`, 180000);
      }
    } finally {
      await b.fechar();
    }
  }
  return { perfil: perfilNome, pronto_ms: mediana(rodadas), rodadas, ...detalhes };
}

/**
 * Raias de um processo (D78) e mosaico do dinheiro (D79). Nas raias: tempo até as setas aparecerem, se
 * há uma caixa por etapa e uma seta por ligação, se alguma caixa cobre outra, o menor corpo de letra e o
 * tempo de destacar uma etapa. No mosaico: quantos blocos há e o maior desvio entre a parte da área de
 * um bloco e a porcentagem escrita nele, em pontos percentuais.
 */
async function desenhos(perfilNome) {
  const b = await abrir(PERFIS[perfilNome]);
  try {
    await b.antesDeCarregar(SONDA);
    await b.navegar(URL_BASE + "#/p/proc:lei-ordinaria?v=raias");
    const raias = await b.avaliar(`(async () => {
      for (let i = 0; i < 6000 && !globalThis.brGrama?.fluxo?.contar().setas; i++) await new Promise((r) => setTimeout(r, 20));
      ${PINTOU}
      const pronto_ms = Math.round(performance.now());
      const P = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
      const etapas = (await brGrama.carga.garantir("proc:lei-ordinaria"), brGrama.dados.get("proc:lei-ordinaria").etapas);
      const esperado = { etapas: etapas.length, setas: etapas.reduce((s, e) => s + e.seguintes.length, 0) };
      const caixas = [...document.querySelectorAll("#fluxo .etapa")];
      const r = caixas.map((c) => c.getBoundingClientRect());
      let sobrepostas = 0;
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right && r[j].left < r[i].right && r[i].top < r[j].bottom && r[j].top < r[i].bottom) sobrepostas++;
      const letras = [...document.querySelectorAll("#fluxo .etapa span, #fluxo .raia-nome span")].filter((e) => e.textContent.trim() && e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize));
      const t0 = performance.now();
      caixas[2].click();
      await P();
      const foco_ms = Math.round(performance.now() - t0);
      return { pronto_ms, esperado, desenhado: brGrama.fluxo.contar(), raias: document.querySelectorAll("#fluxo .raia").length, sobrepostas, menor_letra_px: Math.min(...letras), foco_ms, vivas: document.querySelectorAll("#fluxo .raias-fios path.viva").length };
    })()`, 180000);
    await b.captura(join(saida, `raias-${perfilNome}.png`));
    const mosaico = await b.avaliar(`(async () => {
      const P = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
      location.hash = "#/dinheiro";
      for (let i = 0; i < 6000 && !document.querySelector("#dinheiro .bloco-m"); i++) await new Promise((r) => setTimeout(r, 20));
      await P();
      const medir = () => {
        const blocos = [...document.querySelectorAll("#dinheiro .bloco-m")];
        const area = blocos.map((x) => x.offsetWidth * x.offsetHeight);
        const total = area.reduce((s, a) => s + a, 0);
        // A porcentagem vem no rótulo de cada bloco ("Nome: R$ 1,0 trilhão (46%)").
        const desvios = blocos.map((x, i) => { const m = /\\(([\\d.,]+)%\\)\\s*$/.exec(x.getAttribute("aria-label") ?? ""); return m ? Math.abs((100 * area[i]) / total - parseFloat(m[1].replace(",", "."))) : 0; });
        const larg = document.documentElement.clientWidth;
        return { blocos: blocos.length, maior_desvio_pp: +Math.max(...desvios).toFixed(2), fora_da_tela: blocos.filter((x) => x.getBoundingClientRect().right > larg + 1).length };
      };
      const tudo = medir();
      const t0 = performance.now();
      document.querySelector('#dinheiro .mosaico-grupos [data-grupo="judiciario"]').click();
      await P();
      const zoom_ms = Math.round(performance.now() - t0);
      return { tudo, judiciario: medir(), zoom_ms };
    })()`, 180000);
    await b.captura(join(saida, `mosaico-${perfilNome}.png`));
    return { perfil: perfilNome, raias, mosaico, erros: [...b.erros] };
  } finally {
    await b.fechar();
  }
}

const relatorio = { rotulo, url: URL_BASE, data: new Date().toISOString(), n: N };
if (CENARIOS.has("carga")) {
  relatorio.carga = [];
  for (const p of PERFIS_USADOS) for (const lang of IDIOMAS) relatorio.carga.push(await carga(p, lang));
}
if (CENARIOS.has("busca")) relatorio.busca = await busca();
if (CENARIOS.has("entidade")) relatorio.entidade = await Promise.all(PERFIS_USADOS.map((p) => entidade(p)));
if (CENARIOS.has("abas")) relatorio.abas = await Promise.all(PERFIS_USADOS.map((p) => abas(p)));
if (CENARIOS.has("rotas")) relatorio.rotas = await rotas();
if (CENARIOS.has("interacao")) relatorio.interacao = await interacao();
if (CENARIOS.has("mapa")) {
  relatorio.mapa = [];
  for (const p of PERFIS_USADOS) relatorio.mapa.push(await mapa(p));
}
if (CENARIOS.has("desenhos")) {
  relatorio.desenhos = [];
  for (const p of PERFIS_USADOS) relatorio.desenhos.push(await desenhos(p));
}
writeFileSync(join(saida, "relatorio.json"), JSON.stringify(relatorio, null, 2));

// Resumo legível
const l = [`# Medição ${rotulo} (${relatorio.data.slice(0, 16)}, mediana de ${N})`, ""];
for (const c of relatorio.carga ?? [])
  l.push(`- carga ${c.perfil} ${c.lang}: usável ${c.pronto_ms} ms; 1ª pintura ${c.fcp_ms} ms; maior tarefa antes de usável ${c.maior_tarefa_ms} ms; transferido ${c.transferido_kb} KB${c.rodadas.some((r) => r.erros.length) ? "; ERROS: " + c.rodadas.flatMap((r) => r.erros).slice(0, 2).join(" | ") : ""}`);
if (relatorio.busca) {
  const ok = relatorio.busca.filter((r) => r.passou).length;
  l.push(`- busca: ${ok}/${relatorio.busca.length} casos certos; tempo mediano ${mediana(relatorio.busca.map((r) => r.ms))} ms`);
  for (const r of relatorio.busca.filter((r) => !r.passou)) l.push(`  - "${r.q}" (${r.lang}): esperado ${r.esperado}, posição ${r.posicao ?? "fora"}; vieram ${r.primeiros.join(", ")}`);
}
for (const e of relatorio.entidade ?? []) l.push(`- abrir entidade (${e.perfil}): ${e.entidades.map((x) => `${x.id} ${x.ms} ms (cache ${x.ms_cache} ms)${x.achou ? "" : " (NÃO ABRIU)"}, altura ${x.altura} px`).join("; ")}`);
for (const a of relatorio.abas ?? []) l.push(`- abas (${a.perfil}): ${a.abas.filter((x) => x.existe && !x.desabilitada).map((x) => `${x.aba} ${x.ms} ms${x.transborda ? ` (${x.transborda} elementos transbordam)` : ""}`).join("; ")}`);
for (const m of relatorio.mapa ?? [])
  l.push(`- organograma (${m.perfil}): pronto ${m.pronto_ms} ms (rodadas ${m.rodadas.join(", ")}); seleção funda ${m.selecao_ms} ms; abrir um ramo ${m.abrir_ms} ms; trocar a entidade das relações ${m.relacoes_ms} ms; ${m.caixas} caixas com cinco caminhos abertos; maior lista de irmãos ${m.maior_lista[1]} (${m.maior_lista[0]}); menor letra ${m.menor_letra_px} px`);
for (const d of relatorio.desenhos ?? []) {
  const r = d.raias;
  l.push(`- raias (${d.perfil}): prontas ${r.pronto_ms} ms; ${r.desenhado.etapas} caixas para ${r.esperado.etapas} etapas e ${r.desenhado.setas} setas para ${r.esperado.setas} ligações, em ${r.raias} raias; ${r.sobrepostas} caixas sobrepostas; menor letra ${r.menor_letra_px} px; destacar uma etapa ${r.foco_ms} ms (${r.vivas} setas vivas)`);
  const m = d.mosaico;
  l.push(`- mosaico (${d.perfil}): ${m.tudo.blocos} blocos, maior desvio entre área e valor ${m.tudo.maior_desvio_pp} pp, ${m.tudo.fora_da_tela} fora da tela; Judiciário ${m.judiciario.blocos} blocos, desvio ${m.judiciario.maior_desvio_pp} pp, aproximar ${m.zoom_ms} ms${d.erros.length ? "; ERROS: " + d.erros.slice(0, 2).join(" | ") : ""}`);
}
if (relatorio.interacao) l.push(`- interação (desktop): ${Object.entries(relatorio.interacao).map(([k, v]) => `${k} ${v}`).join("; ")}`);
if (relatorio.rotas) l.push(`- endereços: link compartilhado ${relatorio.rotas.link_compartilhado ? "abre" : "NÃO abre"}; Voltar ${relatorio.rotas.voltar ? "funciona" : "NÃO funciona"}${"id_inexistente" in relatorio.rotas ? `; id inexistente ${relatorio.rotas.id_inexistente ? "mostra não encontrado" : "NÃO mostra não encontrado"}; falha de rede ${relatorio.rotas.falha_de_rede ? "tem tentar de novo, que funciona" : "SEM recuperação"}` : ""}`);
writeFileSync(join(saida, "resumo.md"), l.join("\n") + "\n");
console.log(l.join("\n"));
console.log(`\nRelatório: ${join(saida, "relatorio.json")}`);
