"""Gera static/guia-25-coisas.pdf a partir de content/pages/guia-gratuito.md.

    python tools/gerar_guia_pdf.py

Monta um HTML com a identidade do site (capa, cores, fontes) e imprime em PDF com o Chrome em modo headless.
Rode de novo sempre que o texto do guia mudar. O PDF é o arquivo entregue no e-mail de boas-vindas da newsletter.
"""
import html
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MD = ROOT / "content/pages/guia-gratuito.md"
SAIDA = ROOT / "static/guia-25-coisas.pdf"
CHROMES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]
LOGO = Path(ROOT / "static/assets/favicon.svg").read_text(encoding="utf-8")


def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    return re.sub(r"\*(.+?)\*", r"<i>\1</i>", t)


def secoes():
    corpo = MD.read_text(encoding="utf-8").split("---", 2)[2]
    atual, out = None, []
    for linha in corpo.splitlines():
        if linha.startswith("## "):
            atual = {"titulo": linha[3:].strip(), "itens": []}
            out.append(atual)
        elif atual is not None and (m := re.match(r"^(\d+)\.\s+(.*)", linha)):
            atual["itens"].append((m.group(1), m.group(2)))
    return out


def montar():
    blocos = []
    for s in secoes():
        itens = "".join(f'<li><span class="n">{n}</span><p>{inline(t)}</p></li>' for n, t in s["itens"])
        blocos.append(f'<section><h2>{html.escape(s["titulo"])}</h2><ol>{itens}</ol></section>')
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>25 coisas que seu cachorro gostaria que você entendesse</title>
<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Fraunces:opsz,wght,SOFT@9..144,600..800,100&display=swap" rel="stylesheet">
<style>
@page{{size:A4;margin:16mm 16mm 18mm}}
@page:first{{margin:0}}
*{{box-sizing:border-box}}
body{{margin:0;font:11.5pt/1.55 "Atkinson Hyperlegible",Arial,sans-serif;color:#15252B;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
h1,h2{{font-family:Fraunces,Georgia,serif;font-variation-settings:"SOFT" 100;line-height:1.08;margin:0}}
.capa{{height:297mm;background:#0E3B43;color:#fff;padding:28mm 22mm;display:flex;flex-direction:column;page-break-after:always}}
.capa .marca{{display:flex;align-items:center;gap:12px;font:800 20pt Fraunces,serif}}
.capa .marca svg{{width:54px;height:54px}}
.capa .tag{{margin-top:auto;display:inline-block;background:#F4A62A;color:#2A1D1B;font-weight:700;padding:6px 14px;border-radius:999px;align-self:flex-start}}
.capa h1{{font-size:40pt;margin:18px 0 14px;color:#fff}}
.capa h1 em{{font-style:normal;color:#F4A62A}}
.capa p{{font-size:13pt;color:#CFE3E1;max-width:130mm}}
.capa .rodape{{margin-top:22mm;font-size:10.5pt;color:#A9C7C5}}
.como{{background:#FFF4E0;border-left:5px solid #F4A62A;padding:10px 14px;border-radius:8px;margin:0 0 8mm}}
section{{margin:0 0 7mm;break-inside:auto}}
h2{{font-size:17pt;color:#0E3B43;margin:0 0 4mm;padding-bottom:2mm;border-bottom:2px solid #F4A62A}}
ol{{list-style:none;margin:0;padding:0}}
li{{display:flex;gap:10px;margin:0 0 3.2mm;break-inside:avoid}}
li .n{{flex:0 0 26px;height:26px;border-radius:50%;background:#F2557A;color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center;font-size:10pt;margin-top:1px}}
li p{{margin:0}}
.fim{{margin-top:8mm;padding:12px 16px;background:#0E3B43;color:#fff;border-radius:10px;break-inside:avoid}}
.fim b{{color:#F4A62A}}
.fim a{{color:#fff}}
.aviso{{font-size:9.5pt;color:#53666B;margin-top:5mm}}
</style></head><body>
<div class="capa">
  <div class="marca">{LOGO}<span>Por Trás do Focinho</span></div>
  <span class="tag">Guia gratuito</span>
  <h1>25 coisas que seu cachorro <em>gostaria que você entendesse</em></h1>
  <p>Um guia curto para entender melhor o seu cão. Salve, imprima e compartilhe com a família.</p>
  <div class="rodape">portrasdofocinho.com · youtube.com/@portrasdofocinho</div>
</div>
<div class="como"><b>Como usar este guia:</b> leia com calma, marque os itens que você já faz e escolha dois ou três para começar nesta semana.</div>
{"".join(blocos)}
<div class="fim"><b>Quer ir além em cada item?</b> No site <a href="https://portrasdofocinho.com/">portrasdofocinho.com</a> tem o guia completo de comportamento canino, e no canal
<a href="https://www.youtube.com/@portrasdofocinho">youtube.com/@portrasdofocinho</a> a gente mostra em vídeo. Toda semana, os melhores artigos chegam no seu e-mail.</div>
<p class="aviso">Conteúdo informativo. Não substitui a orientação de um médico-veterinário. © Por Trás do Focinho.</p>
</body></html>"""


def main():
    chrome = next((c for c in CHROMES if Path(c).exists()), None)
    if not chrome:
        sys.exit("Chrome não encontrado: instale o Google Chrome para gerar o PDF.")
    with tempfile.TemporaryDirectory() as tmp:
        pagina = Path(tmp) / "guia.html"
        pagina.write_text(montar(), encoding="utf-8")
        subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--user-data-dir={tmp}/perfil",
                        "--virtual-time-budget=8000", f"--print-to-pdf={SAIDA}", pagina.as_uri()],
                       check=True, capture_output=True)
    print(f"PDF gerado: {SAIDA} ({SAIDA.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
