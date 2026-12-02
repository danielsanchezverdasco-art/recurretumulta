/* RTM Consent + Ad injection — sustituye el no-op del 05/11/2026.
 *
 * PROBLEMA (30/11/2026, verificado en vivo): ningún anuncio de Adsterra se
 * sirve porque el consentimiento nunca se concede. El único mecanismo de
 * consentimiento era Funding Choices (Google CMP): su script carga (200, ID
 * de publisher válido) pero el mensaje europeo NO aparece — no hay mensaje
 * publicado en AdSense para este sitio — así que `window.googlefc` nunca se
 * inicializa, `gtag('consent','default')` deja `ad_storage: 'denied'` para
 * siempre, la puerta de Adsterra espera eternamente y el botón «Configurar
 * cookies» está muerto (encola un callback que nadie ejecuta).
 *
 * ESTE FICHERO ES UNA RED DE SEGURIDAD, NO UN SUSTITUTO DE FUNDING CHOICES:
 *  - Funding Choices sigue siendo el mecanismo PRINCIPAL. Este banner solo
 *    aparece si, tras un periodo de gracia (6 s), FC no ha producido ningún
 *    consentimiento ni está mostrando su mensaje. Si AdSense publica el
 *    mensaje europeo, FC lo mostrará primero y este banner no aparecerá.
 *  - Respeta un «rechazado» guardado: nunca vuelve a preguntar hasta que el
 *    usuario pulse «Configurar cookies».
 *  - Al aceptar: guarda la elección (localStorage 'rtm_consent_v1'), envía
 *    `gtag('consent','update', {...granted})` (la puerta de Adsterra lee
 *    dataLayer) y recarga la página para que todas las puertas de anuncios
 *    arranquen con el consentimiento ya concedido.
 *  - Al cargar, si hay una elección guardada, la reaplica a dataLayer ANTES
 *    de que monte React (este fichero carga con `defer` en <head>, antes del
 *    bundle): así las puertas de Adsterra la ven en la primera comprobación.
 *
 * SEGUNDA PARTE — inyector de slots (30/11/2026): las fichas de vehículos y
 * las herramientas NO tienen slot de anuncio en sus plantillas React (solo
 * portada y blog lo tienen). Este fichero inyecta los slots en esas páginas
 * cuando el consentimiento está concedido, con el mismo marcado y las mismas
 * claves que el componente AdBanner del bundle. Solo se ejecuta tras la
 * hidratación (window 'load' + 600 ms) y se re-ejecuta en cada navegación SPA.
 * No toca AdSense, no toca Funding Choices, no toca el HTML prerenderizado.
 *
 * Carga: <script src="/js/rtm-consent.js" defer> en el <head> de cada página.
 *
 * v12.5 (30/11/2026, URGENTE — el vivo no muestra el dialogo):
 *  - FC inicializa siempre en el dominio registrado y suprimia el
 *    banner propio aunque su mensaje no esta publicado: el banner
 *    solo se suprime ante decision REAL o mensaje FC VISIBLE.
 *  - Comparador: ritmo in-feed regular (huecos excluidos del listado
 *    de tarjetas; filas por indice segun columnas de la rejilla).
 *  - Huecos con altura reservada INLINE; padding-bottom del body
 *    mientras el dialogo o una barra fija tapan el pie.
 * Sin dependencias. Sin peticiones extra. ~11 KB.
 *
 * v4 (30/11/2026, regla de Daniel 09:38 + fuentes reales BYD):
 *  - Primer anuncio en la PRIMERA PANTALLA en todos los tipos de
 *    página (portada: justo debajo del hero; resto: parte superior).
 *  - Hasta 5 unidades por página con hueco (3 en páginas cortas),
 *    mezcla horizontal/rectángulo/native (+320x50 en móvil); las de
 *    más abajo cargan perezosas (IntersectionObserver, 600 px).
 *  - Se acabó el early-return de hasManagedSlot(): las páginas con
 *    slot de React (portada, blog) se completan hasta 5 unidades.
 * v3 (30/11/2026, verificación visual del borrador 6b0d2da3):
 *  - fitSlots(): el banner 728x90 se recortaba en columnas max-w-2xl
 *    (640 px útiles); el iframe se escala para encajar sin recorte.
 *  - Los bordes de colores son de la creatividad, no se tocan.
 * v2 (30/11/2026, diagnóstico del borrador 6b0d0e95):
 *  - showBanner(force): «Configurar cookies» y rtmConsent.show() reabren el
 *    banner aunque ya haya una decisión guardada (antes la guarda lo impedía).
 *  - Re-inyección con MutationObserver: si React borra un slot inyectado
 *    (o el contenedor native), se vuelve a insertar. Inyección idempotente
 *    por pieza (data-rtm-slot) para no duplicar nada.
 */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Configuración (mismas claves que el bundle vivo, adsterra-config)  */
  /* ------------------------------------------------------------------ */
  var LS_KEY = "rtm_consent_v1";
  var GRACE_MS = 6000;          // espera a Funding Choices antes de mostrar el banner propio
  var RECHECK_MS = 20000;       // segunda comprobación por si FC tarda en decidir
  var EXCLUDED = ["/juego-monos", "/moderar-resenas", "/contacto", "/cookies",
    "/privacidad", "/terminos", "/aviso-legal"];
  // v2 (30/11/2026): claves REGENERADAS por Adsterra (las instaladas eran
  // obsoletas y su invoke.js devolvía 0 bytes; verificado en el panel en vivo
  // y por curl: las nuevas devuelven ~50 KB). Native/social/popunder SIN cambios.
  var BANNERS = {
    leaderboard728x90: { key: "94f9f14e289e836e5d4007456621f372", width: 728, height: 90 },
    rectangle300x250: { key: "8f0b3633afb8b8a6d1abf00014dcd50c", width: 300, height: 250 },
    mobile320x50:     { key: "36d1b7d23861ea2c8899e967792c5c25", width: 320, height: 50 }
  };
  var NATIVE = {
    containerId: "container-dfe5917c754affb50959f4438afd4661",
    scriptUrl: "https://bauval.org/21/dfe5917c754affb50959f4438afd4661"
  };
  var INVOKE_BASE = "https://www.highperformanceformat.com/";

  function isExcluded(path) {
    for (var i = 0; i < EXCLUDED.length; i++) {
      if (path === EXCLUDED[i] || path.indexOf(EXCLUDED[i] + "/") === 0) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Utilidades de almacenamiento / consentimiento                       */
  /* ------------------------------------------------------------------ */
  function lsGet() {
    try { return window.localStorage.getItem(LS_KEY); } catch (e) { return null; }
  }
  function lsSet(v) {
    try { window.localStorage.setItem(LS_KEY, v); } catch (e) { /* modo privado: solo sesión */ }
  }
  function pushConsent(granted) {
    var v = granted ? "granted" : "denied";
    var obj = { ad_storage: v, ad_user_data: v, ad_personalization: v, analytics_storage: v };
    try {
      if (typeof window.gtag === "function") window.gtag("consent", "update", obj);
    } catch (e) { /* gtag aún no cargado: dataLayer basta */ }
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(["consent", "update", obj]);
    } catch (e) { /* sin dataLayer no hay puerta que leer */ }
    try { document.documentElement.setAttribute("data-rtm-consent", v); } catch (e) {}
  }
  function dataLayerGranted() {
    try {
      var dl = window.dataLayer || [];
      for (var i = dl.length - 1; i >= 0; i--) {
        var e = dl[i];
        var r = Array.isArray(e) ? e : (e && typeof e === "object" && "length" in e ? Array.prototype.slice.call(e) : null);
        if (!r || r[0] !== "consent") continue;
        // v12.5: solo "update" es decision del usuario; un "default"
        // no lo es (y un default/granted suprimiria el banner mal).
        if (r[1] !== "update") continue;
        if (r[2] && typeof r[2] === "object" && "ad_storage" in r[2]) return r[2].ad_storage === "granted";
      }
    } catch (e) {}
    return false;
  }
  function fcCookiePresent() {
    try { return /(^|;)\s*FCCDCF=/.test(document.cookie) || /(^|;)\s*FCNEC=/.test(document.cookie); }
    catch (e) { return false; }
  }
  function fcAlive() {
    try {
      var w = window;
      return !!(w.googlefc && typeof w.googlefc.showRevocationMessage === "function");
    } catch (e) { return false; }
  }
  function fcMessageVisible() {
    try {
      var frames = document.querySelectorAll('iframe[src*="fundingchoicesmessages"]');
      for (var i = 0; i < frames.length; i++) {
        var r = frames[i].getBoundingClientRect();
        if (r.height > 10 && r.width > 10) return true;
      }
    } catch (e) {}
    return false;
  }
  function consentAlreadySettled() {
    // v12.5: SOLO una decision REAL o un mensaje de FC VISIBLE cuentan
    // como "resuelto". fcAlive() (la libreria FC cargo) y las cookies
    // FCCDCF/FCNEC (FC las fija al cargar, sin decision del usuario)
    // NO son decision: en el vivo FC inicializa siempre (dominio
    // registrado) y suprimia el banner para siempre aunque su mensaje
    // no esta publicado y no muestra nada (sonda v12.5: googlefc con
    // showRevocationMessage=function y FCCDCF presentes a los 0 s en
    // perfil limpio; en el borrador, dominio no registrado,
    // showRevocationMessage=undefined y sin cookies -> el banner si
    // aparecia). Una decision guardada de FC llegaria como entrada
    // "update" en dataLayer (dataLayerGranted) o como mensaje visible.
    return dataLayerGranted() || fcMessageVisible();
  }

  /* ------------------------------------------------------------------ */
  /* Banner propio (solo si Funding Choices no ha producido nada)        */
  /* ------------------------------------------------------------------ */
  var bannerEl = null;
  var bannerShown = false;

  function bannerCSS() {
    return "#rtm-consent{position:fixed;left:0;right:0;bottom:0;z-index:9999;display:flex;justify-content:center;padding:12px;pointer-events:none;font-family:inherit}" +
      "#rtm-consent .rtm-consent-card{pointer-events:auto;width:100%;max-width:560px;background:#fff;color:#1f2937;border:1px solid #e5e7eb;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.25);padding:16px}" +
      "#rtm-consent .rtm-consent-title{font-weight:800;font-size:15px;margin:0 0 4px}" +
      "#rtm-consent .rtm-consent-text{font-size:13px;line-height:1.45;color:#4b5563;margin:0 0 12px}" +
      "#rtm-consent .rtm-consent-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}" +
      "#rtm-consent .rtm-consent-accept{background:#dc2626;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:700;font-size:14px;cursor:pointer}" +
      "#rtm-consent .rtm-consent-reject{background:#f3f4f6;color:#374151;border:1px solid #d1d5db;border-radius:10px;padding:10px 16px;font-weight:600;font-size:14px;cursor:pointer}" +
      "#rtm-consent .rtm-consent-link{font-size:12px;color:#6b7280;margin-left:auto}";
  }

  /* v12.5 — despeje del pie: mientras el dialogo esta abierto o hay
     una barra fija inferior de la pagina (p. ej. la barra de
     seleccion del comparador), reservar sitio abajo para que no tapen
     el anuncio del pie. Una sola funcion calcula el padding necesario
     (maximo de dialogo y barra) y la usan showBanner/hideBanner, el
     scroll y la navegacion SPA. */
  function fixedBottomBarHeight() {
    // Altura de barras fijas inferiores de la PROPIA pagina (ancho >=
    // mitad del viewport, altura >= 40 px, pegadas abajo). Se excluyen
    // nuestros elementos (banner, slots) y los contenedores de anuncios
    // (la social bar ya es fija y se puede cerrar; no se le suma pad).
    var h = 0;
    try {
      var els = document.querySelectorAll('[class*="fixed"],[style*="fixed"]');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (el.closest && (el.closest("#rtm-consent") || el.closest("[data-rtm-slot]"))) continue;
        if (el.querySelector && el.querySelector('iframe[src*="bauval"], iframe[src*="highperformanceformat"], iframe[src*="abscloud"], iframe[src*="adsterra"]')) continue;
        var cs = window.getComputedStyle(el);
        if (cs.position !== "fixed") continue;
        var r = el.getBoundingClientRect();
        if (r.height < 40 || r.width < window.innerWidth * 0.5) continue;
        if (Math.abs(r.bottom - window.innerHeight) > 2) continue;
        if (r.height > h) h = Math.round(r.height);
      }
    } catch (e) {}
    return h;
  }
  function applyBodyBottomPad() {
    try {
      var need = 0;
      if (bannerEl) { try { need = Math.max(need, bannerEl.getBoundingClientRect().height + 24); } catch (e2) {} }
      var bar = fixedBottomBarHeight();
      if (bar > 0) need = Math.max(need, bar + 16);
      document.body.style.paddingBottom = need > 0 ? Math.ceil(need) + "px" : "";
    } catch (e) {}
  }

  function showBanner(force) {
    if (bannerShown || window.__PRERENDER__) return;
    // v2: con force=true se salta la guarda de decisión guardada (la usa
    // «Configurar cookies» para reabrir el banner tras decidir).
    if (!force && (lsGet() === "granted" || lsGet() === "denied")) return; // ya decidió: no re-preguntar
    bannerShown = true;
    var host = document.createElement("div");
    host.id = "rtm-consent";
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-label", "Consentimiento de cookies");
    var style = document.createElement("style");
    style.textContent = bannerCSS();
    var card = document.createElement("div");
    card.className = "rtm-consent-card";
    card.innerHTML =
      '<p class="rtm-consent-title">Tu privacidad, tu elección</p>' +
      '<p class="rtm-consent-text">Usamos cookies para mostrarte anuncios y mejorar la web. ' +
      'Si aceptas, verás anuncios personalizados; si rechazas, la web sigue funcionando igual, sin anuncios personalizados.</p>' +
      '<div class="rtm-consent-row">' +
      '<button type="button" class="rtm-consent-accept">Aceptar</button>' +
      '<button type="button" class="rtm-consent-reject">Rechazar</button>' +
      '<a class="rtm-consent-link" href="/cookies/">Política de cookies</a>' +
      '</div>';
    host.appendChild(style);
    host.appendChild(card);
    document.body.appendChild(host);
    bannerEl = host;
    applyBodyBottomPad(); // v12.5: que el dialogo no tape el anuncio del pie
    card.querySelector(".rtm-consent-accept").addEventListener("click", function () {
      lsSet("granted");
      pushConsent(true);
      hideBanner();
      window.location.reload(); // recarga: todas las puertas arrancan con el consentimiento ya concedido
    });
    card.querySelector(".rtm-consent-reject").addEventListener("click", function () {
      lsSet("denied");
      pushConsent(false);
      hideBanner();
    });
  }
  function hideBanner() {
    if (bannerEl && bannerEl.parentNode) bannerEl.parentNode.removeChild(bannerEl);
    bannerEl = null;
    applyBodyBottomPad(); // v12.5: recalcular (queda la barra fija si la hay)
  }
  function maybeShowBanner() {
    if (bannerShown || window.__PRERENDER__) return;
    var stored = lsGet();
    if (stored === "granted" || stored === "denied") return; // ya hay decisión guardada
    if (consentAlreadySettled()) return; // Funding Choices ya lo gestionó
    showBanner();
  }

  /* ------------------------------------------------------------------ */
    /* ------------------------------------------------------------------ */
  /* Inyector de slots de Adsterra (fichas, herramientas, resto)         */
  /* ------------------------------------------------------------------ */
  /* v4 (30/11/2026, regla de Daniel 09:38 — colocación de anuncios):   */
  /*  - El PRIMER anuncio va en la PRIMERA PANTALLA, sin hacer scroll,  */
  /*    en TODOS los tipos de página: portada justo debajo del hero     */
  /*    (antes de #analizador); fichas/herramientas/rankings/guías/     */
  /*    comparador arriba del todo de <main>; blog justo debajo del      */
  /*    hero (después del primer hijo de <main>).                        */
  /*  - Hasta 5 unidades por página cuando la página tiene hueco        */
  /*    (mezcla: horizontal 728x90, rectángulo 300x250, native y, en    */
  /*    móvil, 320x50). Las páginas cortas (scrollHeight < 1800 px)     */
  /*    se quedan en 3. Nunca más de 5 en total (React + inyectados).   */
  /*  - Las unidades de más abajo cargan PEREZOSAS: su invoke.js solo   */
  /*    se pide cuando el slot se acerca al viewport (Intersection-     */
  /*    Observer, margen 600 px). La superior carga inmediata.           */
  /*  - Sin tapar contenido ni romper el layout: cada slot reserva su   */
  /*    hueco (min-height) y se inserta ENTRE bloques, nunca encima.    */
  /* v3: fitSlots() (ver sección v3). v2: re-inyección idempotente.      */
  var MAX_UNITS = 10;     // v12.4 (LIMPIO 19:08): tope 10 por pagina; la densidad la manda el gap, no el conteo
  var MIN_GAP_PX = 500;   // v12.4 rev.2 (sonda geo): 500 sigue bloqueando los clusters reales (122/337/358/470/492 px) y deja pasar el par lower/bottom de marca-byd (571 px)
  var MAX_UNITS_SHORT = 3;      // páginas cortas: sin hueco para 5
  var SHORT_PAGE_PX = 1800;     // scrollHeight por debajo = página corta
  var TOP_SLOT_MAX_PX = 700;    // un slot gestionado por encima = ya hay anuncio arriba
  var LAZY_MARGIN = "600px";    // margen del IntersectionObserver perezoso
  var loadChain = Promise.resolve();
  function loadInvokeInto(slotDiv, cfg) {
    if (slotDiv.querySelector('script[data-adsterra-key="' + cfg.key + '"]')) return Promise.resolve();
    loadChain = loadChain.then(function () {
      return new Promise(function (resolve) {
        try { window.atOptions = { key: cfg.key, format: "iframe", height: cfg.height, width: cfg.width, params: {} }; } catch (e) {}
        var s = document.createElement("script");
        var done = false;
        var finish = function () { if (!done) { done = true; resolve(); } };
        s.async = true;
        s.setAttribute("data-adsterra-key", cfg.key);
        s.src = INVOKE_BASE + cfg.key + "/invoke.js";
        s.onload = finish; s.onerror = finish;
        setTimeout(finish, 3000);
        slotDiv.appendChild(s);
      });
    }).catch(function () {});
    return loadChain;
  }
  function buildSlot(format, role) {
    // Mismo marcado y clases que el componente AdBanner del bundle.
    // v4: `role` distingue la posición (horizontal-top, rectangle-mid,
    // horizontal-lower, rectangle-bottom) para la re-inyección idempotente
    // por pieza; el slot interno sigue siendo horizontal/rectangle.
    var isMobile = false;
    try { isMobile = window.matchMedia("(max-width: 767px)").matches; } catch (e) {}
    var key, sizeClass, minH, pxW, pxH, minHPx;
    if (format === "rectangle") {
      key = "rectangle300x250"; sizeClass = "h-[250px] w-[300px] max-w-full"; minH = "min-h-[266px]";
      pxW = 300; pxH = 250; minHPx = 266;
    } else {
      key = isMobile ? "mobile320x50" : "leaderboard728x90";
      sizeClass = isMobile ? "h-[50px] w-[320px] max-w-full" : "h-[90px] w-[728px] max-w-full";
      minH = "min-h-[66px] md:min-h-[106px]";
      pxW = isMobile ? 320 : 728; pxH = isMobile ? 50 : 90; minHPx = isMobile ? 66 : 106;
    }
    var aside = document.createElement("aside");
    aside.setAttribute("aria-label", "Publicidad");
    aside.setAttribute("data-rtm-injected", "1");
    aside.setAttribute("data-rtm-slot", role);
    aside.className = "mx-auto flex w-full flex-col items-center gap-1 overflow-hidden " + minH;
    // v5: zona clara — 16 px libres arriba y abajo para que ningún
    // elemento vecino (ticker rojo de la portada, secciones) tape el anuncio.
    aside.style.marginTop = "16px";
    aside.style.marginBottom = "16px";
    aside.style.position = "relative";
    aside.style.zIndex = "1";
    // v12.5: altura reservada INLINE (no depender de las clases Tailwind
    // min-h-[...]: en el comparador el CSS del bundle no las incluye y
    // el hueco vacio colapsaba a 16 px).
    aside.style.minHeight = minHPx + "px";
    var label = document.createElement("span");
    label.className = "block h-3 text-center text-[10px] font-semibold uppercase leading-3 tracking-wide text-gray-400";
    label.textContent = "Publicidad";
    var wrap = document.createElement("div");
    wrap.className = "flex w-full justify-center";
    var slot = document.createElement("div");
    // v5 (menor): esqueleto neutro mientras carga la creatividad (5-10 s):
    // usa la clase propia del sitio (.rtm-skeleton, shimmer gris sutil).
    // fitOneSlot() la quita en cuanto aparece el iframe.
    slot.className = "overflow-hidden leading-none rtm-skeleton " + sizeClass;
    slot.setAttribute("data-adsterra-slot", format === "rectangle" ? "rectangle" : "horizontal");
    // v12.5: dimensiones INLINE (mismo motivo que el aside).
    slot.style.width = pxW + "px";
    slot.style.maxWidth = "100%";
    slot.style.height = pxH + "px";
    wrap.appendChild(slot);
    aside.appendChild(label);
    aside.appendChild(wrap);
    return { aside: aside, slot: slot, cfg: BANNERS[key], key: key };
  }
  /* v4 — presupuesto de unidades: React + inyectados, máx. 5 (3 si corta). */
  function countManagedUnits() {
    var n = 0;
    var slots = document.querySelectorAll("[data-adsterra-slot]");
    for (var i = 0; i < slots.length; i++) {
      var a = slots[i].closest ? slots[i].closest("[data-rtm-injected]") : null;
      if (!a) n++;
    }
    var nc = document.getElementById(NATIVE.containerId);
    if (nc && (!nc.closest || !nc.closest("[data-rtm-injected]"))) n++;
    return n;
  }
  function countInjectedUnits() {
    return document.querySelectorAll("[data-rtm-injected][data-rtm-slot]").length;
  }
  // v12: paginas de POCOS anuncios (maximo 2): el indice de herramientas.
  // La portada ya NO es de pocos (orden de Daniel 30/11 16:53: el tope
  // de 2 queda ANULADO; va por zonas, con presupuesto general).
  function isFewAdsPage() {
    var p = window.location.pathname || "/";
    return p === "/herramientas" || p === "/herramientas/";
  }
  function unitsBudget() {
    var h = 0;
    try { h = document.body ? document.body.scrollHeight : 0; } catch (e) {}
    // v12: /herramientas FIJO 2 (pocos, los justos, que no molesten).
    if (isFewAdsPage()) return 2;
    var b = h > 0 && h < SHORT_PAGE_PX ? MAX_UNITS_SHORT : MAX_UNITS;
    return b;
  }
  function unitsLeft() {
    return unitsBudget() - countManagedUnits() - countInjectedUnits();
  }
  function managedTopSlotPresent() {
    // ¿React ya pone un anuncio en la primera pantalla? Si sí, no duplicar arriba.
    var slots = document.querySelectorAll("[data-adsterra-slot]");
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      if (s.closest && s.closest("[data-rtm-injected]")) continue;
      try {
        var r = s.getBoundingClientRect();
        var top = r.top + (window.scrollY || window.pageYOffset || 0);
        if (top < TOP_SLOT_MAX_PX) return true;
      } catch (e) {}
    }
    return false;
  }
  /* v4 — carga perezosa: el invoke.js (o el script native) solo se pide
     cuando el slot se acerca al viewport. El hueco ya está reservado. */
  var lazyObserver = null;
  function lazyLoad(aside, kind, key) {
    if (!("IntersectionObserver" in window)) {
      if (kind === "native") { loadNativeScript(); return; }
      var s = aside.querySelector("[data-adsterra-slot]");
      if (s && key && BANNERS[key]) loadInvokeInto(s, BANNERS[key]);
      return;
    }
    if (!lazyObserver) {
      lazyObserver = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var en = entries[i];
          if (!en.isIntersecting) continue;
          var el = en.target;
          lazyObserver.unobserve(el);
          if (el.getAttribute("data-rtm-lazy") === "native") { loadNativeScript(); continue; }
          var s2 = el.querySelector("[data-adsterra-slot]");
          var k = el.getAttribute("data-rtm-cfg");
          if (s2 && k && BANNERS[k]) loadInvokeInto(s2, BANNERS[k]);
        }
      }, { rootMargin: LAZY_MARGIN + " 0px" });
    }
    aside.setAttribute("data-rtm-lazy", kind);
    if (key) aside.setAttribute("data-rtm-cfg", key);
    lazyObserver.observe(aside);
  }
  function loadNativeScript() {
    // Quitar scripts native viejos antes de añadir uno fresco (si React
    // borró el contenedor y lo recreamos, el script anterior ya no re-escanea).
    var oldScripts = document.querySelectorAll('script[data-adsterra-format="native"]');
    for (var k = 0; k < oldScripts.length; k++) {
      if (oldScripts[k].parentNode) oldScripts[k].parentNode.removeChild(oldScripts[k]);
    }
    var s2 = document.createElement("script");
    s2.async = true; s2.setAttribute("data-adsterra-format", "native"); s2.src = NATIVE.scriptUrl;
    document.body.appendChild(s2);
  }
  function mainEl() { return document.querySelector("main"); }
  function middleChildOfMain() {
    var m = mainEl();
    if (!m || !m.children || m.children.length === 0) return null;
    return m.children[Math.floor(m.children.length / 2)];
  }
  /* v5 — anclajes REALES de la plantilla de artículo (verificados contra
     el HTML servido del borrador v4 con lxml): <main> tiene 2 hijos —
     [0] hero (div.relative.overflow-hidden con la imagen + h1) y [1]
     cuerpo (div.max-w-3xl.mx-auto.px-4.py-8.space-y-8) cuyo primer hijo
     es <article class="blog-content">. El slot superior va como PRIMER
     HIJO del cuerpo (justo debajo del hero, al inicio del cuerpo); el
     resto se reparte por los hijos del cuerpo (tras el <article>, antes
     del aside React, antes del footer) en vez de apilarse entre hero y
     cuerpo, donde React los borraba de una vez. */
  function articleBodyEl() {
    var m = mainEl();
    if (!m) return null;
    for (var i = 0; i < m.children.length; i++) {
      var c = m.children[i];
      if (c && c.className && typeof c.className === "string" &&
          c.className.indexOf("max-w-3xl") !== -1) return c;
    }
    return null;
  }
  function isBlogArticle(path) {
    return path.indexOf("/blog/") === 0 && path !== "/blog/" && path.length > 6;
  }
  /* v5 — ticker rojo de la portada (hijo directo de <main>,
     div.bg-red-600.overflow-hidden con el marquee «Análisis gratis
     siempre»). En flujo normal (sin sticky/fixed; el marquee solo
     traslada en horizontal), pero el fallback de v4 lo ponía ANTES que
     él y el ticker tapaba el borde inferior del anuncio. */
  function tickerEl() {
    var m = mainEl();
    if (!m) return null;
    for (var i = 0; i < m.children.length; i++) {
      var c = m.children[i];
      if (c && c.className && typeof c.className === "string" &&
          c.className.indexOf("bg-red-600") !== -1) return c;
    }
    return null;
  }
  function findFaqSection() {
    // La <section> (hija directa de <main>) del H2 "Preguntas frecuentes".
    var m = mainEl();
    if (!m) return null;
    var hs = m.querySelectorAll("h2");
    for (var i = 0; i < hs.length; i++) {
      if ((hs[i].textContent || "").indexOf("Preguntas frecuentes") !== -1) {
        var el = hs[i];
        while (el && el.parentNode && el.parentNode !== m) el = el.parentNode;
        return el && el !== m ? el : null;
      }
    }
    return null;
  }
  /* v12.4 rev.2 — LIMPIO: listas cada 4 filas + portada por secciones + blog por cuartiles + watchdog popunder (30/11/2026). */
  /* v12 — portada por zonas + maximo en fichas/blog/tools + in-feed en listas (30/11/2026). */
  /* v11 — popunder robusto en navegador real + sin rectángulo bajo el hero en portada (30/11/2026). */
  /* v10 — el popunder dispara EXACTAMENTE UNA vez por sesión (30/11/2026). */
  /* v7 — retraso del popunder a 180 s + barrido periodico del despeje (30/11/2026). */
  /* v6 — la capa del popunder no tapa el pie + native con medida (30/11/2026). */
  /* v5 — anclajes de artículo, ticker y guardián (30/11/2026). */
  /* v4 — 1ª pantalla: el primer anuncio, carga inmediata. */
  function insertTopSlot() {
    // v12: en /herramientas el slot superior SI se inserta: con native
    // son los 2 justos (el indice no tiene slot React; sin top quedaria 1).
    if (document.querySelector('[data-rtm-slot="horizontal-top"]')) return false;
    if (managedTopSlotPresent()) return false; // React ya pone uno arriba
    var h = buildSlot("horizontal", "horizontal-top");
    var path = window.location.pathname || "/";
    var m = mainEl();
    var placed = false;
    if (path === "/") {
      // Portada: justo debajo del hero (el hero mide 378 px fijos).
      var an = document.getElementById("analizador");
      if (an && an.parentNode) { an.parentNode.insertBefore(h.aside, an); placed = true; }
      else {
        // v5: sin #analizador, el anuncio va DESPUÉS del ticker rojo
        // (nunca antes: el ticker tapaba su borde inferior).
        var tk = tickerEl();
        if (tk && tk.parentNode) {
          if (tk.nextSibling) tk.parentNode.insertBefore(h.aside, tk.nextSibling);
          else tk.parentNode.appendChild(h.aside);
          placed = true;
        } else if (m && m.children.length > 1) { m.insertBefore(h.aside, m.children[1]); placed = true; }
      }
    } else if (path === "/blog/" || path.indexOf("/blog/") === 0) {
      // v12.4 (LIMPIO: el contenido manda y se ve primero): en
      // articulos el primer anuncio va DESPUES del primer parrafo del
      // cuerpo, nunca antes del cuerpo (en v12 iba antes del primer
      // hijo: el lector veia el anuncio antes que el contenido). Si no
      // hay parrafo, caer al primer hijo. Indice — tras el hero.
      if (isBlogArticle(path)) {
        var body = articleBodyEl();
        if (body) {
          var art0 = body.querySelector("article.blog-content");
          var p0 = art0 ? art0.querySelector("p") : null;
          if (p0 && p0.parentNode) {
            if (p0.nextSibling) p0.parentNode.insertBefore(h.aside, p0.nextSibling);
            else p0.parentNode.appendChild(h.aside);
            placed = true;
          } else { body.insertBefore(h.aside, body.firstChild); placed = true; }
        }
        else if (m && m.children.length > 1) { m.insertBefore(h.aside, m.children[1]); placed = true; }
      } else if (m && m.children.length > 1) { m.insertBefore(h.aside, m.children[1]); placed = true; }
    }
    if (!placed) {
      // v12.4 (listas, orden 30/11 18:52: primer anuncio debajo de la
      // portada/hero, NUNCA encima del H1 ni debajo de los filtros): si
      // el H1 esta dentro de <main> (coches, marca, rankings), el hueco
      // va justo ANTES del primer contenedor con tarjetas (debajo del
      // hero). En el comparador el H1 esta fuera de <main> y no hay
      // tarjetas con enlace: ahi arriba de <main> ya es debajo del hero
      // (y=471 en v12.3; filtros en 979) y se mantiene.
      if (isCarListPage() && m && m.querySelector("h1")) {
        var listEl = findFirstCardContainer();
        if (listEl && listEl.parentNode) {
          var ly = listEl.getBoundingClientRect().top + (window.scrollY || 0);
          if (gapOK(ly)) { listEl.parentNode.insertBefore(h.aside, listEl); placed = true; }
        }
      }
      // v12 (fichas, orden 30/11 16:44 "nunca encima del precio"): si es
      // una ficha (#ficha-cabecera existe: ahi va el precio), el primer
      // hueco va DESPUES de la cabecera (entre secciones, debajo del
      // precio), nunca arriba del todo de <main> (encima del precio).
      var cab = document.getElementById("ficha-cabecera");
      if (!placed && cab && cab.parentNode) {
        if (cab.nextSibling) cab.parentNode.insertBefore(h.aside, cab.nextSibling);
        else cab.parentNode.appendChild(h.aside);
        placed = true;
      } else if (!placed && m) { m.insertBefore(h.aside, m.firstChild); placed = true; }
      else if (!placed) { var f = document.querySelector("footer"); if (f && f.parentNode) { f.parentNode.insertBefore(h.aside, f); placed = true; } }
    }
    if (!placed) return false;
    loadInvokeInto(h.slot, h.cfg); // arriba: carga inmediata, sin lazy
    return true;
  }
  // v12 (orden de Daniel 30/11 16:53, zona B): en la PORTADA, 1 hueco
  // justo DEBAJO DEL BOTON de la herramienta principal (despues de
  // #analizador, "Analiza tu multa con IA ahora"). SOLO en "/": en
  // otras paginas #analizador no existe y la funcion no hace nada.
  function insertAfterAnalyzer() {
    if ((window.location.pathname || "/") !== "/") return false;
    if (document.querySelector('[data-rtm-slot="horizontal-after-analyzer"]')) return false;
    var an = document.getElementById("analizador");
    if (!an || !an.parentNode) return false;
    if (!gapOK(an.getBoundingClientRect().bottom + (window.scrollY || 0))) return false; // v12.4 LIMPIO
    var h = buildSlot("horizontal", "horizontal-after-analyzer");
    if (an.nextSibling) an.parentNode.insertBefore(h.aside, an.nextSibling);
    else an.parentNode.appendChild(h.aside);
    lazyLoad(h.aside, "banner", h.key);
    return true;
  }
  // v12 (fichas, orden de Daniel 30/11 16:44): MAXIMO que quepa — un
  // hueco en CADA salto natural de seccion. Anclajes de la plantilla
  // de ficha (auditoria curl v12, coche + moto): #ficha (Ficha tecnica),
  // #precio (Precio y versiones), h2 "Historia del modelo". Entre
  // secciones, nunca encima del precio ni del historial. En blog/tools
  // estos anclajes no existen y las funciones no hacen nada.
  function findSectionByH2(txt) {
    var hs = document.querySelectorAll("h2");
    for (var i = 0; i < hs.length; i++) {
      if (hs[i].textContent && hs[i].textContent.indexOf(txt) >= 0) return hs[i];
    }
    return null;
  }
  function insertAfterSpecs() {
    if (isFewAdsPage()) return false;
    if (document.querySelector('[data-rtm-slot="horizontal-after-specs"]')) return false;
    var f = document.getElementById("ficha");
    if (!f || !f.parentNode) return false;
    if (!gapOK(f.getBoundingClientRect().bottom + (window.scrollY || 0))) return false; // v12.4 LIMPIO
    var h = buildSlot("horizontal", "horizontal-after-specs");
    if (f.nextSibling) f.parentNode.insertBefore(h.aside, f.nextSibling);
    else f.parentNode.appendChild(h.aside);
    lazyLoad(h.aside, "banner", h.key);
    return true;
  }
  function insertAfterPrice() {
    if (isFewAdsPage()) return false;
    if (document.querySelector('[data-rtm-slot="horizontal-after-price"]')) return false;
    var pr = document.getElementById("precio");
    if (!pr || !pr.parentNode) return false;
    if (!gapOK(pr.getBoundingClientRect().bottom + (window.scrollY || 0))) return false; // v12.4 LIMPIO
    var h = buildSlot("horizontal", "horizontal-after-price");
    if (pr.nextSibling) pr.parentNode.insertBefore(h.aside, pr.nextSibling);
    else pr.parentNode.appendChild(h.aside);
    lazyLoad(h.aside, "banner", h.key);
    return true;
  }
  function insertAfterHistory() {
    if (isFewAdsPage()) return false;
    if (document.querySelector('[data-rtm-slot="rectangle-after-history"]')) return false;
    var h2 = findSectionByH2("Historia del modelo");
    if (!h2) return false;
    var sec = h2.closest("section") || h2.parentElement;
    if (!sec || !sec.parentNode) return false;
    if (!gapOK(sec.getBoundingClientRect().bottom + (window.scrollY || 0))) return false; // v12.4 LIMPIO
    var r = buildSlot("rectangle", "rectangle-after-history");
    if (sec.nextSibling) sec.parentNode.insertBefore(r.aside, sec.nextSibling);
    else sec.parentNode.appendChild(r.aside);
    lazyLoad(r.aside, "banner", r.key);
    return true;
  }
  function insertMidRectangle() {
    // v11 (orden de Daniel 30/11 15:42): en la PORTADA, quitar el primer
    // hueco bajo el hero (el rectángulo 300x250, y=443 en móvil 390 px).
    // SOLO en "/": fichas, blog y herramientas conservan su rectangle-mid.
    if ((window.location.pathname || "/") === "/") return false;
    // v12: tampoco en paginas de pocos anuncios (/herramientas).
    if (isFewAdsPage()) return false;
    if (document.querySelector('[data-rtm-slot="rectangle-mid"]')) return false;
    var path0 = window.location.pathname || "/";
    // v12.4 rev.2 (sonda geo): en BLOG el mid va al 65% del articulo
    // (rectangulo), no tras el articulo: el hueco React flota entre el
    // final del articulo y el pie y bloqueaba esa ancla (428 px) y la
    // del pie (492 px). A 65% queda entre q55 y q80, con aire.
    if (isBlogArticle(path0)) {
      if (insertAfterBlogFraction(0.65, "rectangle-mid", "rectangle")) return true;
    }
    // v12.4 rev.2: en LISTAS el mid va tras la fila central de coches
    // (la mitad de la lista), no antes de #faq (que esta al final y
    // dejaba el mid pegado al pie, bloqueando lower/bottom: comparador
    // v12.4 tenia el mid a 8.447 sin lower ni bottom). Si choca con un
    // in-feed, cae a #faq; si no hay sitio, no hay mid (el bottom
    // cubre el final; el mid ya no roba el sitio del pie).
    if (isCarListPage()) {
      var cards0 = findCarCards();
      if (cards0 && cards0.length >= 4) {
        var midCard = cards0[Math.floor(cards0.length / 2)];
        if (midCard && midCard.parentNode) {
          var mcy = midCard.getBoundingClientRect().bottom + (window.scrollY || 0);
          if (gapOK(mcy)) {
            var r0 = buildSlot("rectangle", "rectangle-mid");
            r0.aside.style.gridColumn = "1 / -1";
            if (midCard.nextSibling) midCard.parentNode.insertBefore(r0.aside, midCard.nextSibling);
            else midCard.parentNode.appendChild(r0.aside);
            lazyLoad(r0.aside, "banner", r0.key);
            return true;
          }
        }
      }
    }
    var r = buildSlot("rectangle", "rectangle-mid");
    var placed = false;
    // v12.4 (LIMPIO): cada ancla con su gap; si el ancla choca con otro
    // hueco (comparador v12.3: mid a 222 px del top, justo antes de los
    // filtros), se prueba la siguiente ancla. SIN fallback al pie: el
    // pie es del bottom (rev.2).
    var faq = document.getElementById("faq");
    if (faq && faq.parentNode) {
      var fy = faq.getBoundingClientRect().top + (window.scrollY || 0);
      if (gapOK(fy)) { faq.parentNode.insertBefore(r.aside, faq); placed = true; }
    }
    if (!placed) {
      var mid = middleChildOfMain();
      if (mid && mid.parentNode) {
        var my = mid.getBoundingClientRect().top + (window.scrollY || 0);
        if (gapOK(my)) { mid.parentNode.insertBefore(r.aside, mid); placed = true; }
      }
    }
    if (!placed) return false;
    lazyLoad(r.aside, "banner", r.key);
    return true;
  }
  function placeNativeBox() {
    if (document.querySelector('[data-rtm-slot="native"]')) return false;
    if (document.getElementById(NATIVE.containerId)) {
      // El contenedor ya existe (el blog lo renderiza en React): solo carga
      // el script si falta. Cuenta como unidad gestionada, no inyectada.
      if (!document.querySelector('script[data-adsterra-format="native"]')) loadNativeScript();
      return true;
    }
    var anchor = document.getElementById("faq") || document.getElementById("opiniones") || findFaqSection();
    var box = document.createElement("div");
    box.setAttribute("data-rtm-injected", "1");
    box.setAttribute("data-rtm-slot", "native");
    box.style.minHeight = "120px";
    box.style.background = "#f1f5f9"; // v5 (menor): fondo neutro mientras carga
    box.style.borderRadius = "12px";
    var c = document.createElement("div");
    c.id = NATIVE.containerId;
    // v6: el contenedor inyectado era un div pelado (altura 0): el script
    // native lo ignoraba y el hueco quedaba como un rectángulo gris
    // permanente en la portada (entre la tarjeta de Daniel y el pie).
    // Misma medida que el contenedor React del blog (h-[250px]).
    c.className = "h-[250px] w-full max-w-[728px] overflow-hidden leading-none";
    c.style.height = "250px";
    box.appendChild(c);
    if (anchor && anchor.parentNode) { anchor.parentNode.insertBefore(box, anchor); }
    else {
      var f = document.querySelector("footer");
      if (f && f.parentNode) { f.parentNode.insertBefore(box, f); }
      else { var m = mainEl(); if (m) m.appendChild(box); else return false; }
    }
    lazyLoad(box, "native");
    // v6: si a los 25 s el contenedor sigue vacío (el native no llegó),
    // esconder el hueco: nunca más un rectángulo vacío permanente.
    setTimeout(function () {
      var cc = document.getElementById(NATIVE.containerId);
      if (cc && cc.childElementCount === 0) {
        var bx = cc.closest ? cc.closest('[data-rtm-slot="native"]') : null;
        if (bx) bx.style.display = "none";
      }
    }, 25000);
    return true;
  }
  function insertLowerHorizontal() {
    // v12 (orden de Daniel 30/11 16:53, zona A): en la PORTADA,
    // quitar el primer hueco bajo el hero (horizontal-lower,
    // inmediatamente debajo de la cinta roja; en v11 era el primer
    // slot visible bajo el hero tras quitar rectangle-mid).
    // SOLO en "/": fichas, blog y herramientas conservan su
    // horizontal-lower. Encima de la herramienta queda SOLO
    // horizontal-top (antes de #analizador): 1 hueco.
    if ((window.location.pathname || "/") === "/") return false;
    if (isFewAdsPage()) return false;
    if (isBlogArticle(window.location.pathname || "/")) return false; // v12.4: en blog el lower se pegaba al top (122 px en v12.3); el blog va por cuartiles
    if (document.querySelector('[data-rtm-slot="horizontal-lower"]')) return false;
    var h = buildSlot("horizontal", "horizontal-lower");
    var placed = false;
    var pathL = window.location.pathname || "/";
    if (isBlogArticle(pathL)) {
      // v5: artículos — justo ANTES del aside React (hacia el final del
      // artículo, tras Relacionados), no apilado arriba con los demás.
      var bodyL = articleBodyEl();
      if (bodyL) {
        var rs = bodyL.querySelector("[data-adsterra-slot]");
        var rAside = rs && rs.closest ? rs.closest("aside") : null;
        if (rAside && rAside.parentNode) { rAside.parentNode.insertBefore(h.aside, rAside); placed = true; }
        else {
          var kids = bodyL.children;
          for (var k = kids.length - 1; k >= 0; k--) {
            if (kids[k].tagName !== "FOOTER") { bodyL.insertBefore(h.aside, kids[k]); placed = true; break; }
          }
        }
      }
    }
    if (!placed) {
    // v12.4 (LIMPIO): cada ancla con su gap.
    var op = document.getElementById("opiniones");
    if (op && op.parentNode) {
      var oy = op.getBoundingClientRect().top + (window.scrollY || 0);
      if (gapOK(oy)) { op.parentNode.insertBefore(h.aside, op); placed = true; }
    }
    if (!placed) {
      var m = mainEl();
      if (m && m.children.length > 1) {
        var last = m.children[m.children.length - 1];
        var lay = last.getBoundingClientRect().top + (window.scrollY || 0);
        if (gapOK(lay)) { m.insertBefore(h.aside, last); placed = true; }
      }
      else if (m) { m.appendChild(h.aside); placed = true; }
    }
    } // fin del if (!placed) de v5
    if (!placed) return false;
    lazyLoad(h.aside, "banner", h.key);
    return true;
  }
  function insertBottomRectangle() {
    // v12: en paginas de pocos anuncios (/herramientas) no se inserta
    // el rectangulo de antes del pie (quedan native + el slot React).
    if (isFewAdsPage()) return false;
    if (document.querySelector('[data-rtm-slot="rectangle-bottom"]')) return false;
    var f = document.querySelector("footer");
    var useFooter = false, useMainEnd = false;
    if (f && f.parentNode) {
      // v12.4 (LIMPIO): antes del pie, pero no pegado al hueco anterior
      // (fichas v12.3: bottom a 671 px del lower).
      var fby = f.getBoundingClientRect().top + (window.scrollY || 0);
      if (gapOK(fby)) useFooter = true;
    }
    // v12.4 rev.2 (sonda geo): en el blog el <footer> NO esta al final
    // de la pagina (esta a mitad, con FAQ y relacionados despues) y el
    // hueco React lo bloquea (492 px); el bottom no se colocaba nunca.
    // Si el pie falla, ir al final real de <main> (ultimo hijo).
    var mEnd = null;
    if (!useFooter) {
      mEnd = mainEl();
      if (mEnd) {
        var mby = mEnd.getBoundingClientRect().bottom + (window.scrollY || 0);
        if (gapOK(mby)) useMainEnd = true;
      }
    }
    if (!useFooter && !useMainEnd) return false;
    var r = buildSlot("rectangle", "rectangle-bottom");
    if (useFooter) { f.parentNode.insertBefore(r.aside, f); }
    else { mEnd.appendChild(r.aside); }
    lazyLoad(r.aside, "banner", r.key);
    return true;
  }
  // v12 (orden de Daniel 30/11 16:50): LISTAS DE COCHES — minimo 2
  // huecos IN-FEED entre las tarjetas (tras la 4a y la 8a), como
  // tarjetas de ancho completo (grid-column 1 / -1) dentro de la
  // rejilla. Paginas: comparador, /coches/, paginas de marca y
  // rankings. Hoy hay 0; tienen que ser 2 como minimo.
  function isCarListPage() {
    var p = window.location.pathname || "/";
    if (p === "/comparador-coches" || p === "/comparador-coches/") return true;
    if (p === "/coches" || p === "/coches/") return true;
    if (p.indexOf("/coches/marca/") === 0) return true;
    if (p.indexOf("/rankings/") === 0) return true;
    return false;
  }
  function findCarCards() {
    // Todas las tarjetas de coche en orden de documento: el LI mas
    // cercano de cada enlace a una ficha. Se EXCLUYEN los enlaces a
    // /coches/marca/* (el indice de marcas de /coches/: las 4a/8a
    // "tarjetas" serian marcas, no coches). En /coches/ hay un UL.grid
    // POR MARCA (el primero solo tiene 3 tarjetas: agrupar por clase
    // elegia ese UL y fallaba con kids<4); en rankings las tarjetas
    // son LI de un OL; en marca, LI de un UL.grid. El comparador NO
    // tiene tarjetas (0 enlaces a /coches/ en <main>: es una
    // herramienta interactiva, Duelos populares son botones).
    var cards = [];
    var links = document.querySelectorAll("main a[href^=\"/coches/\"]");
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute("href") || "";
      if (href.indexOf("/coches/marca/") === 0) continue;
      var li = links[i].closest("li") || links[i].parentElement;
      if (!li) continue;
      if (cards.indexOf(li) !== -1) continue;
      cards.push(li);
    }
    if (cards.length >= 4) return cards;
    // v12.4 (comparador): las tarjetas son BOTONES (24, "Mostrando 24 de
    // 2480 modelos"), no enlaces: la rejilla div.grid de la seccion de
    // la herramienta; sus hijos son las tarjetas (1 fila = 2 tarjetas).
    var pth = window.location.pathname || "/";
    if (pth === "/comparador-coches" || pth === "/comparador-coches/") {
      var mm = mainEl();
      var grids = mm ? mm.querySelectorAll("section > div.grid") : [];
      for (var g = 0; g < grids.length; g++) {
        if (!grids[g].querySelector("button")) continue;
        var kids = grids[g].children;
        var out = [];
        for (var k = 0; k < kids.length; k++) {
          var kid = kids[k];
          // v12.5: EXCLUIR los huecos ya inyectados: son hijos de la
          // misma rejilla y en el siguiente repaso se contaban como
          // tarjetas, corrompiendo las filas (ritmo irregular 8/5/3/8
          // modelos en la verificacion v12.4).
          if (kid.hasAttribute && kid.hasAttribute("data-rtm-slot")) continue;
          if (kid.querySelector && kid.querySelector("[data-rtm-slot]")) continue;
          out.push(kid);
        }
        if (out.length >= 4) return out;
      }
    }
    return null;
  }
  var inFeedRetries = 0;
  var INFEED_MAX = 6; // v12.4: tope de in-feed por pagina (LIMPIO: en /coches/ el maximo teorico serian 216 anuncios)
  function insertInFeedSlots() {
    if (!isCarListPage()) return false;
    var cards = findCarCards();
    if (!cards) {
      // La rejilla es React y puede no estar renderizada aun: reintentar
      // 2 veces (3 s y 8 s), como el guardian del slot superior.
      if (inFeedRetries < 2) {
        inFeedRetries++;
        setTimeout(function () { if (lsGet() === "granted" || dataLayerGranted()) injectSlots(); }, inFeedRetries === 1 ? 3000 : 8000);
      }
      return false;
    }
    // v12.4 rev.2 (sonda geo): 1 anuncio cada 4 FILAS, repartido por
    // TODA la lista. Dos fallos del v12.4 inicial: (1) el rol se
    // numeraba por posicion de paso y el bucle rompia al superar
    // INFEED_MAX sin haber colocado nada mas — /coches/ quedaba con 1
    // in-feed (infeed-5) y 25.000 px sin anuncios; marca-byd con 1
    // (infeed-4); ranking con 3. (2) En listas largas los 6 se
    // amontonaban arriba. Ahora el paso es por FILAS (agrupadas por
    // offsetTop): paso = max(4 filas, filasTotales / INFEED_MAX), asi
    // los 6 cubren toda la lista (en listas cortas es literalmente
    // cada 4 filas; en largas, repartidos uniformemente — recorte
    // LIMPIO, no caben 216 anuncios). El rol va por posicion de paso
    // (infeed-1..6) y es idempotente entre repasos. Se SALTA (sin
    // romper) el candidato que choque con el gap o que caiga pegado a
    // #opiniones/#faq (ahi va el lower: no se le quita el sitio).
    // v12.5: excluir huecos ya inyectados (cinturon y tirantes: el
    // filtro principal esta en findCarCards) y agrupar las filas por
    // INDICE segun las columnas de la rejilla cuando todas las
    // tarjetas comparten un mismo padre grid (comparador: 2 columnas
    // exactas). La agrupacion por top medido se rompia con alturas
    // variables y con los huecos insertados entre medias.
    cards = cards.filter(function (c) {
      if (c.hasAttribute && c.hasAttribute("data-rtm-slot")) return false;
      if (c.querySelector && c.querySelector("[data-rtm-slot]")) return false;
      return true;
    });
    var rows = [];
    var cols = 0;
    try {
      var par0 = cards.length ? cards[0].parentNode : null;
      var sameParent = !!par0;
      for (var pi = 1; pi < cards.length; pi++) { if (cards[pi].parentNode !== par0) { sameParent = false; break; } }
      if (sameParent && par0) {
        var gcs = window.getComputedStyle(par0);
        cols = (gcs.gridTemplateColumns || "").split(" ").filter(function (x) { return x; }).length;
      }
    } catch (e) { cols = 0; }
    if (cols >= 2) {
      for (var i = 0; i < cards.length; i++) {
        var ri0 = Math.floor(i / cols);
        if (!rows[ri0]) rows[ri0] = { top: 0, cards: [] };
        rows[ri0].cards.push(cards[i]);
      }
    } else {
      for (var i = 0; i < cards.length; i++) {
        var t = cards[i].getBoundingClientRect().top;
        var last = rows[rows.length - 1];
        if (last && Math.abs(last.top - t) < 5) last.cards.push(cards[i]);
        else rows.push({ top: t, cards: [cards[i]] });
      }
    }
    if (rows.length < 4) return false;
    var strideRows = Math.max(4, Math.floor(rows.length / INFEED_MAX));
    var faqTop = null;
    var op = document.getElementById("opiniones");
    var fq = document.getElementById("faq");
    if (op) faqTop = op.getBoundingClientRect().top + (window.scrollY || 0);
    if (fq) { var fty = fq.getBoundingClientRect().top + (window.scrollY || 0); if (faqTop === null || fty < faqTop) faqTop = fty; }
    var placed = false;
    var mk = function (role) {
      var s = buildSlot("horizontal", role);
      s.aside.style.gridColumn = "1 / -1";
      return s;
    };
    var k = 0;
    for (var ri = strideRows - 1; ri < rows.length; ri += strideRows) {
      k++;
      var role = "infeed-" + k;
      if (document.querySelector('[data-rtm-slot="' + role + '"]')) continue;
      if (unitsLeft() <= 0) break;
      var rowCards = rows[ri].cards;
      var anchor = rowCards[rowCards.length - 1];
      if (!anchor || !anchor.parentNode) continue;
      var ay = anchor.getBoundingClientRect().bottom + (window.scrollY || 0);
      if (!gapOK(ay)) continue;
      // Dejar sitio al lower antes de #opiniones/#faq (comparador
      // v12.4: el in-feed tras la ultima fila lo tapaba, 306 px).
      if (faqTop !== null && ay + 106 + MIN_GAP_PX > faqTop) continue;
      var s = mk(role);
      if (anchor.nextSibling) anchor.parentNode.insertBefore(s.aside, anchor.nextSibling);
      else anchor.parentNode.appendChild(s.aside);
      lazyLoad(s.aside, "banner", s.key);
      placed = true;
    }
    return placed;
  }
  function contentH2s(root) {
    var out = [];
    var all = root.querySelectorAll("h2");
    for (var i = 0; i < all.length; i++) {
      var t = all[i].textContent || "";
      if (t.indexOf("Preguntas frecuentes") >= 0) continue;
      if (t.indexOf("También te puede interesar") >= 0) continue;
      if (t.indexOf("Más herramientas") >= 0) continue;
      out.push(all[i]);
    }
    return out;
  }
  function insertAfterSectionEnd(h2, role, format) {
    var sec = h2.closest ? h2.closest("section") : null;
    if (sec) {
      var inner = sec.querySelectorAll("h2");
      if (inner.length !== 1) sec = null; // la seccion trae mas h2: no vale
    }
    // v12.4 (LIMPIO): no colocar si el final de esta seccion queda a
    // menos de MIN_GAP_PX de otro hueco (saltos de seccion pegados).
    var candY = null;
    if (sec) candY = sec.getBoundingClientRect().bottom + (window.scrollY || 0);
    else {
      var nx0 = null, nn0 = h2.nextSibling;
      while (nn0) { if (nn0.tagName === "H2") { nx0 = nn0; break; } nn0 = nn0.nextSibling; }
      candY = nx0 ? nx0.getBoundingClientRect().top + (window.scrollY || 0)
                  : h2.getBoundingClientRect().bottom + (window.scrollY || 0);
    }
    if (!gapOK(candY)) return false;
    var s = buildSlot(format || "horizontal", role);
    if (sec && sec.parentNode) {
      if (sec.nextSibling) sec.parentNode.insertBefore(s.aside, sec.nextSibling);
      else sec.parentNode.appendChild(s.aside);
    } else {
      // h2 suelto: insertar justo antes del siguiente h2 (final de su
      // seccion) o al final del contenedor si es la ultima seccion.
      var n = h2.nextSibling, nextH2 = null;
      while (n) { if (n.tagName === "H2") { nextH2 = n; break; } n = n.nextSibling; }
      var par = h2.parentNode;
      if (!par) return false;
      if (nextH2) par.insertBefore(s.aside, nextH2);
      else par.appendChild(s.aside);
    }
    lazyLoad(s.aside, "banner", s.key);
    return true;
  }
  // v12.4 rev.2 (sonda geo, articulo de gadgets): el cuartil NO puede
  // buscar solo <p> — el contenido de este articulo son LISTAS (UL/LI)
  // y el ultimo <p> antes del 80% esta en el 39%: el gap lo rechazaba
  // por pegado al q55 y el q80 no se colocaba nunca (el blog quedaba
  // con 3 huecos). Candidatos: parrafos, figuras, tablas, citas,
  // listas y divs de bloque; se toma el de mayor y por debajo del
  // cuartil, SIN romper pronto (los bloques son escasos y la y no es
  // monotona si se corta al primer elemento que supera el objetivo).
  // El hueco va tras un bloque COMPLETO (tras una lista entera, nunca
  // tras un LI que partiria la lista).
  function insertAfterBlogFraction(q, role, format) {
    if (!isBlogArticle(window.location.pathname || "/")) return false;
    if (isFewAdsPage()) return false;
    if (document.querySelector('[data-rtm-slot="' + role + '"]')) return false;
    var body = articleBodyEl();
    var art = body ? body.querySelector("article.blog-content") : null;
    if (!art) return false;
    var r = art.getBoundingClientRect();
    var top = r.top + (window.scrollY || 0);
    var targetY = top + q * r.height;
    var best = null, bestY = -1;
    var els = art.querySelectorAll("p, figure, table, blockquote, ul, ol, div");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var rh = el.getBoundingClientRect();
      if (rh.height === 0) continue;
      var y = rh.top + (window.scrollY || 0);
      if (y < targetY && y > bestY) { best = el; bestY = y; }
    }
    if (!best || !best.parentNode) return false;
    var by = best.getBoundingClientRect().bottom + (window.scrollY || 0);
    if (!gapOK(by)) return false;
    var s = buildSlot(format || "horizontal", role);
    if (best.nextSibling) best.parentNode.insertBefore(s.aside, best.nextSibling);
    else best.parentNode.appendChild(s.aside);
    lazyLoad(s.aside, "banner", s.key);
    return true;
  }
  function insertAfterBlogQuartile(q, role) {
    return insertAfterBlogFraction(q, role, "horizontal");
  }
  function insertAfterToolSection(idx, role) {
    var p = window.location.pathname || "/";
    if (isBlogArticle(p)) return false;
    if (isFewAdsPage()) return false;
    if (p.indexOf("/calculadora-") !== 0 && p.indexOf("/equivalencia-") !== 0 &&
        p.indexOf("/valor-venal-") !== 0 && p.indexOf("/guias/") !== 0) return false;
    if (document.querySelector('[data-rtm-slot="' + role + '"]')) return false;
    var m = mainEl();
    if (!m) return false;
    var hs = contentH2s(m);
    if (idx >= hs.length) return false;
    return insertAfterSectionEnd(hs[idx], role, "horizontal");
  }
  // v12.4 (LIMPIO, orden de Daniel 30/11 19:08): separacion con logica.
  // Ningun hueco nuevo se coloca a menos de MIN_GAP_PX de otro hueco ya
  // presente (inyectado o de React). La y candidata es la parte de
  // ARRIBA del hueco nuevo (fondo del ancla si va despues de el, parte
  // superior del elemento si va antes de el). Los huecos ocultos o
  // vacios (el native sin rellenar es 0x0) no cuentan. Sin esto, los
  // ritmos densos (cada 4 filas en listas de filas compactas, saltos
  // de seccion pegados en portada, lower+bottom en fichas) apilaban
  // anuncios: tablon de anuncios, no web de coches.
  function gapOK(y) {
    try {
      if (typeof y !== "number" || !isFinite(y)) return true;
      var els = document.querySelectorAll("[data-rtm-slot], [data-adsterra-slot]");
      for (var i = 0; i < els.length; i++) {
        var r = els[i].getBoundingClientRect();
        if (r.height === 0) continue; // oculto/vacio (native sin rellenar)
        var ey = r.top + (window.scrollY || 0);
        if (Math.abs(ey - y) < MIN_GAP_PX) return false;
      }
      return true;
    } catch (e) { return true; }
  }
  // v12.4: primer contenedor con tarjetas de coche (listas). En
  // /coches/ es la primera seccion de marca (m-abarth); en marca, la
  // seccion "Ficha a ficha"; en rankings, "Top 3". El hueco superior
  // de las listas va justo ANTES de el (debajo del hero), nunca
  // arriba del todo de <main> (encima del H1). En el comparador no
  // hay tarjetas con enlace (son botones) y el H1 esta fuera de
  // <main>: ahi no se usa (arriba de <main> ya es debajo del hero).
  function findFirstCardContainer() {
    var els = document.querySelectorAll("main section, main ul, main ol");
    for (var i = 0; i < els.length; i++) {
      var links = els[i].querySelectorAll('a[href^="/coches/"]');
      for (var j = 0; j < links.length; j++) {
        var href = links[j].getAttribute("href") || "";
        if (href.indexOf("/coches/marca/") !== 0) return els[i];
      }
    }
    return null;
  }
  // v12.4 (portada, orden de Daniel 30/11 18:52 + LIMPIO 19:08): MAS
  // anuncios entre secciones, repartidos en cada salto de seccion,
  // UNO por salto y con separacion (el gap de insertAfterSectionEnd
  // descarta los saltos pegados y el hueco React). Maximo 4 nuevos:
  // con top + after-analyzer + React + bottom son 8 visibles.
  function insertHomepageSectionSlots() {
    if ((window.location.pathname || "/") !== "/") return false;
    var m = mainEl();
    if (!m) return false;
    var hs = contentH2s(m);
    // v12.4 rev.2 (sonda geo): el tope de 4 era local a cada llamada y
    // cada repaso anadia hasta 4 mas (la portada acabo con 5 secciones
    // nuevas). El tope es GLOBAL: se cuentan los ya colocados.
    var already = document.querySelectorAll('[data-rtm-slot^="horizontal-after-home-h2-"]').length;
    var placed = false, n = 0;
    for (var i = 0; i < hs.length && already + n < 4; i++) {
      var h2 = hs[i];
      var t = h2.textContent || "";
      if (t.indexOf("Analiza tu multa") >= 0) continue; // la herramienta, no una seccion
      if (unitsLeft() <= 0) break;
      var role = "horizontal-after-home-h2-" + i;
      if (document.querySelector('[data-rtm-slot="' + role + '"]')) continue;
      if (insertAfterSectionEnd(h2, role, "horizontal")) { placed = true; n++; }
    }
    return placed;
  }
  var slotsRepassDone = false;
  function injectSlots() {
    if (window.__PRERENDER__) return;
    if (lsGet() !== "granted" && !dataLayerGranted()) return; // sin consentimiento, nada que inyectar
    var path = window.location.pathname || "/";
    if (isExcluded(path)) return;
    // v4: presupuesto total 5 unidades (React + inyectados); 3 si la página
    // es corta. Sin early-return por slot gestionado: las páginas con slot
    // de React (portada, blog) se completan hasta el presupuesto.
    // (Las fichas de /autocaravanas/ usan los mismos anclajes genéricos:
    // #ficha-cabecera, #faq, #opiniones.)
    if (unitsLeft() <= 0) return;
    insertTopSlot();            // 1ª pantalla, carga inmediata (portada zona A: 1 hueco encima de la herramienta)
    if (unitsLeft() <= 0) return;
    insertAfterAnalyzer();      // v12 zona B: debajo del boton de la herramienta (solo portada)
    if (unitsLeft() <= 0) return;
    insertInFeedSlots();        // v12 listas: 2 in-feed entre tarjetas (solo listas de coches)
    if (unitsLeft() <= 0) return;
    insertAfterSpecs();         // v12 fichas: tras "Ficha tecnica" (#ficha)
    if (unitsLeft() <= 0) return;
    insertAfterPrice();         // v12 fichas: tras "Precio y versiones" (#precio)
    if (unitsLeft() <= 0) return;
    insertAfterHistory();       // v12 fichas: tras "Historia del modelo"
    if (unitsLeft() <= 0) return;
    insertMidRectangle();       // mitad de página / antes de #faq, perezoso
    if (unitsLeft() <= 0) return;
    placeNativeBox();           // antes de #faq / FAQ, perezoso
    if (unitsLeft() <= 0) return;
    insertLowerHorizontal();    // parte baja, perezoso
    if (unitsLeft() <= 0) return;
    insertBottomRectangle();    // antes del footer, perezoso
    if (unitsLeft() <= 0) return;
    insertHomepageSectionSlots();   // v12.4 portada: 1 por salto de seccion (max 4)
    if (unitsLeft() <= 0) return;
    insertAfterBlogQuartile(0.30, "horizontal-after-blog-q30");   // v12.4 blog: cuartil 30%
    if (unitsLeft() <= 0) return;
    insertAfterBlogQuartile(0.55, "horizontal-after-blog-q55");   // v12.4 blog: cuartil 55%
    if (unitsLeft() <= 0) return;
    insertAfterBlogQuartile(0.80, "horizontal-after-blog-q80");   // v12.4 blog: cuartil 80%
    if (unitsLeft() <= 0) return;
    insertAfterToolSection(0, "horizontal-after-tool-h2-0");   // v12 tools: tras la 1a seccion
    scheduleTopSlotGuard();     // v5: reponer el slot superior si React lo borra
    // v12: repaso unico a los 12 s — si un ancla aparece tarde
    // (hidratacion lenta o seccion perezosa), reintentar la secuencia
    // completa una vez. Idempotente y con tope de presupuesto.
    if (!slotsRepassDone) {
      slotsRepassDone = true;
      setTimeout(function () { if (lsGet() === "granted" || dataLayerGranted()) injectSlots(); }, 12000);
    }
  }
  function clearInjected() {
    var nodes = document.querySelectorAll("[data-rtm-injected]");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].parentNode) nodes[i].parentNode.removeChild(nodes[i]);
    }
    loadChain = Promise.resolve();
  }

/* v2 — Re-inyección: React borra los slots al re-renderizar (~20 s).  */
  /* Un MutationObserver vigila las eliminaciones de nodos inyectados y   */
  /* vuelve a llamar a injectSlots() (idempotente por pieza, no duplica).  */
  /* ------------------------------------------------------------------ */
  /* v5 — Guardián del slot superior: si React borra el anuncio de la
     1ª pantalla y el observer no lo repone (o lo borra antes de que el
     observer arranque), re-inyectar. Idempotente (injectSlots no duplica
     piezas existentes). Tope de 6 re-inyecciones para no girar en bucle. */
  var guardRuns = 0;
  var guardTimers = [];
  function scheduleTopSlotGuard() {
    guardTimers.forEach(function (t) { clearTimeout(t); });
    guardTimers = [];
    [3000, 8000].forEach(function (ms) {
      guardTimers.push(setTimeout(function () {
        if (guardRuns >= 6) return;
        if (lsGet() !== "granted" && !dataLayerGranted()) return;
        if (!document.querySelector('[data-rtm-slot="horizontal-top"]') && unitsLeft() > 0) {
          guardRuns++;
          injectSlots();
        }
      }, ms));
    });
  }
  var reInjectTimer = null;
  function scheduleReinject() {
    if (reInjectTimer) return;
    reInjectTimer = setTimeout(function () {
      reInjectTimer = null;
      if (lsGet() === "granted" || dataLayerGranted()) injectSlots();
    }, 800);
  }
  var slotObserver = null;
  function startSlotObserver() {
    if (slotObserver) return;
    if (typeof MutationObserver === "undefined") return;
    if (!document.body) return;
    slotObserver = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var removed = mutations[i].removedNodes;
        for (var j = 0; j < removed.length; j++) {
          var n = removed[j];
          if (n.nodeType !== 1) continue;
          if ((n.getAttribute && n.getAttribute("data-rtm-injected") !== null) ||
              (n.querySelector && n.querySelector("[data-rtm-injected]"))) {
            scheduleReinject();
            return;
          }
        }
      }
    });
    slotObserver.observe(document.body, { childList: true, subtree: true });
  }


  /* ------------------------------------------------------------------ */
  /* v3 — Ajuste del banner al ancho del contenedor (30/11/2026).        */
  /* Las columnas de contenido (portada, blog, herramientas) son        */
  /* max-w-2xl: 640 px útiles. Un banner 728x90 no cabe: el div del    */
  /* slot (w-[728px] max-w-full overflow-hidden) lo recorta por la      */
  /* derecha (botón SKIP / «Join N…» cortados). La creatividad es de    */
  /* ancho fijo 728 (Adsterra); lo nuestro es el contenedor. Solución:  */
  /* escalar el iframe para que encaje en el ancho disponible, sin      */
  /* recorte, solo cuando hace falta (escala < 1). Cubre también el     */
  /* rectángulo 300x250 en pantallas muy estrechas. Funciona sobre los  */
  /* slots de React (portada/blog) y los inyectados (fichas/herram.).   */
  /* Los bordes de colores alrededor de los anuncios NO se tocan: son   */
  /* parte de cada creatividad (distinto color/estilo por anuncio; ni   */
  /* el marcado del slot ni el CSS del sitio ponen ningún borde).        */
  /* ------------------------------------------------------------------ */
  function fitOneSlot(slotDiv) {
    try {
      var ifr = slotDiv.querySelector("iframe");
      if (!ifr) return;
      // v5: la creatividad ya llegó: quitar el esqueleto neutro.
      if (slotDiv.classList) slotDiv.classList.remove("rtm-skeleton");
      var fw = parseInt(ifr.getAttribute("width") || "0", 10) || parseInt(ifr.width || "0", 10);
      var fh = parseInt(ifr.getAttribute("height") || "0", 10) || parseInt(ifr.height || "0", 10);
      if (!fw) fw = slotDiv.getAttribute("data-adsterra-slot") === "rectangle" ? 300 : 728;
      if (!fh) fh = fw === 300 ? 250 : (fw === 320 ? 50 : 90);
      var avail = slotDiv.clientWidth;
      if (!avail || avail >= fw) {
        if (ifr.style.transform) { ifr.style.transform = ""; ifr.style.transformOrigin = ""; }
        if (slotDiv.style.height) slotDiv.style.height = "";
        return;
      }
      var s = avail / fw;
      ifr.style.transform = "scale(" + s.toFixed(4) + ")";
      ifr.style.transformOrigin = "top left";
      slotDiv.style.height = Math.round(fh * s) + "px";
    } catch (e) {}
  }
  function fitSlots() {
    if (window.__PRERENDER__) return;
    var slots = document.querySelectorAll("[data-adsterra-slot]");
    for (var i = 0; i < slots.length; i++) fitOneSlot(slots[i]);
  }
  var fitTimer = null;
  function scheduleFit() {
    if (fitTimer) return;
    fitTimer = setTimeout(function () { fitTimer = null; fitSlots(); }, 150);
  }
  var fitObserver = null;
  function startFitObserver() {
    if (fitObserver) return;
    if (typeof MutationObserver === "undefined") return;
    if (!document.body) return;
    fitObserver = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType !== 1) continue;
          if (n.tagName === "IFRAME" || (n.querySelector && n.querySelector("iframe"))) {
            scheduleFit();
            return;
          }
        }
      }
    });
    fitObserver.observe(document.body, { childList: true, subtree: true });
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                            */
  /* ------------------------------------------------------------------ */

  /* ------------------------------------------------------------------ */
  /* v6 — La capa del popunder NO tapa el pie (30/11/2026).             */
  /* Verificación visual del v5: la capa transparente del popunder      */
  /* (enlace vacío a araplhn.org/4/f0a00976…&sub3=invoke_layer, al      */
  /* final del DOM) tapaba el pie: «Configurar cookies» no reabría el  */
  /* diálogo (3 intentos en portada, 1 en calculadora), el enlace      */
  /* «Cookies» también tapado, y un clic por coordenadas abrió una     */
  /* pestaña de AliExpress.                                             */
  /* Causa (script abscloud decodificado): la capa es un div fixed     */
  /* 100%x100% con z-index 2147483650 (máximo efectivo: NO se puede    */
  /* superar con z-index) + un <a> display:block height:inherit con    */
  /* el href del popunder. Hay además un segundo velo fixed 100%       */
  /* z-index 3000 con un GIF 1x1 transparente de fondo.                */
  /* Arreglo SIN tocar el popunder (sigue 1/sesión, sigue disparando   */
  /* con los clics en el resto de la página): cuando el pie está en    */
  /* pantalla, el enlace transparente se acorta hasta el borde         */
  /* superior del pie y las dos capas pasan a pointer-events:none      */
  /* (solo mientras el pie está visible; al subir, todo vuelve a su    */
  /* sitio y el popunder funciona normal). El pie queda clicable:      */
  /* «Configurar cookies», «Cookies» y demás botones del pie.          */
  /* ------------------------------------------------------------------ */
  function injectPopunderClearStyle() {
    if (document.querySelector('style[data-rtm-popunder-clear]')) return;
    var st = document.createElement("style");
    st.setAttribute("data-rtm-popunder-clear", "1");
    st.textContent =
      // v7: la regla con 2147483650 era MUERTA (Chrome clampa ese z-index
      // a 2147483647: el atributo style jamas lo contiene). La capa se
      // identifica por --rdata, que el script pone por setProperty y SI
      // serializa. Se conservan las reglas viejas por si acaso (inocuas).
      "html.rtm-popunder-clear div[style*=\"--rdata\"]{pointer-events:none !important;}" +
      "html.rtm-popunder-clear div[style*=\"--rdata\"]>a{pointer-events:auto !important;}" +
      "html.rtm-popunder-clear div[style*=\"2147483650\"]{pointer-events:none !important;}" +
      "html.rtm-popunder-clear div[style*=\"2147483650\"]>a{pointer-events:auto !important;}" +
      "html.rtm-popunder-clear div[style*=\"R0lGODlhAQABAIAAAAAAAP\"][style*=\"fixed\"]{pointer-events:none !important;}";
    (document.head || document.documentElement).appendChild(st);
  }
  var popunderClearOn = false;
  var popunderClearRaf = 0;
  function clearPopunderFooter() {
    try {
      var anchor = document.querySelector('a[href*="sub3=invoke_layer"]');
      var foot = document.querySelector("footer");
      var root = document.documentElement;
      if (!anchor || !foot) {
        if (popunderClearOn) { root.classList.remove("rtm-popunder-clear"); popunderClearOn = false; }
        return;
      }
      var r = foot.getBoundingClientRect();
      var vis = r.top < window.innerHeight && r.bottom > 0;
      if (vis) {
        // El enlace termina donde empieza el pie: el pie queda clicable.
        anchor.style.height = Math.max(0, Math.floor(r.top)) + "px";
        if (!popunderClearOn) { root.classList.add("rtm-popunder-clear"); popunderClearOn = true; }
      } else {
        anchor.style.height = "";
        if (popunderClearOn) { root.classList.remove("rtm-popunder-clear"); popunderClearOn = false; }
      }
    } catch (e) {}
  }
  function schedulePopunderClear() {
    if (popunderClearRaf) return;
    if (typeof requestAnimationFrame === "function") {
      popunderClearRaf = requestAnimationFrame(function () {
        popunderClearRaf = 0;
        clearPopunderFooter();
      });
    } else {
      clearPopunderFooter();
    }
  }
  var popunderObserver = null;
  function startPopunderClear() {
    injectPopunderClearStyle();
    clearPopunderFooter();
    window.addEventListener("scroll", schedulePopunderClear, { passive: true });
    window.addEventListener("resize", schedulePopunderClear);
    // v7: la capa aparece ~185 s tras el consentimiento (delayMs 180 s +
    // 5 s de social bar + hidratacion): en cuanto se anade al DOM, aplicar
    // el despeje (el barrido de 2 s lo respalda).
    if (typeof MutationObserver !== "undefined" && document.body && !popunderObserver) {
      popunderObserver = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var n = added[j];
            if (n.nodeType !== 1) continue;
            if ((n.tagName === "A" && (n.getAttribute("href") || "").indexOf("sub3=invoke_layer") !== -1) ||
                (n.querySelector && n.querySelector('a[href*="sub3=invoke_layer"]'))) {
              clearPopunderFooter();
              return;
            }
          }
        }
      });
      popunderObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
    // v7: el popunder ya NO carga a los ~15 s (delayMs 180 s en la config),
    // y la capa se RECREA cada 500 ms tras cada clic: el respaldo unico de
    // 17 s llegaba tarde o no llegaba. Barrido cada 2 s que reaplica el
    // despeje tras cada re-creacion (sin coste de layout cuando no hay capa:
    // el querySelector previo no fuerza layout).
    setInterval(function () {
      if (document.querySelector('a[href*="sub3=invoke_layer"]')) clearPopunderFooter();
    }, 2000);
  }


  /* ------------------------------------------------------------------ */
  /* v10 — El popunder dispara EXACTAMENTE UNA vez por sesión (30/11/2026). */
  /* Verificación visual del v9 (browser task dc312978, 13:48-13:54):   */
  /* tras armarse (180 s), CADA clic abría una pestaña publicitaria    */
  /* (3 en ~1 min: zona en blanco, «Configurar cookies» y «Aceptar»).  */
  /* Causa raíz (script abscloud decodificado, v10-work/popunder-deob2.js): */
  /*  - En Chrome de escritorio el disparo NO es body.onclick (esa vía  */
  /*    solo existe como fallback sin addEventListener): es             */
  /*    document.addEventListener('mousedown', handler, true) en fase   */
  /*    de captura. Cada mousedown llama a opener.init(), que abre la  */
  /*    pestaña con window.open(url, '_blank') (openLinkSimple).        */
  /*  - El tope del propio script NO frena nada: pCondition() exige    */
  /*    !Number(getItem(cookieDelay)), pero init() pone cookieDelay=1   */
  /*    con TTL -1 (placeholders.delay no viene del servidor: el valor */
  /*    nace caducado) y plMaxPerPage/plMaxPerPeriod tampoco vienen.    */
  /*  - La «bandera 1/sesión» del loader solo limita la CARGA del      */
  /*    script, no el disparo por clic.                                */
  /*  - La URL del popunder lleva OTRO id distinto del del script:     */
  /*    abscloud.org/1/f0a00976… pero la apertura es                   */
  /*    araplhn.org/4/10afaec35404ffd5edbad0131bb38ee6?… (verificado    */
  /*    en sonda headless: popup tras clic 2). Un filtro por          */
  /*    "f0a00976" solo NO bastaría.                                   */
  /* Arreglo (sin tocar el popunder antes del primer tiro):            */
  /*  1) Envolver window.open ANTES de que cargue el script abscloud   */
  /*     (este fichero carga con defer en <head>, ~3 min antes): la    */
  /*     primera apertura cuya URL lleve un marcador del popunder      */
  /*     (araphn.org / 10afaec… / abscloud.org / f0a00976) pasa; las   */
  /*     siguientes devuelven null. Otras URLs pasan siempre (el sitio */
  /*     no usa window.open; los enlaces externos van por              */
  /*     <a target=_blank>). Estado en sessionStorage: sobrevive a la  */
  /*     navegación SPA y a la recarga.                                */
  /*  2) Guardián en fase de captura sobre los clics en el ancla de la */
  /*     capa (a[href*="sub3=invoke_layer"]): cubre la vía por defecto */
  /*     del ancla (iOS, donde init() no llama a window.open). Tras el */
  /*     primer disparo: preventDefault + stopPropagation.             */
  /*  3) Tras el primer disparo, un barrido cada 250 ms elimina la     */
  /*     capa (div[style*="--rdata"]) y el velo (div con el GIF 1x1)  */
  /*     del DOM (se recrean cada 500 ms).                             */
  /* El despeje del pie del v6/v7 NO se toca.                          */
  /* ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ */
  /* v11 — El popunder dispara EXACTAMENTE UNA vez por sesión, también  */
  /* en navegador REAL (30/11/2026).                                    */
  /* Verificación visual del v10 (browser task 658bb207, 15:21-15:27):  */
  /* FAIL por AUSENCIA: 0 pestañas en toda la sesión, 3 clics en       */
  /* blanco tras los 180 s sin abrir nada. Todo lo demás pasaba.        */
  /* Sondas headless contra el MISMO borrador v10 (probe-v10-draft10h  */
  /* y probe-v11-repro, esta última con flujo real sin pre-sembrar y   */
  /* clics reales de ratón en zonas en blanco): el guard v10 deja      */
  /* pasar EXACTAMENTE 1 popunder (clic 1 abre araplhn, clics 2-3 y    */
  /* pie/«Aceptar» post-180 s abren 0). El fallo 0 del navegador real  */
  /* NO se reproduce en headless: la causa no está en el camino        */
  /* mousedown -> init() -> window.open en sí. Hipótesis restantes,    */
  /* contra las que se blinda la v11 (ninguna asumida como cierta):     */
  /*  (A) el primer window.open devolvió null (bloqueado por Chrome)   */
  /*      y el guard v10 marcaba fired ANTES de llamar a origOpen y    */
  /*      barría la capa: 0 pestañas y pie clicable después.           */
  /*  (B) el script abscloud no llegó a cargar en esa sesión (la       */
  /*      bandera del loader se pone ANTES de cargar: un fallo de      */
  /*      carga no se reintenta nunca en la sesión).                   */
  /*  (C) estado previo del perfil del navegador.                      */
  /* Cambios v11 (sin tocar el popunder antes del primer tiro válido): */
  /*  1) El envoltorio de window.open SOLO marca fired cuando origOpen */
  /*     devuelve una ventana no nula. Si devuelve null (bloqueado) o  */
  /*     lanza, NO marca fired, NO arranca el barrido: la capa sigue   */
  /*     y el siguiente clic reintenta.                                */
  /*  2) Supresión pie/diálogo (REQUISITO DURO, fallo de la v9): el   */
  /*     último mousedown se registra en captura (antes que el handler */
  /*     de abscloud, que carga ~3 min después); si el clic que       */
  /*     provoca la apertura cae dentro del pie o del diálogo de       */
  /*     consentimiento (#rtm-consent, [role=dialog], [aria-modal]),   */
  /*     el envoltorio devuelve null SIN marcar fired: ese clic nunca  */
  /*     abre publicidad ni consume el único popunder permitido.       */
  /*  3) Watchdog de carga (v12.4): si pasado el deadline + 45 s NO    */
  /*     HAY CAPA y no se ha disparado, se RE-INYECTA el script        */
  /*     (exista o no el tag: el cargador AGF marca "cargado" ANTES    */
  /*     de cargar y f() resuelve al anadir el tag, asi que un fallo   */
  /*     de descarga deja el tag en el DOM pero el script nunca        */
  /*     ejecuta -> 0 popunders en navegador real, fantasma v10/v12.1).*/
  /*     2 intentos: deadline+45 s y deadline+120 s. El propio script  */
  /*     se protege de doble inicio (window.ppc): re-inyectar es seguro */
  /*     aunque el primero si hubiera cargado.                         */
  /*  4) Diagnóstico: window.rtmConsent.popunderDebug() + registro     */
  /*     window.__rtmPopunderLog (cada intento de apertura con su      */
  /*     resultado) para que la próxima verificación en navegador real */
  /*     distinga en segundos «no cargó» de «se bloqueó».              */
  /* El despeje del pie del v6/v7 y el guardián del ancla NO se tocan. */
  /* ------------------------------------------------------------------ */
  var RTM_POP_MARKERS = ["araphn.org", "10afaec35404ffd5edbad0131bb38ee6", "abscloud.org", "f0a00976"];
  var RTM_POP_SCRIPT_URL = "https://abscloud.org/1/f0a00976ad98f304c2915d48468347a0"; // v11: misma URL de adsterra-config
  var RTM_POP_FIRED_KEY = "rtm_popunder_fired";
  var RTM_POP_WATCHDOG_KEY = "rtm_popunder_watchdog";
  var rtmPopFired = false;
  try { rtmPopFired = window.sessionStorage.getItem(RTM_POP_FIRED_KEY) === "1"; } catch (e) {}
  var rtmPopSweepTimer = 0;
  var rtmPopWatchdogDone = false;
  try { rtmPopWatchdogDone = window.sessionStorage.getItem(RTM_POP_WATCHDOG_KEY) === "1"; } catch (e) {}
  var rtmPopWatchdogTries = 0; // v12.4: intentos de re-inyeccion del watchdog (max 2 por sesion)
  try { rtmPopWatchdogTries = +window.sessionStorage.getItem("rtm_popunder_watchdog_tries") || 0; } catch (e) {}
  var rtmPopOpenLog = [];
  try { window.__rtmPopunderLog = rtmPopOpenLog; } catch (e) {}
  function rtmPopLog(entry) {
    try {
      entry.t = Date.now();
      rtmPopOpenLog.push(entry);
      if (rtmPopOpenLog.length > 40) rtmPopOpenLog.shift();
    } catch (e) {}
  }
  function rtmPopIsAdUrl(u) {
    for (var i = 0; i < RTM_POP_MARKERS.length; i++) {
      if (u.indexOf(RTM_POP_MARKERS[i]) !== -1) return true;
    }
    return false;
  }
  function removePopunderLayer() {
    try {
      var layer = document.querySelector('div[style*="--rdata"]');
      if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
      var veils = document.querySelectorAll('div[style*="R0lGODlhAQABAIAAAAAAAP"][style*="fixed"]');
      for (var i = 0; i < veils.length; i++) {
        if (veils[i].parentNode) veils[i].parentNode.removeChild(veils[i]);
      }
    } catch (e) {}
  }
  function markPopunderFired() {
    if (rtmPopFired) return;
    rtmPopFired = true;
    try { window.sessionStorage.setItem(RTM_POP_FIRED_KEY, "1"); } catch (e) {}
    setTimeout(removePopunderLayer, 0);
    if (!rtmPopSweepTimer) {
      rtmPopSweepTimer = setInterval(function () {
        if (rtmPopFired) removePopunderLayer();
      }, 250);
    }
  }
  // v11 (2): último mousedown en captura, registrado ANTES que el handler
  // de abscloud (este fichero carga ~3 min antes que su script).
  var rtmPopLastMouse = { target: null, time: 0 };
  function rtmPopLastMouseInProtected() {
    try {
      var t = rtmPopLastMouse.target;
      if (!t || !t.closest) return false;
      if (Date.now() - rtmPopLastMouse.time > 2000) return false;
      return !!t.closest('footer, #rtm-consent, [role="dialog"], [aria-modal="true"]');
    } catch (e) { return false; }
  }
  (function installPopunderOneShot() {
    // Registrar el mousedown ANTES que nadie (captura, document).
    try {
      document.addEventListener("mousedown", function (ev) {
        rtmPopLastMouse.target = ev.target || null;
        rtmPopLastMouse.time = Date.now();
      }, true);
    } catch (e) {}
    // 1) window.open: solo el primer popunder VALIDO pasa. Un open
    // bloqueado (null) NO consume el turno: la capa sigue y el siguiente
    // clic reintenta. Un clic en pie/diálogo NUNCA abre publicidad.
    try {
      if (window.open) {
        var origOpen = window.open;
        window.open = function (url) {
          var u = "";
          try { u = String(url == null ? "" : url); } catch (e) {}
          if (rtmPopIsAdUrl(u)) {
            if (rtmPopFired) { rtmPopLog({ url: u.slice(0, 120), ret: "null-fired" }); return null; }
            if (rtmPopLastMouseInProtected()) {
              rtmPopLog({ url: u.slice(0, 120), ret: "suppressed-protected" });
              return null;
            }
            var win = null, threw = false;
            try { win = origOpen.apply(window, arguments); } catch (e) { threw = true; }
            if (win) {
              markPopunderFired();
              rtmPopLog({ url: u.slice(0, 120), ret: "window" });
              return win;
            }
            rtmPopLog({ url: u.slice(0, 120), ret: threw ? "threw" : "null-blocked" });
            return null;
          }
          return origOpen.apply(window, arguments);
        };
      }
    } catch (e) {}
    // 2) Clics en el ancla de la capa (vía por defecto, iOS): tras el
    // primer disparo, matar el clic. Antes del primer disparo, dejarlo
    // pasar (es el único popunder permitido) y marcarlo. Un clic en
    // pie/diálogo no pasa por aquí (el ancla no está ahí), pero se
    // suprime igualmente por simetría con el envoltorio.
    try {
      document.addEventListener("click", function (ev) {
        try {
          var t = ev.target;
          if (!t || !t.closest) return;
          var a = t.closest('a[href*="sub3=invoke_layer"]');
          if (!a) return;
          if (rtmPopFired || rtmPopLastMouseInProtected()) {
            ev.preventDefault();
            ev.stopPropagation();
          } else {
            markPopunderFired();
          }
        } catch (e) {}
      }, true);
    } catch (e) {}
    // 3) Watchdog de carga (v12.4): si pasado el deadline + 45 s NO HAY
    // CAPA y no se ha disparado, re-inyectar el script (exista o no el
    // tag: un fallo de descarga deja el tag muerto en el DOM). 2
    // intentos: deadline+45 s y deadline+120 s. Se quita el tag muerto
    // antes de inyectar el nuevo (misma URL). Si ya hay capa, no hace
    // falta nada (el script cargo y armo el popunder).
    try {
      setInterval(function () {
        try {
          if (rtmPopFired) return;
          if (rtmPopWatchdogTries >= 2) return;
          if (lsGet() !== "granted" && !dataLayerGranted()) return;
          var dl = 0;
          try { dl = +window.sessionStorage.getItem("rtm_popunder_deadline") || 0; } catch (e) {}
          if (!dl) return;
          var need = dl + 45000 + rtmPopWatchdogTries * 75000; // intento 1: +45 s; intento 2: +120 s
          if (Date.now() < need) return;
          if (document.querySelector('div[style*="--rdata"]')) return; // ya hay capa
          var olds = document.querySelectorAll('script[src*="abscloud.org"]');
          for (var oi = 0; oi < olds.length; oi++) { if (olds[oi].parentNode) olds[oi].parentNode.removeChild(olds[oi]); }
          var s = document.createElement("script");
          s.async = true;
          s.setAttribute("data-rtm-popunder-watchdog", "1");
          s.src = RTM_POP_SCRIPT_URL;
          (document.head || document.documentElement).appendChild(s);
          rtmPopWatchdogTries++;
          rtmPopWatchdogDone = rtmPopWatchdogTries >= 2; // v12.4: true solo cuando ya no quedan intentos (el flag es de depuracion)
          try {
            window.sessionStorage.setItem(RTM_POP_WATCHDOG_KEY, "1");
            window.sessionStorage.setItem("rtm_popunder_watchdog_tries", String(rtmPopWatchdogTries));
          } catch (e) {}
          rtmPopLog({ url: RTM_POP_SCRIPT_URL, ret: rtmPopWatchdogTries === 1 ? "watchdog-reinjected" : "watchdog-reinjected-2" });
        } catch (e) {}
      }, 15000);
    } catch (e) {}
  })();

  // 1) Reaplicar la elección guardada ANTES de que monte React.
  (function applyStored() {
    var stored = lsGet();
    if (stored === "granted") pushConsent(true);
    else if (stored === "denied") pushConsent(false);
  })();

  // 2) Banner (con periodo de gracia para Funding Choices) + inyector.
  var started = false;
  function start() {
    if (started) return;
    started = true;
    setTimeout(maybeShowBanner, GRACE_MS);
    setTimeout(maybeShowBanner, RECHECK_MS); // segunda oportunidad si FC tarda
    var runInject = function () { setTimeout(injectSlots, 600); startSlotObserver(); startFitObserver(); setTimeout(fitSlots, 1200); setTimeout(fitSlots, 4000); }; // tras hidratación
    if (document.readyState === "complete") runInject();
    else window.addEventListener("load", runInject);
    window.addEventListener("resize", scheduleFit); // v3: re-ajustar al cambiar el ancho
    // v12: repaso al hacer scroll — las secciones perezosas aparecen
    // al bajar; reintentar la secuencia (idempotente, con tope) cuando
    // se rendericen. Tope: una vez cada 5 s como maximo.
    var lastScrollInject = 0;
    window.addEventListener("scroll", function () {
      var now = Date.now();
      if (now - lastScrollInject < 5000) return;
      lastScrollInject = now;
      if (lsGet() === "granted" || dataLayerGranted()) injectSlots();
      applyBodyBottomPad(); // v12.5: la barra fija aparece al interactuar
    }, { passive: true });
    injectPopunderClearStyle(); // v6: la capa del popunder no tapa el pie
    startPopunderClear(); // v6: acortar el enlace transparente hasta el pie
    // Navegación SPA: re-inyectar en la nueva ruta.
    var navTimer = null;
    var onNav = function () {
      clearTimeout(navTimer);
      navTimer = setTimeout(function () { clearInjected(); injectSlots(); }, 400);
    };
    try {
      var _push = history.pushState, _replace = history.replaceState;
      history.pushState = function () { var r = _push.apply(this, arguments); onNav(); return r; };
      history.replaceState = function () { var r = _replace.apply(this, arguments); onNav(); return r; };
    } catch (e) {}
    window.addEventListener("popstate", onNav);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  // v12.5: si el mensaje de Funding Choices aparece DESPUES de que
  // nuestro banner ya se mostro (FC lento), esconder el nuestro: FC es
  // el principal y no puede haber dos dialogos. Vigila 60 s.
  (function watchFCMessage() {
    var ticks = 0;
    var iv = setInterval(function () {
      ticks++;
      if (ticks > 30) { clearInterval(iv); return; }
      if (bannerEl && fcMessageVisible()) { hideBanner(); clearInterval(iv); }
    }, 2000);
  })();

  // 3) «Configurar cookies» (pie + /cookies/): si Funding Choices está vivo,
  //    lo abre él (su handler React); si está muerto, abre este banner.
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    var el = t && t.closest ? t.closest("button, a") : null;
    if (!el) return;
    var txt = (el.textContent || "").toLowerCase();
    if (txt.indexOf("configurar cookies") === -1) return;
    // v12.5: solo deferir a FC cuando su mensaje ESTA VISIBLE. Que la
    // libreria haya cargado (fcAlive) no significa que gestione nada:
    // en el vivo siempre esta viva y el boton quedaba muerto.
    if (fcMessageVisible()) return; // FC esta mostrando su mensaje: lo gestiona el
    ev.preventDefault();
    bannerShown = false; // permitir reabrir aunque ya se mostró una vez
    showBanner(true); // v2: force — salta la guarda de decisión guardada
  });

  // API de depuración.
  window.rtmConsent = {
    status: function () { return lsGet() || (dataLayerGranted() ? "granted" : "sin-decision"); },
    show: function () { bannerShown = false; showBanner(true); }, // v2: force
    grant: function () { lsSet("granted"); pushConsent(true); window.location.reload(); },
    deny: function () { lsSet("denied"); pushConsent(false); hideBanner(); },
    inject: injectSlots,
    reinject: function () { injectSlots(); },
    popunderFired: function () { return rtmPopFired; }, // v10: true tras el primer popunder de la sesión
    popunderDebug: function () { // v11: estado del guard para la verificación en navegador real
      var dl = 0;
      try { dl = +window.sessionStorage.getItem("rtm_popunder_deadline") || 0; } catch (e) {}
      var pp = {};
      try {
        var cs = document.cookie.split("; ");
        for (var i = 0; i < cs.length; i++) {
          var kv = cs[i].split("=");
          if (kv[0].indexOf("pp_") === 0) pp[kv[0]] = kv[1];
        }
      } catch (e) {}
      var lm = null;
      try {
        var t = rtmPopLastMouse.target;
        lm = t ? { tag: t.tagName, inFooter: !!t.closest("footer"), inDialog: !!t.closest('#rtm-consent, [role="dialog"], [aria-modal="true"]'), ageMs: Date.now() - rtmPopLastMouse.time } : null;
      } catch (e) {}
      return {
        fired: rtmPopFired,
        watchdogDone: rtmPopWatchdogDone,
        watchdogTries: rtmPopWatchdogTries, // v12.4: re-inyecciones del watchdog (0-2)
        ppcPresent: (function () { try { return !!window.ppc; } catch (e) { return null; } })(), // v12.4: true = el script abscloud llego a ejecutar
        scriptPresent: !!document.querySelector('script[src*="abscloud.org"]'),
        layerPresent: !!document.querySelector('div[style*="--rdata"]'),
        deadline: dl,
        deadlineInMs: dl ? dl - Date.now() : null,
        openLog: rtmPopOpenLog.slice(),
        lastMousedown: lm,
        ppCookies: pp
      };
    },
  };
})();
