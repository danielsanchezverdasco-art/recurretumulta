# Entrega a Daniky — estado de recurretumulta.online (30/11/2026)

Preparado por Súper Anita a petición de Daniel (30/11/2026): subir todo el trabajo a GitHub y explicar los cambios y lo que queda, para que Daniky pueda continuar.

## Dónde está el código

- Repo: `danielsanchezverdasco-art/recurretumulta`
- Rama de trabajo: `anita-tanda-1-rebase-1311` (nunca `main`, nunca force-push)
- HEAD local al preparar esta nota: `c17baddba` (30/11/2026 05:23 UTC)
- La rama en GitHub (`92edb20e5`, subida del 13/11) va **89 commits por detrás** de este HEAD: la subida es un avance normal, sin force.
- Vivo actual: deploy Netlify `6b0d0351` = commit `c3e9a73ee` (publicado 30/11 05:12, rollback `6b0c2171d3cd4737ce3e10ee`). Sitemap vivo: 6.228 URLs.
- Encima del vivo, sin publicar: los 3 commits de retirada de caravanas (`c16842153`, `6b39bc083`, `c17baddba`).
- Sin commitear al preparar esta nota: 82 ficheros generados regenerados el 30/11 05:24 UTC tras la retirada de caravanas (índices `src/lib/*generated*`, `historial-precios-gen`, `sitemap-final-informe.json` con total 6.228). Deben entrar en un commit de cierre antes de subir, excluyendo basura (`.pyc`, `__pycache__`, `.node-cache/`). Escaneo de patrones de secreto en el diff: 0 coincidencias.
- Subida: el `git push` directo no tiene credenciales en esta máquina (verificado 30/11); usar los helpers API de siempre (`upload_squash.py` / `gh_api.py` en el workspace de la meta 150k) o la credencial que aporte Daniel.

## Qué está hecho y publicado

- Lotes de indexación 1, 2A y 3; lotes AdSense 1–3.
- Thin fichas a 0 en coches, motos y patinetes (63); 41 posts «precio-autonomía» diferenciados.
- FAQ, contacto y selectores corregidos; portadas de blog sin rectángulo blanco.
- F-06 aplicado; títulos T1–T4; 61 blogs de canibalización reescritos como análisis (44 patinetes + 17 motos).
- Guía ZBE actualizada al RD 953/2026.
- Códigos Adsterra publicados (popunder, native, social bar, banners 728×90/300×250/320×50, con consentimiento previo, nombrados en Privacidad/Cookies).
- Arreglo de consentimiento publicado el 30/11 05:12 (deploy `6b0d0351`).
- Retirada de caravanas remolcables preparada en la copia (rutas, blogs, hub y enlaces fuera; 410 en `_redirects`), aún sin publicar.

## Qué queda

1. **Monetización: aún NO está segura.** Reverificación en vivo 30/11 08:01 CET: no aparece panel de consentimiento, «Configurar cookies» no abre nada y los huecos siguen vacíos. Causa raíz según Niky (Notas 250 y 251): el mensaje europeo de Funding Choices no está publicado en AdSense, así que el consentimiento nunca se concede. Daniky sigue con la monetización (borrador nuevo con las claves nuevas en construcción). Daniel pidió aviso solo cuando la monetización esté segura y funcionando: anuncios pintando en vivo tras consentimiento.
2. **Publicar la retirada de caravanas** (commits citados + generados) después de confirmar la monetización. En ocio solo autocaravanas y campers.
3. Huérfanas contextuales (75 a 29/11).
4. Blogs de modelos no-caravana retenidos (45 thin).
5. Lotes de títulos posteriores a T4.
6. AdSense: resubido 28/11, estado «Preparando», revisión de Google pendiente. Si Google pide datos de pago, los aporta Daniel.
7. Contenido diario (10 páginas 07:00–19:00, sin duplicados, con chequeo BOE/DGT): la corrida del 30/11 07:00 se saltó por falta de tokens; las tareas recurrentes vuelven el 2/12 22:59.
8. Revisión total final Google + AdSense antes de dar la web por perfecta, y avisar a Daniel cuando esté completamente arreglada y revisada.

## Reglas que siguen vigentes

- Trabajo siempre en la copia; el vivo solo se toca para publicar y en chequeos puntuales.
- Nada se publica sin puertas verdes y el sí expreso de Daniel; sin gasto de Netlify sin su sí.
- Cierre definitivo por página cambiada (estado, canonical, sitemap, enlaces internos, foto exacta, datos honestos, móvil); corregir siempre, no borrar (salvo la retirada de caravanas ordenada por Daniel).
- Sin claves ni tokens en el repo.
