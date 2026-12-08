// GUIA PET — painel da equipe (HTML + JS sem dependências), em /gestao/guia. Mesmo login de /gestao.
export const paginaGuia = () => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>Guia Pet · Gestão</title>
<style>
:root{--teal:#0E3B43;--green:#1E8A6E;--mint:#E3F4EE;--amber:#F4A62A;--pink:#F2557A;--ink:#15252B;--mute:#53666B;--line:#D7E4E3}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:#F4F8F7}
header{background:var(--teal);color:#fff;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header b{font:700 18px Georgia,serif;margin-right:auto}header b span{color:#7FE0C2}header a{color:#cfe}
nav{display:flex;gap:2px;overflow-x:auto;background:#fff;border-bottom:1px solid var(--line);padding:0 8px}
nav button{border:0;background:none;padding:12px 11px;font:600 14px inherit;cursor:pointer;color:var(--mute);border-bottom:3px solid transparent;white-space:nowrap}
nav button[aria-selected=true]{color:var(--teal);border-color:var(--green)}
main{padding:16px;max-width:1280px;margin:auto}
.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:16px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.kpi{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px}.kpi small{color:var(--mute);display:block}.kpi b{font-size:22px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:7px 6px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;text-transform:uppercase;color:var(--mute)}.wrap{overflow-x:auto}
input,select,textarea{font:inherit;padding:7px 9px;border:1px solid #b9c9c8;border-radius:8px;width:100%}textarea{min-height:90px}
input[type=checkbox]{width:auto}label{display:block;font-size:13px;color:var(--mute);margin-bottom:8px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 12px}
.btn{border:0;border-radius:999px;padding:8px 14px;font:700 14px inherit;cursor:pointer;background:var(--green);color:#fff;margin:2px}
.btn.sec{background:#E6EEED;color:var(--teal)}.btn.red{background:var(--pink)}.btn.amb{background:var(--amber);color:#2A1D1B}
.tag{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;background:#E6EEED}
.tag.publicado,.tag.ativa,.tag.aprovado,.tag.convertido{background:#DFF3E4;color:#1B5E2B}
.tag.pagamento_pendente,.tag.pendente,.tag.aguardando_dados,.tag.cadastro_recebido,.tag.em_producao,.tag.aguardando_aprovacao{background:#FFF1D6;color:#7A4B00}
.tag.cancelado,.tag.cancelada,.tag.recusada,.tag.recusado,.tag.vencida,.tag.suspenso,.tag.suspensa,.tag.sem_interesse{background:#FBE1E7;color:#8A1C3A}
.alerta{background:#FFF1D6;border-left:4px solid var(--amber);padding:8px 12px;border-radius:6px;margin:8px 0}
.ok{background:var(--mint);border-left:4px solid var(--green);padding:8px 12px;border-radius:6px;margin:8px 0}
.msg{min-height:1.4em;font-weight:600}.muted{color:var(--mute);font-size:13px}
dialog{border:0;border-radius:14px;max-width:980px;width:96vw;padding:0;max-height:92vh}dialog .card{margin:0;border:0}
.fotos{display:flex;flex-wrap:wrap;gap:8px}.fotos figure{margin:0;width:150px;font-size:12px}.fotos img{width:150px;height:110px;object-fit:cover;border-radius:8px;background:#eee}
#login{max-width:360px;margin:12vh auto}
.bar{height:10px;background:#E6EEED;border-radius:9px;overflow:hidden}.bar i{display:block;height:100%;background:var(--green)}
</style></head><body>
<div id="login" class="card" hidden><h2 style="font-family:Georgia,serif;color:var(--teal)">Guia Pet · equipe</h2>
<form id="flogin"><label>Senha do painel <input type="password" id="senha" autocomplete="current-password" required></label><button class="btn">Entrar</button><p class="msg" id="lmsg"></p></form></div>
<div id="app" hidden>
<header><b>Por Trás do Focinho · <span>Guia Pet</span></b><a href="/gestao">Gestão da loja</a><button class="btn sec" id="sair">Sair</button></header>
<nav role="tablist">${["Dashboard", "Clínicas", "Assinaturas", "Comercial", "Geografia", "Prospecção", "Tarefas", "Mensagens", "Logs e config"].map((t, i) => `<button role="tab" data-tab="${i}" aria-selected="${i === 0}">${t}</button>`).join("")}</nav>
<main id="main"></main></div>
<dialog id="dlg"><div class="card" id="dlgc"></div></dialog>
<script>
const $=s=>document.querySelector(s),M=()=>$("#main");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const brl=c=>c==null?"—":"R$ "+(c/100).toFixed(2).replace(".",",").replace(/\\B(?=(\\d{3})+(?!\\d))/g,".");
const reais=c=>c==null?"":(c/100).toFixed(2).replace(".",",");
const tag=(s,t)=>\`<span class="tag \${esc(s)}">\${esc(t||s)}</span>\`;
const tab=(h,rows)=>\`<div class="wrap"><table><tr>\${h.map(x=>\`<th>\${esc(x)}</th>\`).join("")}</tr>\${rows.length?rows.map(r=>\`<tr>\${r.map(c=>\`<td>\${c&&c.html!==undefined?c.html:esc(c)}</td>\`).join("")}</tr>\`).join(""):\`<tr><td colspan="\${h.length}" class="muted">Nada ainda.</td></tr>\`}</table></div>\`;
const H=html=>({html});
async function api(p,o={}){const r=await fetch("/api/admin/guia/"+p,{method:o.method||"GET",headers:o.raw?{"content-type":o.type}:{"content-type":"application/json"},body:o.raw||(o.body?JSON.stringify(o.body):undefined)});
 if(r.status===401){mostrarLogin();throw new Error("login");}const j=await r.json().catch(()=>({ok:false,erro:"resposta inválida"}));if(!j.ok)throw new Error(j.erro||"erro");return j;}
function mostrarLogin(){$("#app").hidden=true;$("#login").hidden=false;}
$("#flogin").onsubmit=async e=>{e.preventDefault();const r=await fetch("/api/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({senha:$("#senha").value})});
 const j=await r.json();if(j.ok){$("#login").hidden=true;iniciar();}else $("#lmsg").textContent=j.erro;};
$("#sair").onclick=async()=>{await fetch("/api/admin/logout",{method:"POST"});mostrarLogin();};
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-tab]").forEach(x=>x.setAttribute("aria-selected",x===b));rodar(abas[b.dataset.tab]);});
const aviso=(el,t,ok)=>{if(!el)return alert(t);el.textContent=t;el.style.color=ok?"#1B5E2B":"#8A1C3A";};
async function rodar(f){try{await f();}catch(e){if(e.message!=="login")M().innerHTML=\`<div class="card alerta">\${esc(e.message)}</div>\`;}}
const dlg=html=>{$("#dlgc").innerHTML=html+'<p><button class="btn sec" onclick="dlg_close()">Fechar</button></p>';$("#dlg").showModal();};
window.dlg_close=()=>$("#dlg").close();
async function publicarSite(){const r=await fetch("/api/admin/publicar",{method:"POST"});const j=await r.json();alert(j.mensagem||j.erro);}

// ---------------- Dashboard
async function dashboard(){const r=await api("resumo");
 const m=r.meta;const pct=(v,t)=>Math.min(100,Math.round(100*v/t));
 M().innerHTML=\`<div class="kpis">
 <div class="kpi"><small>Clínicas (total)</small><b>\${r.clinicas_total}</b></div><div class="kpi"><small>Publicadas</small><b>\${r.publicadas}</b></div>
 <div class="kpi"><small>Em revisão</small><b>\${r.em_revisao}</b><small>recebido, produção, aprovação</small></div><div class="kpi"><small>Aguardando dados</small><b>\${r.aguardando_dados}</b></div>
 <div class="kpi"><small>Assinaturas ativas</small><b>\${r.assinaturas_ativas}</b></div><div class="kpi"><small>Pagamento pendente</small><b>\${r.pendentes}</b></div>
 <div class="kpi"><small>Vencidas (inadimplentes)</small><b>\${r.vencidas}</b></div><div class="kpi"><small>Canceladas</small><b>\${r.canceladas}</b></div>
 <div class="kpi"><small>MRR (ativas)</small><b>\${brl(r.mrr)}</b></div><div class="kpi"><small>Ticket médio</small><b>\${brl(r.ticket_medio)}</b></div>
 <div class="kpi"><small>Receita total recebida</small><b>\${brl(r.receita_total)}</b><small>\${r.pagamentos_aprovados} pagamentos aprovados</small></div><div class="kpi"><small>Receita 30 dias</small><b>\${brl(r.receita_30d)}</b></div>
 <div class="kpi"><small>Tarefas abertas</small><b>\${r.tarefas_abertas}</b></div></div>
 <div class="card"><h3>Meta de validação</h3><p class="muted">Meta do lançamento: \${m.pagantes} pagantes, ticket médio de \${brl(m.ticket)}, cerca de \${brl(m.mrr)} de MRR.</p>
 <p>Pagantes: \${r.assinaturas_ativas} de \${m.pagantes}</p><div class="bar"><i style="width:\${pct(r.assinaturas_ativas,m.pagantes)}%"></i></div>
 <p>MRR: \${brl(r.mrr)} de \${brl(m.mrr)}</p><div class="bar"><i style="width:\${pct(r.mrr,m.mrr)}%"></i></div></div>
 <div class="grid2"><div class="card"><h3>Clínicas por cidade</h3>\${tab(["Cidade","Clínicas","Publicadas"],r.por_cidade.map(x=>[x.cidade+"/"+x.uf,x.n,x.publicadas]))}</div>
 <div class="card"><h3>Distribuição por plano (ativas)</h3>\${tab(["Plano","Assinaturas","MRR"],r.por_plano.map(x=>[x.plano_id,x.n,brl(x.mrr)]))}</div>
 <div class="card"><h3>Status do fluxo</h3>\${tab(["Status","Clínicas"],r.por_status.map(x=>[H(tag(x.status)),x.n]))}</div>
 <div class="card"><h3>Cliques e visualizações (30 dias)</h3>\${tab(["Tipo","Total"],r.metricas_30d.map(x=>[x.tipo,x.n]))}<p class="muted">Cliques são cliques: não são consultas nem clientes conquistados.</p></div></div>\`;}

// ---------------- Clínicas
const STC=["","pagamento_pendente","aguardando_dados","cadastro_recebido","em_producao","aguardando_aprovacao","publicado","suspenso","cancelado","excluido"];
async function clinicas(){const st=$("#fst")?.value||"";const r=await api("clinicas"+(st?"?status="+st:""));
 M().innerHTML=\`<div class="card"><div class="grid2"><label>Status <select id="fst">\${STC.map(s=>\`<option \${s===st?"selected":""} value="\${s}">\${s||"Todos"}</option>\`).join("")}</select></label>
 <p><a class="btn sec" href="/api/admin/guia/exportar?tipo=clinicas">Exportar CSV</a> <button class="btn amb" id="pub">Publicar site agora</button></p></div>
 \${tab(["#","Clínica","Cidade","Status","Assinatura","Plano",""],r.clinicas.map(c=>[c.id,H(\`<b>\${esc(c.perfil_nome||c.nome_fantasia||c.clinica_nome)}</b><br><span class=muted>\${esc(c.email||"")}</span>\`),
  (c.bairro?c.bairro+", ":"")+c.cidade+"/"+c.uf,H(tag(c.status,c.status_texto)),H(tag(c.astatus||"",c.astatus_texto)+(c.pago_ate?"<br><span class=muted>pago até "+esc(c.pago_ate)+"</span>":"")),c.plano_id,
  H(\`<button class="btn sec" data-c="\${c.id}">Abrir</button>\`)]))}</div>\`;
 $("#fst").onchange=()=>rodar(clinicas);$("#pub").onclick=publicarSite;document.querySelectorAll("[data-c]").forEach(b=>b.onclick=()=>rodar(()=>abrirClinica(b.dataset.c)));}

async function abrirClinica(id){const r=await api("clinicas/"+id);const c=r.clinica,p=c.perfil,d=c.dados,a=r.assinatura;
 const hor=p.horarios||{};const v=(k,x)=>esc(x??"");
 dlg(\`<h2 style="margin-top:0">\${esc(p.nome||d.nome_fantasia||"Clínica #"+c.id)} \${tag(c.status,c.status_texto)}</h2>
 \${c.url&&c.status==="publicado"?\`<p><a href="\${esc(c.url)}" target="_blank" rel="noopener">\${esc(c.url)}</a></p>\`:""}
 \${r.faltando_publicar.length?\`<div class="alerta"><b>Falta para publicar:</b> \${esc(r.faltando_publicar.join("; "))}</div>\`:\`<div class="ok">Pronta para publicar após aprovação.</div>\`}
 \${c.perfil_avisos.length?\`<div class="alerta"><b>Avisos da geração do perfil (revisão humana):</b><ul>\${c.perfil_avisos.map(x=>"<li>"+esc(x)+"</li>").join("")}</ul></div>\`:""}
 <p><b>Fluxo:</b> \${c.transicoes.map(t=>\`<button class="btn \${t==="cancelado"?"red":t==="publicado"?"":"sec"}" data-st="\${t}">\${t==="publicado"?"Aprovar e publicar":t==="em_producao"&&c.status==="aguardando_aprovacao"?"Reprovar (voltar p/ produção)":t==="suspenso"?"Despublicar/suspender":t}</button>\`).join("")||"<span class=muted>sem ações</span>"}
 <button class="btn amb" id="gerar">GERAR PERFIL DA CLÍNICA</button></p><p class="msg" id="cmsg"></p>
 <details open><summary><b>Perfil público (editável)</b></summary><div class="grid2">
 <label>Nome <input id="p_nome" value="\${v(0,p.nome)}"></label><label>Título SEO (até 60) <input id="p_titulo_seo" value="\${v(0,p.titulo_seo)}"></label>
 <label>Descrição SEO (até 155) <input id="p_descricao_seo" value="\${v(0,p.descricao_seo)}"></label><label>Resumo (card) <input id="p_resumo" value="\${v(0,p.resumo)}"></label>
 <label>Endereço <input id="p_endereco" value="\${v(0,p.endereco)}"></label><label>CEP <input id="p_cep" value="\${v(0,p.cep)}"></label>
 <label>Telefone <input id="p_telefone" value="\${v(0,p.telefone)}"></label><label>WhatsApp (só dígitos, com DDD) <input id="p_whatsapp" value="\${v(0,p.whatsapp)}"></label>
 <label>Site <input id="p_site" value="\${v(0,p.site)}"></label><label>Instagram (@) <input id="p_instagram" value="\${v(0,p.instagram)}"></label><label>Facebook <input id="p_facebook" value="\${v(0,p.facebook)}"></label>
 <label>Responsável técnico <input id="p_rt" value="\${v(0,p.rt)}"></label><label>CRMV <input id="p_crmv" value="\${v(0,p.crmv)}"></label>
 \${["seg_sex","sab","dom","feriados"].map(k=>\`<label>Horário \${k} <input id="h_\${k}" value="\${v(0,hor[k])}"></label>\`).join("")}
 <label><input type="checkbox" id="p_h24" \${p.h24?"checked":""}> 24h (confirmado pela equipe)</label><label><input type="checkbox" id="p_emergencia" \${p.emergencia?"checked":""}> Emergência</label>
 </div><label>Serviços (um por linha) <textarea id="p_servicos">\${esc((p.servicos||[]).join("\\n"))}</textarea></label>
 <label>Especialidades (um por linha) <textarea id="p_especialidades">\${esc((p.especialidades||[]).join("\\n"))}</textarea></label>
 <label>Descrição <textarea id="p_descricao" style="min-height:160px">\${esc(p.descricao)}</textarea></label>
 <div class="grid2"><label>Cidade <input id="c_cidade" value="\${v(0,c.cidade)}"></label><label>UF <input id="c_uf" value="\${v(0,c.uf)}"></label><label>Bairro <input id="c_bairro" value="\${v(0,c.bairro)}"></label>
 <label>Slug da página <input id="c_slug" value="\${v(0,c.slug)}"></label><label>Latitude <input id="c_lat" value="\${v(0,c.lat)}" placeholder="-23.69"></label><label>Longitude <input id="c_lng" value="\${v(0,c.lng)}" placeholder="-46.56"></label>
 <label>Categoria <input id="c_categoria" value="\${v(0,c.categoria)}"></label><label>Posição no bloco Patrocinado (0 = não) <input id="c_pos" type="number" min="0" value="\${c.posicao_destaque}"></label>
 <label><input type="checkbox" id="c_reg" \${c.destaque_regional?"checked":""}> Destaque regional</label><label><input type="checkbox" id="c_crmv" \${c.crmv_verificado?"checked":""}> CRMV verificado no site do CRMV</label></div>
 <p class="muted">Coordenadas: no Google Maps, clique com o botão direito no endereço e copie os números.</p>
 <button class="btn" id="salvar">Salvar alterações</button></details>
 <details><summary><b>Dados do formulário (privados)</b></summary>\${r.faltando_cadastro.length?\`<div class="alerta">Formulário incompleto: \${esc(r.faltando_cadastro.join("; "))}</div>\`:""}
 <pre style="white-space:pre-wrap;font-size:13px;background:#F4F8F7;padding:8px;border-radius:8px">\${esc(JSON.stringify(d,null,2))}</pre></details>
 <details open><summary><b>Fotos (\${r.fotos.length} de \${r.plano?r.plano.max_fotos:"?"})</b></summary><div class="fotos">\${r.fotos.map(f=>\`<figure><img src="\${f.url}" alt=""><figcaption>\${esc(f.tipo)} \${f.capa?"· capa":""} \${f.publica?"":"· oculta"}<br>
 <button class="btn sec" data-fc="\${f.id}">Capa</button><button class="btn sec" data-fp="\${f.id}" data-v="\${f.publica?0:1}">\${f.publica?"Ocultar":"Mostrar"}</button><button class="btn red" data-fd="\${f.id}">Apagar</button></figcaption></figure>\`).join("")||"<span class=muted>Sem fotos.</span>"}</div>
 <p><label>Enviar/trocar foto (JPG, PNG ou WebP até 5 MB) <select id="ftipo"><option>fachada</option><option>recepcao</option><option>interno</option><option>equipe</option><option>logo</option><option>outra</option></select><input type="file" id="ffile" accept="image/jpeg,image/png,image/webp"></label></p></details>
 \${a?\`<details><summary><b>Assinatura \${esc(a.codigo)}</b> \${tag(a.status,a.status_texto)}</summary><p>Plano <b>\${esc(a.plano_id)}</b> · \${brl(a.preco)}/mês · \${esc(a.metodo)} · pago até \${esc(a.pago_ate||"—")}</p>
 <p class="muted">Link do formulário: <input readonly value="\${esc(a.link_formulario)}"></p>
 <p><label>Trocar plano <select id="nplano"><option value="presenca">Presença</option><option value="destaque">Destaque</option><option value="exclusivo">Exclusivo</option></select></label><button class="btn sec" id="tplano">Trocar plano</button>
 <button class="btn sec" data-re="pagamento_aprovado">Reenviar link do formulário</button><button class="btn sec" data-re="publicado">Reenviar aviso de publicação</button></p>
 \${tab(["Pagamento","Status","Valor","Quando"],r.pagamentos.map(x=>[x.mp_payment_id,H(tag(x.status)),brl(x.valor),x.criado_em]))}</details>\`:""}
 <details><summary><b>Métricas (30 dias)</b></summary>\${tab(["Tipo","Origem","Total"],r.metricas_30d.map(x=>[x.tipo,x.origem,x.n]))}<p class="muted">Cliques não são consultas nem clientes conquistados.</p></details>
 <details><summary><b>Histórico</b></summary>\${tab(["Quando","De","Para","Motivo","Por"],r.historico.map(h=>[h.em,h.de||"",h.para||"",h.motivo,h.por]))}</details>
 \${["cancelado","suspenso"].includes(c.status)?'<p><button class="btn red" id="excluir">Excluir dados (retenção: mantém só o registro financeiro)</button></p>':""}\`);
 const m=$("#cmsg");
 document.querySelectorAll("[data-st]").forEach(b=>b.onclick=async()=>{const para=b.dataset.st;let body={para};
  if(para==="publicado"){if(!confirm("Confirma que a equipe revisou o perfil, as fotos, o CRMV e as regras de publicidade, e APROVA a publicação?"))return;body.aprovado=true;}
  if(para==="cancelado"&&!confirm("Cancelar o fluxo desta clínica? (A assinatura é cancelada na aba Assinaturas.)"))return;
  if(para!=="publicado")body.motivo=prompt("Motivo (opcional):")||"";
  try{const j=await api("clinicas/"+id+"/status",{method:"POST",body});aviso(m,"Status: "+j.status+(j.publicar_site?" · clique em Publicar site agora (ou aguarde o build diário).":""),true);setTimeout(()=>rodar(()=>abrirClinica(id)),900);}catch(e){aviso(m,e.message);}});
 $("#gerar").onclick=async()=>{aviso(m,"Gerando…",true);try{await api("clinicas/"+id+"/gerar-perfil",{method:"POST",body:{}});rodar(()=>abrirClinica(id));}catch(e){aviso(m,e.message);}};
 $("#salvar").onclick=async()=>{const g=k=>$("#"+k).value;const perfil={};["nome","titulo_seo","descricao_seo","resumo","endereco","cep","telefone","whatsapp","site","instagram","facebook","rt","crmv","descricao"].forEach(k=>perfil[k]=g("p_"+k));
  perfil.servicos=g("p_servicos").split("\\n");perfil.especialidades=g("p_especialidades").split("\\n");perfil.h24=$("#p_h24").checked;perfil.emergencia=$("#p_emergencia").checked;
  perfil.horarios=Object.fromEntries(["seg_sex","sab","dom","feriados"].map(k=>[k,g("h_"+k)]));
  try{await api("clinicas/"+id,{method:"PUT",body:{perfil,cidade:g("c_cidade"),uf:g("c_uf"),bairro:g("c_bairro"),slug:g("c_slug"),lat:g("c_lat"),lng:g("c_lng"),categoria:g("c_categoria"),posicao_destaque:g("c_pos"),destaque_regional:$("#c_reg").checked,crmv_verificado:$("#c_crmv").checked}});aviso(m,"Salvo.",true);setTimeout(()=>rodar(()=>abrirClinica(id)),600);}catch(e){aviso(m,e.message);}};
 $("#ffile").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{await api("clinicas/"+id+"/fotos?tipo="+$("#ftipo").value,{method:"POST",raw:f,type:f.type});rodar(()=>abrirClinica(id));}catch(x){aviso(m,x.message);}};
 document.querySelectorAll("[data-fc]").forEach(b=>b.onclick=async()=>{await api("fotos/"+b.dataset.fc,{method:"PUT",body:{capa:true}});rodar(()=>abrirClinica(id));});
 document.querySelectorAll("[data-fp]").forEach(b=>b.onclick=async()=>{await api("fotos/"+b.dataset.fp,{method:"PUT",body:{publica:b.dataset.v==="1"}});rodar(()=>abrirClinica(id));});
 document.querySelectorAll("[data-fd]").forEach(b=>b.onclick=async()=>{if(confirm("Apagar a foto?")){await api("fotos/"+b.dataset.fd,{method:"DELETE"});rodar(()=>abrirClinica(id));}});
 document.querySelectorAll("[data-re]").forEach(b=>b.onclick=async()=>{try{const j=await api("clinicas/"+id+"/reenviar",{method:"POST",body:{modelo:b.dataset.re}});aviso(m,"E-mail: "+j.status,j.status==="enviado");}catch(e){aviso(m,e.message);}});
 if($("#tplano"))$("#tplano").onclick=async()=>{if(!confirm("Trocar o plano e o valor das próximas cobranças? Combine antes com o cliente."))return;try{const j=await api("clinicas/"+id+"/plano",{method:"POST",body:{plano_id:$("#nplano").value}});aviso(m,j.aviso,true);}catch(e){aviso(m,e.message);}};
 if($("#excluir"))$("#excluir").onclick=async()=>{if(!confirm("Apagar dados, perfil e fotos desta clínica? Não dá para desfazer."))return;try{await api("clinicas/"+id,{method:"DELETE"});dlg_close();rodar(clinicas);}catch(e){aviso(m,e.message);}};}

// ---------------- Assinaturas
async function assinaturas(){const st=$("#ast")?.value||"";const r=await api("assinaturas"+(st?"?status="+st:""));
 M().innerHTML=\`<div class="card"><div class="grid2"><label>Status <select id="ast">\${["","pendente","ativa","vencida","suspensa","cancelada","recusada"].map(s=>\`<option \${s===st?"selected":""} value="\${s}">\${s||"Todas"}</option>\`).join("")}</select></label>
 <p><a class="btn sec" href="/api/admin/guia/exportar?tipo=assinaturas">Exportar assinaturas</a> <a class="btn sec" href="/api/admin/guia/exportar?tipo=pagamentos">Exportar pagamentos</a></p></div>
 \${tab(["Código","Clínica","Plano","Valor","Método","Status","Pago até","Cobranças",""],r.assinaturas.map(a=>[a.codigo,H(\`\${esc(a.clinica_nome)}<br><span class=muted>\${esc(a.email)}</span>\`),a.plano_id,brl(a.preco)+(a.cupom?" ("+a.cupom+")":""),a.metodo,H(tag(a.status,a.status_texto)),a.pago_ate||"—",a.cobrancas_aprovadas,H(\`<button class="btn sec" data-a="\${esc(a.codigo)}">Abrir</button>\`)]))}</div>\`;
 $("#ast").onchange=()=>rodar(assinaturas);document.querySelectorAll("[data-a]").forEach(b=>b.onclick=()=>rodar(()=>abrirAssinatura(b.dataset.a)));}
async function abrirAssinatura(cod){const r=await api("assinaturas/"+encodeURIComponent(cod));const a=r.assinatura;
 dlg(\`<h2 style="margin-top:0">\${esc(a.codigo)} \${tag(a.status,a.status_texto)}</h2><p>\${esc(a.clinica_nome)} · \${esc(a.nome)} · \${esc(a.email)} · \${esc(a.telefone)}</p>
 <p>Plano \${esc(a.plano_id)} · \${brl(a.preco)}/mês (cheio \${brl(a.preco_cheio)}) · \${esc(a.metodo)} · Mercado Pago: \${esc(a.mp_preapproval_id||"—")} (\${esc(a.mp_status||"—")}) · pago até \${esc(a.pago_ate||"—")}</p>
 <p class="muted">Área do cliente: <input readonly value="\${esc(a.assinatura)}"></p>
 <p><button class="btn sec" id="recons">Reconsultar no Mercado Pago</button><button class="btn sec" id="susp">Suspender</button><button class="btn sec" id="reat">Reativar</button><button class="btn red" id="canc">Cancelar assinatura</button></p><p class="msg" id="amsg"></p>
 <h3>Pagamentos</h3>\${tab(["ID","Status","MP","Valor","Método","Quando"],r.pagamentos.map(x=>[x.mp_payment_id,H(tag(x.status)),x.status_mp+(x.detalhe?" · "+x.detalhe:""),brl(x.valor),x.metodo,x.criado_em]))}
 <h3>Histórico</h3>\${tab(["Quando","De","Para","Motivo","Por"],r.historico.map(h=>[h.em,h.de||"",h.para||"",h.motivo,h.por]))}
 <h3>E-mails</h3>\${tab(["Quando","Tipo","Status"],r.emails.map(e=>[e.criado_em,e.tipo,e.status+(e.erro?" · "+e.erro:"")]))}\`);
 const m=$("#amsg");const acao=async(x,body={})=>{try{await api("assinaturas/"+encodeURIComponent(cod)+"/"+x,{method:"POST",body});aviso(m,"Feito.",true);setTimeout(()=>rodar(()=>abrirAssinatura(cod)),700);}catch(e){aviso(m,e.message);}};
 $("#recons").onclick=()=>{const pid=prompt("ID de um pagamento (opcional; vazio = consultar a assinatura):")||"";acao("reconsultar",pid?{payment_id:pid}:{});};
 $("#susp").onclick=()=>confirm("Suspender a cobrança e tirar o perfil do ar?")&&acao("suspender",{motivo:prompt("Motivo:")||""});
 $("#reat").onclick=()=>confirm("Reativar a cobrança?")&&acao("reativar");
 $("#canc").onclick=()=>confirm("Cancelar a assinatura no Mercado Pago? Não haverá novas cobranças.")&&acao("cancelar",{motivo:prompt("Motivo:")||""});}

// ---------------- Comercial
async function comercial(){const [p,c,cv]=await Promise.all([api("planos"),api("cupons"),api("conversoes")]);
 M().innerHTML=\`<div class="card"><h3>Planos</h3><p class="muted">Novo preço vale para novas assinaturas. Benefícios: um por linha. Não prometa clientes nem faturamento.</p>
 \${p.planos.map(x=>\`<div class="card"><div class="grid2"><label>Nome <input id="pn_\${x.id}" value="\${esc(x.nome)}"></label><label>Preço (R$) <input id="pp_\${x.id}" value="\${reais(x.preco)}"></label>
 <label>Máx. fotos <input id="pf_\${x.id}" type="number" value="\${x.max_fotos}"></label><label><input type="checkbox" id="pd_\${x.id}" \${x.destaque_busca?"checked":""}> Bloco Patrocinado</label>
 <label><input type="checkbox" id="pr_\${x.id}" \${x.recomendado?"checked":""}> Recomendado</label><label><input type="checkbox" id="pa_\${x.id}" \${x.ativo?"checked":""}> Ativo</label></div>
 <label>Benefícios <textarea id="pb_\${x.id}">\${esc(x.beneficios.join("\\n"))}</textarea></label><button class="btn" data-pl="\${x.id}">Salvar \${esc(x.nome)}</button></div>\`).join("")}<p class="msg" id="pmsg"></p></div>
 <div class="card"><h3>Cupons e campanhas</h3>\${tab(["Código","Desconto","Meses","Planos","Campanha","Validade","Usos","Ativo"],c.cupons.map(x=>[x.codigo,x.tipo==="pct"?x.valor+"%":brl(x.valor),x.meses||"sempre",x.planos||"todos",x.campanha,x.validade||"—",x.usos+(x.usos_max!=null?"/"+x.usos_max:""),H(\`<button class="btn sec" data-cu="\${esc(x.codigo)}" data-at="\${x.ativo?0:1}">\${x.ativo?"Desativar":"Ativar"}</button>\`)]))}
 <h4>Novo cupom</h4><div class="grid2"><label>Código <input id="cu_codigo" placeholder="ABC10"></label><label>Tipo <select id="cu_tipo"><option value="pct">% de desconto</option><option value="valor">R$ de desconto</option></select></label>
 <label>Valor <input id="cu_valor" placeholder="10"></label><label>Meses com desconto (0 = sempre) <input id="cu_meses" type="number" value="3"></label><label>Planos (vazio = todos) <input id="cu_planos" placeholder="destaque,exclusivo"></label>
 <label>Campanha <input id="cu_campanha" placeholder="lançamento ABC"></label><label>Validade <input id="cu_validade" type="date"></label><label>Usos máx. <input id="cu_usos" type="number"></label></div><button class="btn" id="cu_novo">Criar cupom</button><p class="msg" id="cmsg2"></p></div>
 <div class="grid2"><div class="card"><h3>Conversões por cupom/campanha</h3>\${tab(["Cupom","Campanha","Iniciadas","Pagantes"],cv.por_cupom.map(x=>[x.cupom,x.campanha,x.assinaturas,x.pagantes]))}</div>
 <div class="card"><h3>Conversões por origem (UTM)</h3>\${tab(["Origem","Campanha","Iniciadas","Pagantes"],cv.por_origem.map(x=>[x.origem,x.campanha,x.assinaturas,x.pagantes]))}</div>
 <div class="card"><h3>Por plano</h3>\${tab(["Plano","Iniciadas","Pagantes"],cv.por_plano.map(x=>[x.plano_id,x.iniciadas,x.pagantes]))}<p>Leads: \${cv.leads.total||0} · convertidos: \${cv.leads.convertidos||0}</p>
 <p><a class="btn sec" href="/api/admin/guia/exportar?tipo=leads">Exportar leads</a></p></div></div>\`;
 document.querySelectorAll("[data-pl]").forEach(b=>b.onclick=async()=>{const i=b.dataset.pl;try{const j=await api("planos/"+i,{method:"PUT",body:{nome:$("#pn_"+i).value,preco:$("#pp_"+i).value,max_fotos:$("#pf_"+i).value,destaque_busca:$("#pd_"+i).checked,recomendado:$("#pr_"+i).checked,ativo:$("#pa_"+i).checked,beneficios:$("#pb_"+i).value.split("\\n")}});aviso($("#pmsg"),"Salvo. "+(j.aviso||""),true);}catch(e){aviso($("#pmsg"),e.message);}});
 document.querySelectorAll("[data-cu]").forEach(b=>b.onclick=async()=>{const x=c.cupons.find(y=>y.codigo===b.dataset.cu);await api("cupons/"+encodeURIComponent(x.codigo),{method:"PUT",body:{...x,valor:x.tipo==="valor"?reais(x.valor):x.valor,ativo:b.dataset.at==="1"}});rodar(comercial);});
 $("#cu_novo").onclick=async()=>{try{await api("cupons",{method:"POST",body:{codigo:$("#cu_codigo").value,tipo:$("#cu_tipo").value,valor:$("#cu_valor").value,meses:$("#cu_meses").value,planos:$("#cu_planos").value,campanha:$("#cu_campanha").value,validade:$("#cu_validade").value,usos_max:$("#cu_usos").value}});rodar(comercial);}catch(e){aviso($("#cmsg2"),e.message);}};}

// ---------------- Geografia
async function geografia(){const r=await api("cidades");
 M().innerHTML=\`<div class="card"><h3>Cidades</h3><p class="muted">Páginas regionais só são geradas quando a cidade tem clínica publicada. Nunca há página vazia.</p>
 \${tab(["Cidade","UF","Região","Prioridade","Publicadas","Ativa",""],r.cidades.map(x=>[x.nome,x.uf,x.regiao,x.prioridade,x.publicadas,x.ativa?"sim":"não",H(\`<button class="btn sec" data-ci="\${esc(x.slug)}">Editar</button>\`)]))}
 <h4>Adicionar cidade</h4><div class="grid2"><label>Nome <input id="ci_nome"></label><label>UF <input id="ci_uf" maxlength="2"></label><label>Região <input id="ci_regiao" placeholder="ABC"></label><label>Prioridade <input id="ci_pri" type="number" value="10"></label></div>
 <label>Texto de destaque regional (opcional, factual) <input id="ci_txt"></label><button class="btn" id="ci_novo">Salvar cidade</button><p class="msg" id="gmsg"></p></div>
 <div class="grid2"><div class="card"><h3>Categorias</h3>\${tab(["Categoria","Prioridade","Publicadas","Ativa",""],r.categorias.map(x=>[x.nome,x.prioridade,x.publicadas,x.ativa?"sim":"não",H(\`<button class="btn sec" data-ca="\${esc(x.slug)}" data-n="\${esc(x.nome)}" data-p="\${x.prioridade}" data-a="\${x.ativa?0:1}">\${x.ativa?"Desativar":"Ativar"}</button>\`)]))}</div>
 <div class="card"><h3>Bairros com clínicas publicadas</h3>\${tab(["Cidade","Bairro","Clínicas"],r.bairros.map(x=>[x.cidade,x.bairro,x.n]))}<p class="muted">Destaques regionais: marque "Destaque regional" na clínica (plano Exclusivo).</p></div></div>\`;
 const salvar=async(slug,body)=>{try{await api("cidades"+(slug?"/"+slug:""),{method:slug?"PUT":"POST",body});rodar(geografia);}catch(e){aviso($("#gmsg"),e.message);}};
 $("#ci_novo").onclick=()=>salvar(null,{nome:$("#ci_nome").value,uf:$("#ci_uf").value,regiao:$("#ci_regiao").value,prioridade:$("#ci_pri").value,destaque_texto:$("#ci_txt").value});
 document.querySelectorAll("[data-ci]").forEach(b=>b.onclick=()=>{const x=r.cidades.find(y=>y.slug===b.dataset.ci);$("#ci_nome").value=x.nome;$("#ci_uf").value=x.uf;$("#ci_regiao").value=x.regiao;$("#ci_pri").value=x.prioridade;$("#ci_txt").value=x.destaque_texto;
  $("#ci_novo").onclick=()=>salvar(x.slug,{nome:$("#ci_nome").value,uf:$("#ci_uf").value,regiao:$("#ci_regiao").value,prioridade:$("#ci_pri").value,destaque_texto:$("#ci_txt").value,ativa:confirm("Cidade ativa? (OK = sim)")});});
 document.querySelectorAll("[data-ca]").forEach(b=>b.onclick=async()=>{await api("categorias/"+b.dataset.ca,{method:"PUT",body:{nome:b.dataset.n,prioridade:b.dataset.p,ativa:b.dataset.a==="1"}});rodar(geografia);});}

// ---------------- Prospecção
const LST=["novo","primeiro_contato","aguardando_retorno","interessado","proposta_enviada","negociacao","convertido","sem_interesse"];
async function prospeccao(){const st=$("#lst")?.value||"";const r=await api("leads"+(st?"?status="+st:""));
 M().innerHTML=\`<div class="card"><div class="alerta">Sem envio em massa: cada contato é individual, registrado e respeita quem pede para não ser procurado. Registre a origem de cada contato.</div>
 <div class="grid2"><label>Status <select id="lst">\${["",...LST].map(s=>\`<option \${s===st?"selected":""} value="\${s}">\${s||"Todos"}</option>\`).join("")}</select></label></div>
 \${tab(["Estabelecimento","Cidade","Contato","Status",""],r.leads.map(l=>[H(\`<b>\${esc(l.nome)}</b>\${l.nao_contatar?" <span class='tag cancelado'>não contatar</span>":""}\`),l.cidade+(l.bairro?" · "+l.bairro:""),[l.contato,l.whatsapp||l.telefone,l.email].filter(Boolean).join(" · "),H(tag(l.status)),H(\`<button class="btn sec" data-l="\${l.id}">Abrir</button>\`)]))}
 <h3>Novo lead</h3><div class="grid2">\${["nome","cidade","bairro","telefone","whatsapp","email","site","instagram","contato","origem"].map(k=>\`<label>\${k} <input id="l_\${k}"></label>\`).join("")}</div>
 <label>Observações <textarea id="l_obs"></textarea></label><button class="btn" id="l_novo">Adicionar lead</button><p class="msg" id="lmsg2"></p></div>\`;
 $("#lst").onchange=()=>rodar(prospeccao);document.querySelectorAll("[data-l]").forEach(b=>b.onclick=()=>rodar(()=>abrirLead(b.dataset.l)));
 $("#l_novo").onclick=async()=>{const body={};["nome","cidade","bairro","telefone","whatsapp","email","site","instagram","contato","origem","obs"].forEach(k=>body[k]=$("#l_"+k).value);try{await api("leads",{method:"POST",body});rodar(prospeccao);}catch(e){aviso($("#lmsg2"),e.message);}};}
async function abrirLead(id){const r=await api("leads/"+id);const l=r.lead;
 dlg(\`<h2 style="margin-top:0">\${esc(l.nome)} \${tag(l.status)}</h2>
 <p>\${r.whatsapp_link?\`<a class="btn" href="\${esc(r.whatsapp_link)}" target="_blank" rel="noopener">Abrir WhatsApp com o modelo</a>\`:""} \${r.email_link?\`<a class="btn sec" href="\${esc(r.email_link)}">Abrir e-mail com o modelo</a>\`:""}</p>
 <div class="grid2">\${["nome","cidade","bairro","telefone","whatsapp","email","site","instagram","contato","origem"].map(k=>\`<label>\${k} <input id="e_\${k}" value="\${esc(l[k])}"></label>\`).join("")}
 <label>Status <select id="e_status">\${LST.map(s=>\`<option \${s===l.status?"selected":""}>\${s}</option>\`).join("")}</select></label><label><input type="checkbox" id="e_nc" \${l.nao_contatar?"checked":""}> Pediu para não ser contatado</label></div>
 <label>Observações <textarea id="e_obs">\${esc(l.obs)}</textarea></label><button class="btn" id="e_salvar">Salvar</button><button class="btn red" id="e_del">Apagar lead (LGPD)</button>
 <h3>Registrar contato</h3><div class="grid2"><label>Canal <select id="k_canal"><option>whatsapp</option><option>email</option><option>telefone</option><option>presencial</option><option>instagram</option></select></label>
 <label>Retornar em <input type="date" id="k_ret"></label></div><label>Nota <input id="k_nota"></label><button class="btn sec" id="k_ok">Registrar contato</button><p class="msg" id="emsg"></p>
 <h3>Histórico</h3>\${tab(["Quando","Canal","Nota"],r.contatos.map(x=>[x.em,x.canal,x.nota]))}\${tab(["Tarefa","Vence","Status"],r.tarefas.map(x=>[x.titulo,x.vence_em||"",x.status]))}\`);
 const m=$("#emsg");
 $("#e_salvar").onclick=async()=>{const body={status:$("#e_status").value,nao_contatar:$("#e_nc").checked,obs:$("#e_obs").value};["nome","cidade","bairro","telefone","whatsapp","email","site","instagram","contato","origem"].forEach(k=>body[k]=$("#e_"+k).value);try{await api("leads/"+id,{method:"PUT",body});aviso(m,"Salvo.",true);}catch(e){aviso(m,e.message);}};
 $("#e_del").onclick=async()=>{if(confirm("Apagar este lead e o histórico de contatos?")){await api("leads/"+id,{method:"DELETE"});dlg_close();rodar(prospeccao);}};
 $("#k_ok").onclick=async()=>{try{await api("leads/"+id+"/contato",{method:"POST",body:{canal:$("#k_canal").value,nota:$("#k_nota").value,retornar_em:$("#k_ret").value}});rodar(()=>abrirLead(id));}catch(e){aviso(m,e.message);}};}

// ---------------- Tarefas
async function tarefas(){const r=await api("tarefas");
 M().innerHTML=\`<div class="card"><h3>Tarefas abertas</h3>\${tab(["Tarefa","Clínica/lead","Vence",""],r.tarefas.map(t=>[t.titulo,t.clinica||t.lead||"",t.vence_em||"",H(\`<button class="btn sec" data-t="\${t.id}">Feita</button>\`)]))}
 <h4>Nova tarefa</h4><div class="grid2"><label>Título <input id="t_tit"></label><label>Vence em <input type="date" id="t_vence"></label></div><button class="btn" id="t_novo">Criar</button></div>\`;
 document.querySelectorAll("[data-t]").forEach(b=>b.onclick=async()=>{await api("tarefas/"+b.dataset.t,{method:"PUT",body:{status:"feita"}});rodar(tarefas);});
 $("#t_novo").onclick=async()=>{await api("tarefas",{method:"POST",body:{titulo:$("#t_tit").value,vence_em:$("#t_vence").value}});rodar(tarefas);};}

// ---------------- Mensagens
async function mensagens(){const r=await api("modelos");
 M().innerHTML=\`<div class="card"><h3>Modelos de mensagem</h3><p class="muted">Variáveis: {{nome}} {{clinica}} {{plano}} {{link_formulario}} {{link_assinatura}} {{link_perfil}} {{data}}. WhatsApp: sem integração; os modelos de abordagem abrem o wa.me para envio individual.</p>
 \${r.modelos.map(x=>\`<div class="card"><b>\${esc(x.chave)}</b> <span class="muted">(\${esc(x.canal)})</span><label>Assunto <input id="ma_\${x.chave}" value="\${esc(x.assunto)}"></label><label>Texto <textarea id="mc_\${x.chave}" style="min-height:140px">\${esc(x.corpo)}</textarea></label><button class="btn" data-mo="\${x.chave}">Salvar</button></div>\`).join("")}<p class="msg" id="mmsg"></p></div>\`;
 document.querySelectorAll("[data-mo]").forEach(b=>b.onclick=async()=>{const k=b.dataset.mo;try{await api("modelos/"+k,{method:"PUT",body:{assunto:$("#ma_"+k).value,corpo:$("#mc_"+k).value}});b.textContent="Salvo ✓";}catch(e){aviso($("#mmsg"),e.message);}});}

// ---------------- Logs e config
async function logs(){const [r,c]=await Promise.all([api("logs"),api("config")]);
 M().innerHTML=\`<div class="card"><h3>Configuração</h3>
 <label><input type="checkbox" id="cf_vendas" \${c.config.guia_vendas_abertas==="1"?"checked":""}> Vendas abertas (botões "Contratar" cobram de verdade)</label>
 <label><input type="checkbox" id="cf_pix" \${c.config.guia_pix_mensal==="1"?"checked":""}> Oferecer Pix mensal avulso (sem renovação automática)</label><button class="btn" id="cf_ok">Salvar</button><p class="msg" id="cfmsg"></p>
 \${tab(["Integração","Situação"],Object.entries(c.integracoes).map(([k,v])=>[k,v]))}</div>
 <div class="card"><h3>Webhooks recebidos</h3>\${tab(["Quando","Tipo","ID","Assinatura válida","Resultado"],r.webhooks.map(w=>[w.recebido_em,w.tipo,w.data_id,w.assinatura_valida?"sim":"NÃO",w.resultado]))}</div>
 <div class="card"><h3>Transações</h3>\${tab(["Quando","Assinatura","Clínica","Pagamento","Status","Valor"],r.pagamentos.map(p=>[p.criado_em,p.codigo,p.clinica_nome,p.mp_payment_id,H(tag(p.status)),brl(p.valor)]))}</div>
 <div class="card"><h3>E-mails do Guia</h3>\${tab(["Quando","Para","Tipo","Status"],r.emails.map(e=>[e.criado_em,e.para,e.tipo,e.status+(e.erro?" · "+e.erro:"")]))}</div>\`;
 $("#cf_ok").onclick=async()=>{const v=$("#cf_vendas").checked;if(v&&!confirm("Abrir as vendas? A partir daqui, os pagamentos são reais (se o Mercado Pago estiver em produção)."))return;try{await api("config",{method:"PUT",body:{guia_vendas_abertas:v,guia_pix_mensal:$("#cf_pix").checked}});aviso($("#cfmsg"),"Salvo.",true);}catch(e){aviso($("#cfmsg"),e.message);}};}

const abas=[dashboard,clinicas,assinaturas,comercial,geografia,prospeccao,tarefas,mensagens,logs];
function iniciar(){$("#app").hidden=false;rodar(dashboard);}
fetch("/api/admin/guia/resumo").then(r=>{if(r.status===401)mostrarLogin();else iniciar();});
</script></body></html>`;
