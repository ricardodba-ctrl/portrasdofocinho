#!/usr/bin/env python3
"""Precificação da coleção PET LOVER a partir dos custos (data/pricing.yaml).

Preço = custos fixos da peça / (1 - taxas variáveis - margem alvo), arredondado para cima em ,90.
Gera docs/precificacao.md (o cálculo para o dono) e data/collection-precos.yaml (lido pelo build e pelo seed).
"""
import math
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parent.parent
P = yaml.safe_load((ROOT / "data/pricing.yaml").read_text(encoding="utf-8"))
C = yaml.safe_load((ROOT / "data/collection.yaml").read_text(encoding="utf-8"))
brl = lambda v: f"R$ {v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
pct = lambda v: f"{v * 100:.1f}%".replace(".", ",")


def round90(v):
    """Próximo preço terminado em ,90 que seja >= v."""
    p = math.floor(v) + 0.90
    return p if p >= v else p + 1


def calc(item):
    t, tx, pp = item["tipo"], P["taxas"], P["por_peca"]
    linhas = [(f"Peça lisa ({t})", P["base"][t])]
    linhas += [(f"Aplicação: {a.replace('_', ' ')}", P["aplicacao"][a]) for a in P["modelos"][item["id"]]]
    linhas += [("Embalagem, etiqueta e cartão", pp["embalagem"][t]), ("Frete subsidiado pela loja", pp["frete_subsidio"][t])]
    if pp["doacao"]:
        linhas.append(("Doação Patas que Transformam", pp["doacao"]))
    fixo = sum(v for _, v in linhas)
    taxa_pg = tx["mix_pix"] * tx["mp_pix"] + (1 - tx["mix_pix"]) * tx["mp_cartao"]
    var = taxa_pg + tx["imposto"] + tx["perdas_trocas"]
    bruto = fixo / (1 - var - tx["margem_alvo"])
    preco = round90(bruto)
    margem = preco * (1 - var) - fixo
    return dict(linhas=linhas, fixo=fixo, taxa_pg=taxa_pg, var=var, bruto=bruto, preco=preco,
                margem=margem, margem_pct=margem / preco)


def main():
    out, precos = [], {}
    tx = P["taxas"]
    out += ["# Precificação da coleção PET LOVER", "",
            "Gerado por `tools/precificacao.py` a partir de `data/pricing.yaml`. **Custos de peça, aplicação e embalagem são estimativas ainda não cotadas**: troque pelos valores dos fornecedores e rode o script de novo.", "",
            "## Fórmula", "",
            "`preço = custos fixos da peça ÷ (1 − taxas sobre a venda − margem alvo)`, arredondado para cima em ,90.", "",
            f"- Taxa de pagamento média: {pct(tx['mix_pix'])} em PIX a {pct(tx['mp_pix'])} e o resto no cartão a {pct(tx['mp_cartao'])} (Mercado Pago, recebimento na hora).",
            f"- Imposto sobre a venda: {pct(tx['imposto'])} (Simples, faixa inicial; confirmar com o contador).",
            f"- Reserva para trocas e defeitos: {pct(tx['perdas_trocas'])}.",
            f"- Margem de contribuição alvo: {pct(tx['margem_alvo'])} (paga anúncio, fotos, amostras e estrutura).",
            "- Frete: o cliente paga o frete do checkout; a loja ainda absorve a parte indicada por peça (frete subsidiado).", "",
            "## Resumo", "", "| Modelo | Custo fixo | Preço calculado | Preço sugerido | Sobra por peça | Margem |", "|---|---:|---:|---:|---:|---:|"]
    detalhes = []
    for it in C["items"]:
        r = calc(it)
        precos[it["id"]] = {"preco": round(r["preco"], 2), "custo": round(r["fixo"], 2)}
        out.append(f"| {it['nome']} | {brl(r['fixo'])} | {brl(r['bruto'])} | **{brl(r['preco'])}** | {brl(r['margem'])} | {pct(r['margem_pct'])} |")
        detalhes += [f"### {it['nome']}", "", "| Item | Valor |", "|---|---:|"]
        detalhes += [f"| {n} | {brl(v)} |" for n, v in r["linhas"]]
        detalhes += [f"| **Custo fixo da peça** | **{brl(r['fixo'])}** |",
                     f"| Taxas sobre a venda (pagamento {pct(r['taxa_pg'])} + imposto + trocas) | {pct(r['var'])} |",
                     f"| Preço sugerido | {brl(r['preco'])} |",
                     f"| Taxas em reais | {brl(r['preco'] * r['var'])} |",
                     f"| Sobra por peça (margem de contribuição) | {brl(r['margem'])} ({pct(r['margem_pct'])}) |", ""]
    out += ["", "Comparação com o mercado (pesquisa da Coleção 01, 25/11/2026): básicas premium de algodão pima custam cerca de R$ 119,90 e camisetas texturizadas premium R$ 139,90. A pesquisa sugeria R$ 129 a 139 para camisetas bordadas. O preço acima vem dos custos; se você preferir posicionar mais alto, a margem aumenta.", "",
            "## Cálculo por modelo", ""] + detalhes
    (ROOT / "docs/precificacao.md").write_text("\n".join(out) + "\n", encoding="utf-8")
    (ROOT / "data/collection-precos.yaml").write_text(
        "# Gerado por tools/precificacao.py. Não edite à mão: edite data/pricing.yaml.\n" + yaml.safe_dump(precos, allow_unicode=True, sort_keys=False),
        encoding="utf-8")
    for k, v in precos.items():
        print(f"{k:24} custo {v['custo']:7.2f}  preço {v['preco']:7.2f}")


if __name__ == "__main__":
    main()
