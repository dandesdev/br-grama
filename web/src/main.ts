import { Carga, numero, reais, GRUPOS_RELACAO, type Entidade, type Etapa, type Regime } from "./dados.ts";
import type { Mapa } from "./mapa.ts";
import type { Fluxo } from "./fluxo.ts";
import { BLOCOS, Inicio } from "./inicio.ts";
import { Matriz } from "./matriz.ts";
import { Dinheiro } from "./dinheiro.ts";
import { Calendario } from "./calendario.ts";
import { mostrarSobre } from "./sobre.ts";
import { Painel } from "./painel.ts";
import { Busca, type Achado } from "./busca.ts";
import { ListaProcessos } from "./processos.ts";
import { emIngles, t, traduzirHtml, trocarIdioma } from "./i18n.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const celular = matchMedia("(max-width: 760px)");

// Textos fixos de index.html no idioma escolhido (D66) e o botão que troca de idioma.
traduzirHtml();
const botaoIdioma = $<HTMLButtonElement>("idioma");
if (emIngles) {
  botaoIdioma.textContent = "PT";
  botaoIdioma.lang = "pt";
  botaoIdioma.title = botaoIdioma.ariaLabel = "Versão em português";
}
botaoIdioma.addEventListener("click", trocarIdioma);

const carga = await Carga.iniciar().catch((erro: Error) => {
  $("carregando").innerHTML = `<p>${esc(erro.message)}</p><button class="botao-texto" onclick="location.reload()">${t("Tentar de novo")}</button>`;
  throw erro;
});
const dados = carga.dados;

// Mapa e fluxo (Cytoscape) só carregam quando uma tela precisa deles (D70): o Início abre sem eles.
let mapa: Mapa | null = null;
let fluxo: Fluxo | null = null;
let graficos: Promise<void> | null = null;
function carregarGraficos(): Promise<void> {
  if (graficos) return graficos;
  // Enquanto chegam, o mapa e o fluxo mostram a espera (o grafo inteiro e o Cytoscape levam alguns segundos).
  const esperas = ["mapa", "fluxo"].map((id) => {
    const el = document.createElement("div");
    el.className = "carregando";
    el.setAttribute("role", "status");
    el.innerHTML = `<span class="girador" aria-hidden="true"></span><span>${t("Carregando o mapa…")}</span>`;
    $(id).append(el);
    return el;
  });
  // O mapa por níveis (D73) precisa só de mapa.json, não do grafo inteiro; o pedido dele e o do código correm juntos.
  graficos = Promise.all([import("./graficos.ts"), carga.mapa()]).then(([m, arq]) => {
    for (const el of esperas) el.remove();
    mapa = new m.Mapa($("mapa"), $("mapa-trilha"), dados, arq, {
      ir: (entidade, nivel) => ir({ aba: "mapa", entidade: entidade ?? undefined, nivel: nivel ?? undefined, processo: estado.processo }),
    }, BLOCOS);
    fluxo = new m.Fluxo($("fluxo"), dados, arq, (etapaId) => ir({ aba: "processos", processo: estado.processo, etapa: etapaId, regime: estado.regime, raias: estado.raias }));
    fluxo.cy.on("tap", (ev) => {
      if (ev.target === fluxo!.cy && estado.processo) ir({ aba: "processos", processo: estado.processo, regime: estado.regime });
    });
    // Mostra de novo a rota atual, agora com o mapa e o fluxo: processo, seleção, camadas e enquadramento.
    processoNoMapa = undefined;
    mapa.mostrarAvisos(camadaAvisos);
    for (const input of filtros.querySelectorAll<HTMLInputElement>("input[data-grupo]")) if (!input.checked) mapa.mostrarGrupo(input.dataset.grupo!, false);
    centralizarNaProxima = true;
    aplicar(estado, true);
  });
  graficos.catch(() => {
    graficos = null;
    for (const el of esperas) el.innerHTML = `<p>${t("Não foi possível carregar esta página. Confira a conexão.")}</p>`;
  });
  return graficos;
}
const inicio = new Inicio($("inicio"), dados);
const painel = new Painel($("painel"), dados, {
  selecionar: (id) => abrirEntidade(id, true),
  selecionarEtapa: (processo, etapaId) => ir({ aba: "processos", processo, etapa: etapaId, regime: estado.regime, raias: estado.raias }),
  alternarRegime: (processo, regimeId) => ir({ aba: "processos", processo, etapa: estado.etapa, regime: regimeId ?? undefined, raias: estado.raias }),
  // Da ficha aberta a partir de um processo, volta ao processo; do processo ou de outra ficha, à aba.
  voltar: () => ir({ aba: estado.aba, processo: estado.aba === "processos" && estado.entidade ? estado.processo : undefined, raias: estado.raias }),
  verRaias: () => ir({ ...estado, raias: true }),
});
const matriz = new Matriz($("matriz"), dados, (id) => ir({ aba: "matriz", entidade: id }));
const dinheiro = new Dinheiro($("dinheiro"), dados, (id) => ir({ aba: "dinheiro", entidade: id }));
const listaProcessos = new ListaProcessos($("processos-lista"), dados);
const calendario = new Calendario(
  $("calendario"),
  dados,
  (processo, etapa) => ir({ aba: "processos", processo, etapa }),
  (id) => abrirEntidade(id, true),
);
$("carregando").remove();

// ---------- Endereços (D69 e) ----------
// #/mapa · #/e/<id> (mapa com a entidade) · #/<aba> · #/<aba>/e/<id> · #/processos · #/p/<processo>[/<etapa>]
// Parâmetros: ?p=<processo> (processo ativo fora da aba Processos) e ?r=<regime>.
type Aba = "inicio" | "mapa" | "processos" | "matriz" | "dinheiro" | "calendario" | "sobre";
interface Rota {
  aba: Aba;
  entidade?: string;
  processo?: string;
  etapa?: string;
  regime?: string;
  /** No celular, o processo em raias em vez da lista de etapas (D72). */
  raias?: boolean;
  /** Nível do mapa (D73), quando não é o de costume. */
  nivel?: string;
}
const SLUG: Record<Aba, string> = { inicio: "inicio", mapa: "mapa", processos: "processos", matriz: "competencias", dinheiro: "dinheiro", calendario: "calendario", sobre: "sobre" };
const ABA_DO_SLUG = Object.fromEntries(Object.entries(SLUG).map(([a, s]) => [s, a as Aba])) as Record<string, Aba>;
// Os ids levam ":", que fica legível no endereço.
const cod = (s: string) => encodeURIComponent(s).replace(/%3A/gi, ":");

function formatar(r: Rota): string {
  let caminho: string;
  const params = new URLSearchParams();
  if (r.aba === "processos" && r.processo && !r.entidade) caminho = `p/${cod(r.processo)}${r.etapa ? `/${cod(r.etapa)}` : ""}`;
  else {
    caminho = r.entidade ? `${r.aba === "mapa" ? "" : `${SLUG[r.aba]}/`}e/${cod(r.entidade)}` : SLUG[r.aba];
    if (r.processo) params.set("p", r.processo);
    if (r.etapa && r.processo) params.set("etapa", r.etapa);
  }
  if (r.regime && r.processo) params.set("r", r.regime);
  if (r.raias && r.processo) params.set("v", "raias");
  if (r.nivel && r.aba === "mapa") params.set("n", r.nivel);
  const q = params.toString().replace(/%3A/gi, ":");
  return `#/${caminho}${q ? `?${q}` : ""}`;
}

function ler(hash: string): Rota {
  const [caminho, q = ""] = hash.replace(/^#\/?/, "").split("?");
  const partes = caminho.split("/").filter(Boolean).map(decodeURIComponent);
  const params = new URLSearchParams(q);
  // Sem caminho (ou com um desconhecido): o Início. "#/e/<id>" é a entidade no mapa.
  const rota: Rota = { aba: "inicio" };
  if (partes[0] === "e" && partes[1]) {
    rota.aba = "mapa";
    rota.entidade = partes[1];
  }
  else if (partes[0] === "p" && partes[1]) {
    rota.aba = "processos";
    rota.processo = partes[1];
    if (partes[2]) rota.etapa = partes[2];
  } else if (partes[0] && ABA_DO_SLUG[partes[0]]) {
    rota.aba = ABA_DO_SLUG[partes[0]];
    if (partes[1] === "e" && partes[2]) rota.entidade = partes[2];
  }
  rota.processo ??= params.get("p") ?? undefined;
  rota.etapa ??= params.get("etapa") ?? undefined;
  rota.regime = params.get("r") ?? undefined;
  if (params.get("v") === "raias") rota.raias = true;
  if (rota.aba === "mapa") rota.nivel = params.get("n") ?? undefined;
  // Uma entidade que não está no núcleo (aviso, relação, exceção) só se confere quando o arquivo dela chega (D70).
  if (rota.processo && dados.get(rota.processo)?.tipo !== "processo") rota.processo = rota.etapa = undefined;
  return rota;
}

let estado: Rota = { aba: "mapa" };
let centralizarNaProxima = false;

/** Vai para uma rota: grava no histórico (Voltar funciona) e mostra. */
function ir(r: Rota, { centralizar = false } = {}) {
  centralizarNaProxima = centralizar;
  const hash = formatar(r);
  // Mostra já, sem esperar o hashchange (que chega uma tarefa depois, atrás do que o mapa estiver desenhando).
  if (hash !== location.hash) {
    hashAplicado = hash;
    location.hash = hash;
  }
  aplicar(ler(hash));
}
/** O último endereço mostrado por ir(); o hashchange que ele provoca não mostra de novo. */
let hashAplicado: string | null = null;

/** Abre uma entidade na aba atual (no mapa, se ela for um nó); um processo abre na aba Processos. */
function abrirEntidade(id: string, centralizar = false) {
  const e = dados.get(id);
  if (e?.tipo === "processo") return ir({ aba: "processos", processo: id });
  // Na aba Processos, a ficha abre ao lado do fluxo; o processo continua no endereço.
  ir({ aba: estado.aba, entidade: id, processo: estado.processo, etapa: estado.etapa, regime: estado.regime }, { centralizar });
}

// ---------- Abas ----------
const SECAO: Record<Aba, string> = { inicio: "inicio", mapa: "aba-mapa", processos: "aba-processos", matriz: "matriz", dinheiro: "dinheiro", calendario: "calendario", sobre: "sobre" };
let sobreMontado = false;
function mostrarAba(aba: Aba) {
  for (const [a, id] of Object.entries(SECAO)) $(id).hidden = a !== aba;
  for (const b of document.querySelectorAll<HTMLButtonElement>(".abas button")) b.setAttribute("aria-selected", String(b.dataset.aba === aba));
  document.body.dataset.aba = aba;
  if (aba === "mapa") mapa?.cy.resize();
  else if (aba === "inicio") inicio.mostrar();
  else if (aba === "matriz") comTudo(aba, () => matriz.mostrar());
  else if (aba === "calendario") comTudo(aba, () => calendario.mostrar());
  else if (aba === "dinheiro") comTudo(aba, () => dinheiro.mostrar());
  else if (aba === "sobre" && !sobreMontado) {
    sobreMontado = true;
    mostrarSobre($("sobre"), dados);
  }
}
/** Abas que leem o grafo inteiro (Competências, Dinheiro, Calendário): mostram a espera até ele chegar (D70). */
function comTudo(aba: Aba, mostrar: () => void) {
  if (dados.completa) return mostrar();
  const el = $(SECAO[aba]);
  if (!el.querySelector(".esperando")) el.innerHTML = `<div class="esperando" role="status"><span class="girador" aria-hidden="true"></span>${t("Carregando os dados…")}</div>`;
  carga.garantirTudo().then(
    () => {
      el.innerHTML = "";
      mostrar();
    },
    () => {
      el.innerHTML = `<p>${t("Não foi possível carregar esta página. Confira a conexão.")}</p><button class="botao-texto">${t("Tentar de novo")}</button>`;
      el.querySelector("button")!.addEventListener("click", () => comTudo(aba, mostrar));
    },
  );
}

/**
 * Painel que depende do arquivo de uma página (D70): se ele ainda não chegou, mostra a espera e
 * desenha quando chegar, se o leitor ainda estiver na mesma rota.
 */
function comPagina(id: string, r: Rota, mostrar: () => void) {
  if (carga.pronta(id)) return mostrar();
  painel.mostrarCarregando();
  carga.garantir(id).then(
    (existe) => {
      if (estado !== r) return;
      if (existe) mostrar();
      else painel.mostrarFalta();
    },
    () => {
      if (estado === r) painel.mostrarErro(() => comPagina(id, r, mostrar));
    },
  );
}

for (const b of document.querySelectorAll<HTMLButtonElement>(".abas button")) {
  b.addEventListener("click", () => {
    const aba = b.dataset.aba as Aba;
    // A aba Processos volta ao processo aberto, se houver; as outras abrem sem ficha ao lado.
    ir(aba === "processos" ? { aba, processo: estado.processo, regime: estado.regime } : { aba, processo: aba === "mapa" ? estado.processo : undefined });
  });
}

// ---------- Mostrar uma rota ----------
let camadaAvisos = false;
let processoNoMapa: string | undefined;

function aplicar(r: Rota, graficosAcabaramDeChegar = false) {
  const antes = estado;
  estado = r;
  const processo = r.processo ? dados.get(r.processo)! : null;
  const vendoFluxo = r.aba === "processos" && !!processo;
  // No celular, o processo abre como lista de etapas, sem o grafo nem o Cytoscape; as raias ficam a um toque (D72).
  const soLista = vendoFluxo && celular.matches && !r.raias;
  // O mapa e o fluxo chegam depois; ao chegar, carregarGraficos() chama aplicar de novo.
  if (!mapa && (r.aba === "mapa" || (vendoFluxo && !soLista))) void carregarGraficos();

  // Processo: estações no mapa e raias na aba Processos. As etapas vêm do arquivo da página do processo.
  if (processo) $("processo-titulo").textContent = processo.nome;
  const processoPronto = !processo || carga.pronta(processo.id);
  if (!processoPronto)
    carga.garantir(processo!.id).then(
      () => estado === r && aplicar(r, true),
      () => {},
    );
  if (mapa && fluxo && processoPronto && r.processo !== processoNoMapa) {
    processoNoMapa = r.processo;
    mapa.mostrarProcesso(processo);
    if (processo) fluxo.mostrar(processo);
  }
  if (fluxo && processo && processoPronto && (graficosAcabaramDeChegar || r.regime !== antes.regime || r.processo !== antes.processo)) {
    const regime = ((processo.regimes as Regime[] | undefined) ?? []).find((x) => x.id === r.regime) ?? null;
    fluxo.destacarRegime(regime);
  }

  mostrarAba(r.aba);
  $("processos-lista").hidden = vendoFluxo;
  $("processo-vista").hidden = !vendoFluxo;
  if (r.aba === "processos" && !processo) listaProcessos.mostrar();
  // Reenquadra só ao abrir a aba ou trocar de processo: clicar numa etapa não perde o zoom.
  if (vendoFluxo && processoPronto && (graficosAcabaramDeChegar || antes.aba !== "processos" || r.processo !== antes.processo || !antes.processo)) fluxo?.enquadrar();
  // No mapa, o processo ativo aparece como etiqueta que se pode fechar.
  const chip = $("processo-ativo");
  chip.hidden = !processo || r.aba !== "mapa";
  if (processo) chip.querySelector("span")!.textContent = processo.nome;

  // Painel (D69 d): pertence à aba. Mapa: ficha ou legenda; Processos: processo, etapa ou ficha; outras abas: só ficha.
  const comPainel = !!r.entidade || r.aba === "mapa" || vendoFluxo;
  document.body.dataset.painel = comPainel ? "sim" : "nao";
  // Fora do Mapa (e do fluxo), a entidade abre em página inteira, com o link de volta para a aba (D71).
  const leitura = (!!r.entidade && r.aba !== "mapa" && !vendoFluxo) || soLista;
  document.body.dataset.leitura = leitura ? "sim" : "nao";
  painel.voltarPara = leitura ? (document.querySelector<HTMLElement>(`.abas button[data-aba="${r.aba}"]`)?.textContent ?? null) : null;
  painel.soLista = soLista;
  $<HTMLAnchorElement>("ver-lista").href = formatar({ ...r, raias: undefined });
  if (r.entidade) {
    const id = r.entidade;
    const centralizar = centralizarNaProxima;
    comPagina(id, r, () => {
      painel.mostrar(id);
      // Uma entidade que não é nó (pessoa, relação) aparece no nó dela quando a página chega.
      if (r.aba === "mapa" && mapa && !mapa.ehNo(id)) mapa.mostrar(r.nivel ?? null, dados.noDe(id) ?? null, centralizar);
    });
    if (r.aba === "mapa" && mapa) mapa.mostrar(r.nivel ?? null, mapa.ehNo(id) ? id : carga.pronta(id) ? (dados.noDe(id) ?? null) : null, centralizar);
  } else if (vendoFluxo) {
    const pid = r.processo!;
    if (r.etapa) {
      const etapa = r.etapa;
      comPagina(pid, r, () => painel.mostrarEtapa(dados.get(pid)!, etapa, r.regime ?? null));
      if (mapa && processoPronto) mapa.focarEtapa(((processo!.etapas as Etapa[] | undefined) ?? []).find((e) => e.id === etapa) ?? null);
    } else comPagina(pid, r, () => painel.mostrarProcesso(dados.get(pid)!, r.regime ?? null));
    fluxo?.focarEtapa(r.etapa ?? null);
  } else if (r.aba === "mapa") {
    mapa?.mostrar(r.nivel ?? null, null);
    if (!camadaAvisos) painel.mostrarLegenda();
    // A lista de avisos lê o grafo inteiro: chega depois.
    else if (dados.completa) painel.mostrarAvisos();
    else {
      painel.mostrarCarregando();
      carga.garantirTudo().then(
        () => estado === r && aplicar(r),
        () => estado === r && painel.mostrarErro(() => aplicar(estado)),
      );
    }
  }
  centralizarNaProxima = false;
}

addEventListener("hashchange", () => {
  const jaMostrado = location.hash === hashAplicado;
  hashAplicado = null; // só o primeiro hashchange depois de ir() é o dele; Voltar e Avançar mostram sempre
  if (!jaMostrado) aplicar(ler(location.hash));
});

// ---------- Mapa ----------
// Tipos de relação que a seleção mostra.
const filtros = $("filtro-grupos");
for (const [grupo, nome] of Object.entries(GRUPOS_RELACAO)) {
  const label = document.createElement("label");
  label.innerHTML = `<input type="checkbox" checked data-grupo="${grupo}">${nome}`;
  filtros.append(label);
}
filtros.addEventListener("change", (ev) => {
  const input = ev.target as HTMLInputElement;
  mapa?.mostrarGrupo(input.dataset.grupo!, input.checked);
});
// Avisos: a lista aparece no painel do mapa enquanto nada está selecionado.
function trocarCamada() {
  if (estado.aba === "mapa" && !estado.entidade) aplicar(estado);
  else ir({ aba: "mapa", processo: estado.processo });
}
$<HTMLInputElement>("avisos").addEventListener("change", (ev) => {
  camadaAvisos = (ev.target as HTMLInputElement).checked;
  mapa?.mostrarAvisos(camadaAvisos);
  trocarCamada();
});

// ---------- Busca (D68) ----------
const busca = $<HTMLInputElement>("busca");
const resultados = $<HTMLUListElement>("busca-resultados");
const indice = new Busca(dados.registros);
let achados: Achado[] = [];
let ativo = -1;

function fecharBusca() {
  resultados.hidden = true;
  resultados.innerHTML = "";
  busca.setAttribute("aria-expanded", "false");
  busca.removeAttribute("aria-activedescendant");
  achados = [];
  ativo = -1;
}
function marcarAtivo() {
  for (const li of resultados.querySelectorAll<HTMLElement>("li[data-i]")) li.setAttribute("aria-selected", String(Number(li.dataset.i) === ativo));
  if (ativo >= 0) {
    busca.setAttribute("aria-activedescendant", `busca-op-${ativo}`);
    $(`busca-op-${ativo}`)?.scrollIntoView({ block: "nearest" });
  } else busca.removeAttribute("aria-activedescendant");
}
function escolher(a: Achado | undefined) {
  if (!a) return;
  fecharBusca();
  busca.value = "";
  busca.blur();
  if (a.unidade) painel.destacarUnidade(a.unidade.est, a.unidade.codigo);
  abrirEntidade(a.id, true);
}
busca.addEventListener("input", () => {
  const q = busca.value.trim();
  if (!q) return fecharBusca();
  // As unidades do SIORG (D63) e, em inglês, os nomes em português chegam na primeira tecla; quando chegam, a busca roda de novo.
  if (!indice.temExtras)
    void carga.extrasBusca().then((x) => {
      indice.adicionarExtras(x);
      if (busca.value.trim()) busca.dispatchEvent(new Event("input"));
    });
  achados = indice.buscar(q);
  ativo = achados.length ? 0 : -1;
  resultados.innerHTML =
    achados.map((a, i) => `<li role="option" id="busca-op-${i}" data-i="${i}" data-id="${esc(a.id)}" aria-selected="${i === ativo}">${esc(a.rotulo)}<div class="tipo">${esc(a.tipo)}</div></li>`).join("") ||
    `<li class="vazio">${t("Nada encontrado")}</li>`;
  resultados.hidden = false;
  busca.setAttribute("aria-expanded", "true");
  marcarAtivo();
});
resultados.addEventListener("mousedown", (ev) => ev.preventDefault()); // o clique não tira o foco da busca antes de escolher
resultados.addEventListener("click", (ev) => {
  const li = (ev.target as HTMLElement).closest<HTMLElement>("li[data-i]");
  if (li) escolher(achados[Number(li.dataset.i)]);
});
busca.addEventListener("keydown", (ev) => {
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    if (!achados.length) return;
    ev.preventDefault();
    ativo = (ativo + (ev.key === "ArrowDown" ? 1 : -1) + achados.length) % achados.length;
    marcarAtivo();
  } else if (ev.key === "Enter") {
    ev.preventDefault();
    escolher(achados[ativo]);
  } else if (ev.key === "Escape") fecharBusca();
});
busca.addEventListener("blur", () => setTimeout(fecharBusca, 150));

// ---------- Celular (D65): painel como folha que sobe da base ----------
type EstadoFolha = "recolhida" | "meia" | "cheia";
const folha = $("folha");
const alca = $<HTMLButtonElement>("alca");
function estadoFolha(estadoNovo: EstadoFolha) {
  folha.dataset.estado = estadoNovo;
  alca.setAttribute("aria-expanded", String(estadoNovo !== "recolhida"));
}
alca.addEventListener("click", () => {
  const ordem: EstadoFolha[] = ["recolhida", "meia", "cheia"];
  estadoFolha(ordem[(ordem.indexOf(folha.dataset.estado as EstadoFolha) + 1) % ordem.length]);
});
// Cada vez que o painel muda de conteúdo, o título vai para a alça e a folha sobe até a metade.
const tituloAlca = () => ($("alca-titulo").textContent = $("painel").querySelector("h2")?.textContent ?? t("Detalhes"));
new MutationObserver(() => {
  tituloAlca();
  if (celular.matches && folha.dataset.estado === "recolhida" && estado.entidade && document.body.dataset.leitura !== "sim") estadoFolha("meia");
}).observe($("painel"), { childList: true });

// ---------- Tema claro/escuro: as cores dos mapas vêm das variáveis CSS ----------
$("tema").addEventListener("click", () => {
  const raiz = document.documentElement;
  raiz.dataset.tema = getComputedStyle(raiz).colorScheme === "dark" ? "claro" : "escuro";
  mapa?.reaplicarEstilo();
  fluxo?.reaplicarEstilo();
});

// Ao cruzar a largura do celular (girar a tela, redimensionar), o processo troca entre lista e raias.
celular.addEventListener("change", () => aplicar(estado));

// Primeira tela: o que está no endereço (link compartilhado, centrado no mapa) ou o mapa.
centralizarNaProxima = true;
aplicar(ler(location.hash));
tituloAlca();

// Acesso para testes automáticos no navegador (scripts/medir): dados, mapa e como abrir uma entidade.
// O primeiro formatador de números custa dezenas de ms (dados do idioma); cria-se com o navegador ocioso.
(window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200)))(() => {
  reais(1);
  numero(1);
});

(globalThis as Record<string, unknown>).brGrama = {
  dados,
  carga,
  painel,
  get mapa() {
    return mapa;
  },
  carregarGraficos,
  // Abre na aba atual, como a busca (no Início, sem o mapa).
  abrir: (id: string) => abrirEntidade(id),
};
