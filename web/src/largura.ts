// A largura do painel ao lado das vistas: a alça na borda esquerda dele muda e o navegador guarda.
// Os limites e a largura padrão ficam só no CSS (min-width, max-width e width de #painel); aqui eles são
// lidos do estilo calculado. No celular e na página inteira a alça não aparece e a largura não vale.

const CHAVE = "br-grama:largura-painel";
/** Quanto cada seta do teclado anda, em pixels; com Shift, o triplo. */
const PASSO = 24;

function lerGuardada(): number | null {
  try {
    const n = Number(localStorage.getItem(CHAVE));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null; // navegador sem armazenamento: vale a largura padrão
  }
}

function guardar(largura: number | null) {
  try {
    if (largura === null) localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, String(largura));
  } catch {
    // Sem armazenamento, a largura vale só até fechar a página.
  }
}

export function ligarLargura(alca: HTMLElement, painel: HTMLElement) {
  const limites = () => {
    const estilo = getComputedStyle(painel);
    return { min: Math.round(parseFloat(estilo.minWidth)), max: Math.round(parseFloat(estilo.maxWidth)) };
  };

  const anunciar = () => {
    if (!alca.offsetWidth) return; // alça escondida: os limites de agora não são os dela
    const { min, max } = limites();
    alca.setAttribute("aria-valuemin", String(min));
    alca.setAttribute("aria-valuemax", String(max));
    alca.setAttribute("aria-valuenow", String(painel.offsetWidth));
  };

  /** Troca a largura; null volta à padrão. O CSS corta o que passar dos limites, também quando a janela encolhe. */
  const mudar = (largura: number | null) => {
    if (largura === null) painel.style.removeProperty("--largura");
    else {
      const { min, max } = limites();
      painel.style.setProperty("--largura", `${Math.round(Math.max(min, Math.min(max, largura)))}px`);
    }
    anunciar();
  };

  const guardada = lerGuardada();
  // Sem cortar nos limites: numa janela menor o CSS corta, e a escolha volta inteira na janela grande.
  if (guardada !== null) painel.style.setProperty("--largura", `${guardada}px`);

  let arraste: { x: number; largura: number; mexeu: boolean } | null = null;
  alca.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || !ev.isPrimary) return;
    alca.setPointerCapture(ev.pointerId);
    arraste = { x: ev.clientX, largura: painel.offsetWidth, mexeu: false };
    alca.classList.add("arrastando");
  });
  alca.addEventListener("pointermove", (ev) => {
    if (!arraste || !ev.isPrimary) return;
    const dx = arraste.x - ev.clientX;
    if (!arraste.mexeu && Math.abs(dx) < 3) return; // a mão treme num clique
    arraste.mexeu = true;
    mudar(arraste.largura + dx);
  });
  // Vale para soltar e para o arraste que o sistema cancela.
  alca.addEventListener("lostpointercapture", () => {
    if (arraste?.mexeu) guardar(painel.offsetWidth);
    arraste = null;
    alca.classList.remove("arrastando");
  });
  alca.addEventListener("dblclick", () => {
    mudar(null);
    guardar(null);
  });

  alca.addEventListener("keydown", (ev) => {
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return; // Alt + seta é o Voltar do navegador
    const { min, max } = limites();
    const passo = ev.shiftKey ? PASSO * 3 : PASSO;
    // A seta anda com a alça: para a esquerda, o painel alarga.
    const nova = { ArrowLeft: painel.offsetWidth + passo, ArrowRight: painel.offsetWidth - passo, Home: min, End: max }[ev.key];
    if (nova === undefined) return;
    ev.preventDefault();
    mudar(nova);
    guardar(painel.offsetWidth);
  });

  new ResizeObserver(anunciar).observe(painel);
  addEventListener("resize", anunciar); // o máximo depende da janela, mesmo com o painel do mesmo tamanho
}

/**
 * Quando a área encolhe (o painel alargou), o item escolhido que estava à vista continua à vista.
 * Se o leitor já tinha rolado para longe dele, nada se mexe.
 */
export function manterAVista(area: HTMLElement, escolhido: () => HTMLElement | null | undefined) {
  let antes = area.clientWidth;
  new ResizeObserver(() => {
    const agora = area.clientWidth;
    const encolheu = agora > 0 && agora < antes;
    const direitaAntes = antes;
    antes = agora;
    const alvo = encolheu ? escolhido() : null;
    if (!alvo) return;
    const esquerda = area.getBoundingClientRect().left;
    const r = alvo.getBoundingClientRect();
    const [de, ate] = [r.left - esquerda, r.right - esquerda];
    if (de < 0 || ate > direitaAntes || ate <= agora) return;
    // Se a caixa não cabe inteira, fica à vista o começo dela.
    area.scrollLeft += Math.min(ate - agora + 8, de);
  }).observe(area);
}
