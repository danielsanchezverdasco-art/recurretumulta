# Informe Anita 2026-12-02 — Cierre SEO recurretumulta.online

Encargo de Daniel (1/12/2026): arreglar todo el problema SEO de Google Search y dejar la web lista para que Google la revise, sin fallos, por lotes verificados.

## Deploys publicados

- Lote A: `6b0ede1d9e4ae10e533cb46e` — 301 de la URL antigua Li Auto i8, home prerenderizada con contenido real, rebase de monetización.
- Lote B: `6b0f624d3c3324802b25a64e` — enlaces ficha→blog y contextuales; huérfanas contextuales 71→8.
- Lote C+D: `6b102a7b4942fee08ace43c9` — hubs finos (editorial 95 marcas), Westfalia Amundsen enriquecido, utilidades con metodología/FAQ, anfitriones para débiles, 45+10 blogs retenidos publicados, duplicadas diferenciadas + 5×301, Lucid Air Pure retenida sin foto exacta (301 a Lucid Gravity). Sitemap 6.107→6.148. rev3=0.
- Lote E: `6b1053c8d760689c3282c05c` — FAQ de home sin duplicada, Next NX2 2026 a su módulo, enlaces a huérfanos, dato ANFAC 2026-12-02, provincias y aviso legal enriquecidos, editorial de 10 marcas más (105) y torrot/vertigo reescritos, palabra en ruso corregida en elnagh-baron-565.
- Lote F: `6b105d62d97147944ef2cc5a` — bloques ficha↔blog de `<nav>` a `<section>` (377 páginas): huérfanas contextuales 0.

Cada deploy: dry-run limpio (0 eliminaciones, rev3=0, fotos OK) y reverificación en vivo tras la propagación. Rollback del vivo actual: `6b1053c8d760689c3282c05c`.

## Censo final (punto 22), 6.148 URL del sitemap

Todas las puertas corregibles a 0: sitemap sin página 0, canonical no autorreferente 0, noindex en sitemap 0, sin título 0, títulos duplicados 0, sin meta útil 0, thin 0, sin foto 0, foto no en repo 0, sin fuente verificable 0, sin viewport 0, JSON-LD inválido 0, FAQ no visible 0, enlaces rotos 0, huérfanas 0, ficha→blog 475/475, redirecciones a destino inexistente 0. Débiles (<3 entrantes): 867 (censo) / 880 (grafo contextual), desde 1.068 el 29/11.

## Registro por página

`paginas-tocadas.csv` (en el workspace de la goal): A 142, B 71, C+D 240, E 6.148 revisadas OK, 0 retenidas.

## Churn de títulos

Solo C+D: 37 títulos en ficheros + 30 vía `titulos.csv`, todos con diferenciación real de intención.

## Lo que depende de Google

Indexación tras recrawl y decisión de AdSense («Preparando»). Último corte GSC conocido (27/11, anterior a los lotes): 2.015 indexadas / 9.798 sin indexar de 11.813. No se afirma indexación nueva sin corte nuevo.

## Siguiente, en lotes aparte

Monetización: socialBar=false, popunder activo por orden de Daniel (incompatible con AdSense si Google aprueba), banners cada dos secciones bajo el hero. Después, caja de comunidad.
