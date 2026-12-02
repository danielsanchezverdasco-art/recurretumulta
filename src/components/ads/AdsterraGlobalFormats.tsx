// Formatos globales de Adsterra: popunder y social bar.
// - Popunder: interruptor propio, consentimiento previo, espera inicial y una
//   sola carga por sesión (sessionStorage). Apagarlo = interruptor a false.
// - Social bar: interruptor propio, consentimiento previo y carga diferida.
// Sin códigos en adsterra-config.ts no se carga ningún script.

import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  ADSTERRA_POPUNDER,
  ADSTERRA_SOCIAL_BAR,
  isAdsterraPopunderReady,
  isAdsterraSocialBarReady,
  normalizeAdsterraScriptUrl,
} from "@/components/ads/adsterra-config.ts";
import {
  appendAdsterraScriptOnce,
  isAdsterraExcludedPath,
  isAdsterraPrerender,
  waitForAdConsent,
  waitMs,
  type AdsterraCancelSignal,
} from "@/components/ads/adsterra-consent.ts";

let popunderLoaded = false;
let socialBarLoaded = false;

function popunderAlreadyLoadedThisSession(): boolean {
  if (popunderLoaded) return true;
  try {
    return window.sessionStorage.getItem(ADSTERRA_POPUNDER.sessionStorageKey) === "1";
  } catch {
    return false;
  }
}

function markPopunderLoadedThisSession(): void {
  popunderLoaded = true;
  try {
    window.sessionStorage.setItem(ADSTERRA_POPUNDER.sessionStorageKey, "1");
  } catch {
    // Sin sessionStorage (modo privado estricto) queda el límite en memoria:
    // una carga por carga de página.
  }
}

// 30/11/2026 (Daniky, deploy 6b0ddfcc): el plazo del popunder se persiste en
// sessionStorage para que cuente entre navegaciones de la SPA y no se
// reinicie en cada cambio de ruta.
function popunderRemainingMs(): number {
  let deadline = 0;
  try {
    deadline = Number(window.sessionStorage.getItem("rtm_popunder_deadline")) || 0;
  } catch {
    // sin sessionStorage: plazo en memoria de esta carga
  }
  if (!deadline) {
    deadline = Date.now() + ADSTERRA_POPUNDER.delayMs;
    try {
      window.sessionStorage.setItem("rtm_popunder_deadline", String(deadline));
    } catch {
      // ignorar: queda el plazo calculado en memoria
    }
  }
  return Math.max(0, deadline - Date.now());
}

export default function AdsterraGlobalFormats() {
  const location = useLocation();

  useEffect(() => {
    if (isAdsterraPrerender()) return;
    if (isAdsterraExcludedPath(location.pathname)) return;
    if (!isAdsterraPopunderReady() && !isAdsterraSocialBarReady()) return;

    const signal: AdsterraCancelSignal = { cancelled: false };

    void (async () => {
      const granted = await waitForAdConsent(signal);
      if (!granted || signal.cancelled) return;

      if (isAdsterraSocialBarReady() && !socialBarLoaded) {
        const waited = await waitMs(ADSTERRA_SOCIAL_BAR.delayMs, signal);
        if (waited && !signal.cancelled && !isAdsterraExcludedPath(window.location.pathname)) {
          socialBarLoaded = true;
          await appendAdsterraScriptOnce({
            src: normalizeAdsterraScriptUrl(ADSTERRA_SOCIAL_BAR.scriptUrl),
            marker: "social-bar",
          });
        }
      }

      if (isAdsterraPopunderReady() && !popunderAlreadyLoadedThisSession()) {
        const waited = await waitMs(popunderRemainingMs(), signal);
        if (!signal.cancelled && waited && !isAdsterraExcludedPath(window.location.pathname)) {
          markPopunderLoadedThisSession();
          await appendAdsterraScriptOnce({
            src: normalizeAdsterraScriptUrl(ADSTERRA_POPUNDER.scriptUrl),
            marker: "popunder",
          });
        }
      }
    })();

    return () => {
      signal.cancelled = true;
    };
  }, [location.pathname]);

  return null;
}
