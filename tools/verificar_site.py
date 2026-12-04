#!/usr/bin/env python3
"""Verificações do site gerado (dist/) antes de publicar:
1. Todas as URLs que existiam antes da loja continuam existindo (docs/urls-antes-da-loja.txt).
2. Todos os links de afiliado (meli.la e tag Amazon) continuam no código e no HTML.
3. Nenhum link interno quebrado (href/src que começam com /).
4. Nenhuma arte ou página de modelo não aprovado no site publicado.
5. Título, descrição e canonical presentes em toda página indexável; páginas da loja com noindex.
Uso: python build.py && python tools/verificar_site.py
"""
import re, sys
from pathlib import Path
from html.parser import HTMLParser

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
erros, avisos = [], []

# 1. URLs antigas
antes = [l.strip() for l in (ROOT / "docs/urls-antes-da-loja.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
faltando = [u for u in antes if not (DIST / u).exists()]
if faltando: erros.append(f"URLs antigas sumiram: {faltando}")

# 2. links de afiliado
base = (ROOT / "docs/links-afiliados-antes.txt").read_text(encoding="utf-8")
links = set(re.findall(r"meli\.la/\w+", base))
html_todo = "\n".join(p.read_text(encoding="utf-8") for p in DIST.rglob("*.html"))
fonte = "\n".join(p.read_text(encoding="utf-8") for p in list((ROOT / "content").rglob("*.md")) + list((ROOT / "data").glob("*.yaml")))
# Links trocados de propósito (docs/links-substituidos.txt): passa a valer o novo no lugar do antigo.
subst = {}
_sf = ROOT / "docs/links-substituidos.txt"
if _sf.exists():
    for _l in _sf.read_text(encoding="utf-8").splitlines():
        _m = re.match(r"\s*(meli\.la/\w+)\s*->\s*(meli\.la/\w+)", _l)
        if _m: subst[_m.group(1)] = _m.group(2)
links = {subst.get(l, l) for l in links}
sumiram_fonte = [l for l in links if l not in fonte]
# Itens com "pausado: true" (link caído, aguardando link novo) continuam no YAML mas saem do site de propósito.
import yaml
pausados = {l for p in (yaml.safe_load((ROOT / "data/products.yaml").read_text(encoding="utf-8")) or {}).get("items", [])
            if p.get("pausado") for l in re.findall(r"meli\.la/\w+", str(p.get("links", "")))}
sumiram_html = [l for l in links if l not in html_todo and l not in pausados]
if pausados: avisos.append(f"links de afiliado pausados (fora do site até trocar o link): {sorted(pausados)}")
if sumiram_fonte: erros.append(f"links de afiliado removidos do conteúdo: {sumiram_fonte}")
if sumiram_html: erros.append(f"links de afiliado que não aparecem em nenhuma página: {sumiram_html}")
# Fotos reais das peças: arquivos grandes deixam a página da loja lenta no celular.
for _f in (ROOT / "static/colecao").glob("*/fotos/*"):
    if _f.stat().st_size > 600 * 1024:
        avisos.append(f"foto pesada ({_f.stat().st_size // 1024} KB, ideal até 400 KB): {_f.relative_to(ROOT)}")
if "tag=portrasdofoci-20" not in html_todo: erros.append("tag da Amazon não aparece no site")

# 3. links internos
class L(HTMLParser):
    def __init__(s): super().__init__(); s.refs = []; s.meta = {}; s.title = ""; s._t = False
    def handle_starttag(s, tag, a):
        a = dict(a)
        for k in ("href", "src"):
            v = a.get(k)
            if v and v.startswith("/") and not v.startswith("//"): s.refs.append(v)
        if tag == "meta" and a.get("name") in ("description", "robots"): s.meta[a["name"]] = a.get("content", "")
        if tag == "link" and a.get("rel") == "canonical": s.meta["canonical"] = a.get("href", "")
        if tag == "title": s._t = True
    def handle_data(s, d):
        if s._t: s.title += d
    def handle_endtag(s, tag):
        if tag == "title": s._t = False

quebrados, sem_meta, loja_indexada = set(), [], []
LOJA_PRIVADA = ("carrinho/", "finalizar/", "pedido/", "minha-conta/")
for f in DIST.rglob("*.html"):
    p = L(); p.feed(f.read_text(encoding="utf-8"))
    rel = f.relative_to(DIST).as_posix()
    for r in p.refs:
        alvo = r.split("#")[0].split("?")[0]
        if not alvo: continue
        dest = DIST / alvo.lstrip("/")
        if not (dest.exists() and dest.is_file()) and not (dest / "index.html").exists():
            quebrados.add(f"{rel} -> {r}")
    noindex = "noindex" in p.meta.get("robots", "")
    if not noindex and (not p.title.strip() or not p.meta.get("description") or not p.meta.get("canonical")) and rel != "404.html":
        sem_meta.append(rel)
    if rel.startswith(LOJA_PRIVADA) and not noindex: loja_indexada.append(rel)
if quebrados: erros.append(f"{len(quebrados)} links internos quebrados: {sorted(quebrados)[:15]}")
if sem_meta: avisos.append(f"páginas indexáveis sem título/descrição/canonical: {sem_meta}")
if loja_indexada: erros.append(f"páginas privadas da loja sem noindex: {loja_indexada}")

# 4. arte não aprovada
import yaml
col = yaml.safe_load((ROOT / "data/collection.yaml").read_text(encoding="utf-8"))
nao_aprov = [i["id"] for i in col["items"] if not i.get("aprovado")]
vazou = [i for i in nao_aprov if (DIST / "colecao" / i).exists() or f"colecao/{i}/" in html_todo]
if vazou: erros.append(f"modelos não aprovados publicados: {vazou}")

# sitemap
sm = (DIST / "sitemap.xml").read_text(encoding="utf-8")
for priv in LOJA_PRIVADA:
    if priv in sm: erros.append(f"sitemap inclui página privada {priv}")

print(f"URLs antigas verificadas: {len(antes)} · links de afiliado: {len(links)} · páginas HTML: {len(list(DIST.rglob('*.html')))}")
for a in avisos: print("AVISO:", a)
for e in erros: print("ERRO:", e)
print("OK: nenhuma falha" if not erros else f"{len(erros)} falha(s)")
sys.exit(1 if erros else 0)
