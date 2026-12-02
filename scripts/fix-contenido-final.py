#!/usr/bin/env python3
"""31/10/2026 (re-auditoría en vivo 11:44-11:54). Red de seguridad sobre dist, tras el prerender y antes del sitemap.
No inventa datos ni borra páginas; solo limpia texto/enlaces. Cubre:
  B2  texto interno visible (null, precioDesde, cargaUtilKg, «prohibido calcular», «primer lote», Grok, «deja/queda sin dato»…):
      se elimina la FRASE que lo contiene (en texto visible, metas y JSON-LD).
  A1  autor «Merlín» -> «la redacción de RecurreTuMulta» (visible, metas, JSON-LD).
  A3  «% de viabilidad» -> «valoración orientativa de los motivos para recurrir (sin porcentajes)».
  A7  enlaces /comparador-*/?a=…&b=… con slug que da 301 -> slug final (de dist/_redirects, solo si la ficha final existe).
  A6  slug de comparador cuya ficha no existe -> se quita ese parámetro (el enlace sigue funcionando); nada de 301 nuevos.
  IMG <img> sin src: solo la miniatura decorativa h-12 w-20 -> recuadro; el resto se cuenta pero NO se borra (es media por arreglar).
Uso: fix-contenido-final.py dist [--solo-informe]"""
import os, re, sys, json, html as H
D = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else "dist"
INFORME = "--solo-informe" in sys.argv
DOM = "https://recurretumulta.online"
MARK = re.compile(r"\bnull\b|\bundefined\b|\bNaN\b|precioDesde|cargaUtilKg|carnetNecesario|pesoKg\b|prohibido calcul\w*|(?:antes|fuera)[^.]{0,40}primer lote|\bGrok\b|(?:deja|dejan|queda|quedan|quedar\w*)\s+(?:en\s+)?sin dato", re.I)
MARK_CS = re.compile(r"\bnull\b|\bundefined\b|\bNaN\b|precioDesde|cargaUtilKg|carnetNecesario|pesoKg\b|prohibido calcul\w*|(?:antes|fuera)[^.]{0,40}primer lote|\bGrok\b|(?:deja|dejan|queda|quedan|quedar\w*)\s+(?:en\s+)?sin dato")
SPLIT = re.compile(r"(?<=[.!?;:])\s+(?=[A-ZÁÉÍÓÚÑ¿¡«“\"(])")
CAT = {"comparador-coches": "coches", "comparador-motos": "motos", "comparador-patinetes": "patinetes"}
R = {}
try:
    for l in open(os.path.join(D, "_redirects"), encoding="utf8"):
        p = l.split()
        if len(p) >= 3 and not p[0].startswith("#") and p[2].startswith("301") and "*" not in p[0] and ":" not in p[0]:
            R.setdefault(p[0].rstrip("/") + "/", p[1].replace(DOM, ""))
except OSError: pass
def existe(p):
    q = p.split("#")[0].split("?")[0].strip("/")
    return q != "" and os.path.isfile(os.path.join(D, q, "index.html"))
def final(p):
    seen = set()
    while p in R and p not in seen: seen.add(p); p = R[p]
    return p
ST = dict(frases=0, merlin=0, viab=0, cmp301=0, cmpdead=0, img=0, img_otros=0, paginas=0)

SUB = [
  (r"precioDesde\s*=\s*null", "el precio de partida no está publicado"),
  (r"\bconsta como null\b", "no consta"),
  (r"\bel campo a null\b", "el dato sin publicar"),
  (r"\btodos figuran a null\b", "ninguno figura"),
  (r"\bdeja las estrellas a null\b", "no otorga estrellas"),
  (r"\b(?:quedan|queda)\s+sin dato\b", "no constan"),
  (r"\b(?:dejan|deja)\s+sin dato\b", "no publican"),
  (r"\ba null\b", "sin dato"), (r"\bcomo null\b", "como no disponible"), (r"\bnull\b|\bundefined\b|\bNaN\b", "no disponible"),
  (r"precioDesde", "precio de partida"), (r"cargaUtilKg", "carga útil"),
]
def subst(t):
    for rx, rp in SUB: t = re.sub(rx, rp, t)
    return t
def limpia_frases(t):
    """Quita las frases con marcas internas de un texto plano. Devuelve (texto, n)."""
    if not MARK.search(t): return t, 0
    partes = SPLIT.split(t)
    keep = [x for x in partes if not MARK.search(x)]
    n = len(partes) - len(keep)
    if not keep:   # el nodo entero es una sola frase interna: no se vacía, se reescribe con sustituciones neutras
        return subst(t), 1
    return " ".join(keep), n

ME = [
  (re.compile(r"Redactad[oa] por\s+(?:<strong>)?Merl[íi]n(?:</strong>)?"), "Redactado por el equipo de RecurreTuMulta"),
  (re.compile(r"\bPor\s+(<strong>)?Merl[íi]n(</strong>)?"), r"Por \1la redacción de RecurreTuMulta\2"),
  (re.compile(r"Redacción:\s*Merl[íi]n"), "Redacción: RecurreTuMulta"),
  (re.compile(r"(<strong>)Merl[íi]n(</strong>)"), r"\1la redacción de RecurreTuMulta\2"),
  (re.compile(r"Merl[íi]n"), "la redacción de RecurreTuMulta"),
]
VIAB = [(re.compile(r"el % de viabilidad"), "una valoración orientativa de los motivos para recurrir (sin porcentajes)")]

def txt_str(s):
    """Para una cadena de texto (ya des-escapada): frases + Merlín + viabilidad."""
    s2, n = limpia_frases(s); ST["frases"] += n
    s2 = s2.replace("понравится", "gustará")  # 2/12/2026: palabra en ruso en elnagh-baron-565 (fuente no-tocar)
    for rx, rp in ME:
        s3 = rx.sub(rp, s2)
        if s3 != s2: ST["merlin"] += 1; s2 = s3
    for rx, rp in VIAB:
        s3 = rx.sub(rp, s2)
        if s3 != s2: ST["viab"] += 1; s2 = s3
    return s2

def walk(o):
    if isinstance(o, dict): return {k: walk(v) for k, v in o.items()}
    if isinstance(o, list): return [walk(v) for v in o]
    if isinstance(o, str) and not o.startswith("http"): return txt_str(o)
    return o

LD = re.compile(r'(<script type="application/ld\+json"[^>]*>)(.*?)(</script>)', re.S)
def fix_ld(m):
    try: j = json.loads(m.group(2))
    except Exception: return m.group(0)
    raw = json.dumps(walk(j), ensure_ascii=False, separators=(",", ":"))
    return m.group(1) + raw + m.group(3)

TXT = re.compile(r">([^<>]+)<")
def fix_txt(m):
    t = m.group(1)
    if not (MARK.search(t) or "Merl" in t or "viabilidad" in t or "понравится" in t): return m.group(0)
    # des-escapa entidades mínimas para trabajar y vuelve a escapar solo & < >
    raw = H.unescape(t)
    nuevo = txt_str(raw)
    if nuevo == raw: return m.group(0)
    return ">" + H.escape(nuevo, quote=False) + "<"

META = re.compile(r'(<meta\b[^>]*?\scontent=")([^"]*)(")')
def fix_meta(m):
    v = m.group(2)
    if not (MARK.search(v) or "Merl" in v or "viabilidad" in v): return m.group(0)
    raw = H.unescape(v); nuevo = txt_str(raw)
    if nuevo == raw: return m.group(0)
    return m.group(1) + H.escape(nuevo, quote=True) + m.group(3)

CMPL = re.compile(r'(href=")((?:' + re.escape(DOM) + r')?/(comparador-(?:coches|motos|patinetes))/\?)([^"]*)(")')
def fix_cmp(m):
    cat = CAT[m.group(3)]; q = m.group(4)
    partes = q.split("&amp;"); out = []; cambio = False
    for pt in partes:
        k, _, v = pt.partition("=")
        if k in ("a", "b") and v:
            ruta = "/%s/%s/" % (cat, v)
            if ruta in R:
                f = final(ruta)
                if f.startswith("/%s/" % cat) and len(f.strip("/").split("/")) == 2 and existe(f):
                    pt = "%s=%s" % (k, f.strip("/").split("/")[1]); ST["cmp301"] += 1; cambio = True
                else:  # el 301 no acaba en una ficha existente del mismo tipo: se quita el parámetro (no se añaden 301 nuevos)
                    ST["cmpdead"] += 1; cambio = True; continue
            elif not existe(ruta):
                ST["cmpdead"] += 1; cambio = True; continue
        out.append(pt)
    # Lote 3 (27/11): preselección por fragmento (#a=) en vez de query (?a=)
    # para no crear variantes rastreables que alimentan soft 404/alternativas
    # en Search Console. Los comparadores leen el fragmento (comparador-url.ts).
    return m.group(1) + m.group(2)[:-1] + ("#" + "&amp;".join(out) if out else "") + m.group(5)

IMG = re.compile(r"<img\b[^>]*>")
def fix_img(m):
    t = m.group(0)
    if re.search(r"\ssrc=", t) or re.search(r"\sdata-fb", t): return t
    # Un <img> sin src en una ficha es un fallo de MEDIA (se arregla en origen/rellenar-media), nunca se borra: solo se cuenta.
    # Única excepción: miniatura decorativa h-12 w-20 (comparador-garantia-bateria) -> recuadro vacío.
    if "h-12 w-20" in t:
        ST["img"] += 1
        return '<span class="h-12 w-20 shrink-0 rounded-lg bg-gray-100" aria-hidden="true"></span>'
    ST["img_otros"] += 1
    return t

def trata(s):
    s = LD.sub(fix_ld, s)
    # texto visible fuera de scripts/styles
    partes = re.split(r"(<script\b.*?</script>|<style\b.*?</style>|<title\b.*?</title>)", s, flags=re.S)
    for i in range(0, len(partes), 2):
        partes[i] = TXT.sub(fix_txt, partes[i])
        partes[i] = META.sub(fix_meta, partes[i])
        partes[i] = CMPL.sub(fix_cmp, partes[i])
        partes[i] = IMG.sub(fix_img, partes[i])
    return "".join(partes)

for raiz, ds, fs in os.walk(D):
    if "/assets" in raiz or "index.html" not in fs: continue
    f = os.path.join(raiz, "index.html")
    s = open(f, encoding="utf-8").read(); s2 = trata(s)
    if s2 != s:
        ST["paginas"] += 1
        if not INFORME: open(f, "w", encoding="utf-8").write(s2)

# 27/11/2026 (AdSense, lote caravanas): lectura editorial calculada SOLO
# con datos reales de cada ficha y del conjunto de caravanas del catálogo.
# La plantilla CaravanasFicha.tsx está en no-tocar.txt, así que la sección
# se inyecta aquí, tras el prerender. Sin datos inventados: si falta un
# campo, su frase no se pinta. Idempotente (marca data-lectura-caravana).
import glob as _glob
def _num(bloque, campo):
    m = re.search(rf"\b{campo}:\s*([0-9]+(?:\.[0-9]+)?)", bloque)
    return float(m.group(1)) if m else None
def _fmt(n):
    return f"{int(round(n)):,}".replace(",", ".")
_caravanas = {}
for _f in _glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "lib", "comparador-caravanas-*.ts")):
    _txt = open(_f, encoding="utf-8", errors="ignore").read()
    for _bloque in re.split(r"\{\s*\n?\s*id:", _txt)[1:]:
        _m = re.match(r'\s*"([a-z0-9-]+)"', _bloque)
        if not _m: continue
        _caravanas[_m.group(1)] = {
            "mmaKg": _num(_bloque, "mmaKg"), "cargaUtilKg": _num(_bloque, "cargaUtilKg"),
            "plazas": _num(_bloque, "plazas"), "precioDesde": _num(_bloque, "precioDesde"),
            "largoMm": _num(_bloque, "largoMm"),
        }
def _mediana(xs):
    s = sorted(xs); n = len(s)
    return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2
def _lectura(a):
    out = []
    con = [c for c in _caravanas.values() if c["mmaKg"]]
    if a["mmaKg"] and len(con) > 1:
        ligeras = sum(1 for c in con if c["mmaKg"] < a["mmaKg"])
        pct = round(ligeras / len(con) * 100)
        out.append(f"Con {_fmt(a['mmaKg'])} kg de MMA, esta caravana es más ligera que el {100 - pct} % de las {len(con)} caravanas de nuestro catálogo. Ese peso marca el vehículo tractor que necesitas: el carnet exigible no depende solo de la caravana, sino de la suma de su MMA y la del coche que la remolca.")
    if a["cargaUtilKg"] and a["mmaKg"]:
        out.append(f"La marca declara {_fmt(a['cargaUtilKg'])} kg de carga útil, el {round(a['cargaUtilKg'] / a['mmaKg'] * 100)} % de su MMA. Es el margen real para agua, gas, comida y equipaje antes de superar el peso máximo autorizado: en una caravana, pasarse de MMA es infracción y puede dejar el seguro sin cobertura.")
    if a["precioDesde"] and a["plazas"]:
        por = [c["precioDesde"] / c["plazas"] for c in _caravanas.values() if c["precioDesde"] and c["plazas"]]
        med = _mediana(por); mio = a["precioDesde"] / a["plazas"]
        dif = round((mio - med) / med * 100)
        out.append(f"Duermen {_fmt(a['plazas'])} personas y el precio desde {_fmt(a['precioDesde'])} € sale a {_fmt(mio)} € por plaza para dormir, un {abs(dif)} % {'por encima' if dif >= 0 else 'por debajo'} de la mediana de las caravanas del catálogo ({_fmt(med)} € por plaza). Es una forma rápida de comparar distribuciones: dos caravanas con el mismo precio no cuestan lo mismo si una duerme a dos y la otra a cinco.")
    if a["largoMm"]:
        out.append(f"Mide {_fmt(a['largoMm'])} mm de largo total. Antes de comprarla conviene medir el hueco de aparcamiento y pensar en la maniobra: en una caravana, cada metro extra se nota en campings estrechos y al dar marcha atrás, y la longitud del conjunto (coche más caravana) condiciona dónde puedes parar.")
    return out
_nlec = 0
for _slug, _a in _caravanas.items():
    _f = os.path.join(D, "caravanas", _slug, "index.html")
    if not os.path.isfile(_f): continue
    _s = open(_f, encoding="utf-8").read()
    if "data-lectura-caravana" in _s: continue
    _ps = _lectura(_a)
    if not _ps: continue
    _sec = ('<section class="rtm-card mt-8 rounded-3xl border border-gray-200 bg-white p-4 sm:p-6" id="lectura" aria-label="Qué significan estos datos" data-lectura-caravana="1">'
            '<h2 class="text-xl font-extrabold text-gray-900">Qué significan estos datos</h2>'
            + "".join(f'<p class="mt-2 text-sm leading-relaxed text-gray-700">{p}</p>' for p in _ps) + "</section>")
    _s2 = _s.replace("</main>", _sec + "</main>", 1) if "</main>" in _s else _s
    if _s2 != _s:
        _nlec += 1
        if not INFORME: open(_f, "w", encoding="utf-8").write(_s2)
print(f"fix-contenido-final: lectura caravanas inyectada en {_nlec} fichas")

# 27/11/2026 (AdSense + GEO, lote thin): lectura calculada y FAQ visibles
# SOLO en las fichas medidas con <600 palabras en <main> (coches/motos/
# patinetes). Cada frase sale de campos reales del objeto comparador de
# esa ficha y de medianas/percentiles del catálogo; si falta un campo,
# su frase no se pinta. Las FAQ añadidas se pintan visibles y se añaden
# con el mismo texto al schema FAQPage. Idempotente (data-lectura-thin).
_THIN = {
 "coches": ["adria-twin-600-spb-2026-precio-ficha-tecnica","aiva-me7-2026-precio-ficha-tecnica","benelli-trk-800-2026-precio-ficha-tecnica","bmw-ix7-2027-precio-ficha-tecnica","byd-seal-07-gen2-precio-ficha-tecnica","camperiz-dacia-dokker-2026-precio-ficha-tecnica","camperiz-peugeot-rifter-2026-precio-ficha-tecnica","donkervoort-f22-2025-precio-ficha-tecnica","fiat-ducato-22-mjt-180-2026-precio-ficha-tecnica","fiat-scudo-20-mjt-180-2026-precio-ficha-tecnica","geely-atlas-2025-precio-ficha-tecnica","gwm-cannon-alpha-2024-precio-ficha-tecnica","gwm-poer-2025-precio-ficha-tecnica","haval-cool-dog-2024-precio-ficha-tecnica","haval-shenshou-2024-precio-ficha-tecnica","icaur-v23-2026-precio-ficha-tecnica","omoda-x-2027-precio-ficha-tecnica","ora-ballet-cat-2024-precio-ficha-tecnica","peugeot-traveller-camper-2026-precio-ficha-tecnica","possl-summit-600-2026-precio-ficha-tecnica","radical-rxc-2025-precio-ficha-tecnica","radical-rxc-spyder-2025-precio-ficha-tecnica","renault-clio-rally5-2027-precio-ficha-tecnica","renault-kangoo-camper-2026-precio-ficha-tecnica","renault-master-23-dci-180-2026-precio-ficha-tecnica","roller-team-livingstone-5-2026-precio-ficha-tecnica","tank-330-2024-precio-ficha-tecnica","xpeng-mona-l05-2026-precio-ficha-tecnica","yangwang-byd-berlina-260000-euros-rolls-royce"],
 "motos": ["benelli-tornado-400-2025-ficha-tecnica-precio","benelli-tornado-naked-t-125-2025-ficha-tecnica-precio","beta-alp-200-2025-ficha-tecnica-precio","beta-rr-480-2025-ficha-tecnica-precio","bimota-kb4-2025-ficha-tecnica-precio","keeway-terrafina-350i-2026-ficha-tecnica-precio","kove-321rr-2025-ficha-tecnica-precio","kymco-cv3-575-2026-ficha-tecnica-precio","lifan-kpt150-2025-ficha-tecnica-precio","lifan-kpt200-2025-ficha-tecnica-precio","peugeot-pulsion-evo-125-2026-ficha-tecnica-precio","sherco-300-sef-2025-ficha-tecnica-precio","sherco-500-sef-2025-ficha-tecnica-precio","sherco-st-300-2024-ficha-tecnica-precio","trs-xtrack-250-2025-ficha-tecnica-precio","verge-ts-pro-2026-ficha-tecnica-precio","vertigo-combat-camo-300-2025-ficha-tecnica-precio","vertigo-nitro-dl12-300-2026-ficha-tecnica-precio","vertigo-nitro-rs3-300-2026-ficha-tecnica-precio","voge-125rs-2026-ficha-tecnica-precio","voge-300rr-2025-ficha-tecnica-precio","voge-ds525x-2025-ficha-tecnica-precio","voge-rr500s-2026-ficha-tecnica-precio","voge-sr450x-2026-ficha-tecnica-precio","yamaha-wr450f-2025-ficha-tecnica-precio"],
 "patinetes": ["bronco-xtreme-11","currus-nf10-plus","inokim-light-3","ruptor-r3","ruptor-r6","smartgyro-dual-max-2","vsett-10-plus-r","vsett-10-plus-super","woxter-smartgyro-xtreme-pro"],
}
def _campo(bloque, campo):
    m = re.search(rf'"?{campo}"?\s*:\s*(null|true|false|-?[0-9]+(?:\.[0-9]+)?|"([^"]*)")', bloque)
    if not m: return None
    v = m.group(1)
    if v == "null": return None
    if v in ("true", "false"): return v == "true"
    if v.startswith('"'): return m.group(2)
    return float(v)
def _fmt2(n, dec=2):
    s = f"{n:,.{dec}f}"
    return s.replace(",", "X").replace(".", ",").replace("X", ".")
def _pct_menor(v, xs):
    xs = [x for x in xs if x is not None]
    return round(sum(1 for x in xs if x < v) / len(xs) * 100) if xs else None
def _datos_cat(cat):
    data = {}
    _pats = [f"comparador-{cat}-*.ts"] + (["comparador-campers-*.ts", "comparador-autocaravanas-*.ts"] if cat == "coches" else [])
    for _pat in _pats:
        for _f in _glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "lib", _pat)):
            _txt = open(_f, encoding="utf-8", errors="ignore").read()
            for _bloque in re.split(r'"?id"?:\s*"', _txt)[1:]:
                _m = re.match(r'([a-z0-9-]+)"', _bloque)
                if not _m: continue
                _b = _bloque[:7000]
                _d = {c: _campo(_b, c) for c in ["marca","modelo","version","tipo","categoria","precioDesde","precioEur","potenciaCv","potenciaKw","potenciaNominalW","potenciaPicoW","autonomiaKm","autonomiaRealKm","maleteroL","ceroCien","velocidadMax","velocidadMaxKmh","bateriaKwh","bateriaWh","cargaRapidaKw","etiquetaDgt","largoMm","anchoMm","altoMm","pesoKg","mmaKg","carnetNecesario","garantiaBateriaAnos","garantiaBateriaKm","garantiaBateriaDegradacionPct","consumo","plazas","parNm","traccion","emisionesCo2","cilindradaCc","carnet","carga","cargaMaxKg","tiempoCargaH","certificadoDgt","fuenteNombre"]}
                _am = re.search(r'"?aprox"?\s*:\s*\[([^\]]*)\]', _b)
                _d["aprox"] = re.findall(r'"([^"]+)"', _am.group(1)) if _am else []
                _d["versiones_precios"] = [float(x) for x in re.findall(r'"?precio"?\s*:\s*([0-9]+)', _b)]
                _slug = _m.group(1)
                if _slug in data:
                    for _k, _v in _d.items():
                        if _v not in (None, [], ""): data[_slug][_k] = _v
                else:
                    data[_slug] = _d
    return data
_ETIQ = {"potenciaCv":"la potencia","precioDesde":"el precio","precioEur":"el precio","autonomiaKm":"la autonomía","pesoKg":"el peso","consumo":"el consumo","velocidadMax":"la velocidad máxima","potenciaNominalW":"la potencia nominal","maleteroL":"el maletero","largoMm":"el largo","anchoMm":"el ancho","altoMm":"la altura","bateriaKwh":"la batería","cargaRapidaKw":"la carga rápida","ceroCien":"la aceleración"}
def _lec_coches(nombre, a, datos):
    ps, faqs = [], []
    pot, peso, precio = a.get("potenciaCv"), a.get("pesoKg"), a.get("precioDesde")
    if pot and peso:
        r = peso / pot; vals = [d["pesoKg"] / d["potenciaCv"] for d in datos.values() if d.get("pesoKg") and d.get("potenciaCv")]
        ps.append(f"El {nombre} declara {_fmt(peso)} kg y {_fmt2(pot, 1)} CV, así que cada caballo mueve {_fmt2(r)} kg. En las fichas de coches del catálogo, el {_pct_menor(r, vals)} % tiene una relación peso/potencia menor: cuanto más baja es esa cifra, menos masa tiene que empujar cada CV al acelerar y al subir un puerto.")
        faqs.append((f"¿Qué relación peso/potencia tiene el {nombre}?", f"El {nombre} declara {_fmt(peso)} kg y {_fmt2(pot, 1)} CV: {_fmt2(r)} kg por CV."))
    if pot and a.get("parNm"):
        ps.append(f"El par máximo es de {_fmt(a['parNm'])} Nm, {_fmt2(a['parNm'] / pot)} Nm por CV" + (f", con tracción {a['traccion'].lower()}" if a.get("traccion") else "") + ". El par es la fuerza que se nota al salir de un cruce o al recuperar velocidad sin bajar una marcha; la potencia manda más cuando el motor ya gira alto.")
    if precio and pot:
        e = precio / pot; vals = [d["precioDesde"] / d["potenciaCv"] for d in datos.values() if d.get("precioDesde") and d.get("potenciaCv")]
        ps.append(f"Con un precio desde {_fmt(precio)} €, el {nombre} sale a {_fmt(e)} € por CV, frente a una mediana de {_fmt(_mediana(vals))} € por CV en el catálogo. Es solo una parte de la cuenta: el equipamiento de serie y el consumo pueden mover la decisión tanto como esa cifra.")
        faqs.append((f"¿Cuánto cuesta cada CV del {nombre}?", f"El precio desde {_fmt(precio)} € dividido entre sus {_fmt2(pot, 1)} CV da {_fmt(e)} € por CV."))
    elif not precio:
        ps.append(f"Esta ficha no muestra precio oficial para España, así que cualquier comparación de coste del {nombre} debe esperar a una tarifa publicada. Mientras tanto, la decisión solo puede apoyarse en las cifras técnicas verificadas de la ficha y en el equipamiento que conste en la fuente citada.")
    if a.get("autonomiaKm") and a.get("bateriaKwh"):
        ef = a["autonomiaKm"] / a["bateriaKwh"]; vals = [d["autonomiaKm"] / d["bateriaKwh"] for d in datos.values() if d.get("autonomiaKm") and d.get("bateriaKwh")]
        extra = ""
        if a.get("cargaRapidaKw"):
            extra = f" Con carga rápida de hasta {_fmt(a['cargaRapidaKw'])} kW, recuperar el 70 % de la batería llevaría como mínimo teórico {_fmt(0.7 * a['bateriaKwh'] / a['cargaRapidaKw'] * 60)} minutos a potencia máxima constante; en un cargador real la curva baja y el tiempo es mayor."
        ps.append(f"La autonomía declarada es de {_fmt(a['autonomiaKm'])} km con {_fmt2(a['bateriaKwh'], 1)} kWh de batería: {_fmt2(ef, 1)} km por kWh, frente a una mediana de {_fmt2(_mediana(vals), 1)} km por kWh en los eléctricos del catálogo.{extra}")
        faqs.append((f"¿Cuántos km recorre el {nombre} por kWh?", f"Con {_fmt(a['autonomiaKm'])} km declarados y {_fmt2(a['bateriaKwh'], 1)} kWh, el {nombre} recorre {_fmt2(ef, 1)} km por kWh."))
    if a.get("consumo"):
        vals = [d["consumo"] for d in datos.values() if d.get("consumo")]
        ps.append(f"El consumo declarado es de {_fmt2(a['consumo'], 1)} y el {_pct_menor(a['consumo'], vals)} % de las fichas con consumo publicado declara menos" + (f"; las emisiones constan en {_fmt(a['emisionesCo2'])} g/km de CO2" if a.get("emisionesCo2") else "") + ". En un uso con mucha autopista, esa cifra pesa más que en trayectos cortos de ciudad.")
    if a.get("maleteroL") and a.get("plazas"):
        ps.append(f"El maletero declara {_fmt(a['maleteroL'])} litros para {_fmt(a['plazas'])} plazas: {_fmt(a['maleteroL'] / a['plazas'])} litros por ocupante. Es la cuenta que importa en un viaje con todos los asientos ocupados, cuando el equipaje compite con las piernas de quien va detrás.")
    if a.get("largoMm") and a.get("anchoMm"):
        ps.append(f"Mide {_fmt(a['largoMm'])} mm de largo y {_fmt(a['anchoMm'])} mm de ancho, una huella de {_fmt2(a['largoMm'] * a['anchoMm'] / 1e6, 1)} m² sobre el asfalto. Antes de comprarlo conviene medir la plaza de garaje: la huella manda en maniobras y en aparcamientos estrechos más que la altura.")
    if a.get("ceroCien") or a.get("velocidadMax"):
        bits = []
        if a.get("ceroCien"): bits.append(f"acelera de 0 a 100 km/h en {_fmt2(a['ceroCien'], 1)} s")
        if a.get("velocidadMax"): bits.append(f"alcanza {_fmt(a['velocidadMax'])} km/h")
        ps.append(f"En prestaciones, el {nombre} " + " y ".join(bits) + ". Son cifras de homologación: con pasajeros, equipaje o neumáticos distintos, el comportamiento real se aleja de la ficha.")
    if a.get("mmaKg") and peso:
        ps.append(f"La MMA declarada es de {_fmt(a['mmaKg'])} kg frente a {_fmt(peso)} kg de peso: quedan {_fmt(a['mmaKg'] - peso)} kg de margen para ocupantes, agua, gas y equipaje antes de superar el máximo autorizado" + (f", con carnet {a['carnetNecesario']} según la ficha" if a.get("carnetNecesario") else "") + ". En una camper, ese margen se agota antes de lo que parece y pasarse de MMA es infracción.")
        faqs.append((f"¿Cuánto margen de carga tiene el {nombre}?", f"Con {_fmt(a['mmaKg'])} kg de MMA y {_fmt(peso)} kg de peso, el margen hasta el máximo autorizado es de {_fmt(a['mmaKg'] - peso)} kg."))
    if a.get("altoMm"):
        ps.append(f"La altura declarada es de {_fmt(a['altoMm'])} mm. Es la medida que decide si entra en un garaje, un parking cubierto o un paso bajo: conviene medir el hueco real antes de comprarlo, porque la ficha no descuenta antenas ni equipamiento de techo.")
    if a.get("garantiaBateriaAnos"):
        ps.append(f"La garantía de batería que consta es de {_fmt(a['garantiaBateriaAnos'])} años" + (f" o {_fmt(a['garantiaBateriaKm'])} km" if a.get("garantiaBateriaKm") else "") + (f", con degradación cubierta hasta el {_fmt(a['garantiaBateriaDegradacionPct'])} %" if a.get("garantiaBateriaDegradacionPct") else "") + ". Es un dato a confirmar en el contrato, porque las condiciones de la garantía valen tanto como la cifra de años.")
    if len(a.get("versiones_precios") or []) >= 2:
        vp = a["versiones_precios"]; ps.append(f"La ficha recoge {len(vp)} precios de versión, de {_fmt(min(vp))} € a {_fmt(max(vp))} €: una horquilla de {_fmt(max(vp) - min(vp))} € entre la versión de acceso y la más cara. Esa distancia suele pagar motor, batería o equipamiento, así que la versión intermedia merece la misma atención que la de entrada.")
    if a.get("aprox"):
        ps.append("Algunas cifras de esta ficha figuran como aproximadas (" + ", ".join(_ETIQ.get(x, "una cifra técnica") for x in a["aprox"]) + "): se publican como referencia y conviene confirmarlas en la fuente citada antes de cerrar una compra.")
    if a.get("plazas"):
        ps.append(f"Constan {_fmt(a['plazas'])} plazas" + (f" y etiqueta DGT {a['etiquetaDgt']}" if a.get("etiquetaDgt") else "") + (f", con tracción {a['traccion'].lower()}" if a.get("traccion") else "") + ". Son tres datos que condicionan el uso diario: quién puede viajar, por dónde puede circular en zonas restringidas y cómo se comporta con mal tiempo.")
    if len(ps) < 6:
        faltan = [_ETIQ[c] for c in ["precioDesde", "potenciaCv", "autonomiaKm", "pesoKg", "maleteroL"] if not a.get(c)]
        if faltan:
            _impl = {"precioDesde": "sin precio no se puede calcular el coste por CV", "potenciaCv": "sin potencia no se puede calcular la relación peso/potencia", "autonomiaKm": "sin autonomía no se puede estimar el coste por km", "pesoKg": "sin peso no se puede valorar la agilidad ni el margen de carga", "maleteroL": "sin maletero no se puede juzgar el uso familiar"}
            _claves = [c for c in ["precioDesde", "potenciaCv", "autonomiaKm", "pesoKg", "maleteroL"] if not a.get(c)]
            ps.append(f"La ficha del {nombre} no publica " + ", ".join(faltan) + ". Esos huecos no se rellenan con estimaciones: " + "; ".join(_impl[c] for c in _claves) + ". Hasta que la fuente los publique, cualquier comparativa debe marcarlos como pendientes de confirmar.")
    if len(ps) < 6 and a.get("fuenteNombre"):
        ps.append(f"La fuente citada para esta ficha es {a['fuenteNombre']}. Antes de reservar el {nombre} conviene contrastar allí la tarifa vigente y el equipamiento de la versión exacta, porque una ficha resume un modelo y la compra se cierra sobre una unidad concreta.")
    if len(ps) < 4:
        ctx = [x for x in [a.get("categoria"), a.get("tipo")] if x]
        ps.append(f"El {nombre} se encuadra en el catálogo como " + (" y ".join(ctx) if ctx else "una ficha con datos parciales") + (f", con {_fmt(a['plazas'])} plazas" if a.get("plazas") else "") + (f" y etiqueta DGT {a['etiquetaDgt']}" if a.get("etiquetaDgt") else "") + ". Con tan pocas cifras publicadas, la compra debería apoyarse en una prueba real y en la documentación de la fuente, no solo en esta ficha.")
    return ps, faqs[:2]
def _lec_motos(nombre, a, datos):
    ps, faqs = [], []
    pot = a.get("potenciaCv") or (a["potenciaKw"] * 1.35962 if a.get("potenciaKw") else None)
    peso, precio = a.get("pesoKg"), a.get("precioDesde")
    if pot and peso:
        r = peso / pot; vals = []
        for d in datos.values():
            p = d.get("potenciaCv") or (d["potenciaKw"] * 1.35962 if d.get("potenciaKw") else None)
            if p and d.get("pesoKg"): vals.append(d["pesoKg"] / p)
        ps.append(f"La {nombre} declara {_fmt(peso)} kg y {_fmt2(pot, 1)} CV: {_fmt2(r)} kg por CV, con el {_pct_menor(r, vals)} % de las motos del catálogo por debajo de esa relación. En una moto esa cifra se nota en cada cambio de dirección y al moverla en parado.")
        faqs.append((f"¿Qué relación peso/potencia tiene la {nombre}?", f"La {nombre} declara {_fmt(peso)} kg y {_fmt2(pot, 1)} CV: {_fmt2(r)} kg por CV."))
    if pot and a.get("cilindradaCc"):
        esp = pot / a["cilindradaCc"] * 1000; vals = []
        for d in datos.values():
            p = d.get("potenciaCv") or (d["potenciaKw"] * 1.35962 if d.get("potenciaKw") else None)
            if p and d.get("cilindradaCc"): vals.append(p / d["cilindradaCc"] * 1000)
        ps.append(f"El motor de {_fmt(a['cilindradaCc'])} cc rinde {_fmt(esp)} CV por litro, frente a una mediana de {_fmt(_mediana(vals))} CV por litro en las motos con cilindrada publicada. Una cifra alta habla de un motor apretado; una baja, de un planteamiento más tranquilo y menos exigente con el mantenimiento.")
    if precio and pot:
        e = precio / pot; ps.append(f"Con un precio desde {_fmt(precio)} €, la {nombre} sale a {_fmt(e)} € por CV. El seguro, el mantenimiento y la disponibilidad de recambios pueden pesar tanto como esa cifra en el coste de tenerla.")
        faqs.append((f"¿Cuánto cuesta cada CV de la {nombre}?", f"El precio desde {_fmt(precio)} € dividido entre sus {_fmt2(pot, 1)} CV da {_fmt(e)} € por CV."))
    elif not precio:
        ps.append(f"Esta ficha no muestra precio oficial para España, así que el coste por CV de la {nombre} no puede calcularse todavía. Hasta que exista tarifa publicada, la comparación honesta es la de sus cifras técnicas verificadas.")
    if a.get("autonomiaKm") and a.get("bateriaKwh"):
        ef = a["autonomiaKm"] / a["bateriaKwh"]; ps.append(f"La autonomía declarada es de {_fmt(a['autonomiaKm'])} km con {_fmt2(a['bateriaKwh'], 1)} kWh: {_fmt2(ef, 1)} km por kWh" + (f". La carga consta así en la ficha: {a['carga']}" if a.get("carga") else "") + ". En moto eléctrica, el ritmo de autopista recorta esa autonomía mucho más que el uso urbano.")
        faqs.append((f"¿Cuántos km recorre la {nombre} por kWh?", f"Con {_fmt(a['autonomiaKm'])} km declarados y {_fmt2(a['bateriaKwh'], 1)} kWh, la {nombre} recorre {_fmt2(ef, 1)} km por kWh."))
    if a.get("velocidadMax"):
        vals = [d["velocidadMax"] for d in datos.values() if d.get("velocidadMax")]
        ps.append(f"La velocidad máxima declarada es de {_fmt(a['velocidadMax'])} km/h, por encima del {_pct_menor(a['velocidadMax'], vals)} % de las motos del catálogo con ese dato. Para el uso diario importa menos que la respuesta a medio régimen, pero marca el margen en adelantamientos.")
    if a.get("carnet"):
        ps.append(f"El carnet que consta en la ficha es el {a['carnet']}. Antes de comprarla conviene confirmar en la documentación oficial si la versión vendida en España mantiene esa misma exigencia, porque una limitación distinta cambiaría quién puede llevarla.")
    if a.get("aprox"):
        ps.append("Algunas cifras de esta ficha figuran como aproximadas (" + ", ".join(_ETIQ.get(x, "una cifra técnica") for x in a["aprox"]) + "): se publican como referencia y conviene confirmarlas en la fuente citada.")
    if len(ps) < 4 and a.get("categoria"):
        ps.append(f"La {nombre} se encuadra como {a['categoria'].lower()} en el catálogo. Con las cifras publicadas, su compra debería apoyarse en una prueba real y en la documentación de la fuente citada, no solo en esta ficha.")
    return ps, faqs[:2]
def _lec_patinetes(nombre, a, datos):
    ps, faqs = [], []
    if a.get("autonomiaKm") and a.get("bateriaWh"):
        whkm = a["bateriaWh"] / a["autonomiaKm"]; vals = [d["bateriaWh"] / d["autonomiaKm"] for d in datos.values() if d.get("bateriaWh") and d.get("autonomiaKm")]
        ps.append(f"El {nombre} declara {_fmt(a['autonomiaKm'])} km con {_fmt(a['bateriaWh'])} Wh de batería: {_fmt2(whkm, 1)} Wh por km, frente a una mediana de {_fmt2(_mediana(vals), 1)} Wh por km en el catálogo. Cuanto menor es esa cifra, más lejos llega con la misma energía; el peso del conductor y las cuestas la empeoran.")
        faqs.append((f"¿Cuántos Wh consume el {nombre} por km?", f"Con {_fmt(a['bateriaWh'])} Wh y {_fmt(a['autonomiaKm'])} km declarados, el {nombre} consume {_fmt2(whkm, 1)} Wh por km."))
    if a.get("precioEur") and a.get("autonomiaKm"):
        e = a["precioEur"] / a["autonomiaKm"]; ps.append(f"Con un precio de {_fmt(a['precioEur'])} € y {_fmt(a['autonomiaKm'])} km declarados, el {nombre} sale a {_fmt2(e)} € por km de autonomía. Es una cuenta útil para comparar patinetes de baterías distintas sin dejarse llevar solo por el precio final.")
        faqs.append((f"¿Cuánto cuesta cada km de autonomía del {nombre}?", f"El precio de {_fmt(a['precioEur'])} € dividido entre sus {_fmt(a['autonomiaKm'])} km declarados da {_fmt2(e)} € por km."))
    elif not a.get("precioEur"):
        ps.append(f"Esta ficha no muestra precio oficial, así que el coste por km de autonomía del {nombre} no puede calcularse. Hasta que exista tarifa publicada, la comparación honesta es la de sus cifras técnicas verificadas.")
    if a.get("potenciaNominalW") and a.get("cargaMaxKg"):
        ps.append(f"La potencia nominal es de {_fmt(a['potenciaNominalW'])} W y la carga máxima declarada, de {_fmt(a['cargaMaxKg'])} kg: {_fmt2(a['potenciaNominalW'] / a['cargaMaxKg'], 1)} W por cada kg de carga admitida. Esa relación marca el empuje disponible cuando el conductor se acerca al límite de peso.")
        faqs.append((f"¿Cuánta carga admite el {nombre}?", f"La carga máxima declarada del {nombre} es de {_fmt(a['cargaMaxKg'])} kg, con {_fmt(a['potenciaNominalW'])} W de potencia nominal."))
    if a.get("tiempoCargaH") and a.get("bateriaWh"):
        ps.append(f"El tiempo de carga declarado es de {_fmt2(a['tiempoCargaH'], 1)} h para {_fmt(a['bateriaWh'])} Wh, una media de {_fmt(a['bateriaWh'] / a['tiempoCargaH'])} W durante la carga. Es el dato que decide si el patinete encaja en una rutina de carga nocturna o necesita enchufe también a mediodía.")
    if a.get("velocidadMaxKmh"):
        ps.append(f"La velocidad máxima declarada es de {_fmt(a['velocidadMaxKmh'])} km/h. En un patinete, la cifra que más se nota a diario no es la punta, sino cómo mantiene la velocidad con el conductor encima y en pendientes.")
    if a.get("certificadoDgt") is True:
        ps.append(f"En la ficha consta certificado DGT para el {nombre}. Aun así, conviene pedir el certificado concreto de la unidad comprada, porque la documentación debe acompañar al patinete.")
    elif a.get("certificadoDgt") is None:
        ps.append(f"En la ficha no consta certificado DGT verificado para el {nombre}: antes de comprarlo hay que pedirlo al vendedor y comprobar que corresponde a este modelo exacto.")
    if a.get("aprox"):
        ps.append("Algunas cifras de esta ficha figuran como aproximadas (" + ", ".join(_ETIQ.get(x, "una cifra técnica") for x in a["aprox"]) + "): se publican como referencia y conviene confirmarlas en la fuente citada.")
    if len(ps) < 4:
        ps.append(f"El {nombre} publica pocas cifras verificadas, así que su compra debería apoyarse en verlo en tienda, probar el empuje con el peso real del conductor y pedir la documentación completa antes de pagar.")
    return ps, faqs[:2]
def _faq_inyecta(s, faqs):
    if not faqs: return s
    existentes = set()
    for m in LD.finditer(s):
        try: j = json.loads(m.group(2))
        except Exception: continue
        def _w(o):
            if isinstance(o, dict):
                if o.get("@type") == "FAQPage":
                    for q in o.get("mainEntity", []): existentes.add(q.get("name", ""))
                for v in o.values(): _w(v)
            elif isinstance(o, list):
                for v in o: _w(v)
        _w(j)
    nuevas = [(q, r) for q, r in faqs if q not in existentes]
    if not nuevas: return s
    det = "".join(f'<details class="rounded-2xl border border-gray-200 bg-white p-4"><summary class="cursor-pointer font-semibold text-gray-900">{H.escape(q)}</summary><p class="mt-2 text-sm text-gray-600">{H.escape(r)}</p></details>' for q, r in nuevas)
    marca = '</div></section><div id="opiniones"'
    if marca in s: s = s.replace(marca, det + marca, 1)
    else: return s
    def _fix(m):
        try: j = json.loads(m.group(2))
        except Exception: return m.group(0)
        hecho = []
        def _w2(o):
            if isinstance(o, dict):
                if o.get("@type") == "FAQPage" and not hecho:
                    o.setdefault("mainEntity", []).extend({"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": r}} for q, r in nuevas)
                    hecho.append(1)
                for v in o.values(): _w2(v)
            elif isinstance(o, list):
                for v in o: _w2(v)
        _w2(j)
        return m.group(1) + json.dumps(j, ensure_ascii=False, separators=(",", ":")) + m.group(3) if hecho else m.group(0)
    return LD.sub(_fix, s)
_nthin = 0
for _cat, _slugs in _THIN.items():
    _datos = _datos_cat(_cat)
    for _slug in _slugs:
        _a = _datos.get(_slug)
        _f = os.path.join(D, _cat, _slug, "index.html")
        if not _a or not os.path.isfile(_f): continue
        _s = open(_f, encoding="utf-8").read()
        if "data-lectura-thin" in _s: continue
        _hm = re.search(r"<h1[^>]*>(.*?)</h1>", _s, re.S)
        _nombre = H.unescape(re.sub(r"<[^>]+>", "", _hm.group(1))).strip() if _hm else _slug
        _nombre = re.sub(r"\s+", " ", _nombre)
        _gen = {"coches": _lec_coches, "motos": _lec_motos, "patinetes": _lec_patinetes}[_cat]
        _ps, _faqs = _gen(_nombre, _a, _datos)
        if len(_ps) < 3: continue
        _sec = ('<section class="rtm-card mt-8 rounded-3xl border border-gray-200 bg-white p-4 sm:p-6" id="lectura" aria-label="Qué significan estos datos" data-lectura-thin="1">'
                '<h2 class="text-xl font-extrabold text-gray-900">Qué significan estos datos</h2>'
                + "".join(f'<p class="mt-2 text-sm leading-relaxed text-gray-700">{H.escape(p)}</p>' for p in _ps) + "</section>")
        _s2 = _s.replace('<section id="faq"', _sec + '<section id="faq"', 1) if '<section id="faq"' in _s else (_s.replace("</main>", _sec + "</main>", 1) if "</main>" in _s else _s)
        _s2 = _faq_inyecta(_s2, _faqs)
        if _s2 != _s:
            _nthin += 1
            if not INFORME: open(_f, "w", encoding="utf-8").write(_s2)
# --- 27/11/2026: diferenciación de posts «precio-autonomía» indexados -------------------------------------
# Cada post recibe una sección de contexto calculada SOLO desde la ficha técnica real del modelo
# (precio, autonomía, batería, potencia, consumo y carga parseados del HTML de la ficha en dist) y
# comparada con las medianas de los eléctricos con ficha completa en el sitemap. Sin datos inventados:
# si un campo no consta en la ficha, no se usa. FAQ nuevas visibles y con el mismo texto en el schema.
_PA_MANUAL = {
 "renault-4-e-tech-precio-autonomia": "renault-4-e-tech-precio-autonomia",
 "renault-5-e-tech-2026-precio-autonomia": "renault-5-e-tech-2026-precio-autonomia",
 "renault-5-e-tech-52-kwh-2025-precio-autonomia": "renault-5-e-tech-52-kwh-2025-precio-autonomia",
 "renault-kangoo-e-tech-combi-2024-precio-autonomia": "renault-kangoo-e-tech-combi-2024-precio-autonomia",
 "renault-megane-e-tech-2026-precio-autonomia": "renault-megane-e-tech-2026-precio-autonomia",
 "renault-scenic-e-tech-lfp-67-kwh-2026-precio-autonomia": "renault-scenic-e-tech-60-kwh-2026-precio-ficha-tecnica",
 "smart-2-2026-precio-autonomia-paris": "smart-2-2026-precio-autonomia-paris",
 "xpeng-p7-2025-precio-autonomia": "xpeng-p7-2025-nueva-generacion-precio-ficha-tecnica",
 "bmw-serie-7-2027-precio-autonomia-carwow": "bmw-serie-7-2027-precio-ficha-tecnica",
}
def _pa_num(x):
    try: return float(x.replace(".", "").replace(",", "."))
    except Exception: return None
def _pa_specs(slug):
    f = os.path.join(D, "coches", slug, "index.html")
    if not os.path.exists(f): return {}
    s = open(f, encoding="utf-8", errors="ignore").read()
    m = re.search(r'<main\b.*?</main>', s, re.S | re.I); main = m.group(0) if m else s
    t = H.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"<script.*?</script>|<style.*?</style>", " ", main, flags=re.S | re.I))))
    d = {}
    mm = re.search(r"Precio desde\s*≈?\s*([\d.]+)\s*€", t); d["precio"] = _pa_num(mm.group(1)) if mm else None
    d["precio_estimado"] = bool(re.search(r"Precio desde[^P]{0,40}dato no oficial", t)) or "Precio estimado" in t[:600]
    mm = re.search(r"Potencia\s*([\d.]+)\s*CV", t); d["cv"] = _pa_num(mm.group(1)) if mm else None
    mm = re.search(r"Autonomía eléctrica \(WLTP\)\s*≈?\s*([\d.]+)\s*km", t); d["autonomia"] = _pa_num(mm.group(1)) if mm else None
    mm = re.search(r"Consumo \(WLTP\)\s*≈?\s*([\d.,]+)\s*kWh/100 km", t); d["consumo"] = _pa_num(mm.group(1)) if mm else None
    mm = re.search(r"Batería\s*([\d.,]+)\s*kWh", t); d["bateria"] = _pa_num(mm.group(1)) if mm else None
    mm = re.search(r"Carga rápida \(DC\)\s*([\d.]+)\s*kW", t); d["carga"] = _pa_num(mm.group(1)) if mm else None
    mm = re.search(r"Maletero\s*([\d.]+)\s*L", t); d["maletero"] = _pa_num(mm.group(1)) if mm else None
    mm = re.search(r"Peso\s*([\d.]+)\s*kg", t); d["peso"] = _pa_num(mm.group(1)) if mm else None
    mm = re.search(r"Consumo \(WLTP\)\s*≈?\s*([\d.,]+)\s*l/100 km", t); d["consumo_l"] = _pa_num(mm.group(1)) if mm else None
    mm = re.search(r"Garantía de batería\s*([^≈]{3,40})", t); d["garantia_bateria"] = mm.group(1).strip() if mm else None
    mm = re.search(r"Etiqueta DGT\s*(CERO|ECO|C|B)", t); d["etiqueta"] = mm.group(1) if mm else None
    return d
def _pa_schema(s, faqs):
    # Añade las FAQ nuevas al FAQPage del blog (o lo crea con esas mismas preguntas visibles).
    hecho = [False]
    def _fix(m):
        try: j = json.loads(m.group(2))
        except Exception: return m.group(0)
        def _w(o):
            if isinstance(o, dict):
                if o.get("@type") == "FAQPage":
                    have = {q.get("name") for q in o.get("mainEntity", [])}
                    for q, a in faqs:
                        if q not in have:
                            o.setdefault("mainEntity", []).append({"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}); hecho[0] = True
                for v in o.values(): _w(v)
            elif isinstance(o, list):
                for v in o: _w(v)
        _w(j)
        return m.group(1) + json.dumps(j, ensure_ascii=False) + m.group(3) if hecho[0] else m.group(0)
    s2 = LD.sub(_fix, s)
    if not hecho[0] and '"FAQPage"' not in s:
        ent = [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faqs]
        script = '<script type="application/ld+json">' + json.dumps({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": ent}, ensure_ascii=False) + "</script>"
        s2 = s2.replace("</head>", script + "</head>", 1) if "</head>" in s2 else s2
    return s2
_sm = re.findall(r"<loc>https://recurretumulta.online([^<]+)</loc>", open(os.path.join(D, "sitemap.xml"), encoding="utf-8").read())
_pa_posts = sorted(u.split("/")[2] for u in _sm if u.startswith("/blog/") and "precio-autonomia" in u)
_ev = []; _eurcv = []; _kgcv = []
for _u in _sm:
    if _u.startswith("/coches/") and "/marca/" not in _u:
        _d = _pa_specs(_u.split("/")[2])
        if _d.get("precio") and _d.get("autonomia") and _d.get("bateria"):
            _ev.append((_d["precio"] / _d["autonomia"], _d["autonomia"] / _d["bateria"]))
        if _d.get("precio") and _d.get("cv"): _eurcv.append(_d["precio"] / _d["cv"])
        if _d.get("peso") and _d.get("cv"): _kgcv.append(_d["peso"] / _d["cv"])
def _med(v):
    v = sorted(v); n = len(v); return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2
_MED_EURKM = _med([a for a, _ in _ev]) if _ev else None
_MED_KMKWH = _med([b for _, b in _ev]) if _ev else None
_MED_EURCV = _med(_eurcv) if _eurcv else None
_MED_KGCV = _med(_kgcv) if _kgcv else None
_npa = 0
for _slug in _pa_posts:
    _f = os.path.join(D, "blog", _slug, "index.html")
    if not os.path.exists(_f): continue
    _s = open(_f, encoding="utf-8", errors="ignore").read()
    _ya = 'data-lectura-autonomia="1"' in _s
    _fs = _PA_MANUAL.get(_slug, _slug.replace("precio-autonomia", "precio-ficha-tecnica"))
    _d = _pa_specs(_fs)
    if not _d: continue
    _h1 = re.search(r"<h1[^>]*>(.*?)</h1>", _s, re.S)
    _nombre = H.unescape(re.sub(r"<[^>]+>", "", _h1.group(1))).split(":")[0].strip() if _h1 else _slug
    _ps = []; _faqs = []
    if not (_d.get("precio") and _d.get("autonomia")):
        # Sin precio+autonomía eléctricos en la ficha: contexto con los datos reales que sí constan.
        if _d.get("precio") and _d.get("cv"):
            _ec = _d["precio"] / _d["cv"]
            _p = (f"Con el precio de referencia de su ficha técnica ({_fmt(_d['precio'])} €"
                  f"{', estimado y no oficial' if _d.get('precio_estimado') else ''}) y {_fmt(_d['cv'])} CV, "
                  f"cada caballo del {_nombre} cuesta {_fmt(round(_ec))} €.")
            if _MED_EURCV:
                _dif = (_ec / _MED_EURCV - 1) * 100
                _p += f" La mediana de las fichas de coches con precio y potencia es {_fmt(round(_MED_EURCV))} € por CV, así que este modelo queda un {_fmt(round(abs(_dif)))} % {'por debajo' if _dif < 0 else 'por encima'}."
            _ps.append(_p)
            _faqs.append((f"¿Cuánto cuesta cada caballo del {_nombre}?", f"Con {_fmt(_d['precio'])} € de precio de referencia y {_fmt(_d['cv'])} CV, cada caballo cuesta {_fmt(round(_ec))} €."))
        elif _d.get("precio"):
            _ps.append(f"El precio de referencia de su ficha técnica es {_fmt(_d['precio'])} €{', estimado y no oficial' if _d.get('precio_estimado') else ''}; la autonomía eléctrica aún no consta en la ficha, así que no calculamos coste por kilómetro hasta que el dato sea oficial.")
            _faqs.append((f"¿Cuánto cuesta el {_nombre}?", f"El precio de referencia de su ficha técnica es {_fmt(_d['precio'])} €{', estimado y no oficial' if _d.get('precio_estimado') else ''}."))
        if _d.get("autonomia") and _d.get("bateria"):
            _kmkwh = _d["autonomia"] / _d["bateria"]
            _ps.append(f"Su autonomía eléctrica de {_fmt(_d['autonomia'])} km con una batería de {_fmt(_d['bateria'])} kWh rinde {_fmt(round(_kmkwh, 1))} km por kWh" + (f"; la mediana del catálogo eléctrico es {_fmt(round(_MED_KMKWH, 1))} km/kWh." if _MED_KMKWH else "."))
            _faqs.append((f"¿Qué eficiencia eléctrica tiene el {_nombre}?", f"Con {_fmt(_d['autonomia'])} km de autonomía eléctrica y {_fmt(_d['bateria'])} kWh de batería, rinde {_fmt(round(_kmkwh, 1))} km por kWh."))
        if _d.get("consumo_l"): _ps.append(f"El consumo homologado de {_fmt(_d['consumo_l'])} l/100 km es el dato que manda en el coste diario de combustible de este modelo.")
        if _d.get("peso") and _d.get("cv"):
            _kc = _d["peso"] / _d["cv"]
            _ps.append(f"Con {_fmt(_d['peso'])} kg y {_fmt(_d['cv'])} CV, la relación peso-potencia es {_fmt(round(_kc, 1))} kg por CV" + (f", frente a una mediana de {_fmt(round(_MED_KGCV, 1))} kg/CV en las fichas con peso y potencia." if _MED_KGCV else "."))
        if _d.get("garantia_bateria"): _ps.append(f"La garantía de batería que consta en la ficha es {H.escape(_d['garantia_bateria'])}, un dato clave al valorar un eléctrico a largo plazo.")
        if _d.get("etiqueta"): _ps.append(f"Su etiqueta DGT es {H.escape(_d['etiqueta'])}, con las consecuencias de acceso a zonas de bajas emisiones que eso implica en España.")
        if _d.get("maletero"): _ps.append(f"El maletero de {_fmt(_d['maletero'])} litros completa la foto práctica del modelo.")
        if not _ps: continue
        _sec = ('<h2 class="text-xl font-black text-gray-900 mt-8 mb-3" data-lectura-autonomia="1">Precio y autonomía en contexto</h2>'
                + "".join(f'<p class="text-sm text-gray-700 leading-relaxed my-2">{H.escape(p)}</p>' for p in _ps)
                + f'<p class="text-sm text-gray-700 leading-relaxed my-2">Datos calculados desde la <a href="/coches/{_fs}/" class="text-red-700 font-bold underline">ficha técnica del {_nombre}</a>.</p>')
        _fq = "".join(f'<h3 class="text-base font-black text-gray-800 mt-6 mb-2">{H.escape(q)}</h3><p class="text-sm text-gray-700 leading-relaxed my-2">{H.escape(a)}</p>' for q, a in _faqs)
        _s2 = _s
        if not _ya:
            _anchor = '<h2 class="text-xl font-black text-gray-900 mt-8 mb-3">Preguntas frecuentes</h2>'
            _manc = re.search(r'<h2[^>]*>(?:Dudas habituales|Dudas frecuentes|Preguntas frecuentes)</h2>', _s2)
            if _anchor in _s2: _s2 = _s2.replace(_anchor, _sec + _anchor + _fq, 1)
            elif _manc: _s2 = _s2[:_manc.start()] + _sec + _s2[_manc.start():_manc.end()] + _fq + _s2[_manc.end():]
            else: continue
        _s2 = _pa_schema(_s2, _faqs)
        if _s2 != _s:
            _npa += 1
            if not INFORME: open(_f, "w", encoding="utf-8").write(_s2)
        continue
    _eurkm = _d["precio"] / _d["autonomia"]
    _p = (f"Con el precio de referencia de su ficha técnica ({_fmt(_d['precio'])} €"
          f"{', estimado y no oficial' if _d.get('precio_estimado') else ''}) y {_fmt(_d['autonomia'])} km de autonomía, "
          f"cada kilómetro de autonomía del {_nombre} cuesta {_fmt(round(_eurkm))} €.")
    if _MED_EURKM:
        _dif = (_eurkm / _MED_EURKM - 1) * 100
        _p += (f" La mediana de los {_fmt(len(_ev))} eléctricos con ficha completa de RecurreTuMulta.online es {_fmt(round(_MED_EURKM))} € por kilómetro, "
               f"así que este modelo queda un {_fmt(round(abs(_dif)))} % {'por debajo' if _dif < 0 else 'por encima'} de esa mediana.")
    _ps.append(_p)
    if _d.get("bateria"):
        _kmkwh = _d["autonomia"] / _d["bateria"]
        _p = f"Su batería de {_fmt(_d['bateria'])} kWh rinde {_fmt(round(_kmkwh, 1))} km por kWh"
        if _d.get("consumo"): _p += f", con un consumo homologado de {_fmt(_d['consumo'])} kWh/100 km"
        if _MED_KMKWH: _p += f"; la mediana del catálogo eléctrico es {_fmt(round(_MED_KMKWH, 1))} km/kWh"
        _ps.append(_p + ".")
    if _d.get("cv"):
        _p = f"En potencia, sus {_fmt(_d['cv'])} CV salen a {_fmt(round(_d['precio'] / _d['cv']))} € por CV"
        if _d.get("carga"): _p += f", y la carga rápida DC llega a {_fmt(_d['carga'])} kW"
        _ps.append(_p + ".")
    if _d.get("maletero"): _ps.append(f"El maletero de {_fmt(_d['maletero'])} litros completa la foto práctica: autonomía y precio no lo dicen todo si el coche se usa a diario con carga.")
    _faqs = [
        (f"¿Cuánto cuesta cada kilómetro de autonomía del {_nombre}?",
         f"Con el precio de referencia de su ficha técnica ({_fmt(_d['precio'])} €) y {_fmt(_d['autonomia'])} km de autonomía, cada kilómetro de autonomía cuesta {_fmt(round(_eurkm))} €."),
    ]
    if _d.get("bateria"):
        _faqs.append((f"¿Qué eficiencia tiene el {_nombre}?",
                      f"Su batería de {_fmt(_d['bateria'])} kWh rinde {_fmt(round(_d['autonomia'] / _d['bateria'], 1))} km por kWh" + (f", con un consumo homologado de {_fmt(_d['consumo'])} kWh/100 km." if _d.get("consumo") else ".")))
    _sec = ('<h2 class="text-xl font-black text-gray-900 mt-8 mb-3" data-lectura-autonomia="1">Precio y autonomía en contexto</h2>'
            + "".join(f'<p class="text-sm text-gray-700 leading-relaxed my-2">{H.escape(p)}</p>' for p in _ps)
            + f'<p class="text-sm text-gray-700 leading-relaxed my-2">Datos calculados desde la <a href="/coches/{_fs}/" class="text-red-700 font-bold underline">ficha técnica del {_nombre}</a>.</p>')
    _fq = "".join(f'<h3 class="text-base font-black text-gray-800 mt-6 mb-2">{H.escape(q)}</h3><p class="text-sm text-gray-700 leading-relaxed my-2">{H.escape(a)}</p>' for q, a in _faqs)
    _s2 = _s
    if not _ya:
        _anchor = '<h2 class="text-xl font-black text-gray-900 mt-8 mb-3">Preguntas frecuentes</h2>'
        _manc = re.search(r'<h2[^>]*>(?:Dudas habituales|Dudas frecuentes|Preguntas frecuentes)</h2>', _s2)
        if _anchor in _s2: _s2 = _s2.replace(_anchor, _sec + _anchor + _fq, 1)
        elif _manc: _s2 = _s2[:_manc.start()] + _sec + _s2[_manc.start():_manc.end()] + _fq + _s2[_manc.end():]
        else: continue
    _s2 = _pa_schema(_s2, _faqs)
    if _s2 != _s:
        _npa += 1
        if not INFORME: open(_f, "w", encoding="utf-8").write(_s2)
print(f"fix-contenido-final: contexto precio-autonomía inyectado en {_npa} posts")
print(f"fix-contenido-final: lectura thin inyectada en {_nthin} fichas")
print("fix-contenido-final: páginas tocadas=%(paginas)d frases quitadas=%(frases)d merlín=%(merlin)d viabilidad=%(viab)d comparador 301→final=%(cmp301)d comparador slug muerto=%(cmpdead)d img miniatura sin src=%(img)d img sin src restantes (no tocados)=%(img_otros)d" % ST)

# 28/11/2026 (canibalización, decisión Daniel): sección «Nuestro análisis»
# en los 61 blogs sin análisis propio (44 patinetes + 17 motos). Veredicto
# editorial calculado SOLO desde datos reales de la ficha del modelo y
# percentiles del catálogo: para quién encaja, puntos fuertes y límites.
# Sin tocar URL, título ni foto. FAQ nuevas visibles y con el mismo texto
# en el schema FAQPage. Idempotente (data-analisis-blog).
# Lote 1 (29/11): solo patinetes; _ANALISIS_MOTOS se rellena en el lote 2.
_ANALISIS_PATINETES = ["aovopro-365-go","aovopro-es60","bogist-c1-pro","bogist-m1-elite","bogist-m3-pro","currus-nf10-plus","etwow-gt-se-sport","evercross-h5","hiboy-ecom-14","hiboy-ks4","hiboy-max-pro","hiboy-titan","hiboy-u2-pro","hiboy-ve1-pro","inmotion-air","inmotion-air-pro","iscooter-i10-plus","iscooter-i8","iscooter-ix4","iscooter-ix7-pro","iscooter-ix8","joyor-lr8","joyor-s10-s-z","joyor-s5-pro","joyor-t10","kukirin-g2-max","kukirin-g2-ultra","kukirin-g4","kukirin-m4-max","kukirin-m5-pro","kukirin-s1-max","minimotors-dualtron-eagle-pro","minimotors-dualtron-victor-luxury-plus","nami-burn-e-3-max","pure-advance","teverun-blade-gt-2","teverun-blade-gt-plus","teverun-blade-q","teverun-blade-q-pro","teverun-fighter-11","teverun-fighter-11-plus","teverun-fighter-supreme","turboant-m10-lite","turboant-x7-max"]
_ANALISIS_MOTOS = ["aprilia-rs-660-factory-2026","aprilia-tuareg-660-rally-2026","aprilia-tuono-660-factory-2026","benelli-leoncino-800-trail-2026","benelli-tornado-500-2025","benelli-trk-502-2026","benelli-trk-502x-2026","bmw-c-400-x-2026","bmw-ce-02-2026","bmw-f-900-gs-adventure-2026","bmw-f-900-r-2026","bmw-g-310-gs-2025","bmw-g-310-r-2025","bmw-m-1000-rr-2026","bmw-r-12-s-2026","bmw-r-18-classic-2025","bmw-s-1000-xr-2026"]
def _an_patinete(nombre, a, datos):
    ps, faqs = [], []
    aut, wh, precio = a.get("autonomiaKm"), a.get("bateriaWh"), a.get("precioEur")
    if aut and wh:
        vals = [d["autonomiaKm"] for d in datos.values() if d.get("autonomiaKm")]
        ps.append(f"Nuestro análisis: el {nombre} declara {_fmt(aut)} km de autonomía, más que el {_pct_menor(aut, vals)} % de los patinetes del catálogo. Esa cifra es de laboratorio: con un conductor pesado, frío o cuestas, la autonomía real baja de forma clara, así que conviene contar con un margen amplio sobre el trayecto diario antes de decidir.")
        faqs.append((f"¿Para quién encaja el {nombre}?", f"El {nombre} encaja en trayectos diarios con margen sobre sus {_fmt(aut)} km declarados, porque la autonomía real baja con peso, frío y cuestas."))
    if precio and aut:
        vals = [d["precioEur"] / d["autonomiaKm"] for d in datos.values() if d.get("precioEur") and d.get("autonomiaKm")]
        e = precio / aut
        ps.append(f"En precio sale a {_fmt2(e)} € por km de autonomía declarada, frente a una mediana de {_fmt2(_mediana(vals))} € en el catálogo. {'Está por debajo de esa mediana: en autonomía por euro es de los que mejor salen, siempre que el certificado y la garantía acompañen.' if e < _mediana(vals) else 'Está por encima de esa mediana: se paga más por cada km declarado, así que la compra debe apoyarse en el resto del conjunto, no en la autonomía.'}")
    if a.get("potenciaNominalW") and a.get("cargaMaxKg"):
        ps.append(f"Con {_fmt(a['potenciaNominalW'])} W nominales y {_fmt(a['cargaMaxKg'])} kg de carga máxima, el empuje disponible es de {_fmt2(a['potenciaNominalW'] / a['cargaMaxKg'], 1)} W por kg admitido. Si el conductor se acerca a ese límite, las cuestas y las salidas desde parado son el primer sitio donde se nota.")
    if a.get("tiempoCargaH"):
        ps.append(f"La carga completa declarada lleva {_fmt2(a['tiempoCargaH'], 1)} h: encaja en una rutina de carga nocturna en casa, pero no en quien necesite recargar entre trayectos sin enchufe propio.")
    if wh and not aut:
        vals = [d["bateriaWh"] for d in datos.values() if d.get("bateriaWh")]
        ps.append(f"La batería que consta es de {_fmt(wh)} Wh, frente a una mediana de {_fmt(_mediana(vals))} Wh en el catálogo. Sin autonomía declarada verificada en la ficha, el alcance real queda por confirmar en la fuente citada antes de decidir.")
    if a.get("velocidadMaxKmh"):
        ps.append(f"La velocidad máxima que consta es de {_fmt(a['velocidadMaxKmh'])} km/h, en el límite de 25 km/h de los VMP en España: el uso legal en vía pública depende de que la unidad vendida mantenga ese límite y su certificado.")
    if a.get("potenciaNominalW") and not a.get("cargaMaxKg"):
        vals = [d["potenciaNominalW"] for d in datos.values() if d.get("potenciaNominalW")]
        ps.append(f"La potencia nominal declarada es de {_fmt(a['potenciaNominalW'])} W, frente a una mediana de {_fmt(_mediana(vals))} W en el catálogo. Sin carga máxima verificada en la ficha, el comportamiento con conductores pesados queda por confirmar.")
    if not precio and not aut:
        ps.append("No constan precio ni autonomía verificados en la ficha, así que el veredicto económico queda abierto hasta confirmar ambos datos en la fuente citada; decidir solo por la batería sería engañoso.")
    if a.get("certificadoDgt") is True:
        ps.append("Consta certificado DGT en la ficha, un punto a favor frente a modelos sin documentar; aun así hay que exigir el certificado de la unidad concreta al comprarlo.")
    elif a.get("certificadoDgt") is None:
        ps.append("El límite más claro es documental: no consta certificado DGT verificado en la ficha. Sin ese papel confirmado para este modelo exacto, la compra queda condicionada.")
    if a.get("aprox"):
        ps.append("Algunas cifras figuran como aproximadas (" + ", ".join(_ETIQ.get(x, "una cifra técnica") for x in a["aprox"]) + "): el veredicto se apoya en las verificadas y conviene confirmar las aproximadas en la fuente citada antes de pagar.")
    return ps, faqs[:2]
def _an_moto(nombre, a, datos):
    ps, faqs = [], []
    pot = a.get("potenciaCv") or (a["potenciaKw"] * 1.35962 if a.get("potenciaKw") else None)
    peso, precio = a.get("pesoKg"), a.get("precioDesde")
    if pot and peso:
        r = peso / pot; vals = []
        for d in datos.values():
            p = d.get("potenciaCv") or (d["potenciaKw"] * 1.35962 if d.get("potenciaKw") else None)
            if p and d.get("pesoKg"): vals.append(d["pesoKg"] / p)
        ps.append(f"Nuestro análisis: la {nombre} declara {_fmt(peso)} kg y {_fmt2(pot, 1)} CV, {_fmt2(r)} kg por CV, con el {_pct_menor(r, vals)} % de las motos del catálogo por debajo de esa relación. {'Es una relación favorable: se traduce en agilidad y en menos esfuerzo al moverla en parado.' if r < _mediana(vals) else 'No es una relación especialmente ligera: la agilidad dependerá más del chasis y de la altura del asiento que de la cifra bruta.'}")
        faqs.append((f"¿Para quién encaja la {nombre}?", f"La {nombre} encaja en quien busque una moto de {_fmt2(pot, 1)} CV y {_fmt(peso)} kg declarados, confirmando en una prueba real la altura del asiento y la respuesta a medio régimen."))
    if precio and pot:
        vals = []
        for d in datos.values():
            p = d.get("potenciaCv") or (d["potenciaKw"] * 1.35962 if d.get("potenciaKw") else None)
            if p and d.get("precioDesde"): vals.append(d["precioDesde"] / p)
        e = precio / pot
        ps.append(f"En precio sale a {_fmt(e)} € por CV desde {_fmt(precio)} €, frente a una mediana de {_fmt(_mediana(vals))} € por CV en el catálogo. {'Está por debajo de la mediana: en potencia por euro sale bien parada, sin contar seguro ni mantenimiento.' if e < _mediana(vals) else 'Está por encima de la mediana: se paga la marca, el equipamiento o el planteamiento, no la potencia bruta.'}")
    elif not precio:
        ps.append("No consta precio oficial para España en la ficha, así que el veredicto económico queda abierto hasta que exista tarifa publicada; comparar solo por potencia sería engañoso.")
    if pot and a.get("cilindradaCc"):
        esp = pot / a["cilindradaCc"] * 1000
        ps.append(f"El motor rinde {_fmt(esp)} CV por litro. {'Es un planteamiento apretado, pensado para prestaciones; el mantenimiento y el consumo lo notan.' if esp >= 150 else 'Es un planteamiento tranquilo, más amigo del uso diario y de un mantenimiento menos exigente.'}")
    if a.get("autonomiaKm") and a.get("bateriaKwh"):
        ps.append(f"Como eléctrica, declara {_fmt(a['autonomiaKm'])} km con {_fmt2(a['bateriaKwh'], 1)} kWh: encaja en uso urbano y periurbano con carga en casa; en autopista sostenida la autonomía real cae mucho y ahí está su límite.")
    if a.get("carnet"):
        ps.append(f"El carnet que consta es el {a['carnet']}: antes de comprarla hay que confirmar que la versión vendida en España mantiene esa exigencia, porque una limitación distinta cambiaría quién puede llevarla.")
    if a.get("aprox"):
        ps.append("Algunas cifras figuran como aproximadas (" + ", ".join(_ETIQ.get(x, "una cifra técnica") for x in a["aprox"]) + "): conviene confirmarlas en la fuente citada antes de decidir.")
    return ps, faqs[:2]
def _faq_blog(s, faqs):
    if not faqs: return s
    existentes = set()
    for m in LD.finditer(s):
        try: j = json.loads(m.group(2))
        except Exception: continue
        def _w(o):
            if isinstance(o, dict):
                if o.get("@type") == "FAQPage":
                    for q in o.get("mainEntity", []): existentes.add(q.get("name", ""))
                for v in o.values(): _w(v)
            elif isinstance(o, list):
                for v in o: _w(v)
        _w(j)
    nuevas = [(q, r) for q, r in faqs if q not in existentes]
    if not nuevas: return s
    vis = "".join(f'<h3 class="text-base font-black text-gray-800 mt-6 mb-2">{H.escape(q)}</h3><p class="text-sm text-gray-700 leading-relaxed my-2">{H.escape(r)}</p>' for q, r in nuevas)
    ancla = re.search(r'<h2 class="text-xl font-black text-gray-900 mt-8 mb-3">Preguntas frecuentes</h2>', s)
    if not ancla: return s
    s = s[:ancla.end()] + vis + s[ancla.end():]
    def _fix(m):
        try: j = json.loads(m.group(2))
        except Exception: return m.group(0)
        hecho = []
        def _w2(o):
            if isinstance(o, dict):
                if o.get("@type") == "FAQPage" and not hecho:
                    o.setdefault("mainEntity", []).extend({"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": r}} for q, r in nuevas)
                    hecho.append(1)
                for v in o.values(): _w2(v)
            elif isinstance(o, list):
                for v in o: _w2(v)
        _w2(j)
        return m.group(1) + json.dumps(j, ensure_ascii=False, separators=(",", ":")) + m.group(3) if hecho else m.group(0)
    return LD.sub(_fix, s)
_nan = 0
for _cat, _slugs, _gen in [("patinetes", _ANALISIS_PATINETES, _an_patinete), ("motos", _ANALISIS_MOTOS, _an_moto)]:
    _datos = _datos_cat(_cat)
    for _slug in _slugs:
        _a = _datos.get(_slug) or _datos.get(_slug + "-ficha-tecnica-precio")
        _f = os.path.join(D, "blog", _slug, "index.html")
        if not _a or not os.path.isfile(_f): continue
        _s = open(_f, encoding="utf-8").read()
        if "data-analisis-blog" in _s: continue
        _hm = re.search(r"<h1[^>]*>(.*?)</h1>", _s, re.S)
        _nombre = H.unescape(re.sub(r"<[^>]+>", "", _hm.group(1))).strip() if _hm else _slug
        _nombre = re.sub(r"\s+", " ", _nombre).split(":")[0]
        _ps, _faqs = _gen(_nombre, _a, _datos)
        if len(_ps) < 3: continue
        _sec = ('<h2 class="text-xl font-black text-gray-900 mt-8 mb-3" data-analisis-blog="1">Nuestro análisis</h2>'
                + "".join(f'<p class="text-sm text-gray-700 leading-relaxed my-2">{H.escape(p)}</p>' for p in _ps))
        _ancla = '<h2 class="text-xl font-black text-gray-900 mt-8 mb-3">Preguntas frecuentes</h2>'
        if _ancla not in _s: continue
        _s2 = _s.replace(_ancla, _sec + _ancla, 1)
        _s2 = _faq_blog(_s2, _faqs)
        if _s2 != _s:
            _nan += 1
            if not INFORME: open(_f, "w", encoding="utf-8").write(_s2)
print(f"fix-contenido-final: análisis blog inyectado en {_nan} blogs")
