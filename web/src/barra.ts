// A barra do alto (D97): uma linha só em qualquer largura. Em janelas médias a busca abre por uma lupa,
// nas estreitas as seções viram um menu, e em todas a barra sai da tela quando o leitor desce a página.

/** Quanto se rola num sentido, em px, até a barra sair ou voltar. */
const FOLGA = 24;
/** Depois disto sem roda, toque ou tecla, uma rolagem é do próprio site (abrir um ramo, centralizar) e não conta. */
const VALIDADE = 800;
/** Tempo da transição em estilo.css, com sobra: a altura da vista muda nele, e a rolagem que isso causa não conta. */
const TRANSICAO = 260;
const TECLAS = new Set(["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", " "]);

export interface Barra {
  /** Traz a barra de volta (ao trocar de seção ou abrir uma página). */
  mostrar(): void;
  /** Mostra o nome da seção no botão do menu e fecha o menu. */
  secao(nome: string): void;
}

export function ligarBarra(barra: HTMLElement, vistas: HTMLElement): Barra {
  const menu = barra.querySelector<HTMLButtonElement>("#menu-secoes")!;
  const abas = barra.querySelector<HTMLElement>(".abas")!;
  const lupa = barra.querySelector<HTMLButtonElement>("#abrir-busca")!;
  const busca = barra.querySelector<HTMLInputElement>("#busca")!;

  // ---------- Menu das seções (janelas estreitas) ----------
  const abrirMenu = (abrir: boolean) => {
    barra.classList.toggle("com-menu", abrir);
    menu.setAttribute("aria-expanded", String(abrir));
  };
  menu.addEventListener("click", () => abrirMenu(!barra.classList.contains("com-menu")));
  document.addEventListener("pointerdown", (ev) => {
    if (!menu.contains(ev.target as Node) && !abas.contains(ev.target as Node)) abrirMenu(false);
  });
  barra.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !barra.classList.contains("com-menu")) return;
    abrirMenu(false);
    menu.focus();
  });
  barra.addEventListener("focusout", (ev) => {
    const para = ev.relatedTarget as Node | null;
    if (para && !menu.contains(para) && !abas.contains(para)) abrirMenu(false);
  });

  // ---------- Busca atrás da lupa (janelas médias e estreitas) ----------
  const abrirBusca = (abrir: boolean) => {
    barra.classList.toggle("buscando", abrir);
    lupa.setAttribute("aria-expanded", String(abrir));
  };
  lupa.addEventListener("pointerdown", (ev) => ev.preventDefault()); // não tira o foco do campo antes do clique
  lupa.addEventListener("mousedown", (ev) => ev.preventDefault());
  lupa.addEventListener("click", () => {
    if (barra.classList.contains("buscando")) {
      busca.value = "";
      busca.blur();
      abrirBusca(false);
      return;
    }
    abrirMenu(false);
    abrirBusca(true);
    busca.focus();
    if (busca.value) busca.dispatchEvent(new Event("input"));
  });
  busca.addEventListener("blur", () => abrirBusca(false));
  busca.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !barra.classList.contains("buscando")) return;
    abrirBusca(false);
    lupa.focus();
  });

  // ---------- Sair e voltar com a rolagem ----------
  let escondida = false;
  let mudouEm = -TRANSICAO;
  let gestoEm = -VALIDADE;
  let vista: Element | null = null;
  let ultimo = 0;
  let percurso = 0;
  const trocar = (esconder: boolean) => {
    percurso = 0;
    if (esconder === escondida) return;
    escondida = esconder;
    mudouEm = performance.now();
    if (esconder) barra.style.setProperty("--altura", `${barra.offsetHeight}px`);
    barra.classList.toggle("escondida", esconder);
  };
  const gesto = () => (gestoEm = performance.now());
  vistas.addEventListener("wheel", gesto, { passive: true });
  vistas.addEventListener("touchmove", gesto, { passive: true });
  addEventListener("keydown", (ev) => TECLAS.has(ev.key) && gesto());
  addEventListener("pointermove", (ev) => {
    if (ev.buttons) gesto(); // arrastar a barra de rolagem ou a vista
    else if (escondida && ev.pointerType === "mouse" && ev.clientY < 6) trocar(false);
  });
  vistas.addEventListener(
    "scroll",
    (ev) => {
      const el = ev.target as Element;
      const y = el.scrollTop;
      const passo = el === vista ? y - ultimo : 0;
      const outra = el !== vista;
      vista = el;
      ultimo = y;
      if (outra) percurso = 0;
      const agora = performance.now();
      if (agora - mudouEm < TRANSICAO) return;
      // No alto da página a barra está sempre à vista, seja qual for a causa da rolagem.
      if (passo < 0 && y <= barra.offsetHeight) return trocar(false);
      if (!passo || agora - gestoEm > VALIDADE) return;
      percurso = Math.sign(passo) === Math.sign(percurso) ? percurso + passo : passo;
      if (percurso < -FOLGA) trocar(false);
      // Numa vista que mal rola, esconder a barra acabaria com a rolagem e ela ficaria indo e vindo.
      else if (percurso > FOLGA && y > barra.offsetHeight && el.scrollHeight - el.clientHeight > 3 * barra.offsetHeight && !barra.matches(".buscando, .com-menu") && document.activeElement !== busca) trocar(true);
    },
    { capture: true, passive: true },
  );
  barra.addEventListener("focusin", () => trocar(false)); // quem chega pelo teclado vê onde está

  return {
    mostrar: () => trocar(false),
    secao(nome) {
      menu.querySelector("span")!.textContent = nome;
      abrirMenu(false);
    },
  };
}
