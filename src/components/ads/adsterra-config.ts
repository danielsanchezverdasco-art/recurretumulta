// Configuración de Adsterra (monetización aprobada por Daniel el 28/11/2026).
//
// Formatos preparados: banners display, popunder, native banner y social bar.
// Cada formato tiene su interruptor en ADSTERRA_FORMAT_SWITCHES: para apagar
// cualquiera en un solo deploy basta poner su interruptor a `false` y publicar
// ese único cambio (no hace falta tocar componentes ni borrar códigos).
//
// Para activar cuando lleguen los códigos del panel de Adsterra:
//   1. Banners: pega la `key` de cada unidad (728x90, 300x250 y 320x50) y el
//      `invokeUrl` EXACTO si el dominio no es www.highperformanceformat.com.
//   2. Popunder: pega el `scriptUrl` exacto del código. El límite de una vez
//      por sesión lo impone el código (sessionStorage) además del que se
//      configure en el panel de Adsterra.
//   3. Native: pega `key`, `scriptUrl` exacto y, si el código trae un id de
//      contenedor distinto de `container-<key>`, también `containerId`.
//   4. Social bar: pega el `scriptUrl` exacto del código.
//   5. Si el panel pide líneas de ads.txt, añádelas a public/ads.txt sin
//      borrar la de Google.
//   6. Antes de publicar, actualiza Privacidad/Cookies para nombrar a
//      Adsterra y verifica en vivo cada formato activo.
//
// Códigos del panel cargados el 29/11/2026; Adsterra no pidió línea de ads.txt.

export const ADSTERRA_FORMAT_SWITCHES = {
  banners: true,
  popunder: true,
  native: true,
  socialBar: true,
} as const;

export type AdsterraSlotKey = "leaderboard728x90" | "rectangle300x250" | "mobile320x50";

export type AdsterraSlot = {
  /** Clave de la unidad banner que entrega Adsterra en atOptions.key. */
  key: string;
  /** URL invoke.js exacta del código. Vacía = derivar desde la key. */
  invokeUrl: string;
  width: number;
  height: number;
};

export const ADSTERRA_SLOTS: Record<AdsterraSlotKey, AdsterraSlot> = {
  leaderboard728x90: { key: "94f9f14e289e836e5d4007456621f372", invokeUrl: "", width: 728, height: 90 },
  rectangle300x250: { key: "8f0b3633afb8b8a6d1abf00014dcd50c", invokeUrl: "", width: 300, height: 250 },
  mobile320x50: { key: "36d1b7d23861ea2c8899e967792c5c25", invokeUrl: "", width: 320, height: 50 },
};

/** Popunder: una sola carga por sesión del navegador y tras una espera inicial. */
export const ADSTERRA_POPUNDER = {
  /** URL exacta del script del código popunder. */
  scriptUrl: "https://abscloud.org/1/f0a00976ad98f304c2915d48468347a0",
  /** Clave del código, si el panel la muestra aparte (solo referencia). */
  key: "",
  /** Espera tras el consentimiento antes de cargar el script. */
  delayMs: 180_000,
  sessionStorageKey: "rtm_adsterra_popunder_cargado",
} as const;

/** Native banner: script + contenedor `container-<key>` salvo id expreso. */
export const ADSTERRA_NATIVE = {
  key: "dfe5917c754affb50959f4438afd4661",
  scriptUrl: "https://bauval.org/21/dfe5917c754affb50959f4438afd4661",
  containerId: "container-dfe5917c754affb50959f4438afd4661",
} as const;

/** Social bar: script global flotante. */
export const ADSTERRA_SOCIAL_BAR = {
  scriptUrl: "https://bauval.org/14/a072897fc10cf114b35233180c541b59",
  key: "a072897fc10cf114b35233180c541b59",
  /** Pausa desde el consentimiento hasta inyectar la social bar. */
  delayMs: 5_000,
} as const;

export function normalizeAdsterraScriptUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  return trimmed;
}

export function adsterraInvokeUrl(slot: AdsterraSlot): string {
  const key = slot.key.trim();
  if (!key) return "";
  const invokeUrl = normalizeAdsterraScriptUrl(slot.invokeUrl);
  if (invokeUrl) return invokeUrl;
  return `https://www.highperformanceformat.com/${key}/invoke.js`;
}

export function isAdsterraSlotReady(slot: AdsterraSlot): boolean {
  return ADSTERRA_FORMAT_SWITCHES.banners && Boolean(slot.key.trim() && adsterraInvokeUrl(slot));
}

export function isAdsterraPopunderReady(): boolean {
  return ADSTERRA_FORMAT_SWITCHES.popunder && Boolean(normalizeAdsterraScriptUrl(ADSTERRA_POPUNDER.scriptUrl));
}

export function adsterraNativeContainerId(): string {
  const explicit = ADSTERRA_NATIVE.containerId.trim();
  if (explicit) return explicit;
  const key = ADSTERRA_NATIVE.key.trim();
  return key ? `container-${key}` : "";
}

export function isAdsterraNativeReady(): boolean {
  return (
    ADSTERRA_FORMAT_SWITCHES.native &&
    Boolean(ADSTERRA_NATIVE.key.trim() && normalizeAdsterraScriptUrl(ADSTERRA_NATIVE.scriptUrl) && adsterraNativeContainerId())
  );
}

export function isAdsterraSocialBarReady(): boolean {
  return ADSTERRA_FORMAT_SWITCHES.socialBar && Boolean(normalizeAdsterraScriptUrl(ADSTERRA_SOCIAL_BAR.scriptUrl));
}

export function adsterraSlotKeyForFormat(
  format: "auto" | "fluid" | "rectangle" | "vertical" | "horizontal",
  isMobile: boolean,
): AdsterraSlotKey | null {
  if (format === "rectangle") return "rectangle300x250";
  if (format === "horizontal" || format === "auto") {
    return isMobile ? "mobile320x50" : "leaderboard728x90";
  }
  return null;
}
