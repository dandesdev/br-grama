import { ContasPorNivel, type NivelDasContas } from "./contas.ts";
import { ligarDicas } from "./dica.ts";
import { Carga, numero, reais, GRUPOS_RELACAO, type Entidade, type Etapa, type Regime } from "./dados.ts";
import type { Mapa } from "./mapa.ts";
import type { Relacoes } from "./relacoes.ts";
import type { Fluxo } from "./fluxo.ts";
import { BLOCOS, Inicio } from "./inicio.ts";
import { Matriz } from "./matriz.ts";
import { Dinheiro } from "./dinheiro.ts";
import { Calendario } from "./calendario.ts";
import { mostrarSobre } from "./sobre.ts";
import { Painel } from "./painel.ts";
import { ligarBarra } from "./barra.ts";
import { ligarLargura, manterAVista } from "./largura.ts";
import { Busca, type Achado } from "./busca.ts";
import { ListaProcessos } from "./processos.ts";
import { IDIOMAS, emIngles, t, traduzirHtml, trocarIdioma } from "./i18n.ts";
import { classeDoPoder, poderDe } from "./cores.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const celular = matchMedia("(max-width: 760px)");
const barra = ligarBarra(document.querySelector<HTMLElement>(".barra")!, document.querySelector("main")!);

// Textos fixos de index.html no idioma escolhido (D66) e o botão que troca de idioma, quando há mais de um no ar (D91).
traduzirHtml();
const botaoIdioma = $<HTMLButtonElement>("idioma");
botaoIdioma.hidden = IDIOMAS.length < 2;
if (emIngles) {
  botaoIdioma.textContent = "BR";
  botaoIdioma.lang = "pt-BR";
  botaoIdioma.title = botaoIdioma.ariaLabel = "Versão em português";
}
botaoIdioma.addEventListener("click", trocarIdioma);

const carga = await Carga.iniciar().catch((erro: Error) => {
  $("carregando").innerHTML = `<p>${esc(erro.message)}</p><button class="botao-texto" onclick="location.reload()">${t("Tentar de novo")}</button>`;
  throw erro;
});
const dados = carga.dados;

// O organograma e o fluxo só carregam quando uma tela precisa deles (D70): o Início abre sem eles.
// São dois pedaços, os dois em HTML: o organograma com as relações (D74, D75) e as raias dos processos (D78).
let mapa: Mapa | null = null;
let relacoes: Relacoes | null = null;
let fluxo: Fluxo | null = null;
let pedidoMapa: Promise<void> | null = null;
let pedidoFluxo: Promise<void> | null = null;

/** Mostra a espera dentro de uma área enquanto o código e os dados dela chegam. */
function esperar(id: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "carregando";
  el.setAttribute("role", "status");
  el.innerHTML = `<span class="girador" aria-hidden="true"></span><span>${t("Carregando…")}</span>`;
  $(id).append(el);
  return el;
}
const falhou = (el: HTMLElement) => (el.innerHTML = `<p>${t("Não foi possível carregar esta página. Confira a conexão.")}</p>`);

function carregarMapa(): Promise<void> {
  if (pedidoMapa) return pedidoMapa;
  const espera = esperar("mapa");
  // O organograma precisa só de mapa.json (D73), não do grafo inteiro; o pedido dele e o do código correm juntos.
  pedidoMapa = Promise.all([import("./mapa.ts"), import("./relacoes.ts"), carga.mapa()]).then(([m, rel, arq]) => {
    espera.remove();
    mapa = new m.Mapa($("mapa"), $("mapa-trilha"), dados, arq, {
      ir: (entidade, raiz, ente, andar) => ir({ aba: "mapa", entidade: entidade ?? undefined, nivel: raiz ?? undefined, ente: ente ?? undefined, andar: andar === "tudo" ? undefined : andar, processo: estado.processo }),
      municipios: () => carga.municipios(),
    }, BLOCOS);
    relacoes = new rel.Relacoes($("relacoes"), dados, arq, {
      ir: (id) => ir({ aba: "mapa", entidade: id, vista: "relacoes" }),
      verEstrutura: (id) => ir({ aba: "mapa", entidade: id }, { centralizar: true }),
    }, BLOCOS.flatMap((b) => b.ids));
    // Mostra de novo a rota atual, agora com o organograma: processo, seleção e camadas.
    processoNoMapa = undefined;
    mapa.mostrarAvisos(camadaAvisos);
    for (const input of filtros.querySelectorAll<HTMLInputElement>("input[data-grupo]")) if (!input.checked) relacoes.mostrarGrupo(input.dataset.grupo!, false);
    centralizarNaProxima = true;
    aplicar(estado, true);
  });
  pedidoMapa.catch(() => {
    pedidoMapa = null;
    falhou(espera);
  });
  return pedidoMapa;
}

function carregarFluxo(): Promise<void> {
  if (pedidoFluxo) return pedidoFluxo;
  const espera = esperar("fluxo");
  pedidoFluxo = Promise.all([import("./fluxo.ts"), carga.mapa()]).then(([m, arq]) => {
    espera.remove();
    fluxo = new m.Fluxo($("fluxo"), dados, arq, {
      // Clicar na etapa já escolhida desfaz a escolha (D95).
      etapa: (etapaId) => ir({ aba: "processos", processo: estado.processo, etapa: etapaId === estado.etapa && !estado.entidade ? undefined : etapaId, regime: estado.regime, raias: estado.raias }),
      // Um toque fora das etapas tira a seleção e volta à página do processo.
      fundo: () => {
        if (estado.processo && estado.etapa) ir({ aba: "processos", processo: estado.processo, regime: estado.regime, raias: estado.raias });
      },
    });
    processoNoFluxo = undefined;
    aplicar(estado, true);
  });
  pedidoFluxo.catch(() => {
    pedidoFluxo = null;
    falhou(espera);
  });
  return pedidoFluxo;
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
// A aba Dinheiro por nível (D94): a União é a página de sempre, que lê o grafo inteiro; estados e municípios têm arquivos próprios.
const contas = new ContasPorNivel($("dinheiro"), dados, carga, {
  ir: ({ nivel, ente, area }) => ir({ aba: "dinheiro", andar: nivel === "uniao" ? undefined : nivel, ente, area }),
  abrir: (id) => ir({ ...estado, entidade: id }),
  uniao: (el) => comTudo(el, () => dinheiro.mostrar()),
});
const dinheiro = new Dinheiro($("dinheiro-uniao"), dados, (id) => ir({ aba: "dinheiro", entidade: id }));
const listaProcessos = new ListaProcessos($("processos-lista"), dados);
const calendario = new Calendario(
  $("calendario"),
  dados,
  (processo, etapa) => ir({ aba: "processos", processo, etapa }),
  (id) => abrirEntidade(id, true),
);
ligarDicas();
$("carregando").remove();

// ---------- Endereços (D69 e) ----------
// #/mapa · #/e/<id> (organograma com a entidade) · #/<aba> · #/<aba>/e/<id> · #/processos · #/p/<processo>[/<etapa>]
// Parâmetros: ?p=<processo> (processo ativo fora da aba Processos), ?r=<regime>, ?n=<raiz da árvore>, ?ente=<estado ou município
// escolhido no organograma ou no Dinheiro>, ?nivel=<nível da federação filtrado neles>, ?area=<função de governo comparada no
// Dinheiro> e ?m=rel (relações).
type Aba = "inicio" | "mapa" | "processos" | "matriz" | "dinheiro" | "calendario" | "sobre";
interface Rota {
  aba: Aba;
  entidade?: string;
  processo?: string;
  etapa?: string;
  regime?: string;
  /** No celular, o processo em raias em vez da lista de etapas (D72). */
  raias?: boolean;
  /** Raiz da árvore do organograma (D74), quando não é o Estado inteiro. */
  nivel?: string;
  /** No organograma, as relações da entidade em vez da estrutura (D75). */
  vista?: "relacoes";
  /** No organograma e no Dinheiro, o estado ou município escolhido na barra dos níveis (D83, D94). */
  ente?: string;
  /** No organograma, o nível da federação filtrado: uniao, estados, municipios ou nacional (D86); sem ele, todos. No Dinheiro, sem ele é a União. */
  andar?: string;
  /** No Dinheiro, a função de governo em que os entes se comparam ("26", D94). */
  area?: string;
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
  if (r.nivel && r.aba === "mapa" && !r.vista) params.set("n", r.nivel);
  if (r.vista && r.aba === "mapa") params.set("m", "rel");
  if (r.ente && r.aba === "mapa" && !r.vista) params.set("ente", r.ente);
  if (r.andar && r.aba === "mapa" && !r.vista) params.set("nivel", r.andar);
  if (r.aba === "dinheiro" && r.andar) {
    params.set("nivel", r.andar);
    if (r.ente) params.set("ente", r.ente);
    if (r.area) params.set("area", r.area);
  }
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
  if (rota.aba === "mapa" && params.get("m") === "rel") rota.vista = "relacoes";
  else if (rota.aba === "mapa") {
    rota.nivel = params.get("n") ?? undefined;
    rota.ente = params.get("ente") ?? undefined;
    rota.andar = params.get("nivel") ?? undefined;
  }
  if (rota.aba === "dinheiro") {
    const nivel = params.get("nivel");
    if (nivel === "estados" || nivel === "municipios") {
      rota.andar = nivel;
      const ente = params.get("ente") ?? "";
      if (nivel === "estados" ? /^ente:[a-z]{2}$/.test(ente) : /^ente:(?!df)[a-z]{2}(-[a-z0-9-]+)?$/.test(ente)) rota.ente = ente;
      if (/^\d\d$/.test(params.get("area") ?? "")) rota.area = params.get("area")!;
    }
  }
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
  ir({ aba: estado.aba, entidade: id, processo: estado.processo, etapa: estado.etapa, regime: estado.regime, vista: estado.vista, ente: estado.ente, andar: estado.andar }, { centralizar });
}

// ---------- Abas ----------
const SECAO: Record<Aba, string> = { inicio: "inicio", mapa: "aba-mapa", processos: "aba-processos", matriz: "matriz", dinheiro: "dinheiro", calendario: "calendario", sobre: "sobre" };
let sobreMontado = false;
function mostrarAba(aba: Aba) {
  for (const [a, id] of Object.entries(SECAO)) $(id).hidden = a !== aba;
  for (const b of document.querySelectorAll<HTMLButtonElement>(".abas button")) {
    b.setAttribute("aria-selected", String(b.dataset.aba === aba));
    if (b.dataset.aba === aba) barra.secao(b.textContent ?? "");
  }
  document.body.dataset.aba = aba;
  if (aba === "inicio") inicio.mostrar();
  else if (aba === "matriz") comTudo($(SECAO[aba]), () => matriz.mostrar());
  else if (aba === "calendario") comTudo($(SECAO[aba]), () => calendario.mostrar());
  else if (aba === "dinheiro") contas.mostrar({ nivel: (estado.andar as NivelDasContas | undefined) ?? "uniao", ente: estado.ente, area: estado.area });
  else if (aba === "sobre" && !sobreMontado) {
    sobreMontado = true;
    mostrarSobre($("sobre"), dados);
  }
}
/** Abas que leem o grafo inteiro (Competências, Dinheiro, Calendário): mostram a espera até ele chegar (D70). */
function comTudo(el: HTMLElement, mostrar: () => void) {
  if (dados.completa) return mostrar();
  if (!el.querySelector(".esperando")) el.innerHTML = `<div class="esperando" role="status"><span class="girador" aria-hidden="true"></span>${t("Carregando os dados…")}</div>`;
  carga.garantirTudo().then(
    () => {
      el.innerHTML = "";
      mostrar();
    },
    () => {
      el.innerHTML = `<p>${t("Não foi possível carregar esta página. Confira a conexão.")}</p><button class="botao-texto">${t("Tentar de novo")}</button>`;
      el.querySelector("button")!.addEventListener("click", () => comTudo(el, mostrar));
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
let processoNoFluxo: string | undefined;

/** No organograma, a entidade aparece na árvore ou no centro das relações, conforme a vista. */
function mostrarNoMapa(r: Rota, no: string | null, centralizar = false) {
  if (r.vista === "relacoes") relacoes?.mostrar(no);
  else if (mapa) {
    mapa.mostrar(r.nivel ?? null, no, centralizar, r.ente ?? null, r.andar ?? null);
    // A seleção pode ter levado a árvore a outro nível ou a outro ente: o endereço passa a dizer o que está na tela.
    const { andar, ente } = mapa.escolha;
    const [andarNovo, enteNovo] = [andar === "tudo" ? undefined : andar, ente ?? undefined];
    if (r !== estado || (andarNovo === r.andar && enteNovo === r.ente)) return;
    r.andar = andarNovo;
    r.ente = enteNovo;
    if (r.nivel === "regiao:entes") r.nivel = undefined; // endereço antigo (D83): o nível o substitui
    const hash = formatar(r);
    if (hash === location.hash) return;
    if (hashAplicado) hashAplicado = hash;
    history.replaceState(null, "", hash);
  }
}

function aplicar(r: Rota, graficosAcabaramDeChegar = false) {
  const antes = estado;
  estado = r;
  const processo = r.processo ? dados.get(r.processo)! : null;
  const vendoFluxo = r.aba === "processos" && !!processo;
  // No celular, o processo abre como lista de etapas, sem baixar o grafo nem as raias; as raias ficam a um toque (D72).
  const soLista = vendoFluxo && celular.matches && !r.raias;
  // O organograma e o fluxo chegam depois; ao chegar, cada um chama aplicar de novo.
  if (!mapa && r.aba === "mapa") void carregarMapa();
  if (!fluxo && vendoFluxo && !soLista) void carregarFluxo();

  // Processo: estações no mapa e raias na aba Processos. As etapas vêm do arquivo da página do processo.
  if (processo) $("processo-titulo").textContent = processo.nome;
  const processoPronto = !processo || carga.pronta(processo.id);
  if (!processoPronto)
    carga.garantir(processo!.id).then(
      () => estado === r && aplicar(r, true),
      () => {},
    );
  if (mapa && processoPronto && r.processo !== processoNoMapa) {
    processoNoMapa = r.processo;
    mapa.mostrarProcesso(processo);
  }
  if (fluxo && processoPronto && r.processo !== processoNoFluxo) {
    processoNoFluxo = r.processo;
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

  // Organograma: a estrutura (árvore) ou as relações de uma entidade (D75).
  const emRelacoes = r.aba === "mapa" && r.vista === "relacoes";
  document.body.dataset.vista = emRelacoes ? "relacoes" : "estrutura";
  for (const b of document.querySelectorAll<HTMLButtonElement>(".segmento button")) b.setAttribute("aria-pressed", String((b.dataset.vista === "relacoes") === emRelacoes));

  // Painel (D69 d): pertence à aba. Organograma: ficha ou lista de avisos; Processos: processo, etapa ou ficha; outras abas: só ficha.
  const comPainel = !!r.entidade || vendoFluxo || (r.aba === "mapa" && camadaAvisos && !emRelacoes);
  document.body.dataset.painel = comPainel ? "sim" : "nao";
  // Fora do Mapa (e do fluxo), a entidade abre em página inteira, com o link de volta para a aba (D71).
  const leitura = (!!r.entidade && r.aba !== "mapa" && !vendoFluxo) || soLista;
  document.body.dataset.leitura = leitura ? "sim" : "nao";
  // Outra seção ou outra página inteira começa do alto, com a barra à vista (D97).
  if (r.aba !== antes.aba || (leitura && r.entidade !== antes.entidade)) barra.mostrar();
  painel.voltarPara = leitura ? (document.querySelector<HTMLElement>(`.abas button[data-aba="${r.aba}"]`)?.textContent ?? null) : null;
  painel.soLista = soLista;
  $<HTMLAnchorElement>("ver-lista").href = formatar({ ...r, raias: undefined });
  if (r.entidade) {
    const id = r.entidade;
    const centralizar = centralizarNaProxima;
    comPagina(id, r, () => {
      painel.mostrar(id);
      // Uma entidade que não é nó (pessoa, relação) aparece no nó dela quando a página chega.
      if (r.aba === "mapa" && mapa && !mapa.ehNo(id)) mostrarNoMapa(r, dados.noDe(id) ?? null, centralizar);
    });
    if (r.aba === "mapa" && mapa) mostrarNoMapa(r, mapa.ehNo(id) ? id : carga.pronta(id) ? (dados.noDe(id) ?? null) : null, centralizar);
  } else if (vendoFluxo) {
    const pid = r.processo!;
    if (r.etapa) {
      const etapa = r.etapa;
      comPagina(pid, r, () => painel.mostrarEtapa(dados.get(pid)!, etapa, r.regime ?? null));
      if (mapa && processoPronto) mapa.focarEtapa(((processo!.etapas as Etapa[] | undefined) ?? []).find((e) => e.id === etapa) ?? null);
    } else comPagina(pid, r, () => painel.mostrarProcesso(dados.get(pid)!, r.regime ?? null));
    fluxo?.focarEtapa(r.etapa ?? null);
  } else if (r.aba === "mapa") {
    mostrarNoMapa(r, null);
    // Sem seleção nem camada de avisos, o organograma ocupa a largura toda. A lista de avisos lê o grafo inteiro: chega depois.
    if (!comPainel) painel.limpar();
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

// ---------- Organograma ----------
// Estrutura ou relações: a escolha vai no endereço e a seleção se mantém.
for (const b of document.querySelectorAll<HTMLButtonElement>(".segmento button"))
  b.addEventListener("click", () => ir({ aba: "mapa", entidade: estado.entidade, processo: estado.processo, vista: b.dataset.vista === "relacoes" ? "relacoes" : undefined }, { centralizar: true }));
$("recolher").addEventListener("click", () => mapa?.recolher());
// Tipos de relação que a vista de relações mostra.
const filtros = $("filtro-grupos");
for (const [grupo, nome] of Object.entries(GRUPOS_RELACAO)) {
  const label = document.createElement("label");
  label.innerHTML = `<input type="checkbox" checked data-grupo="${grupo}">${nome}`;
  filtros.append(label);
}
filtros.addEventListener("change", (ev) => {
  const input = ev.target as HTMLInputElement;
  relacoes?.mostrarGrupo(input.dataset.grupo!, input.checked);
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
    achados
      .map((a, i) => {
        // A marca diz a parte do Estado (cor) e se é cargo (redonda), como no organograma.
        const marca = `forma ${classeDoPoder(poderDe(dados, a.id))}${dados.get(a.id)?.tipo === "cargo" ? " m-cargo" : ""}`;
        return `<li role="option" id="busca-op-${i}" data-i="${i}" data-id="${esc(a.id)}" aria-selected="${i === ativo}"><span class="${marca}" aria-hidden="true"></span><div class="txt">${esc(a.rotulo)}<div class="tipo">${esc(a.tipo)}</div></div></li>`;
      })
      .join("") ||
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
// Cada vez que o painel muda de conteúdo, o título vai para a alça e a folha sobe até a metade (menos nas relações).
const tituloAlca = () => ($("alca-titulo").textContent = $("painel").querySelector("h2")?.textContent ?? t("Detalhes"));
new MutationObserver(() => {
  tituloAlca();
  if (!celular.matches || !estado.entidade || document.body.dataset.leitura === "sim") return;
  // Nas relações, a vista já é o conteúdo: a página da entidade fica recolhida, a um toque.
  if (estado.vista === "relacoes") estadoFolha("recolhida");
  else if (folha.dataset.estado === "recolhida") estadoFolha("meia");
}).observe($("painel"), { childList: true });

// ---------- Largura do painel, fora do celular ----------
ligarLargura($("largura"), $("painel"));
manterAVista($("mapa"), () => $("mapa").querySelector<HTMLElement>(".no.sel"));

// ---------- Tema claro/escuro: as cores vêm todas das variáveis CSS ----------
$("tema").addEventListener("click", () => {
  const raiz = document.documentElement;
  raiz.dataset.tema = getComputedStyle(raiz).colorScheme === "dark" ? "claro" : "escuro";
});

// Ao cruzar a largura do celular (girar a tela, redimensionar), o processo troca entre lista e raias.
celular.addEventListener("change", () => aplicar(estado));

// Primeira tela: o que está no endereço (link compartilhado, com a entidade à vista no organograma) ou o Início.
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
  get relacoes() {
    return relacoes;
  },
  get fluxo() {
    return fluxo;
  },
  carregarMapa,
  carregarFluxo,
  // Abre na aba atual, como a busca (no Início, sem o mapa).
  abrir: (id: string) => abrirEntidade(id),
};
