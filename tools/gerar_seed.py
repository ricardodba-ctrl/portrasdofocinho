#!/usr/bin/env python3
"""Gera loja-api/migrations/0002_catalogo.sql a partir de:
  data/collection.yaml + data/collection-precos.yaml  -> produtos e variantes (aprovado conforme data/collection.yaml; ativo = 0)
  data/products.yaml                                  -> afiliados (links copiados exatamente como estão)
Rode de novo sempre que o catálogo mudar; os INSERTs usam ON CONFLICT para não apagar dados do painel.
"""
from pathlib import Path
import unicodedata
import yaml

ROOT = Path(__file__).resolve().parent.parent
C = yaml.safe_load((ROOT / "data/collection.yaml").read_text(encoding="utf-8"))
PR = yaml.safe_load((ROOT / "data/collection-precos.yaml").read_text(encoding="utf-8"))
AF = yaml.safe_load((ROOT / "data/products.yaml").read_text(encoding="utf-8"))["items"]

q = lambda s: "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"
cent = lambda v: int(round(v * 100))

def produto_sql(ordem, it):
    pr, linhas = PR[it["id"]], []
    linhas.append(
        "INSERT INTO produtos (id, tipo, nome, descricao, preco, custo, prevenda, prazo_dias, aprovado, ativo, destaque, ordem) VALUES "
        f"({q(it['id'])}, {q(it['tipo'])}, {q(it['nome'])}, {q(it['descricao'])}, {cent(pr['preco'])}, {cent(pr['custo'])}, 1, "
        f"{C['defaults']['prazo_dias']}, {1 if it.get('aprovado') else 0}, 0, {1 if it.get('destaque') else 0}, {ordem}) "
        "ON CONFLICT (id) DO UPDATE SET nome = excluded.nome, descricao = excluded.descricao, aprovado = excluded.aprovado;")
    for cor in it["cores"]:
        for tam in it.get("tamanhos", C["defaults"]["tamanhos_adulto"]):
            sku = unicodedata.normalize("NFKD", f"{it['id']}-{cor}-{tam}".lower()).encode("ascii", "ignore").decode()
            linhas.append(f"INSERT INTO variantes (sku, produto_id, cor, tamanho) VALUES ({q(sku)}, {q(it['id'])}, {q(C['colors'][cor]['nome'])}, {q(tam)}) ON CONFLICT (sku) DO NOTHING;")
    return linhas


# Coleção premium Patas que Transformam: migração própria (0003), porque a 0002 já foi aplicada no banco.
patas = ["-- Gerado por tools/gerar_seed.py — coleção premium Patas que Transformam. Entra FORA de venda (ativo = 0) e sem aprovação.", ""]
for ordem, it in enumerate(C["items"]):
    if it.get("colecao") == "patas":
        patas += produto_sql(ordem, it)
(ROOT / "loja-api/migrations/0003_colecao_patas.sql").write_text("\n".join(patas) + "\n", encoding="utf-8")

out = ["-- Gerado por tools/gerar_seed.py — catálogo inicial. Modelos entram FORA de venda (ativo = 0); aprovado vem de data/collection.yaml.", ""]
for ordem, it in enumerate(C["items"]):
    if it.get("colecao") == "patas":
        continue
    pr = PR[it["id"]]
    out.append(
        "INSERT INTO produtos (id, tipo, nome, descricao, preco, custo, prevenda, prazo_dias, aprovado, ativo, destaque, ordem) VALUES "
        f"({q(it['id'])}, {q(it['tipo'])}, {q(it['nome'])}, {q(it['descricao'])}, {cent(pr['preco'])}, {cent(pr['custo'])}, 1, "
        f"{C['defaults']['prazo_dias']}, {1 if it.get('aprovado') else 0}, 0, {1 if it.get('destaque') else 0}, {ordem}) "
        "ON CONFLICT (id) DO UPDATE SET nome = excluded.nome, descricao = excluded.descricao, aprovado = excluded.aprovado;")
    for cor in it["cores"]:
        for tam in it.get("tamanhos", C["defaults"]["tamanhos_adulto"]):
            sku = unicodedata.normalize("NFKD", f"{it['id']}-{cor}-{tam}".lower()).encode("ascii", "ignore").decode()
            out.append(f"INSERT INTO variantes (sku, produto_id, cor, tamanho) VALUES ({q(sku)}, {q(it['id'])}, {q(C['colors'][cor]['nome'])}, {q(tam)}) ON CONFLICT (sku) DO NOTHING;")
out.append("")
for ordem, a in enumerate(AF):
    loja, link = next(iter((a.get("links") or {"Busca": ""}).items()))
    if not link:
        continue
    out.append(
        "INSERT INTO afiliados (id, nome, para_quem, por_que, categoria, animal, loja, link, imagem, ordem, destaque) VALUES "
        f"({q(a['id'])}, {q(a['name'])}, {q(a.get('for', ''))}, {q(a.get('why', ''))}, {q(a.get('categoria', ''))}, {q(a.get('animal', 'ambos'))}, {q(loja)}, {q(link)}, {q(a.get('image', ''))}, {ordem}, {1 if a['id'].startswith('ml-') else 0}) "
        "ON CONFLICT (id) DO NOTHING;")
(ROOT / "loja-api/migrations/0002_catalogo.sql").write_text("\n".join(out) + "\n", encoding="utf-8")
print(f"{len(C['items'])} produtos, {sum(1 for l in out if 'INTO variantes' in l)} variantes, {sum(1 for l in out if 'INTO afiliados' in l)} afiliados")
