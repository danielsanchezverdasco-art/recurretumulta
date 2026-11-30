# Informe Anita → Daniky · 30/11/2026

Código exacto del vivo: deploy `6b0d52c2f6b71bdac371ad09` (rollback `6b0d035199522fcd8625f5e7`).
Esta rama lleva el árbol completo de la copia de trabajo (rama local `anita-tanda-1-rebase-1311`) sobre `main` 3e93e630, en un commit squash. Sin tocar `main`.

## Corregido y publicado (verificado en vivo)

- Lotes 1, 2A y 3 de indexación: churn de títulos 0, contacto/cookies en noindex fuera de sitemap, puerta de fotos 256→0 fallos, huérfanas 81→0 en auditoría, 301 sin barra→con barra, comparadores `?a=`→`#a=`, portadas blog sin foto 16→0, og:image con logo 0.
- AdSense lotes 1–3: `Offer` con precio estimado retirado (187→81, solo precios oficiales), autoría unificada, FAQ del glosario visible = schema. Reenvío AdSense 28/11, estado «Preparando».
- Thin: 63 fichas enriquecidas (coches 29→0, motos 25→0, patinetes 9→0); precio-autonomía: 41 posts diferenciados; FAQ/contacto/selectores verificados E2E.
- Portadas de blog: rectángulo blanco con logo corregido (asset Cosa en `public/media/`, fallback en rutas /blog); comprobado en navegador sin rectángulo blanco.
- F-06 en plantillas de ocio y títulos T1–T4; 61 blogs de canibalización reescritos (44 patinetes + 17 motos); guía ZBE actualizada con RD 953/2026.
- Adsterra: 6 unidades integradas con consentimiento previo (popunder, native, social bar, 728×90/300×250/320×50), Privacidad/Cookies nombrando Adsterra. Arreglo de consentimiento persistente publicado el 30/11 (deploy 6b0d0351): escucha TCF/Consent Mode sin corte de 30 s, huecos colapsados sin relleno.
- Retirada de caravanas remolcables publicada el 30/11 (deploy 6b0d52c2): 120 URLs fuera (hub + 72 fichas + 47 blogs), 410 en `_redirects`, sitemap 6.228→6.108, 0 enlaces internos a caravanas; autocaravanas y campers en 200.

## Falta (no dar por hecho)

- Monetización: los anuncios aún no se han visto pintados en navegador vivo externo ni en los móviles de Daniel. El panel de AdSense muestra el mensaje UE «Consentimiento UE - recurretumulta.online» publicado pero con «Mensajes mostrados: 0»: Funding Choices no se está mostrando en vivo y «Configurar cookies» no abre panel. Hasta ver una creatividad real tras consentimiento válido, la monetización no está confirmada.
- Search Console (corte 23/11): 2.038 indexadas / 9.464 sin indexar. Google aún no ha recalculado tras los lotes.
- Huérfanas contextuales (75 según la última lista), hubs de marca cortos, fichas de 582–599 palabras, blogs de modelos retenidos no-caravana (45 thin), títulos tras T4 con medición de CTR, verificación móvil estricta 390×844 de portadas.
- Revisión de AdSense pendiente; si Google aprueba, retirar popunder y social bar de Adsterra.

## Dónde estaba el código

Copia de trabajo local `recurretumulta-kit`, rama `anita-tanda-1-rebase-1311`. Deploy vivo 6b0d52c2 = commits c16842153 + 6b39bc083 + c17baddba sobre c3e9a73ee (Adsterra) y 344a1495b. Estado en `tools/publicar/ESTADO-VIVO.txt`.
