"""Loja e marketplace do Por Trás do Focinho — dados usados pelo build.py.

- Coleção própria (data/collection.yaml + preços calculados em data/collection-precos.yaml).
  Modelos sem `aprovado: true` só aparecem na prévia (build.py --preview), nunca no site publicado.
- Achadinhos (afiliados) de data/products.yaml. Se store.api_url estiver configurado e a API responder,
  os dados editados no painel /gestao (preço conferido, destaque, ativo, novos produtos) substituem os do YAML.
  Links de afiliado nunca são reescritos.
"""
import json, datetime, urllib.request
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parent

CATEGORIAS = [  # vitrines de produtos (as categorias do blog continuam em data/categories.yaml)
    {"slug": "cachorros", "nome": "Cachorros", "desc": "Achadinhos para a rotina do seu cão.", "cor": "#0E3B43"},
    {"slug": "gatos", "nome": "Gatos", "desc": "Achadinhos para o dia a dia do seu gato.", "cor": "#5B3E8C"},
    {"slug": "alimentacao", "nome": "Alimentação", "desc": "Comedouros, fontes e itens para a hora de comer e beber.", "cor": "#B86E12"},
    {"slug": "brinquedos", "nome": "Brinquedos", "desc": "Brinquedos que ocupam a mente e gastam energia.", "cor": "#D94A6E"},
    {"slug": "camas", "nome": "Camas e conforto", "desc": "Camas, colchonetes e cantinhos para descansar.", "cor": "#2D5F8B"},
    {"slug": "passeio", "nome": "Passeio", "desc": "Transporte, guias e itens para sair de casa.", "cor": "#3E6B48"},
    {"slug": "higiene", "nome": "Higiene", "desc": "Areia, tapetes e cuidados de limpeza.", "cor": "#1F6F78"},
    {"slug": "acessorios", "nome": "Acessórios", "desc": "Portões, arranhadores e itens para a casa.", "cor": "#8A2E4B"},
    {"slug": "tecnologia", "nome": "Tecnologia pet", "desc": "Brinquedos automáticos, fontes elétricas e gadgets.", "cor": "#2F2724"},
    {"slug": "moda", "nome": "Moda pet", "desc": "Roupas para o pet e a coleção para quem ama pets.", "cor": "#C77A14"},
]
CAT_LOJA = {c["slug"]: c for c in CATEGORIAS}


def _yaml(p):
    return yaml.safe_load((ROOT / p).read_text(encoding="utf-8"))


def carregar_colecao(mode):
    col = _yaml("data/collection.yaml")
    precos = _yaml("data/collection-precos.yaml") or {}
    out = []
    for it in col["items"]:
        aprovado = bool(it.get("aprovado"))
        if mode == "prod" and not aprovado:
            continue
        cores = [{"id": c, **col["colors"][c]} for c in it["cores"]]
        lados = it.get("lados", ["frente"])
        imgs = {}
        for c in cores:
            # Fotos reais: static/colecao/<id>/fotos/<cor>-<n>.jpg (ou .webp/.png), em ordem de nome.
            # Se a cor tem foto, ela substitui os mockups daquela cor; sem foto, seguem os mockups.
            pasta = ROOT / f"static/colecao/{it['id']}/fotos"
            fotos = sorted(p for p in pasta.glob(f"{c['id']}-*") if p.suffix.lower() in (".jpg", ".jpeg", ".webp", ".png")) if pasta.exists() else []
            if fotos:
                imgs[c["id"]] = [("foto", f"colecao/{it['id']}/fotos/{p.name}") for p in fotos]
                continue
            imgs[c["id"]] = [(lado, f"colecao/{it['id']}/mockup-{c['id']}-{lado}.svg") for lado in lados
                             if (ROOT / f"static/colecao/{it['id']}/mockup-{c['id']}-{lado}.svg").exists()]
        p = dict(it, aprovado=aprovado, cores=cores, imgs=imgs,
                 tamanhos=it.get("tamanhos", col["defaults"]["tamanhos_adulto"]),
                 prazo_dias=it.get("prazo_dias", col["defaults"]["prazo_dias"]),
                 preco=precos.get(it["id"], {}).get("preco"),
                 tipo_nome={"camiseta": "Camiseta", "moletom": "Moletom", "bone": "Boné"}[it["tipo"]],
                 path=f"colecao/{it['id']}",
                 colecao=it.get("colecao", "pet-lover"),
                 colecao_nome="Patas que Transformam" if it.get("colecao") == "patas" else "Coleção Pet Lover",
                 premium=it.get("colecao") == "patas",
                 doacao=precos.get(it["id"], {}).get("doacao", 0),
                 edicao=it.get("edicao"))
        p["capa"] = next((v[0][1] for v in imgs.values() if v), None)
        out.append(p)
    return out


def _api_catalogo(api_url):
    try:
        # User-Agent próprio: o Cloudflare recusa (403) o padrão "Python-urllib".
        req = urllib.request.Request(api_url.rstrip("/") + "/api/catalogo", headers={"User-Agent": "PTF-build/1.0 (+https://portrasdofocinho.com)"})
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:  # sem API: segue com o YAML
        print(f"  aviso: API da loja indisponível ({e}); achadinhos vêm de data/products.yaml")
        return None


def carregar_afiliados(products_yaml, cfg, today):
    """Lista de achadinhos com link de afiliado próprio (os itens só com busca genérica ficam nos artigos)."""
    base = {}
    for p in products_yaml:
        if not p.get("links"):
            continue
        loja, link = next(iter(p["links"].items()))
        base[p["id"]] = {"id": p["id"], "nome": p["name"], "para_quem": p.get("for", ""), "por_que": p.get("why", ""),
                         "categoria": p.get("categoria", ""), "animal": p.get("animal", "ambos"), "loja": loja, "link": link,
                         "imagem": p.get("image", ""), "destaque": p["id"].startswith("ml-"), "preco": None, "preco_antigo": None,
                         "preco_conferido_em": None, "nota": None, "nota_qtd": None, "nota_fonte": None, "ordem": len(base)}
    api = __import__("os").environ.get("PTF_API_URL") or cfg.get("store", {}).get("api_url")
    if api:
        dados = _api_catalogo(api)
        if dados and dados.get("ok"):
            ativos = {a["id"]: a for a in dados.get("afiliados", [])}
            base = {k: v for k, v in base.items() if k in ativos}  # desativado no painel = some do site
            for k, a in ativos.items():
                a = dict(a, destaque=bool(a.get("destaque")))
                for x in ("preco", "preco_antigo"):  # API guarda centavos
                    a[x] = a[x] / 100 if a.get(x) is not None else None
                base[k] = {**base.get(k, {}), **a}
    out = []
    for a in base.values():
        a = dict(a)
        # Preço só aparece se foi conferido nos últimos 7 dias; desconto só se o preço antigo for maior.
        conf = a.get("preco_conferido_em")
        dt = datetime.date.fromisoformat(conf[:10]) if conf else None
        a["mostra_preco"] = bool(a.get("preco") and dt and (today - dt).days <= 7)
        a["conferido_br"] = dt.strftime("%d/%m") if dt else ""
        a["desconto"] = round(100 - a["preco"] * 100 / a["preco_antigo"]) if a["mostra_preco"] and a.get("preco_antigo") and a["preco_antigo"] > a["preco"] else 0
        a["mostra_nota"] = bool(a.get("nota") is not None and a.get("nota_fonte"))
        out.append(a)
    out.sort(key=lambda a: (not a["destaque"], a.get("ordem") or 0))
    return out


def na_categoria(a, slug):
    if slug == "cachorros":
        return a["animal"] in ("caes", "ambos")
    if slug == "gatos":
        return a["animal"] in ("gatos", "ambos")
    return a["categoria"] == slug


def brl(v):
    """v em reais."""
    if v is None:
        return ""
    return "R$ " + f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
