// Componente de anuncios display: AdSense como red principal y banners de
// Adsterra como respaldo mientras AdSense no esté configurado/aprobado.
// AdSense: VITE_ADSENSE_PUBLISHER_ID + VITE_ADSENSE_SLOT_* en Secretos.
// Adsterra: claves en adsterra-config.ts; sin claves no pinta nada ni carga scripts.

import { useEffect, useRef } from "react";
import AdsterraBanner from "@/components/ads/AdsterraBanner.tsx";

// Publisher ID de AdSense — añadir en Secretos como VITE_ADSENSE_PUBLISHER_ID
const ADSENSE_PUBLISHER_ID = import.meta.env.VITE_ADSENSE_PUBLISHER_ID ?? "";

// Slots de anuncio predefinidos para usar en toda la app
// Añadir en Secretos con los IDs reales de tu panel AdSense
export const AD_SLOTS = {
  /** Banner horizontal (728×90 o responsive) — entre secciones en páginas largas */
  horizontal: import.meta.env.VITE_ADSENSE_SLOT_HORIZONTAL ?? "0000000001",
  /** Rectángulo (300×250) — sidebar, entre artículos */
  rectangle: import.meta.env.VITE_ADSENSE_SLOT_RECTANGLE ?? "0000000002",
  /** Auto-responsive — adaptable a cualquier contenedor */
  auto: import.meta.env.VITE_ADSENSE_SLOT_AUTO ?? "0000000003",
} as const;

let scriptInjected = false;

// 13/10/2026 (PageSpeed): AdSense solo tras la primera interacción o cuando el navegador está ocioso (≥5 s).
let esperando = false;
function injectAdSenseScript() {
  if (scriptInjected || esperando || !ADSENSE_PUBLISHER_ID) return;
  esperando = true;
  const ev = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
  const ya = () => { ev.forEach((e) => window.removeEventListener(e, ya)); cargarAdSense(); };
  ev.forEach((e) => window.addEventListener(e, ya, { once: true, passive: true }));
  setTimeout(() => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(ya, { timeout: 10_000 }); else ya();
  }, 5000);
}
function cargarAdSense() {
  if (scriptInjected) return;
  if (location.pathname.startsWith("/juego-monos")) return;
  scriptInjected = true;
  // 14/10/2026: la etiqueta ya va en el <head> (index.html) para la revisión de AdSense.
  if (document.querySelector('script[src*="adsbygoogle.js"]')) return;
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_PUBLISHER_ID}`;
  script.crossOrigin = "anonymous";
  document.head.appendChild(script);
}

type AdFormat = "auto" | "fluid" | "rectangle" | "vertical" | "horizontal";

type AdBannerProps = {
  slotId: string;
  format?: AdFormat;
  className?: string;
  style?: React.CSSProperties;
};

/**
 * Slot de anuncio display.
 * Uso: <AdBanner slotId="1234567890" format="auto" />
 * Con AdSense configurado usa slotId; sin AdSense, cae a los banners de Adsterra.
 */
export default function AdBanner({ slotId, format = "auto", className = "", style }: AdBannerProps) {
  const adRef = useRef<HTMLModElement>(null);

  useEffect(() => {
    if (!ADSENSE_PUBLISHER_ID) return;
    injectAdSenseScript();

    // Pequeño delay para que el script se cargue
    const timer = setTimeout(() => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        // Cola estándar: AdSense la procesa cuando el script (diferido) termina de cargar.
        const w = window as unknown as { adsbygoogle?: unknown[] };
        (w.adsbygoogle = w.adsbygoogle || []).push({});
      } catch {
        // silencioso en dev
      }
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  // Sin Publisher ID configurado (AdSense no está listo), usa los banners de
  // Adsterra como respaldo. Sin claves tampoco pinta hueco vacío.
  if (!ADSENSE_PUBLISHER_ID) {
    return <AdsterraBanner format={format} className={className} style={style} />;
  }

  // Reserva de altura mínima: evita CLS cuando el anuncio carga (el <ins>
  // sin altura reservada empuja el contenido al pintarse).
  const minH = format === "horizontal" ? 90 : format === "rectangle" ? 250 : 120;
  return (
    <ins
      ref={adRef}
      className={`adsbygoogle ${className}`}
      style={{ display: "block", minHeight: minH, ...style }}
      data-ad-client={ADSENSE_PUBLISHER_ID}
      data-ad-slot={slotId}
      data-ad-format={format}
      data-full-width-responsive="true"
    />
  );
}
