// Consentimiento y carga segura de scripts de Adsterra.
// Ningún formato carga antes de que el CMP conceda el consentimiento
// publicitario (TCF finalidad 1 o Consent Mode ad_storage=granted).

export type AdsterraCancelSignal = { cancelled: boolean };

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

// Programa trabajo diferido en tiempo ocioso; devuelve el id para cancelarlo.
export function scheduleAdsterraIdle(load: () => void): number | undefined {
  const idleWindow = window as IdleWindow;
  return idleWindow.requestIdleCallback?.(load, { timeout: 2_000 });
}

export function cancelAdsterraIdle(idleId: number): void {
  (window as IdleWindow).cancelIdleCallback?.(idleId);
}

type TcfData = {
  gdprApplies?: boolean;
  eventStatus?: string;
  listenerId?: number;
  purpose?: { consents?: Record<string, boolean | undefined> };
};

type TcfApi = (
  command: string,
  version: number,
  callback: (data: TcfData | boolean, success: boolean) => void,
  parameter?: unknown,
) => void;

type GoogleFc = {
  callbackQueue?: unknown[];
  showRevocationMessage?: () => void;
};

type AdsterraWindow = Window & {
  __tcfapi?: TcfApi;
  dataLayer?: unknown[];
  googlefc?: GoogleFc;
  __PRERENDER__?: boolean;
};

const EXCLUDED_PATH_PREFIXES = [
  "/juego-monos",
  "/moderar-resenas",
  "/contacto",
  "/cookies",
  "/privacidad",
  "/terminos",
  "/aviso-legal",
];

export function isAdsterraExcludedPath(pathname: string): boolean {
  return EXCLUDED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function isAdsterraPrerender(): boolean {
  return Boolean((window as AdsterraWindow).__PRERENDER__);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function consentGrantedFromDataLayer(w: AdsterraWindow): boolean {
  const entries = w.dataLayer ?? [];
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    const parts = Array.isArray(entry)
      ? entry
      : entry && typeof entry === "object" && "length" in entry
        ? Array.from(entry as ArrayLike<unknown>)
        : null;
    if (!parts || parts[0] !== "consent") continue;
    const state = parts[2];
    if (state && typeof state === "object" && "ad_storage" in state) {
      return (state as { ad_storage?: unknown }).ad_storage === "granted";
    }
  }
  return false;
}

function tcfConsentGranted(data: TcfData): boolean {
  if (data.gdprApplies === false) return true;
  return data.purpose?.consents?.["1"] === true;
}

// Escucha viva: sigue esperando mientras el componente siga montado.
export function subscribeAdConsent(
  onGranted: () => void,
  signal?: AdsterraCancelSignal,
): () => void {
  const w = window as AdsterraWindow;
  let done = false;
  let listenerId: number | undefined;
  let tcfAttached = false;
  let interval: ReturnType<typeof setInterval> | undefined;

  const cleanup = () => {
    if (interval !== undefined) {
      clearInterval(interval);
      interval = undefined;
    }
    if (listenerId !== undefined && typeof w.__tcfapi === "function") {
      w.__tcfapi("removeEventListener", 2, () => undefined, listenerId);
      listenerId = undefined;
    }
  };

  const grant = () => {
    if (done || signal?.cancelled) return;
    done = true;
    cleanup();
    onGranted();
  };

  const check = () => {
    if (signal?.cancelled) {
      cleanup();
      return;
    }
    if (consentGrantedFromDataLayer(w)) {
      grant();
      return;
    }
    if (!tcfAttached && typeof w.__tcfapi === "function") {
      tcfAttached = true;
      w.__tcfapi("addEventListener", 2, (data, success) => {
        if (!success || typeof data === "boolean") return;
        if (typeof data.listenerId === "number") listenerId = data.listenerId;
        if (tcfConsentGranted(data)) grant();
      });
    }
  };

  interval = setInterval(check, 500);
  check();
  return cleanup;
}

export function waitForAdConsent(signal: AdsterraCancelSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.cancelled) {
      resolve(false);
      return;
    }
    let settled = false;
    let cancelPoll: ReturnType<typeof setInterval> | undefined;
    let unsubscribe: () => void = () => undefined;
    const finish = (granted: boolean) => {
      if (settled) return;
      settled = true;
      if (cancelPoll !== undefined) clearInterval(cancelPoll);
      unsubscribe();
      resolve(granted && !signal.cancelled);
    };
    unsubscribe = subscribeAdConsent(() => finish(true), signal);
    cancelPoll = setInterval(() => {
      if (signal.cancelled) finish(false);
    }, 500);
  });
}

export function openCookieSettings(): void {
  const w = window as AdsterraWindow;
  w.googlefc = w.googlefc || {};
  w.googlefc.callbackQueue = w.googlefc.callbackQueue || [];
  if (typeof w.googlefc.showRevocationMessage === "function") {
    w.googlefc.showRevocationMessage();
    return;
  }
  w.googlefc.callbackQueue.push({
    CONSENT_API_READY: () => {
      const fc = (window as AdsterraWindow).googlefc;
      if (typeof fc?.showRevocationMessage === "function") {
        fc.showRevocationMessage();
      }
    },
  });
}

export async function waitMs(ms: number, signal: AdsterraCancelSignal): Promise<boolean> {
  const started = Date.now();
  while (!signal.cancelled && Date.now() - started < ms) {
    await sleep(Math.min(250, ms - (Date.now() - started)));
  }
  return !signal.cancelled;
}

export function appendAdsterraScriptOnce(options: {
  src: string;
  marker: string;
  parent?: HTMLElement;
  cfasyncFalse?: boolean;
}): Promise<void> {
  const parent = options.parent ?? document.body;
  if (document.querySelector(`script[data-adsterra-format="${options.marker}"]`)) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const script = document.createElement("script");
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    script.async = true;
    script.dataset.adsterraFormat = options.marker;
    if (options.cfasyncFalse) script.dataset.cfasync = "false";
    script.src = options.src;
    script.onload = finish;
    script.onerror = finish;
    parent.appendChild(script);
    // No esperar a la descarga: el script se ejecuta de forma asíncrona y
    // bloquear aquí retrasaría el resto de formatos sin beneficio.
    finish();
  });
}
