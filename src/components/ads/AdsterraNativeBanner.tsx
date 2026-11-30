// Native banner de Adsterra. Inactivo sin código o con su interruptor apagado.
// El hueco queda colapsado hasta que el contenedor recibe anuncio.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ADSTERRA_NATIVE,
  adsterraNativeContainerId,
  isAdsterraNativeReady,
  normalizeAdsterraScriptUrl,
} from "@/components/ads/adsterra-config.ts";
import {
  appendAdsterraScriptOnce,
  cancelAdsterraIdle,
  isAdsterraExcludedPath,
  isAdsterraPrerender,
  scheduleAdsterraIdle,
  subscribeAdConsent,
  type AdsterraCancelSignal,
} from "@/components/ads/adsterra-consent.ts";

type AdsterraNativeBannerProps = {
  className?: string;
  style?: CSSProperties;
};

export default function AdsterraNativeBanner({ className = "", style }: AdsterraNativeBannerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const injectedRef = useRef(false);
  const [visible, setVisible] = useState(false);
  const ready = isAdsterraNativeReady();
  const containerId = adsterraNativeContainerId();

  useEffect(() => {
    if (!ready) return;
    if (isAdsterraPrerender()) return;
    if (isAdsterraExcludedPath(window.location.pathname)) return;

    const signal: AdsterraCancelSignal = { cancelled: false };
    let observer: IntersectionObserver | null = null;
    let fillObserver: MutationObserver | null = null;
    let idleId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let unsubscribeConsent: (() => void) | undefined;

    const markFilled = () => {
      if (signal.cancelled) return;
      if (containerRef.current?.querySelector("iframe, img, a, video, ins, div")) {
        setVisible(true);
        fillObserver?.disconnect();
        fillObserver = null;
      }
    };

    const watchFill = () => {
      markFilled();
      if (!containerRef.current || fillObserver || typeof MutationObserver === "undefined") return;
      fillObserver = new MutationObserver(markFilled);
      fillObserver.observe(containerRef.current, {
        childList: true,
        subtree: true,
        attributes: true,
      });
    };

    const inject = () => {
      if (signal.cancelled || injectedRef.current) return;
      injectedRef.current = true;
      watchFill();
      void appendAdsterraScriptOnce({
        src: normalizeAdsterraScriptUrl(ADSTERRA_NATIVE.scriptUrl),
        marker: "native",
        cfasyncFalse: true,
      }).then(() => {
        markFilled();
        setTimeout(markFilled, 250);
        setTimeout(markFilled, 1_000);
      });
    };

    const armConsent = () => {
      if (signal.cancelled || unsubscribeConsent) return;
      unsubscribeConsent = subscribeAdConsent(inject, signal);
    };

    const schedule = () => {
      idleId = scheduleAdsterraIdle(armConsent);
      if (idleId === undefined) timeoutId = setTimeout(armConsent, 0);
    };

    if (typeof IntersectionObserver === "undefined") {
      schedule();
    } else if (wrapRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            schedule();
          }
        },
        { rootMargin: "200px 0px" },
      );
      observer.observe(wrapRef.current);
    }

    return () => {
      signal.cancelled = true;
      observer?.disconnect();
      fillObserver?.disconnect();
      unsubscribeConsent?.();
      if (idleId !== undefined) cancelAdsterraIdle(idleId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <div ref={wrapRef} aria-hidden="true" className="h-px w-full" />
      <aside
        aria-label="Publicidad"
        aria-hidden={!visible}
        className={`mx-auto flex w-full flex-col items-center gap-1 overflow-hidden ${visible ? "" : "h-0 min-h-0 opacity-0 pointer-events-none"} ${className}`}
        style={style}
      >
        <span className="block h-3 text-center text-[10px] font-semibold uppercase leading-3 tracking-wide text-gray-400">
          Publicidad
        </span>
        <div className="flex w-full justify-center">
          <div
            ref={containerRef}
            id={containerId}
            className="h-[250px] w-full max-w-[728px] overflow-hidden leading-none"
          />
        </div>
      </aside>
    </>
  );
}
