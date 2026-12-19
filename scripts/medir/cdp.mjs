// Chrome sem janela controlado pelo protocolo DevTools (CDP), sem dependências.
// Usado por scripts/medir/medir.mjs para medir a interface com perfis fixos de aparelho.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROMES = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

export const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Perfis de medição. "celular" é o perfil de referência da D20 revista: aparelho intermediário,
 * CPU 4× mais lenta, ~10 Mbps e 150 ms de latência.
 */
export const PERFIS = {
  celular: { largura: 390, altura: 844, escala: 2, movel: true, cpu: 4, rede: { latencia: 150, desce: 1.2e6, sobe: 94e3 } },
  desktop: { largura: 1440, altura: 900, escala: 1, movel: false, cpu: 1, rede: null },
};

/** Abre um Chrome novo, com perfil temporário, e devolve funções para controlá-lo. */
export async function abrir(perfil, { porta = 9400 + Math.floor(Math.random() * 500) } = {}) {
  const exe = CHROMES.find((c) => existsSync(c));
  if (!exe) throw new Error("Chrome não encontrado; defina CHROME com o caminho do executável.");
  const dirPerfil = mkdtempSync(join(tmpdir(), "brgrama-cdp-"));
  const chrome = spawn(exe, ["--headless=new", `--remote-debugging-port=${porta}`, `--user-data-dir=${dirPerfil}`, `--window-size=${perfil.largura},${perfil.altura}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
  let alvo;
  for (let i = 0; i < 80 && !alvo; i++) {
    await espera(250);
    try {
      alvo = (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find((t) => t.type === "page");
    } catch {}
  }
  if (!alvo) throw new Error("Chrome não respondeu na porta " + porta);
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const pend = new Map();
  const erros = [];
  const ouvintes = new Map();
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) {
      pend.get(m.id)(m);
      pend.delete(m.id);
    }
    if (m.method === "Runtime.exceptionThrown") erros.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
    for (const f of ouvintes.get(m.method) ?? []) f(m.params);
  });
  const cmd = (method, params = {}, ms = 60000) =>
    new Promise((r) => {
      const i = ++id;
      pend.set(i, r);
      ws.send(JSON.stringify({ id: i, method, params }));
      setTimeout(() => {
        if (pend.has(i)) {
          pend.delete(i);
          r({ timeout: true });
        }
      }, ms);
    });
  await cmd("Runtime.enable");
  await cmd("Page.enable");
  await cmd("Network.enable");
  await cmd("Network.setCacheDisabled", { cacheDisabled: true });
  await cmd("Emulation.setDeviceMetricsOverride", { width: perfil.largura, height: perfil.altura, deviceScaleFactor: perfil.escala, mobile: perfil.movel });
  if (perfil.movel) await cmd("Emulation.setTouchEmulationEnabled", { enabled: true });
  if (perfil.cpu > 1) await cmd("Emulation.setCPUThrottlingRate", { rate: perfil.cpu });
  if (perfil.rede) await cmd("Network.emulateNetworkConditions", { offline: false, latency: perfil.rede.latencia, downloadThroughput: perfil.rede.desce, uploadThroughput: perfil.rede.sobe });

  // Bytes transferidos por requisição (comprimidos, como chegam pela rede).
  const bytes = new Map();
  const urls = new Map();
  const ouvir = (metodo, f) => ouvintes.set(metodo, [...(ouvintes.get(metodo) ?? []), f]);
  ouvir("Network.responseReceived", (p) => urls.set(p.requestId, p.response.url));
  ouvir("Network.loadingFinished", (p) => bytes.set(p.requestId, p.encodedDataLength));

  /** Avalia uma expressão na página (pode ser uma promessa) e devolve o valor. */
  async function avaliar(expr, ms = 60000) {
    const r = await cmd("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, ms);
    if (r.timeout) throw new Error("tempo esgotado avaliando: " + expr.slice(0, 80));
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
    return r.result?.result?.value;
  }

  return {
    cmd,
    /** Recebe os eventos de um método do protocolo (ex.: Tracing.dataCollected). */
    ouvir,
    avaliar,
    erros,
    /** Injeta um script antes de qualquer outro em cada página carregada. */
    antesDeCarregar: (source) => cmd("Page.addScriptToEvaluateOnNewDocument", { source }),
    navegar: async (url) => {
      bytes.clear();
      urls.clear();
      await cmd("Page.navigate", { url });
    },
    /** Bytes comprimidos por URL desde a última navegação. */
    transferencias: () => [...bytes].map(([req, b]) => ({ url: urls.get(req) ?? "?", bytes: b })),
    captura: async (arquivo) => {
      const r = await cmd("Page.captureScreenshot", { format: "png" }, 120000);
      if (r.result) writeFileSync(arquivo, Buffer.from(r.result.data, "base64"));
    },
    fechar: async () => {
      try {
        ws.close();
      } catch {}
      chrome.kill();
      await espera(300);
      try {
        rmSync(dirPerfil, { recursive: true, force: true });
      } catch {}
    },
  };
}
