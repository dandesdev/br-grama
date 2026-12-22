// A caixinha que explica o que está sob o mouse (D95), no lugar da nativa do navegador, pequena e fora do
// estilo do site. Quem escreve a interface continua usando `title`: na primeira passagem o texto muda
// para `data-dica` (senão as duas caixas apareceriam) e a caixa lê de lá. A primeira linha sai em destaque
// quando há mais de uma. No toque não aparece, como a nativa: ali o toque já abre a coisa.
const ESPERA = 130;
/** Depois de fechar uma dica, a próxima abre sem espera durante este tempo: percorrer uma fileira fica imediato. */
const EMBALO = 350;
const FOLGA = 18;

let caixa: HTMLElement | null = null;
let alvo: HTMLElement | null = null;
let relogio = 0;
let fechouEm = 0;
let [x, y] = [0, 0];

/** O elemento com dica em que o evento está, já com o texto fora de `title`. */
function comDica(ev: Event): HTMLElement | null {
  const el = (ev.target as Element | null)?.closest?.<HTMLElement>("[title],[data-dica]") ?? null;
  const texto = el?.getAttribute("title");
  if (el && texto) {
    el.dataset.dica = texto;
    el.removeAttribute("title");
    // Sem `title`, quem usa leitor de tela perderia o texto: ele vira nome (se não há outro) ou descrição.
    if (!el.getAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", texto);
    else if (el.getAttribute("aria-label") !== texto) el.setAttribute("aria-description", texto);
  }
  return el?.dataset.dica ? el : null;
}

function escrever(texto: string) {
  if (!caixa) {
    caixa = document.createElement("div");
    caixa.className = "dica";
    caixa.setAttribute("aria-hidden", "true");
    document.body.append(caixa);
  }
  const linhas = texto.split("\n").filter((l) => l.trim());
  caixa.replaceChildren(
    ...linhas.map((l, i) => {
      const linha = document.createElement(i === 0 && linhas.length > 1 ? "strong" : "span");
      linha.textContent = l;
      return linha;
    }),
  );
}

/** Abaixo e à direita do ponto; se não cabe, do outro lado. */
function posicionar() {
  if (!caixa) return;
  const { offsetWidth: l, offsetHeight: a } = caixa;
  const esquerda = x + FOLGA + l > innerWidth - 8 ? x - FOLGA + 6 - l : x + FOLGA;
  const topo = y + FOLGA + a > innerHeight - 8 ? y - FOLGA + 6 - a : y + FOLGA;
  caixa.style.transform = `translate(${Math.round(Math.max(8, Math.min(esquerda, innerWidth - l - 8)))}px, ${Math.round(Math.max(8, topo))}px)`;
}

function abrir(el: HTMLElement) {
  if (!el.isConnected) return;
  escrever(el.dataset.dica!);
  caixa!.classList.add("aberta");
  posicionar();
}

function fechar() {
  clearTimeout(relogio);
  if (caixa?.classList.contains("aberta")) {
    caixa.classList.remove("aberta");
    fechouEm = performance.now();
  }
  alvo = null;
}

export function ligarDicas() {
  document.addEventListener("pointerover", (ev) => {
    if (ev.pointerType === "touch") return;
    const el = comDica(ev);
    if (el === alvo) return;
    fechar();
    if (!el) return;
    alvo = el;
    [x, y] = [ev.clientX, ev.clientY];
    relogio = window.setTimeout(() => abrir(el), performance.now() - fechouEm < EMBALO ? 0 : ESPERA);
  });
  document.addEventListener("pointermove", (ev) => {
    if (!alvo) return;
    // O site redesenhou por baixo do mouse e o elemento já não existe.
    if (!alvo.isConnected) return fechar();
    [x, y] = [ev.clientX, ev.clientY];
    if (caixa?.classList.contains("aberta")) posicionar();
  });
  // Pelo teclado, a dica fica presa ao elemento em foco.
  document.addEventListener("focusin", (ev) => {
    const el = comDica(ev);
    if (!el || !el.matches(":focus-visible")) return;
    fechar();
    alvo = el;
    const r = el.getBoundingClientRect();
    [x, y] = [r.left - FOLGA + Math.min(12, r.width / 2), r.bottom - FOLGA + 8];
    relogio = window.setTimeout(() => abrir(el), ESPERA);
  });
  document.addEventListener("focusout", fechar);
  document.addEventListener("pointerdown", fechar, true);
  document.addEventListener("scroll", fechar, { capture: true, passive: true });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") fechar();
  });
  document.documentElement.addEventListener("pointerleave", fechar);
  window.addEventListener("blur", fechar);
}
