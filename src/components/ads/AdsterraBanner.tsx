// Banner display de Adsterra (728x90, 300x250 y 320x50).
// Inactivo mientras las claves de adsterra-config.ts estén vacías o el
// interruptor de banners esté apagado: no pinta hueco ni carga scripts.
// Con claves, el hueco queda colapsado hasta que Adsterra devuelve anuncio.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ADSTERRA_SLOTS,
  adsterraInvokeUrl,
  adsterraSlotKeyForFormat,
  isAdsterraSlotReady,
  type AdsterraSlot,
  type AdsterraSlotKey,
} from "@/components/ads/adsterra-config.ts";
import {
  cancelAdsterraIdle,
  isAdsterraExcludedPath,
  isAdsterraPrerender,
  scheduleAdsterraIdle,
  subscribeAdConsent,
  type AdsterraCancelSignal,
} from "@/components/ads/adsterra-consent.ts";

type AdFormat = "auto" | "fluid" | "rectangle" | "vertical" | "horizontal";

type AdsterraBannerProps = {
  format?: AdFormat;
  slotKey?: AdsterraSlotKey;
  className?: string;
  style?: CSSProperties;
};

type AdsterraWindow = Window & {
  atOptions?: {
    key: string;
    format: "iframe";
    height: number;
    width: number;
    params: Record<string, never>;
  };
};

let injectionQueue: Promise<void> = Promise.resolve();

function enqueueInjection(task: () => Promise<void>): Promise<void> {
  injectionQueue = injectionQueue.then(task, task).catch(() => undefined);
  return injectionQueue;
}

async function injectAdsterra(container: HTMLElement, slot: AdsterraSlot): Promise<void> {
  if (container.querySelector(`script[data-adsterra-key="${slot.key}"]`)) return;
  const w = window as AdsterraWindow;
  w.atOptions = {
    key: slot.key,
    format: "iframe",
    height: slot.height,
    width: slot.width,
    params: {},
  };
  await new Promise<void>((resolve) => {
    const script = document.createElement("script");
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    script.async = true;
    script.dataset.adsterraKey = slot.key;
    script.src = adsterraInvokeUrl(slot);
    script.onload = finish;
    script.onerror = finish;
    setTimeout(finish, 3_000);
    container.appendChild(script);
  });
}

function slotKeysForFormat(format: AdFormat, slotKey?: AdsterraSlotKey): AdsterraSlotKey[] | null {
  if (slotKey) return [slotKey];
  if (format === "rectangle") return ["rectangle300x250"];
  if (format === "horizontal" || format === "auto") {
    return ["leaderboard728x90", "mobile320x50"];
  }
  return null;
}

function outerClassFor(format: AdFormat, slotKey?: AdsterraSlotKey): string {
  if (slotKey === "rectangle300x250" || format === "rectangle") return "min-h-[266px]";
  if (slotKey === "mobile320x50") return "min-h-[66px]";
  if (slotKey === "leaderboard728x90") return "min-h-[106px]";
  return "min-h-[66px] md:min-h-[106px]";
}

function innerClassFor(format: AdFormat, slotKey?: AdsterraSlotKey): string {
  if (slotKey === "rectangle300x250" || format === "rectangle") {
    return "h-[250px] w-[300px] max-w-full";
  }
  if (slotKey === "mobile320x50") return "h-[50px] w-[320px] max-w-full";
  if (slotKey === "leaderboard728x90") return "h-[90px] w-[728px] max-w-full";
  return "w-[320px] h-[50px] max-w-full md:w-[728px] md:h-[90px]";
}

function hasCreative(container: HTMLElement | null): boolean {
  return Boolean(container?.querySelector("iframe, img, a, video, ins"));
}

export default function AdsterraBanner({
  format = "horizontal",
  slotKey,
  className = "",
  style,
}: AdsterraBannerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const injectedRef = useRef(false);
  const [visible, setVisible] = useState(false);
  const slotKeys = slotKeysForFormat(format, slotKey);
  const ready = slotKeys !== null && slotKeys.every((key) => isAdsterraSlotReady(ADSTERRA_SLOTS[key]));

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

    const markCreative = () => {
      if (signal.cancelled) return;
      if (hasCreative(slotRef.current)) {
        setVisible(true);
        fillObserver?.disconnect();
        fillObserver = null;
      }
    };

    const watchFill = () => {
      markCreative();
      if (!slotRef.current || fillObserver || typeof MutationObserver === "undefined") return;
      fillObserver = new MutationObserver(markCreative);
      fillObserver.observe(slotRef.current, {
        childList: true,
        subtree: true,
        attributes: true,
      });
    };

    const inject = () => {
      if (signal.cancelled || injectedRef.current) return;
      injectedRef.current = true;
      void enqueueInjection(async () => {
        if (signal.cancelled || !slotRef.current) return;
        const isMobile = window.matchMedia("(max-width: 767px)").matches;
        const selectedKey = slotKey ?? adsterraSlotKeyForFormat(format, isMobile);
        if (!selectedKey) return;
        const slot = ADSTERRA_SLOTS[selectedKey];
        if (!isAdsterraSlotReady(slot)) return;
        watchFill();
        await injectAdsterra(slotRef.current, slot);
        markCreative();
        setTimeout(markCreative, 250);
        setTimeout(markCreative, 1_000);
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
  }, [format, ready, slotKey]);

  if (!ready) return null;

  return (
    <>
      <div ref={wrapRef} aria-hidden="true" className="h-px w-full" />
      <aside
        aria-label="Publicidad"
        aria-hidden={!visible}
        className={`mx-auto flex w-full flex-col items-center gap-1 overflow-hidden ${visible ? outerClassFor(format, slotKey) : "h-0 min-h-0 opacity-0 pointer-events-none"} ${className}`}
        style={style}
      >
        <span className="block h-3 text-center text-[10px] font-semibold uppercase leading-3 tracking-wide text-gray-400">
          Publicidad
        </span>
        <div className="flex w-full justify-center">
          <div
            ref={slotRef}
            className={`overflow-hidden leading-none ${innerClassFor(format, slotKey)}`}
            data-adsterra-slot={slotKey ?? format}
          />
        </div>
      </aside>
    </>
  );
}
