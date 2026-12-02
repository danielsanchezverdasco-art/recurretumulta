#!/usr/bin/env python3
"""26/11/2026 (cierre definitivo): enlace visible ficha<->blog en ambos sentidos cuando existe artículo
emparejado por slug, y ningún artículo de blog huérfano (sin enlaces entrantes).
Emparejamiento: núcleo del slug sin sufijos (-precio-ficha-tecnica, -analisis-opinion...) ni año.
Idempotente: los bloques llevan marcador y se sustituyen, no se duplican.
También localiza el og:image remoto del artículo de accesorios de patinete (foto ya en public/media)."""
import os, re, sys

D = sys.argv[1] if len(sys.argv) > 1 else "dist"
CATS = ["coches", "motos", "patinetes", "autocaravanas", "campers", "caravanas"]
MARCA = "<!-- enlaces-ficha-blog -->"

def core(s):
    s = re.sub(r"-(precio-ficha-tecnica|ficha-tecnica-precio|precio-ficha|ficha-tecnica|analisis-opinion|precio|ficha)$", "", s)
    s = re.sub(r"-(20\d\d)(?=-|$)", "", s)
    return re.sub(r"-(precio-ficha-tecnica|ficha-tecnica-precio|precio-ficha|ficha-tecnica|analisis-opinion|precio|ficha)$", "", s)

def routes(cat):
    d = os.path.join(D, cat)
    return [x for x in sorted(os.listdir(d)) if os.path.exists(os.path.join(d, x, "index.html"))] if os.path.isdir(d) else []

def read(p):
    return open(p, encoding="utf8", errors="ignore").read()

def h1(h):
    m = re.search(r"<h1[^>]*>(.*?)</h1>", h, re.S | re.I)
    return re.sub(r"<[^>]+>", "", m.group(1)).strip() if m else ""

def links(h):
    out = set()
    for u in re.findall(r'href="([^"]+)"', h):
        u = u.replace("https://recurretumulta.online", "").split("?")[0].split("#")[0]
        if u.startswith("/"):
            out.add(u if u.endswith("/") else u + "/")
    return out

def insertar(p, bloque):
    h = read(p)
    m = re.search(re.escape(MARCA) + r"(.*?)" + re.escape(MARCA), h, flags=re.S)
    if m:
        if bloque in m.group(1):
            return
        h = h[:m.start()] + MARCA + m.group(1) + bloque + MARCA + h[m.end():]
    elif "</main>" in h:
        h = h.replace("</main>", MARCA + bloque + MARCA + "</main>", 1)
    else:
        h = h.replace("</body>", MARCA + bloque + MARCA + "</body>", 1)
    open(p, "w", encoding="utf8").write(h)

blogs = routes("blog")
bmap = {}
for b in blogs:
    bmap.setdefault(core(b), []).append(b)
fichas = [(c, s) for c in CATS for s in routes(c) if s != "marca"]

ida = vuelta = 0
for cat, s in fichas:
    c = core(s)
    if c not in bmap:
        continue
    fp = os.path.join(D, cat, s, "index.html")
    fh = read(fp)
    fl = links(fh)
    faltan_ida = []
    for b in bmap[c]:
        bp = os.path.join(D, "blog", b, "index.html")
        bh = read(bp)
        if f"/blog/{b}/" not in fl:
            faltan_ida.append(b)
        if f"/{cat}/{s}/" not in links(bh):
            bloque = f'<section aria-label="Ficha técnica relacionada" style="margin:2rem 0"><p>Ficha técnica: <a href="/{cat}/{s}/">{h1(fh) or s}</a></p></section>'
            insertar(bp, bloque)
            vuelta += 1
    if faltan_ida:
        items = "".join(
            f'<p>Análisis y opinión: <a href="/blog/{b}/">{h1(read(os.path.join(D, "blog", b, "index.html"))) or b}</a></p>'
            for b in faltan_ida
        )
        insertar(fp, f'<section aria-label="Análisis relacionado" style="margin:2rem 0">{items}</section>')
        ida += len(faltan_ida)

# og:image remoto -> foto local ya verificada en el repo
OG_LOCAL = {
    "accesorios-patinete-electrico-silla-bebe-gadgets-2026": (
        "https://www.bfgcdn.com/600_600_90/870-2965/m-wave-atlas-k-11-usb-set-fietslampenset.jpg",
        "/media/accesorios-patinete-electrico-hero.webp",
    ),
}
for slug, (remota, local) in OG_LOCAL.items():
    p = os.path.join(D, "blog", slug, "index.html")
    if os.path.exists(p) and os.path.exists(os.path.join(D, local.lstrip("/"))):
        h = read(p)
        h2 = h.replace(remota, "https://recurretumulta.online" + local)
        # el <img> del hero debe apuntar a la ruta local, no a la absoluta
        h2 = h2.replace(f'src="https://recurretumulta.online{local}"', f'src="{local}"')
        if h2 != h:
            open(p, "w", encoding="utf8").write(h2)

# huérfanos de blog: enlaces entrantes desde el índice del blog
incoming = {}
for cat in CATS + ["blog"]:
    for s in routes(cat):
        yo = f"/{cat}/{s}/"
        for t in links(read(os.path.join(D, cat, s, "index.html"))):
            if t != yo:
                incoming[t] = incoming.get(t, 0) + 1
huerfanos = [b for b in blogs if incoming.get(f"/blog/{b}/", 0) == 0]
if huerfanos:
    items = "".join(
        f'<li><a href="/blog/{b}/">{h1(read(os.path.join(D, "blog", b, "index.html"))) or b}</a></li>'
        for b in huerfanos
    )
    insertar(os.path.join(D, "blog", "index.html"),
             f'<section aria-label="Más análisis" style="margin:2rem 0"><h2>Más análisis</h2><ul>{items}</ul></section>')
print(f"enlaces ficha-blog: ida {ida} | vuelta {vuelta} | huérfanos enlazados desde índice {len(huerfanos)}")

# ---------------------------------------------------------------------------
# 2026-12-02 (lote G, autopilot SEO): enlaces contextuales entre análisis de
# la misma marca en patinetes (tanda 1; control: blogs de coches/motos y sin
# marca, sin tocar) + clúster HIMA (Stelato/Maextro) entre fichas.
# Baseline grafo 2026-12-02: huérfanas 0, débiles (<3 fuentes) 880, de los
# que 277 son blogs de marcas de patinetes. Bloques con marcador propio:
# se sustituyen enteros en cada pasada (idempotente, sin duplicados).
MARCA2 = "<!-- enlaces-marca -->"

def insertar_marca(p, bloque):
    h = read(p)
    m = re.search(re.escape(MARCA2) + r".*?" + re.escape(MARCA2), h, flags=re.S)
    nuevo = MARCA2 + bloque + MARCA2
    if m:
        if m.group(0) == nuevo:
            return False
        h = h[:m.start()] + nuevo + h[m.end():]
    elif "</main>" in h:
        h = h.replace("</main>", nuevo + "</main>", 1)
    else:
        h = h.replace("</body>", nuevo + "</body>", 1)
    open(p, "w", encoding="utf8").write(h)
    return True

def marca_de(slug, marcas):
    best = None
    for b in marcas:
        if slug == b or slug.startswith(b + "-"):
            if best is None or len(b) > len(best):
                best = b
    return best

# --- Tanda 1: blogs de marcas de patinetes ---
hubs_pat = routes(os.path.join("patinetes", "marca")) if os.path.isdir(os.path.join(D, "patinetes", "marca")) else []
por_marca = {}
for b in blogs:
    m = marca_de(b, hubs_pat)
    if m:
        por_marca.setdefault(m, []).append(b)

tocados_blog = tocados_hub = 0
for marca, lista in sorted(por_marca.items()):
    lista = sorted(lista)
    hub_p = os.path.join(D, "patinetes", "marca", marca, "index.html")
    nombre = marca.replace("-", " ").title()
    if len(lista) >= 2:
        for i, b in enumerate(lista):
            hermanos = [lista[(i + k) % len(lista)] for k in (1, 2, 3) if lista[(i + k) % len(lista)] != b]
            items = "".join(
                f'<li><a href="/blog/{x}/">{h1(read(os.path.join(D, "blog", x, "index.html"))) or x}</a></li>'
                for x in hermanos
            )
            bloque = (f'<section aria-label="Otros análisis de {nombre}" style="margin:2rem 0">'
                      f'<h2>Otros análisis de {nombre}</h2><ul>{items}</ul></section>')
            if insertar_marca(os.path.join(D, "blog", b, "index.html"), bloque):
                tocados_blog += 1
    items_hub = "".join(
        f'<li><a href="/blog/{x}/">{h1(read(os.path.join(D, "blog", x, "index.html"))) or x}</a></li>'
        for x in lista
    )
    bloque_hub = (f'<section aria-label="Análisis y opiniones de {nombre}" style="margin:2rem 0">'
                  f'<h2>Análisis y opiniones de {nombre}</h2><ul>{items_hub}</ul></section>')
    if insertar_marca(hub_p, bloque_hub):
        tocados_hub += 1

# --- Clúster HIMA: fichas Stelato/Maextro enlazadas entre sí ---
HIMA = [
    "stelato-g9-2026-precio-ficha-tecnica",
    "stelato-g9-erev-2026-precio-ficha-tecnica",
    "maextro-v800-huawei-precio-ficha-tecnica",
    "maextro-s800-2025-precio-ficha-tecnica",
    "maextro-s800-erev-2025-precio-ficha-tecnica",
]
tocados_hima = 0
for s in HIMA:
    p = os.path.join(D, "coches", s, "index.html")
    if not os.path.exists(p):
        continue
    otros = [x for x in HIMA if x != s]
    items = "".join(
        f'<li><a href="/coches/{x}/">{h1(read(os.path.join(D, "coches", x, "index.html"))) or x}</a></li>'
        for x in otros
    )
    bloque = (f'<section aria-label="Modelos hermanos de la alianza HIMA" style="margin:2rem 0">'
              f'<h2>Modelos hermanos de la alianza HIMA (Huawei)</h2><ul>{items}</ul></section>')
    if insertar_marca(p, bloque):
        tocados_hima += 1

print(f"enlaces-marca: blogs patinetes {tocados_blog} | hubs {tocados_hub} | fichas HIMA {tocados_hima}")
