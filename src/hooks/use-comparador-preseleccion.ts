import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { idsComparadorDesdeUrl } from "@/lib/comparador-url.ts";

// Selección inicial del comparador según la URL (#a=..&b=.. en fragmento,
// query legacy ?a= también válida), resincronizada si la URL cambia sin
// recargar la página.
export function useComparadorPreseleccion(idsValidos: string[]) {
  const location = useLocation();
  const desdeUrl = () =>
    idsComparadorDesdeUrl(new Set(idsValidos), location.search, location.hash);
  const [sel, setSel] = useState<string[]>(desdeUrl);
  useEffect(() => {
    setSel(desdeUrl());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, location.hash]);
  return [sel, setSel] as const;
}
