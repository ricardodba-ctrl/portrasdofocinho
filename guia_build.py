"""
GUIA PET — dados e páginas geradas no build.

Fonte: a API da loja (GET /api/guia/publicos e /api/guia/planos). Só entram estabelecimentos PUBLICADOS
(aprovados pela equipe no painel). Sem API, o build segue sem perfis: nunca inventamos clínicas.
  PTF_GUIA_JSON=arquivo.json  -> usa um arquivo local (testes/prévia) no lugar da API
  PTF_GUIA_OFFLINE=1          -> não chama a API
Páginas regionais (cidade, cidade+categoria) só existem quando há pelo menos 1 clínica publicada.
"""
import json, os, hashlib, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def _get(url):
    req = urllib.request.Request(url, headers={"user-agent": "ptf-build", "accept": "application/json"})
    with urllib.request.urlopen(req, timeout=12) as r:
        return json.loads(r.read().decode("utf-8"))


def carregar(api_url, reserva):
    """reserva = data/guia-pet.yaml (planos, cidades, categorias, serviços)."""
    pub, pl, origem = None, None, "reserva"
    arq = os.environ.get("PTF_GUIA_JSON")
    try:
        if arq:
            pub = json.loads(Path(arq).read_text(encoding="utf-8")); origem = "arquivo " + arq
        elif api_url and not os.environ.get("PTF_GUIA_OFFLINE"):
            base = api_url.rstrip("/")
            pub = _get(base + "/api/guia/publicos"); pl = _get(base + "/api/guia/planos"); origem = "API"
    except Exception as e:  # rede fora, API sem a migração ainda etc.
        print(f"  aviso: Guia Pet sem dados da API ({e}); gerando só as páginas fixas, sem perfis")
        pub = None
    pub = pub or {}
    planos = (pl or {}).get("planos") or reserva["planos"]
    for p in planos:
        p["ld"] = {"@type": "Offer", "name": "Plano " + p["nome"], "price": f"{p['preco'] / 100:.2f}", "priceCurrency": "BRL",
                   "priceSpecification": {"@type": "UnitPriceSpecification", "price": f"{p['preco'] / 100:.2f}", "priceCurrency": "BRL", "unitText": "MONTH"}}
    clinicas = [c for c in pub.get("clinicas", []) if c.get("slug") and c.get("cidade_slug") and c.get("nome")]
    cidades = pub.get("cidades") or (pl or {}).get("cidades") or reserva["cidades"]
    categorias = pub.get("categorias") or (pl or {}).get("categorias") or reserva["categorias"]
    servicos = pub.get("servicos") or (pl or {}).get("servicos") or reserva["servicos"]
    com = {c["cidade_slug"] for c in clinicas}
    print(f"  Guia Pet: {len(clinicas)} perfis publicados ({origem})")
    return {"clinicas": clinicas, "planos": planos, "cidades": cidades, "categorias": categorias, "servicos": servicos,
            "cidades_com_clinica": [c for c in cidades if c["slug"] in com]}


def versao_assets():
    return hashlib.sha1(b"".join((ROOT / f"static/assets/{f}").read_bytes() for f in ("guia.css", "guia.js"))).hexdigest()[:10]


def gerar(G, render, abs_url):
    """Gera as páginas. Retorna a lista de caminhos para o sitemap."""
    # Sem nenhuma clínica publicada, a busca fica fora do índice e do sitemap (lançamento sem página vazia indexada).
    vazio = not G["clinicas"]
    urls = ["anuncie-sua-clinica"] if vazio else ["guia-pet", "anuncie-sua-clinica"]
    render("guia-pet.html", "guia-pet", noindex=vazio, title="Guia Pet: encontre um veterinário perto de você",
           description="Encontre clínicas veterinárias, hospitais, atendimento 24h e serviços pet em São Bernardo do Campo e no ABC. Busca por cidade, bairro, CEP ou localização.")
    render("anuncie-clinica.html", "anuncie-sua-clinica", title="Anuncie sua clínica no Guia Pet",
           description="Perfil profissional para clínicas veterinárias no Guia Pet do Por Trás do Focinho. Você paga, preenche o formulário e nossa equipe produz e publica após aprovação.")
    for tela, slug, tit in [("assinar", "guia-pet/assinar", "Contratar"), ("assinatura", "guia-pet/assinatura", "Sua assinatura"), ("cadastro", "guia-pet/cadastro", "Cadastro da clínica")]:
        render("guia-app.html", slug, tela=tela, title=tit + " · Guia Pet", description="", noindex=True)

    cats = {c["slug"]: c for c in G["categorias"]}
    por_cidade = {}
    for c in G["clinicas"]:
        por_cidade.setdefault(c["cidade_slug"], []).append(c)
    nomes = {c["slug"]: c for c in G["cidades"]}

    def patro(lista):
        d = [c for c in lista if c.get("destaque")]
        d.sort(key=lambda c: (c.get("plano") != "exclusivo", c.get("posicao_destaque") or 99))
        return d[:3]

    def ld(lista):
        return [{"@type": "ListItem", "position": i + 1, "url": abs_url(c["url"]), "name": c["nome"]} for i, c in enumerate(lista)]

    def pontos(lista):
        return [{"nome": c["nome"], "lat": c["lat"], "lng": c["lng"], "bairro": c.get("bairro"), "cidade": c["cidade"], "url": c["url"]} for c in lista if c.get("lat") is not None]

    for cs, lista in por_cidade.items():
        lista.sort(key=lambda c: c["nome"].lower())
        info = nomes.get(cs) or {"slug": cs, "nome": lista[0]["cidade"], "uf": lista[0]["uf"], "destaque_texto": ""}
        info.setdefault("destaque_texto", "")
        cont = {}
        for c in lista:
            cont[c["categoria"]] = cont.get(c["categoria"], 0) + 1
            if c.get("h24") and c["categoria"] != "24h":
                cont["24h"] = cont.get("24h", 0) + 1
        cat_lista = [{"slug": k, "nome": cats.get(k, {"nome": k})["nome"], "n": n} for k, n in sorted(cont.items(), key=lambda kv: -kv[1])]
        bairros = {}
        for c in lista:
            if c.get("bairro"):
                bairros[c["bairro"]] = bairros.get(c["bairro"], 0) + 1
        base_crumbs = [("Início", "/"), ("Guia Pet", "/guia-pet/")]
        n = len(lista)
        render("guia-regional.html", f"guia-pet/{cs}", cidade=info, cat=None, cats=cat_lista, clinicas=lista, patrocinados=patro(lista),
               bairros=sorted(bairros.items(), key=lambda kv: -kv[1]), pontos=pontos(lista), itens_ld=ld(lista),
               titulo=f"Veterinários em {info['nome']}", lead=f"{n} {'estabelecimento cadastrado e aprovado' if n == 1 else 'estabelecimentos cadastrados e aprovados'} no Guia Pet em {info['nome']}/{info['uf']}.",
               crumbs=None, title=f"Veterinários e serviços pet em {info['nome']}/{info['uf']} · Guia Pet",
               description=f"Clínicas veterinárias e serviços pet em {info['nome']}/{info['uf']} cadastrados no Guia Pet: endereço, horários, WhatsApp e como chegar.")
        urls.append(f"guia-pet/{cs}")
        for k in cat_lista:
            sub = [c for c in lista if c["categoria"] == k["slug"] or (k["slug"] == "24h" and c.get("h24"))]
            if not sub:
                continue
            render("guia-regional.html", f"guia-pet/{cs}/categoria/{k['slug']}", cidade=info, cat=k, cats=cat_lista, clinicas=sub, patrocinados=patro(sub),
                   bairros=[], pontos=pontos(sub), itens_ld=ld(sub), crumbs=None,
                   titulo=f"{k['nome']} em {info['nome']}", lead=f"{len(sub)} {'resultado' if len(sub) == 1 else 'resultados'} no Guia Pet em {info['nome']}/{info['uf']}.",
                   title=f"{k['nome']} em {info['nome']}/{info['uf']} · Guia Pet", description=f"{k['nome']} em {info['nome']}/{info['uf']} cadastrados e aprovados no Guia Pet.")
            urls.append(f"guia-pet/{cs}/categoria/{k['slug']}")
        for c in lista:
            path = c["url"].strip("/")
            render("guia-clinica.html", path, c=c, title=c.get("titulo_seo") or f"{c['nome']} · {c['cidade']}",
                   description=c.get("descricao_seo") or c.get("resumo") or f"{c['nome']} em {c['cidade']}/{c['uf']} no Guia Pet.",
                   og_image=(c["fotos"][0]["url"] if c.get("fotos") else None))
            urls.append(path)
    return urls
