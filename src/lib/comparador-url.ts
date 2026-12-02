// Preselección del comparador desde la URL sin crear variantes rastreables:
// los enlaces internos usan fragmento (#a=..&b=..), que no genera URLs
// indexables distintas ni alimenta soft 404/alternativas en Search Console.
// La query legacy (?a=) se sigue aceptando al llegar (enlaces externos o
// guardados); use-seo.ts ya la canoniza a la base con noindex,follow.
export function idsComparadorDesdeUrl(
  validos: Set<string>,
  search: string,
  hash: string
): string[] {
  const q = new URLSearchParams(search);
  const h = new URLSearchParams(hash.replace(/^#/, ""));
  const ids: string[] = [];
  for (const k of ["a", "b", "c"]) {
    const id = q.get(k) ?? h.get(k);
    if (id && validos.has(id) && !ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, 3);
}
