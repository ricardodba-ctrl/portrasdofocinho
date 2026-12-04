// Painel de gestão: autenticação e API administrativa (pedidos, produtos, afiliados, fila, indicadores).
import { json, erro, hmacHex, iguaisSeguro, limpa, agoraISO, esc } from "./util.js";
import { STATUS_TEXTO, historico, cancelarOuReembolsar, processarPagamento, lerConfig } from "./loja.js";
import { enviarEmail, emailStatus, emailFilaDisponivel } from "./email.js";
import { resumoEcossistema, redes, salvarRede, salvarCampanha, abrirPareamentoAds, estadoAds } from "./ecossistema.js";

const COOKIE = "ptf_adm";
const SESSAO_HORAS = 12;

async function assinar(env, exp) { return `${exp}.${await hmacHex(env.SESSION_SECRET, "adm:" + exp)}`; }

export async function autenticado(env, req) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return false;
  const ck = (req.headers.get("cookie") || "").split(/;\s*/).find(c => c.startsWith(COOKIE + "="));
  if (!ck) return false;
  const [exp, sig] = ck.slice(COOKIE.length + 1).split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return iguaisSeguro(await hmacHex(env.SESSION_SECRET, "adm:" + exp), sig);
}

export async function login(env, db, req) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return erro(503, "Painel desligado: configure ADMIN_PASSWORD e SESSION_SECRET.");
  const ip = req.headers.get("cf-connecting-ip") || "local";
  const { n } = await db.prepare("SELECT COUNT(*) n FROM login_tentativas WHERE ip = ? AND em > datetime('now', '-15 minutes')").bind(ip).first();
  if (n >= 5) return erro(429, "Muitas tentativas. Espere 15 minutos.");
  let body = {}; try { body = await req.json(); } catch {}
  if (!(await iguaisSeguro(String(body.senha || ""), env.ADMIN_PASSWORD))) {
    await db.prepare("INSERT INTO login_tentativas (ip) VALUES (?)").bind(ip).run();
    return erro(401, "Senha incorreta.");
  }
  await db.prepare("DELETE FROM login_tentativas WHERE ip = ?").bind(ip).run();
  const val = await assinar(env, Date.now() + SESSAO_HORAS * 3600000);
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return json({ ok: true }, 200, { "set-cookie": `${COOKIE}=${val}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSAO_HORAS * 3600}${secure}` });
}

export const logout = () => json({ ok: true }, 200, { "set-cookie": `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` });

const TRANSICOES = { pago: ["em_producao", "enviado"], em_producao: ["enviado"], enviado: ["entregue"] };
const num = v => (v === "" || v == null ? null : Math.round(Number(v)));
const centavos = v => (v === "" || v == null ? null : Math.round(Number(String(v).replace(",", ".")) * 100));

export async function rotaAdmin(env, db, req, partes) {
  const m = req.method, [rec, id, acao] = partes;
  const body = m === "GET" ? {} : await req.json().catch(() => ({}));

  // ------------------------------------------------ indicadores
  if (rec === "resumo" && m === "GET") {
    const dias = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("dias")) || 30));
    const desde = `datetime('now', '-${dias} days')`;
    const pagos = `status IN ('pago','em_producao','enviado','entregue')`;
    const v = await db.prepare(`SELECT COUNT(*) pedidos, COALESCE(SUM(total),0) faturamento, COALESCE(SUM(total - frete - custo_total),0) margem_bruta FROM pedidos WHERE ${pagos} AND pago_em >= ${desde}`).first();
    const criados = await db.prepare(`SELECT COUNT(*) n FROM pedidos WHERE criado_em >= ${desde}`).first();
    const porStatus = (await db.prepare(`SELECT status, COUNT(*) n FROM pedidos GROUP BY status`).all()).results;
    const mais = (await db.prepare(`SELECT i.produto_id, i.nome, SUM(i.qtd) pecas, SUM(i.qtd * i.preco_unit) receita FROM pedido_itens i JOIN pedidos p ON p.id = i.pedido_id WHERE p.${pagos.replace("status", "status")} AND p.pago_em >= ${desde} GROUP BY i.produto_id ORDER BY pecas DESC LIMIT 10`).all()).results;
    const met = (await db.prepare(`SELECT tipo, ref, SUM(n) n FROM metricas WHERE dia >= date('now', '-${dias} days') GROUP BY tipo, ref ORDER BY n DESC`).all()).results;
    const soma = t => met.filter(x => x.tipo === t).reduce((s, x) => s + x.n, 0);
    const views = soma("view_item"), checkouts = soma("begin_checkout");
    const fila = await db.prepare("SELECT COUNT(*) n FROM fila_espera WHERE status = 'aguardando'").first();
    return json({ ok: true, dias,
      vendas: v.pedidos, faturamento: v.faturamento, ticket_medio: v.pedidos ? Math.round(v.faturamento / v.pedidos) : 0,
      margem_bruta_estimada: v.margem_bruta, pedidos_criados: criados.n,
      conversao_visita_venda: views ? v.pedidos / views : null,
      conversao_checkout_venda: checkouts ? v.pedidos / checkouts : null,
      por_status: porStatus, mais_vendidos: mais, fila_aguardando: fila.n,
      mais_acessados: met.filter(x => x.tipo === "view_item").slice(0, 10),
      cliques_afiliados: met.filter(x => x.tipo === "click_oferta").slice(0, 20),
      funil: { view_item: views, add_to_cart: soma("add_to_cart"), begin_checkout: checkouts, pedidos_pagos: v.pedidos },
    });
  }

  // ------------------------------------------------ ecossistema (site, campanhas, loja, redes)
  if (rec === "ecossistema" && m === "GET") {
    const dias = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("dias")) || 30));
    return json({ ok: true, ...(await resumoEcossistema(env, db, dias)) });
  }
  if (rec === "redes") {
    if (m === "GET") return json({ ok: true, ...(await redes(env, db)) });
    if (m === "POST") return salvarRede(db, body);
  }
  if (rec === "google-ads") {
    if (m === "GET") return json({ ok: true, ...(await estadoAds(env, db)) });
    if (m === "POST" && id === "parear") return abrirPareamentoAds(db);
  }
  if (rec === "campanhas") {
    if (m === "POST" && !id) return salvarCampanha(db, null, body);
    if (m === "PUT" && id) return salvarCampanha(db, id, body);
  }

  // ------------------------------------------------ pedidos
  if (rec === "pedidos") {
    if (m === "GET" && !id) {
      const st = new URL(req.url).searchParams.get("status");
      const q = st ? db.prepare("SELECT * FROM pedidos WHERE status = ? ORDER BY id DESC LIMIT 300").bind(st) : db.prepare("SELECT * FROM pedidos ORDER BY id DESC LIMIT 300");
      const rows = (await q.all()).results.map(p => ({ ...p, cpf: p.cpf ? "***" + p.cpf.slice(-3) : "", token: undefined, status_texto: STATUS_TEXTO[p.status] }));
      return json({ ok: true, pedidos: rows });
    }
    const p = id && await db.prepare("SELECT * FROM pedidos WHERE codigo = ?").bind(id).first();
    if (!p) return erro(404, "Pedido não encontrado.");
    if (m === "GET" && !acao) {
      const itens = (await db.prepare("SELECT * FROM pedido_itens WHERE pedido_id = ?").bind(p.id).all()).results;
      const hist = (await db.prepare("SELECT * FROM pedido_historico WHERE pedido_id = ? ORDER BY rowid").bind(p.id).all()).results;
      const ev = (await db.prepare("SELECT * FROM eventos_pagamento WHERE pedido_codigo = ? ORDER BY id").bind(p.codigo).all()).results;
      const em = (await db.prepare("SELECT * FROM emails WHERE ref = ? ORDER BY id").bind(p.codigo).all()).results;
      return json({ ok: true, pedido: { ...p, token: undefined, endereco: JSON.parse(p.endereco || "{}"), utm: JSON.parse(p.utm || "{}") }, itens, historico: hist, eventos: ev, emails: em });
    }
    if (m === "POST" && acao === "status") {
      const para = String(body.status || "");
      if (!(TRANSICOES[p.status] || []).includes(para)) return erro(409, `Não dá para mudar de "${STATUS_TEXTO[p.status]}" para "${STATUS_TEXTO[para] || para}".`);
      const rastreio = limpa(body.rastreio, 60);
      if (para === "enviado" && !rastreio && !p.rastreio) return erro(400, "Informe o código de rastreio.");
      await db.prepare("UPDATE pedidos SET status = ?, rastreio = CASE WHEN ? <> '' THEN ? ELSE rastreio END, atualizado_em = datetime('now') WHERE id = ?").bind(para, rastreio, rastreio, p.id).run();
      await historico(db, p.id, p.status, para, limpa(body.motivo, 200) || "painel");
      const textos = { em_producao: "Seu pedido entrou em produção.", enviado: `Seu pedido foi enviado. Código de rastreio: <b>${esc(rastreio || p.rastreio)}</b>.`, entregue: "Seu pedido consta como entregue. Esperamos que você goste!" };
      await enviarEmail(env, db, { para: p.email, assunto: `Pedido ${p.codigo}: ${STATUS_TEXTO[para]}`, tipo: para, ref: p.codigo, html: emailStatus(env, p, STATUS_TEXTO[para], textos[para]) });
      return json({ ok: true });
    }
    if (m === "POST" && acao === "cancelar") return cancelarOuReembolsar(env, db, p, "painel: " + (limpa(body.motivo, 200) || "cancelado pela loja"));
    if (m === "POST" && acao === "reconsultar") {
      if (!p.mp_payment_id && !body.payment_id) return erro(400, "Sem ID de pagamento. Informe o ID do pagamento do Mercado Pago.");
      return processarPagamento(env, db, String(body.payment_id || p.mp_payment_id));
    }
  }

  // ------------------------------------------------ produtos próprios
  if (rec === "produtos") {
    if (m === "GET") {
      const prods = (await db.prepare("SELECT * FROM produtos ORDER BY ordem, id").all()).results;
      const vars = (await db.prepare("SELECT * FROM variantes ORDER BY sku").all()).results;
      return json({ ok: true, produtos: prods.map(p => ({ ...p, variantes: vars.filter(v => v.produto_id === p.id) })) });
    }
    if (m === "PUT" && id) {
      const p = await db.prepare("SELECT * FROM produtos WHERE id = ?").bind(id).first();
      if (!p) return erro(404, "Produto não encontrado.");
      const n = {
        nome: limpa(body.nome ?? p.nome, 120), descricao: limpa(body.descricao ?? p.descricao, 2000),
        preco: centavos(body.preco) ?? p.preco, custo: centavos(body.custo) ?? p.custo,
        prevenda: body.prevenda == null ? p.prevenda : (body.prevenda ? 1 : 0), prazo_dias: num(body.prazo_dias) ?? p.prazo_dias,
        aprovado: body.aprovado == null ? p.aprovado : (body.aprovado ? 1 : 0), ativo: body.ativo == null ? p.ativo : (body.ativo ? 1 : 0),
        destaque: body.destaque == null ? p.destaque : (body.destaque ? 1 : 0),
      };
      if (n.preco <= 0) return erro(400, "Preço inválido.");
      if (n.prazo_dias < 1 || n.prazo_dias > 30) return erro(400, "Prazo da pré-venda: de 1 a 30 dias.");
      if (n.ativo && !n.aprovado) return erro(409, "Só dá para ativar a venda de um modelo com arte aprovada.");
      await db.prepare("UPDATE produtos SET nome=?, descricao=?, preco=?, custo=?, prevenda=?, prazo_dias=?, aprovado=?, ativo=?, destaque=?, atualizado_em=datetime('now') WHERE id=?")
        .bind(n.nome, n.descricao, n.preco, n.custo, n.prevenda, n.prazo_dias, n.aprovado, n.ativo, n.destaque, id).run();
      return json({ ok: true });
    }
  }
  if (rec === "variantes" && m === "PUT" && id) {
    const v = await db.prepare("SELECT * FROM variantes WHERE sku = ?").bind(id).first();
    if (!v) return erro(404, "Variação não encontrada.");
    const estoque = num(body.estoque) ?? v.estoque;
    const limite = body.limite_prevenda === "" ? null : (num(body.limite_prevenda) ?? v.limite_prevenda);
    if (estoque < 0 || (limite != null && limite < 0)) return erro(400, "Valores negativos não são permitidos.");
    await db.prepare("UPDATE variantes SET estoque=?, limite_prevenda=?, ativo=? WHERE sku=?")
      .bind(estoque, limite, body.ativo == null ? v.ativo : (body.ativo ? 1 : 0), id).run();
    return json({ ok: true });
  }

  // ------------------------------------------------ afiliados
  if (rec === "afiliados") {
    if (m === "GET") return json({ ok: true, afiliados: (await db.prepare("SELECT * FROM afiliados ORDER BY ativo DESC, destaque DESC, ordem, nome").all()).results });
    if (m === "POST" || m === "PUT") {
      const a = m === "PUT" ? await db.prepare("SELECT * FROM afiliados WHERE id = ?").bind(id).first() : {};
      if (m === "PUT" && !a) return erro(404, "Afiliado não encontrado.");
      const novoId = m === "POST" ? limpa(body.id, 60).toLowerCase().replace(/[^a-z0-9-]/g, "-") : id;
      const link = limpa(body.link ?? a.link, 600);
      if (!novoId || !limpa(body.nome ?? a.nome)) return erro(400, "Informe ID e nome.");
      if (!/^https:\/\//.test(link)) return erro(400, "O link de afiliado precisa começar com https://");
      const preco = body.preco === undefined ? a.preco : centavos(body.preco);
      const antigo = body.preco_antigo === undefined ? a.preco_antigo : centavos(body.preco_antigo);
      if (antigo != null && (preco == null || antigo <= preco)) return erro(400, "Preço antigo só pode ser informado se for maior que o preço atual (desconto real).");
      const nota = body.nota === undefined ? a.nota : (body.nota === "" ? null : Number(body.nota));
      const notaFonte = limpa(body.nota_fonte ?? a.nota_fonte ?? "", 200);
      if (nota != null && (!(nota >= 0 && nota <= 5) || !notaFonte)) return erro(400, "Avaliação: nota de 0 a 5 e fonte obrigatória (ex.: página do produto no Mercado Livre em dd/mm).");
      const precoMudou = preco !== a.preco || antigo !== a.preco_antigo;
      const vals = [limpa(body.nome ?? a.nome, 160), limpa(body.para_quem ?? a.para_quem ?? "", 300), limpa(body.por_que ?? a.por_que ?? "", 400),
        limpa(body.categoria ?? a.categoria ?? "", 40), (["caes", "gatos", "ambos"].includes(body.animal) ? body.animal : (a.animal || "ambos")), limpa(body.loja ?? a.loja ?? "Mercado Livre", 40), link, limpa(body.imagem ?? a.imagem ?? "", 600),
        preco ?? null, antigo ?? null, precoMudou && preco != null ? agoraISO() : (a.preco_conferido_em ?? null),
        nota, body.nota_qtd === undefined ? a.nota_qtd ?? null : num(body.nota_qtd), notaFonte || null,
        body.comissao_pct === undefined ? a.comissao_pct ?? null : (body.comissao_pct === "" ? null : Number(body.comissao_pct)),
        body.destaque == null ? (a.destaque || 0) : (body.destaque ? 1 : 0), body.ativo == null ? (a.ativo ?? 1) : (body.ativo ? 1 : 0), num(body.ordem) ?? a.ordem ?? 0];
      if (m === "POST") {
        const r = await db.prepare(`INSERT INTO afiliados (nome, para_quem, por_que, categoria, animal, loja, link, imagem, preco, preco_antigo, preco_conferido_em, nota, nota_qtd, nota_fonte, comissao_pct, destaque, ativo, ordem, id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`).bind(...vals, novoId).run();
        if (!r.meta.changes) return erro(409, "Já existe um afiliado com esse ID.");
      } else {
        await db.prepare(`UPDATE afiliados SET nome=?, para_quem=?, por_que=?, categoria=?, animal=?, loja=?, link=?, imagem=?, preco=?, preco_antigo=?, preco_conferido_em=?, nota=?, nota_qtd=?, nota_fonte=?, comissao_pct=?, destaque=?, ativo=?, ordem=?, atualizado_em=datetime('now') WHERE id=?`)
          .bind(...vals, id).run();
      }
      return json({ ok: true, id: novoId });
    }
  }

  // ------------------------------------------------ fila de espera
  if (rec === "fila") {
    if (m === "GET") return json({ ok: true, fila: (await db.prepare("SELECT f.*, p.nome produto FROM fila_espera f LEFT JOIN produtos p ON p.id = f.produto_id ORDER BY f.status, f.sku, f.id").all()).results });
    if (m === "POST" && id === "avisar") {
      const sku = limpa(body.sku, 80);
      const pend = (await db.prepare("SELECT f.*, p.nome pnome FROM fila_espera f JOIN produtos p ON p.id = f.produto_id WHERE f.sku = ? AND f.status = 'aguardando'").bind(sku).all()).results;
      let enviados = 0;
      for (const f of pend) {
        const st = await enviarEmail(env, db, { para: f.email, assunto: `${f.pnome} está disponível`, tipo: "fila_aviso", ref: sku, html: emailFilaDisponivel(env, f, f.pnome) });
        if (st === "enviado") { enviados++; await db.prepare("UPDATE fila_espera SET status = 'avisado', avisado_em = datetime('now') WHERE id = ?").bind(f.id).run(); }
      }
      return json({ ok: true, na_fila: pend.length, avisados: enviados, observacao: enviados < pend.length ? "Parte dos avisos não foi enviada (veja a aba E-mails). Quem não recebeu continua na fila." : "" });
    }
    if (m === "DELETE" && id) { await db.prepare("UPDATE fila_espera SET status = 'removido' WHERE id = ?").bind(Number(id)).run(); return json({ ok: true }); }
  }

  // ------------------------------------------------ configurações, e-mails, publicação
  if (rec === "config") {
    if (m === "GET") return json({ ok: true, config: await lerConfig(db), integracoes: integracoes(env) });
    if (m === "PUT") {
      const permitidas = { frete_fixo: centavos, frete_gratis_acima: centavos, max_itens_pedido: num, prevenda_aberta: v => (v ? 1 : 0) };
      for (const [k, f] of Object.entries(permitidas)) if (body[k] !== undefined) {
        const v = f(body[k]);
        if (v == null || v < 0) return erro(400, `Valor inválido para ${k}.`);
        await db.prepare("INSERT INTO config (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, String(v)).run();
      }
      return json({ ok: true, config: await lerConfig(db) });
    }
  }
  if (rec === "emails" && m === "GET") return json({ ok: true, emails: (await db.prepare("SELECT * FROM emails ORDER BY id DESC LIMIT 200").all()).results });
  if (rec === "publicar" && m === "POST") {
    if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return erro(503, "Publicação automática desligada: configure GITHUB_TOKEN e GITHUB_REPO. O site também é reconstruído todo dia às 06:17.");
    const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/deploy.yml/dispatches`, {
      method: "POST", headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "ptf-loja", "content-type": "application/json" },
      body: JSON.stringify({ ref: "main" }) });
    return r.ok ? json({ ok: true, mensagem: "Publicação iniciada. O site atualiza em 2 a 4 minutos." }) : erro(502, `GitHub respondeu ${r.status}.`);
  }
  if (rec === "exportar" && m === "GET") {
    const rows = (await db.prepare("SELECT p.codigo, p.status, p.modalidade, p.nome, p.email, p.total, p.frete, p.criado_em, p.pago_em, p.prazo_ate, p.rastreio, i.sku, i.qtd, i.preco_unit FROM pedidos p JOIN pedido_itens i ON i.pedido_id = p.id ORDER BY p.id").all()).results;
    const cols = Object.keys(rows[0] || { codigo: "" });
    const csv = [cols.join(";"), ...rows.map(r => cols.map(c => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\n");
    return new Response("﻿" + csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=pedidos.csv" } });
  }
  return erro(404, "Rota do painel não encontrada.");
}

export function integracoes(env) {
  return {
    mercado_pago: env.MP_ACCESS_TOKEN ? `configurado (${(env.MP_AMBIENTE || "teste") === "teste" ? "AMBIENTE DE TESTE" : "PRODUÇÃO"})` : "falta MP_ACCESS_TOKEN",
    webhook_assinatura: env.MP_WEBHOOK_SECRET ? "configurada" : "falta MP_WEBHOOK_SECRET (webhooks serão recusados)",
    email: env.BREVO_API_KEY && env.EMAIL_REMETENTE ? "configurado" : "falta BREVO_API_KEY e/ou EMAIL_REMETENTE (e-mails não são enviados)",
    publicar_site: env.GITHUB_TOKEN ? "configurado" : "desligado (build diário continua)",
    youtube: env.YOUTUBE_API_KEY ? "configurado (YouTube Data API)" : "feed público (inscritos aproximados; configure YOUTUBE_API_KEY para números exatos)",
    google_ads: env.ADS_SYNC_TOKEN ? "configurado (gasto chega pelo script do Google Ads)" : "desligado (configure ADS_SYNC_TOKEN e o script do Google Ads)",
    instagram_facebook: env.META_TOKEN ? "configurado (Graph API)" : "desligado (configure META_TOKEN; até lá, seguidores informados à mão)",
  };
}
