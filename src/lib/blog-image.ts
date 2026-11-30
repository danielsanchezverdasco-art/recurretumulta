// Extrae la imagen hero (la primera <img>) del contenido HTML de un post.
// Convención de redacción del blog: <img src=URL alt=descripción> sin comillas,
// aunque también se aceptan comillas simples/dobles.
// Devuelve null si el post no tiene ninguna imagen.
export function postHeroImage(content: string): { src: string; alt: string } | null {
  const heroTag = content.match(/<img[^>]*>/i);
  if (!heroTag) return null;
  // Algunos contenidos guardan las comillas del alt escapadas (alt=\"...\"):
  // se normalizan para que el alt no salga con \" literales (informe Niky 20/10/2026).
  const tag = heroTag[0].replace(/\\"/g, '"');
  const srcM = tag.match(/src=("[^"]*"|'[^']*'|[^\s>]+)/i);
  if (!srcM) return null;
  const src = srcM[1].replace(/^["']|["']$/g, "");
  if (!src) return null;
  const altM = tag.match(/alt=("[^"]*"|'[^']*'|[^>]+)/i);
  const alt = altM
    ? altM[1].replace(/^["']|["']$/g, "").replace(/\s*\/?$/, "").trim()
    : "";
  return { src, alt };
}

// Devuelve la versión thumbnail (-card.webp, 640px) de una imagen para usar
// en tarjetas de blog/comparador. Si no existe el thumbnail, el navegador
// cargará la original (el 404 se evita porque el servidor sirve la original
// solo si el thumbnail no existe — ver nota abajo).
// (07/10/2026, rendimiento: las tarjetas cargaban heroes de 800KB+)
// Portadas de artículos cuyo contenido no trae <img> inicial: foto real del
// modelo/tema exacto. Si un artículo no tiene foto, la portada usa la mascota,
// nunca el logo (orden Daniel 27/11/2026).
export const HERO_POR_SLUG: Record<string, { src: string; alt: string }> = {
  "challenger-287-precio-ficha-tecnica": { src: "/media/challenger-287-2026-precio-ficha-tecnica-oficial.webp", alt: "Caravana Challenger 287" },
  "como-recurrir-una-multa-de-trafico-pasos-plazos": { src: "/media/como-recurrir-una-multa-de-trafico-pasos-plazos-hero.webp", alt: "Cómo recurrir una multa de tráfico" },
  "cyclone-battlo-125-naked-precio": { src: "/media/cyclone-battlo-1.webp", alt: "Cyclone Battlo 125" },
  "deepal-s05-precio-espana-2026": { src: "/media/deepal-s05-2025-precio-ficha-tecnica-hero.webp", alt: "Deepal S05" },
  "gotrax-g-pro": { src: "/media/patinetes/gotrax-g-pro-oficial.webp", alt: "Gotrax G Pro" },
  "hiley-tiger-10-pro": { src: "/media/hiley-tiger-10-gtr-hunt1.webp", alt: "Hiley Tiger 10 Pro" },
  "iscooter-i8": { src: "/media/patinetes/iscooter-i8-oficial.webp", alt: "iScooter i8" },
  "possl-trenta-640-2026-analisis-opinion": { src: "/media/possl-trenta-600-r-2026-precio-ficha-tecnica-oficial.webp", alt: "Pössl Trenta 640" },
  "pure-air-6-ultra": { src: "/media/pure-air-6-hunt1.webp", alt: "Pure Air 6 Ultra" },
  "vsett-10-plus-apex": { src: "/media/patinetes/vsett-10-plus-apex-oficial.webp", alt: "Vsett 10+ Apex" },
  "vsett-11-plus": { src: "/media/patinetes/vsett-11-plus-oficial.webp", alt: "Vsett 11+" },
  "vsett-8-plus": { src: "/media/patinetes/vsett-8-plus-oficial.webp", alt: "Vsett 8+" },
  "vsett-9": { src: "/media/patinetes/vsett-9-oficial.webp", alt: "Vsett 9" },
  "westfalia-amundsen-2026-analisis-opinion": { src: "/media/westfalia-amundsen-2026-oficial-ext.webp", alt: "Westfalia Amundsen 2026" },
  "yamaha-tmax-560-2024-analisis-opinion": { src: "/media/yamaha-tmax-560-2024-ficha-tecnica-precio.webp", alt: "Yamaha TMAX 560 2024" },
  "zero-9": { src: "/media/patinetes/zero-9-oficial.webp", alt: "Zero 9" },
};
export const HERO_MASCOTA = { src: "/media/cosa-banner-cut.webp", alt: "Cosa, la mascota robot" };

export function cardThumb(src: string): string {
  if (!src || !src.endsWith(".webp") || src.includes("-card.webp")) return src;
  // Solo para imágenes locales
  if (!src.startsWith("/media/")) return src;
  return src.replace(/\.webp$/, "-card.webp");
}
