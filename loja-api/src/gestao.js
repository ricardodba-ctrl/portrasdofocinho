// Painel de gestão (HTML + JS sem dependências), servido em /gestao pela própria API.
export const paginaGestao = () => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Gestão · Por Trás do Focinho</title>
<style>
:root{--teal:#0E3B43;--teal2:#1F6F78;--amber:#F4A62A;--pink:#F2557A;--cream:#FFF6E5;--ink:#15252B;--mute:#53666B;--line:#D7E4E3}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:#F6F8F8}
header{background:var(--teal);color:#fff;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header b{font:700 18px Georgia,serif;margin-right:auto}
nav{display:flex;gap:4px;overflow-x:auto;background:#fff;border-bottom:1px solid var(--line);padding:0 8px}
nav button{border:0;background:none;padding:12px 12px;font:600 14px inherit;cursor:pointer;color:var(--mute);border-bottom:3px solid transparent;white-space:nowrap}
nav button[aria-selected=true]{color:var(--teal);border-color:var(--amber)}
main{padding:16px;max-width:1280px;margin:auto}
.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:16px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
.kpi{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px}.kpi small{color:var(--mute);display:block}.kpi b{font-size:22px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;text-transform:uppercase;color:var(--mute)}
.wrap{overflow-x:auto}
input,select,textarea{font:inherit;padding:7px 9px;border:1px solid #b9c9c8;border-radius:8px;width:100%}
input[type=checkbox]{width:auto}
label{display:block;font-size:13px;color:var(--mute);margin-bottom:8px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px 12px}
.btn{border:0;border-radius:999px;padding:8px 14px;font:700 14px inherit;cursor:pointer;background:var(--amber);color:#2A1D1B}
.btn.sec{background:#E6EEED;color:var(--teal)}.btn.red{background:var(--pink);color:#fff}
.tag{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;background:#E6EEED}
.tag.pago,.tag.em_producao,.tag.enviado,.tag.entregue{background:#DFF3E4;color:#1B5E2B}.tag.aguardando_pagamento{background:#FFF1D6;color:#7A4B00}
.tag.cancelado,.tag.recusado,.tag.expirado,.tag.reembolsado,.tag.reembolso_solicitado{background:#FBE1E7;color:#8A1C3A}
.alerta{background:#FFF1D6;border-left:4px solid var(--amber);padding:8px 12px;border-radius:6px;margin:8px 0}
.msg{min-height:1.5em;font-weight:600}.muted{color:var(--mute);font-size:13px}
dialog{border:0;border-radius:14px;max-width:760px;width:94vw;padding:0}dialog .card{margin:0;border:0}
#login{max-width:360px;margin:12vh auto}
</style></head><body>
<div id="login" class="card" hidden><h2 style="font-family:Georgia,serif;color:var(--teal)">Gestão da loja</h2>
<form id="flogin"><label>Senha <input type="password" id="senha" autocomplete="current-password" required></label><button class="btn">Entrar</button><p class="msg" id="lmsg"></p></form></div>
<div id="app" hidden>
<header><b>Por Trás do Focinho · Gestão</b><span id="integ" class="muted" style="color:#cfe"></span><button class="btn sec" id="sair">Sair</button></header>
<nav role="tablist">${["Indicadores", "Pedidos", "Produtos próprios", "Afiliados", "Fila de espera", "E-mails", "Configurações"].map((t, i) => `<button role="tab" data-tab="${i}" aria-selected="${i === 0}">${t}</button>`).join("")}</nav>
<main id="main"></main></div>
<dialog id="dlg"><div class="card" id="dlgc"></div></dialog>
<script>
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const brl=c=>c==null?"—":"R$ "+(c/100).toFixed(2).replace(".",",").replace(/\\B(?=(\\d{3})+(?!\\d))/g,".");
const reais=c=>c==null?"":(c/100).toFixed(2).replace(".",",");
const pct=v=>v==null?"—":(v*100).toFixed(1).replace(".",",")+"%";
async function api(p,o={}){const r=await fetch("/api/admin/"+p,{...o,headers:{"content-type":"application/json"},body:o.body?JSON.stringify(o.body):undefined});
 if(r.status===401){mostrarLogin();throw new Error("login");}const j=await r.json().catch(()=>({ok:false,erro:"resposta inválida"}));if(!j.ok)throw new Error(j.erro||"erro");return j;}
function mostrarLogin(){$("#app").hidden=true;$("#login").hidden=false;}
$("#flogin").onsubmit=async e=>{e.preventDefault();const r=await fetch("/api/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({senha:$("#senha").value})});
 const j=await r.json();if(j.ok){$("#login").hidden=true;iniciar();}else $("#lmsg").textContent=j.erro;};
$("#sair").onclick=async()=>{await fetch("/api/admin/logout",{method:"POST"});mostrarLogin();};
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-tab]").forEach(x=>x.setAttribute("aria-selected",x===b));abas[b.dataset.tab]();});
const M=()=>$("#main");
const aviso=(el,t,ok)=>{el.textContent=t;el.style.color=ok?"#1B5E2B":"#8A1C3A";};

async function indicadores(){const d=$("#dias")?.value||30;const r=await api("resumo?dias="+d);
 M().innerHTML=\`<div class="card"><label style="max-width:220px">Período <select id="dias">\${[7,30,90,365].map(x=>\`<option \${x==d?"selected":""} value="\${x}">Últimos \${x} dias</option>\`).join("")}</select></label>
 <div class="kpis"><div class="kpi"><small>Vendas pagas</small><b>\${r.vendas}</b></div><div class="kpi"><small>Faturamento</small><b>\${brl(r.faturamento)}</b></div>
 <div class="kpi"><small>Ticket médio</small><b>\${brl(r.ticket_medio)}</b></div><div class="kpi"><small>Margem bruta estimada</small><b>\${brl(r.margem_bruta_estimada)}</b><small>faturamento − frete − custo das peças</small></div>
 <div class="kpi"><small>Conversão visita → venda</small><b>\${pct(r.conversao_visita_venda)}</b></div><div class="kpi"><small>Conversão checkout → venda</small><b>\${pct(r.conversao_checkout_venda)}</b></div>
 <div class="kpi"><small>Pedidos criados</small><b>\${r.pedidos_criados}</b></div><div class="kpi"><small>Fila de espera</small><b>\${r.fila_aguardando}</b></div></div></div>
 <div class="card"><h3>Funil</h3><p>Visualizações de produto \${r.funil.view_item} → carrinho \${r.funil.add_to_cart} → checkout \${r.funil.begin_checkout} → pagos \${r.funil.pedidos_pagos}</p>
 <p class="muted">Contadores próprios, sem dados pessoais. O GA4 traz o detalhe por origem e campanha.</p></div>
 <div class="grid2"><div class="card"><h3>Mais vendidos</h3>\${tab(["Produto","Peças","Receita"],r.mais_vendidos.map(x=>[x.nome,x.pecas,brl(x.receita)]))}</div>
 <div class="card"><h3>Mais acessados</h3>\${tab(["Produto","Visualizações"],r.mais_acessados.map(x=>[x.ref,x.n]))}</div>
 <div class="card"><h3>Cliques em afiliados</h3>\${tab(["Oferta","Cliques"],r.cliques_afiliados.map(x=>[x.ref,x.n]))}</div>
 <div class="card"><h3>Pedidos por status</h3>\${tab(["Status","Pedidos"],r.por_status.map(x=>[x.status,x.n]))}</div></div>\`;
 $("#dias").onchange=indicadores;}
const tab=(h,rows)=>\`<div class="wrap"><table><tr>\${h.map(x=>\`<th>\${esc(x)}</th>\`).join("")}</tr>\${rows.length?rows.map(r=>\`<tr>\${r.map(c=>\`<td>\${esc(c)}</td>\`).join("")}</tr>\`).join(""):\`<tr><td colspan="\${h.length}" class="muted">Sem dados ainda.</td></tr>\`}</table></div>\`;

async function pedidos(){const st=$("#fst")?.value||"";const r=await api("pedidos"+(st?"?status="+st:""));
 const sts=["","aguardando_pagamento","pago","em_producao","enviado","entregue","cancelado","reembolso_solicitado","reembolsado","recusado","expirado"];
 M().innerHTML=\`<div class="card"><div class="grid2"><label>Status <select id="fst">\${sts.map(s=>\`<option \${s===st?"selected":""} value="\${s}">\${s||"Todos"}</option>\`).join("")}</select></label>
 <p><a class="btn sec" href="/api/admin/exportar">Exportar CSV</a></p></div>
 <div class="wrap"><table><tr><th>Pedido</th><th>Status</th><th>Cliente</th><th>Total</th><th>Modalidade</th><th>Criado</th><th></th></tr>
 \${r.pedidos.map(p=>\`<tr><td><b>\${esc(p.codigo)}</b>\${p.alerta?'<br><span class="tag aguardando_pagamento">alerta</span>':""}</td><td><span class="tag \${esc(p.status)}">\${esc(p.status_texto)}</span></td>
 <td>\${esc(p.nome)}<br><span class="muted">\${esc(p.email)}</span></td><td>\${brl(p.total)}</td><td>\${esc(p.modalidade)}\${p.prazo_ate?"<br><span class=muted>até "+esc(p.prazo_ate)+"</span>":""}</td><td>\${esc(p.criado_em)}</td>
 <td><button class="btn sec" data-ped="\${esc(p.codigo)}">Abrir</button></td></tr>\`).join("")||'<tr><td colspan=7 class="muted">Nenhum pedido.</td></tr>'}</table></div></div>\`;
 $("#fst").onchange=pedidos;document.querySelectorAll("[data-ped]").forEach(b=>b.onclick=()=>abrirPedido(b.dataset.ped));}
async function abrirPedido(c){const r=await api("pedidos/"+encodeURIComponent(c));const p=r.pedido,e=p.endereco;
 const prox={pago:["em_producao","enviado"],em_producao:["enviado"],enviado:["entregue"]}[p.status]||[];
 $("#dlgc").innerHTML=\`<h3>Pedido \${esc(p.codigo)} <span class="tag \${esc(p.status)}">\${esc(p.status)}</span></h3>\${p.alerta?\`<div class="alerta">\${esc(p.alerta)}</div>\`:""}
 <p><b>\${esc(p.nome)}</b> · \${esc(p.email)} · \${esc(p.telefone)} · CPF \${esc(p.cpf)}<br>\${esc(e.rua)}, \${esc(e.numero)} \${esc(e.complemento)} · \${esc(e.bairro)} · \${esc(e.cidade)}/\${esc(e.uf)} · CEP \${esc(e.cep)}</p>
 \${tab(["Item","Cor","Tam.","Qtd","Preço"],r.itens.map(i=>[i.nome,i.cor,i.tamanho,i.qtd,brl(i.preco_unit)]))}
 <p>Subtotal \${brl(p.subtotal)} · Frete \${brl(p.frete)} · <b>Total \${brl(p.total)}</b> · Custo estimado \${brl(p.custo_total)}<br>Pagamento: \${esc(p.pagamento_metodo||"—")} \${esc(p.mp_payment_id||"")} · Rastreio: \${esc(p.rastreio||"—")}</p>
 <p class="muted">Origem: \${esc(Object.entries(p.utm).map(([k,v])=>k+"="+v).join(" · ")||"direto")}</p>
 <h4>Histórico</h4>\${tab(["Em","De","Para","Motivo"],r.historico.map(h=>[h.em,h.de||"",h.para,h.motivo]))}
 <h4>Eventos do Mercado Pago</h4>\${tab(["Recebido","Pagamento","Status","Valor"],r.eventos.map(x=>[x.recebido_em,x.pagamento_id,x.status,brl(x.valor)]))}
 <h4>E-mails</h4>\${tab(["Em","Tipo","Status","Erro"],r.emails.map(x=>[x.criado_em,x.tipo,x.status,x.erro]))}
 <div class="grid2" style="margin-top:12px">\${prox.length?\`<label>Novo status <select id="nst">\${prox.map(s=>\`<option>\${s}</option>\`).join("")}</select></label><label>Rastreio (para "enviado") <input id="nrs" value="\${esc(p.rastreio)}"></label>\`:""}</div>
 <p style="display:flex;gap:8px;flex-wrap:wrap">\${prox.length?'<button class="btn" id="bst">Atualizar status</button>':""}
 \${["aguardando_pagamento","pago","em_producao","recusado"].includes(p.status)?\`<button class="btn red" id="bcan">\${p.status==="aguardando_pagamento"||p.status==="recusado"?"Cancelar pedido":"Cancelar e reembolsar"}</button>\`:""}
 <button class="btn sec" id="brc">Reconsultar pagamento</button><button class="btn sec" id="bfe">Fechar</button></p><p class="msg" id="dmsg"></p>\`;
 $("#dlg").showModal();$("#bfe").onclick=()=>$("#dlg").close();
 const acao=async(fn)=>{try{await fn();aviso($("#dmsg"),"Feito.",true);setTimeout(()=>{$("#dlg").close();pedidos();},700);}catch(err){aviso($("#dmsg"),err.message);}};
 if($("#bst"))$("#bst").onclick=()=>acao(()=>api("pedidos/"+c+"/status",{method:"POST",body:{status:$("#nst").value,rastreio:$("#nrs").value}}));
 if($("#bcan"))$("#bcan").onclick=()=>{const m=prompt("Motivo do cancelamento (vai para o histórico):");if(m!==null)acao(()=>api("pedidos/"+c+"/cancelar",{method:"POST",body:{motivo:m}}));};
 $("#brc").onclick=()=>{const id=p.mp_payment_id||prompt("ID do pagamento no Mercado Pago:");if(id)acao(()=>api("pedidos/"+c+"/reconsultar",{method:"POST",body:{payment_id:id}}));};}

async function produtos(){const r=await api("produtos");
 M().innerHTML=\`<div class="card"><p class="muted">Um modelo só pode ser ativado depois que a arte for <b>aprovada</b>. A margem considera as taxas médias (pagamento ~3%, imposto 4%, trocas 3%). Custo = peça + aplicação + embalagem + frete subsidiado.</p></div>\`+
 r.produtos.map(p=>{const taxa=.0999,margem=p.preco*(1-taxa)-p.custo;return \`<div class="card"><h3>\${esc(p.nome)} <span class="muted">\${esc(p.id)}</span>
 \${p.aprovado?'<span class="tag pago">arte aprovada</span>':'<span class="tag aguardando_pagamento">arte aguardando aprovação</span>'} \${p.ativo?'<span class="tag pago">à venda</span>':'<span class="tag">fora de venda</span>'}</h3>
 <form data-prod="\${esc(p.id)}" class="grid2"><label>Preço (R$)<input name="preco" value="\${reais(p.preco)}"></label><label>Custo (R$)<input name="custo" value="\${reais(p.custo)}"></label>
 <label>Margem por peça<input disabled value="\${brl(Math.round(margem))} (\${pct(margem/p.preco)})"></label><label>Prazo pré-venda (dias, máx. 30)<input name="prazo_dias" type="number" min="1" max="30" value="\${p.prazo_dias}"></label>
 <label><input type="checkbox" name="prevenda" \${p.prevenda?"checked":""}> Aceita pré-venda</label><label><input type="checkbox" name="aprovado" \${p.aprovado?"checked":""}> Arte aprovada</label>
 <label><input type="checkbox" name="ativo" \${p.ativo?"checked":""}> À venda</label><label><input type="checkbox" name="destaque" \${p.destaque?"checked":""}> Destaque</label>
 <p><button class="btn">Salvar</button> <span class="msg"></span></p></form>
 <details><summary>Variações (\${p.variantes.length}): estoque e lote</summary>\${\`<div class="wrap"><table><tr><th>SKU</th><th>Pronta entrega</th><th>Limite do lote (vazio = sem limite)</th><th>Vendidos no lote</th><th>Ativa</th><th></th></tr>\${p.variantes.map(v=>\`<tr data-sku="\${esc(v.sku)}"><td>\${esc(v.sku)}</td><td><input name="estoque" type="number" min="0" value="\${v.estoque}"></td><td><input name="limite_prevenda" type="number" min="0" value="\${v.limite_prevenda??""}"></td><td>\${v.vendidos_prevenda}</td><td><input type="checkbox" name="ativo" \${v.ativo?"checked":""}></td><td><button class="btn sec" type="button">Salvar</button></td></tr>\`).join("")}</table></div>\`}</details></div>\`;}).join("");
 document.querySelectorAll("[data-prod]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f);const msg=f.querySelector(".msg");
  try{await api("produtos/"+f.dataset.prod,{method:"PUT",body:{preco:fd.get("preco"),custo:fd.get("custo"),prazo_dias:fd.get("prazo_dias"),prevenda:!!fd.get("prevenda"),aprovado:!!fd.get("aprovado"),ativo:!!fd.get("ativo"),destaque:!!fd.get("destaque")}});aviso(msg,"Salvo.",true);}catch(err){aviso(msg,err.message);}});
 document.querySelectorAll("[data-sku] button").forEach(b=>b.onclick=async()=>{const tr=b.closest("tr");const g=n=>tr.querySelector("[name="+n+"]");
  try{await api("variantes/"+encodeURIComponent(tr.dataset.sku),{method:"PUT",body:{estoque:g("estoque").value,limite_prevenda:g("limite_prevenda").value,ativo:g("ativo").checked}});b.textContent="Salvo";}catch(err){alert(err.message);}});}

const CATS=["cachorros","gatos","alimentacao","brinquedos","camas","passeio","higiene","acessorios","tecnologia","moda"];
async function afiliados(){const r=await api("afiliados");
 M().innerHTML=\`<div class="card"><p class="muted">Preço, preço antigo (desconto) e nota só aparecem no site se forem preenchidos aqui e forem reais; o preço exibido traz a data em que foi conferido. Nunca altere links meli.la existentes sem necessidade.</p><button class="btn" id="novo">Novo afiliado</button> <button class="btn sec" id="pub">Publicar site agora</button> <span class="msg" id="pmsg"></span></div>
 <div class="card wrap"><table><tr><th></th><th>Produto</th><th>Categoria</th><th>Preço</th><th>Comissão</th><th>Status</th><th></th></tr>\${r.afiliados.map(a=>\`<tr><td>\${a.imagem?\`<img src="\${esc(a.imagem)}" width="48" height="48" style="object-fit:cover;border-radius:6px" referrerpolicy="no-referrer" alt="">\`:""}</td>
 <td><b>\${esc(a.nome)}</b><br><span class="muted">\${esc(a.id)} · \${esc(a.loja)}</span></td><td>\${esc(a.categoria)}</td><td>\${brl(a.preco)}\${a.preco_antigo?"<br><s>"+brl(a.preco_antigo)+"</s>":""}\${a.preco_conferido_em?"<br><span class=muted>conferido "+esc(a.preco_conferido_em.slice(0,10))+"</span>":""}</td>
 <td>\${a.comissao_pct!=null?esc(a.comissao_pct)+"%":"—"}</td><td>\${a.ativo?'<span class="tag pago">ativo</span>':'<span class="tag">inativo</span>'}\${a.destaque?' <span class="tag aguardando_pagamento">destaque</span>':""}</td><td><button class="btn sec" data-af="\${esc(a.id)}">Editar</button></td></tr>\`).join("")}</table></div>\`;
 $("#novo").onclick=()=>formAfiliado({});document.querySelectorAll("[data-af]").forEach(b=>b.onclick=()=>formAfiliado(r.afiliados.find(a=>a.id===b.dataset.af)));
 $("#pub").onclick=async()=>{try{const j=await api("publicar",{method:"POST"});aviso($("#pmsg"),j.mensagem,true);}catch(err){aviso($("#pmsg"),err.message);}};}
function formAfiliado(a){const novo=!a.id;
 $("#dlgc").innerHTML=\`<h3>\${novo?"Novo afiliado":"Editar "+esc(a.nome)}</h3><form id="faf" class="grid2">
 \${novo?'<label>ID (sem espaços)<input name="id" required></label>':""}<label>Nome<input name="nome" required value="\${esc(a.nome)}"></label>
 <label>Categoria<select name="categoria">\${CATS.map(c=>\`<option \${c===a.categoria?"selected":""}>\${c}</option>\`).join("")}</select></label><label>Animal<select name="animal">\${["ambos","caes","gatos"].map(c=>\`<option \${c===(a.animal||"ambos")?"selected":""}>\${c}</option>\`).join("")}</select></label><label>Loja<input name="loja" value="\${esc(a.loja||"Mercado Livre")}"></label>
 <label style="grid-column:1/-1">Link de afiliado<input name="link" required value="\${esc(a.link)}"></label><label style="grid-column:1/-1">Foto (URL)<input name="imagem" value="\${esc(a.imagem)}"></label>
 <label style="grid-column:1/-1">Para quem<textarea name="para_quem">\${esc(a.para_quem)}</textarea></label><label style="grid-column:1/-1">Por que ajuda<textarea name="por_que">\${esc(a.por_que)}</textarea></label>
 <label>Preço atual (R$, conferido hoje)<input name="preco" value="\${reais(a.preco)}"></label><label>Preço antigo (R$, só se houver desconto real)<input name="preco_antigo" value="\${reais(a.preco_antigo)}"></label>
 <label>Nota (0–5, só real)<input name="nota" value="\${esc(a.nota??"")}"></label><label>Nº de avaliações<input name="nota_qtd" value="\${esc(a.nota_qtd??"")}"></label>
 <label style="grid-column:1/-1">Fonte da nota (página e data)<input name="nota_fonte" value="\${esc(a.nota_fonte??"")}"></label>
 <label>Comissão (%)<input name="comissao_pct" value="\${esc(a.comissao_pct??"")}"></label><label>Ordem<input name="ordem" type="number" value="\${esc(a.ordem??0)}"></label>
 <label><input type="checkbox" name="destaque" \${a.destaque?"checked":""}> Destaque na home</label><label><input type="checkbox" name="ativo" \${a.ativo!==0?"checked":""}> Ativo</label>
 <p style="grid-column:1/-1"><button class="btn">Salvar</button> <button type="button" class="btn sec" id="bfe">Fechar</button> <span class="msg" id="amsg"></span></p></form>\`;
 $("#dlg").showModal();$("#bfe").onclick=()=>$("#dlg").close();
 $("#faf").onsubmit=async e=>{e.preventDefault();const fd=Object.fromEntries(new FormData(e.target));fd.destaque=!!fd.destaque;fd.ativo=!!fd.ativo;
  try{await api("afiliados"+(novo?"":"/"+encodeURIComponent(a.id)),{method:novo?"POST":"PUT",body:fd});$("#dlg").close();afiliados();}catch(err){aviso($("#amsg"),err.message);}};}

async function fila(){const r=await api("fila");const skus=[...new Set(r.fila.filter(f=>f.status==="aguardando").map(f=>f.sku))];
 M().innerHTML=\`<div class="card"><p class="muted">Fila gratuita para produto esgotado. Não é pré-venda nem reserva. Avise só quando houver disponibilidade real.</p>
 \${skus.map(s=>\`<button class="btn sec" data-av="\${esc(s)}">Avisar fila de \${esc(s)} (\${r.fila.filter(f=>f.sku===s&&f.status==="aguardando").length})</button> \`).join("")}<p class="msg" id="fmsg"></p></div>
 <div class="card">\${tab(["Variação","Nome","E-mail","WhatsApp","Status","Entrou"],r.fila.map(f=>[f.sku,f.nome,f.email,f.whatsapp,f.status,f.criado_em]))}</div>\`;
 document.querySelectorAll("[data-av]").forEach(b=>b.onclick=async()=>{if(!confirm("Enviar o aviso de disponibilidade para a fila de "+b.dataset.av+"?"))return;
  try{const j=await api("fila/avisar",{method:"POST",body:{sku:b.dataset.av}});aviso($("#fmsg"),\`\${j.avisados} de \${j.na_fila} avisados. \${j.observacao}\`,true);}catch(err){aviso($("#fmsg"),err.message);}});}

async function emails(){const r=await api("emails");M().innerHTML=\`<div class="card">\${tab(["Em","Para","Assunto","Status","Erro"],r.emails.map(e=>[e.criado_em,e.para,e.assunto,e.status,e.erro]))}</div>\`;}

async function configuracoes(){const r=await api("config");const c=r.config;
 M().innerHTML=\`<div class="card"><h3>Integrações</h3>\${tab(["Integração","Situação"],Object.entries(r.integracoes))}</div>
 <form class="card grid2" id="fcfg"><h3 style="grid-column:1/-1">Loja</h3><label>Frete fixo (R$) — provisório<input name="frete_fixo" value="\${reais(+c.frete_fixo)}"></label>
 <label>Frete grátis acima de (R$, 0 = desligado)<input name="frete_gratis_acima" value="\${reais(+c.frete_gratis_acima)}"></label><label>Máximo de peças por pedido<input name="max_itens_pedido" type="number" value="\${esc(c.max_itens_pedido)}"></label>
 <label><input type="checkbox" name="prevenda_aberta" \${c.prevenda_aberta==="1"?"checked":""}> Pré-venda aberta (chave geral)</label>
 <p style="grid-column:1/-1"><button class="btn">Salvar</button> <span class="msg" id="cmsg"></span></p></form>\`;
 $("#fcfg").onsubmit=async e=>{e.preventDefault();const fd=Object.fromEntries(new FormData(e.target));fd.prevenda_aberta=!!fd.prevenda_aberta;
  try{await api("config",{method:"PUT",body:fd});aviso($("#cmsg"),"Salvo.",true);}catch(err){aviso($("#cmsg"),err.message);}};}

const abas=[indicadores,pedidos,produtos,afiliados,fila,emails,configuracoes];
async function iniciar(){try{const r=await api("config");$("#app").hidden=false;$("#integ").textContent=r.integracoes.mercado_pago;indicadores();}catch(e){if(e.message!=="login")alert(e.message);}}
iniciar();
</script></body></html>`;
