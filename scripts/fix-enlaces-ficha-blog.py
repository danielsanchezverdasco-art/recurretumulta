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
            bloque = f'<nav aria-label="Ficha técnica relacionada" style="margin:2rem 0"><p>Ficha técnica: <a href="/{cat}/{s}/">{h1(fh) or s}</a></p></nav>'
            insertar(bp, bloque)
            vuelta += 1
    if faltan_ida:
        items = "".join(
            f'<p>Análisis y opinión: <a href="/blog/{b}/">{h1(read(os.path.join(D, "blog", b, "index.html"))) or b}</a></p>'
            for b in faltan_ida
        )
        insertar(fp, f'<nav aria-label="Análisis relacionado" style="margin:2rem 0">{items}</nav>')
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
             f'<nav aria-label="Más análisis" style="margin:2rem 0"><h2>Más análisis</h2><ul>{items}</ul></nav>')
print(f"enlaces ficha-blog: ida {ida} | vuelta {vuelta} | huérfanos enlazados desde índice {len(huerfanos)}")
