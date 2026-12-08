// Regras da loja: catálogo, disponibilidade, checkout, webhook, acompanhamento, cancelamento e fila de espera.
import { json, erro, agoraISO, hoje, aleatorio, tokenHex, emailValido, limpa, soDigitos, cpfValido, utmLimpo, dataMais } from "./util.js";
import { mpConfigurado, criarPreferencia, buscarPagamento, assinaturaValida, statusDoPedido, reembolsar } from "./mercadopago.js";
import { topicoGuia, webhookGuia, pagamentoGuia } from "./guia.js";
import { enviarEmail, emailPedidoRecebido, emailPagamentoConfirmado, emailFilaConfirmacao, emailStatus } from "./email.js";

export const STATUS_TEXTO = {
  aguardando_pagamento: "Aguardando pagamento",
  pago: "Pagamento confirmado",
  em_producao: "Em produção",
  enviado: "Enviado",
  entregue: "Entregue",
  cancelado: "Cancelado",
  reembolso_solicitado: "Reembolso solicitado",
  reembolsado: "Reembolsado",
  recusado: "Pagamento recusado",
  expirado: "Expirado (pagamento não concluído)",
};

export async function lerConfig(db) {
  const { results } = await db.prepare("SELECT k, v FROM config").all();
  return Object.fromEntries(results.map(r => [r.k, r.v]));
}

export async function metrica(db, tipo, ref, n = 1) {
  await db.prepare("INSERT INTO metricas (dia, tipo, ref, n) VALUES (?, ?, ?, ?) ON CONFLICT (dia, tipo, ref) DO UPDATE SET n = n + excluded.n")
    .bind(hoje(), tipo, String(ref).slice(0, 80), n).run();
}

export async function historico(db, pedidoId, de, para, motivo = "") {
  await db.prepare("INSERT INTO pedido_historico (pedido_id, de, para, motivo) VALUES (?, ?, ?, ?)").bind(pedidoId, de, para, motivo).run();
}

// Quantidade em pedidos aguardando pagamento criados na última hora (segura o lote sem travar para sempre).
async function pendentesPorSku(db) {
  const { results } = await db.prepare(`SELECT i.sku, SUM(i.qtd) q FROM pedido_itens i JOIN pedidos p ON p.id = i.pedido_id
    WHERE p.status = 'aguardando_pagamento' AND p.criado_em >= datetime('now', '-60 minutes') GROUP BY i.sku`).all();
  return Object.fromEntries(results.map(r => [r.sku, r.q]));
}

// Coleção 01 Patas que Transformam: edição única de N peças no total (todos os modelos somados).
export const ehPatas = id => /-patas-/.test(id);
export const edicaoPatas = cfg => Number(cfg.edicao_patas || 100);
export const STATUS_VENDIDO = ["pago", "em_producao", "enviado", "entregue"];
const IN_VENDIDO = STATUS_VENDIDO.map(s => `'${s}'`).join(", ");
async function vendidasPatas(db) {
  const r = await db.prepare(`SELECT COALESCE(SUM(CASE WHEN i.produto_id LIKE 'cam-patas-%' THEN i.qtd ELSE 0 END), 0) AS camisetas, COALESCE(SUM(i.qtd), 0) AS pecas
    FROM pedido_itens i JOIN pedidos p ON p.id = i.pedido_id WHERE i.produto_id LIKE '%-patas-%' AND p.status IN (${IN_VENDIDO})`).first();
  return { camisetas: Number(r.camisetas), pecas: Number(r.pecas) };
}
// Peças ainda livres na edição: total - vendidas - reservadas por pedidos abertos na última hora.
async function restamPatas(db, cfg) {
  const { pecas } = await vendidasPatas(db);
  const r = await db.prepare(`SELECT COALESCE(SUM(i.qtd), 0) q FROM pedido_itens i JOIN pedidos p ON p.id = i.pedido_id
    WHERE i.produto_id LIKE '%-patas-%' AND p.status = 'aguardando_pagamento' AND p.criado_em >= datetime('now', '-60 minutes')`).first();
  return Math.max(0, edicaoPatas(cfg) - pecas - Number(r.q));
}

export function disponibilidade(prod, v, pend, cfg) {
  if (!prod.ativo || !prod.aprovado || !v.ativo) return { disp: "indisponivel", max: 0 };
  const livre = v.estoque - (pend[v.sku] || 0);
  if (livre > 0) return { disp: "pronta_entrega", max: livre };
  if (prod.prevenda && cfg.prevenda_aberta === "1") {
    if (v.limite_prevenda == null) return { disp: "prevenda", max: 99 };
    const resta = v.limite_prevenda - v.vendidos_prevenda - (pend[v.sku] || 0);
    if (resta > 0) return { disp: "prevenda", max: resta };
  }
  return { disp: "esgotado", max: 0 };
}

export async function catalogo(env, db) {
  const cfg = await lerConfig(db);
  const pend = await pendentesPorSku(db);
  const prods = (await db.prepare("SELECT * FROM produtos ORDER BY ordem, id").all()).results;
  const vars = (await db.prepare("SELECT * FROM variantes").all()).results;
  const resta = await restamPatas(db, cfg);
  const comEdicao = (p, d) => !ehPatas(p.id) || d.max === 0 ? d : resta > 0 ? { ...d, max: Math.min(d.max, resta) } : { disp: "esgotado", max: 0 };
  const produtos = prods.map(p => ({
    id: p.id, nome: p.nome, preco: p.preco, prevenda: !!p.prevenda, prazo_dias: p.prazo_dias,
    a_venda: !!(p.ativo && p.aprovado), destaque: !!p.destaque,
    variantes: vars.filter(v => v.produto_id === p.id).map(v => ({ sku: v.sku, cor: v.cor, tamanho: v.tamanho, ...comEdicao(p, disponibilidade(p, v, pend, cfg)) })),
  }));
  const afiliados = (await db.prepare("SELECT * FROM afiliados WHERE ativo = 1 ORDER BY destaque DESC, ordem, nome").all()).results;
  return {
    ok: true, gerado_em: agoraISO(), produtos, afiliados,
    config: { frete_fixo: Number(cfg.frete_fixo || 0), frete_gratis_acima: Number(cfg.frete_gratis_acima || 0), prevenda_aberta: cfg.prevenda_aberta === "1", max_itens: Number(cfg.max_itens_pedido || 10) },
    pagamento_configurado: mpConfigurado(env),
  };
}

// Contador público da campanha (Coleção 01 Patas que Transformam): só pedidos com pagamento confirmado contam.
export async function campanha(db) {
  const cfg = await lerConfig(db);
  const v = await vendidasPatas(db);
  return { ok: true, ...v, edicao: edicaoPatas(cfg), restam: await restamPatas(db, cfg), regioes: await placarRegioes(db).catch(e => { console.error("placar", e?.message || e); return []; }), gerado_em: agoraISO() };
}

// Regra da doação: o estado (UF do endereço de entrega) com mais peças Patas pagas leva a doação da edição.
// Empate: vence quem chegou primeiro ao número (a última venda que o levou até lá foi mais cedo).
// Só a sigla do estado e a contagem saem daqui; nenhum dado de cliente.
async function placarRegioes(db) {
  const { results } = await db.prepare(`SELECT UPPER(json_extract(p.endereco, '$.uf')) AS uf, SUM(i.qtd) AS pecas, MAX(COALESCE(p.pago_em, p.criado_em)) AS ultima
    FROM pedido_itens i JOIN pedidos p ON p.id = i.pedido_id
    WHERE i.produto_id LIKE '%-patas-%' AND p.status IN (${IN_VENDIDO}) GROUP BY uf ORDER BY pecas DESC, ultima ASC`).all();
  return results.filter(r => /^[A-Z]{2}$/.test(r.uf || "")).map(r => ({ uf: r.uf, pecas: Number(r.pecas) }));
}

function calcFrete(cfg, subtotal) {
  const gratis = Number(cfg.frete_gratis_acima || 0);
  if (gratis > 0 && subtotal >= gratis) return 0;
  return Number(cfg.frete_fixo || 0);
}

const resumoPublico = (p, itens, hist) => ({
  codigo: p.codigo, status: p.status, status_texto: STATUS_TEXTO[p.status] || p.status, modalidade: p.modalidade,
  itens: itens.map(i => ({ sku: i.sku, produto_id: i.produto_id, nome: i.nome, cor: i.cor, tamanho: i.tamanho, qtd: i.qtd, preco_unit: i.preco_unit })),
  subtotal: p.subtotal, frete: p.frete, total: p.total, criado_em: p.criado_em, pago_em: p.pago_em, prazo_ate: p.prazo_ate,
  rastreio: p.rastreio, pagamento_metodo: p.pagamento_metodo,
  checkout_url: p.status === "aguardando_pagamento" ? p.mp_checkout_url : null,
  pode_cancelar: ["aguardando_pagamento", "pago"].includes(p.status),
  historico: (hist || []).map(h => ({ para: h.para, texto: STATUS_TEXTO[h.para] || h.para, em: h.em })),
});

const prazoBr = iso => iso ? iso.split("-").reverse().join("/") : "";

// ---------------------------------------------------------------- checkout
export async function checkout(env, db, body) {
  if (!mpConfigurado(env)) return erro(503, "Pagamento ainda não configurado. Nenhuma cobrança foi feita.", { codigo_erro: "pagamento_nao_configurado" });
  const cfg = await lerConfig(db);
  const idem = limpa(body.idem_key, 80);
  if (!/^[A-Za-z0-9-]{16,80}$/.test(idem)) return erro(400, "Chave de idempotência inválida.");

  // Idempotência: o mesmo envio (duplo clique, recarregar a página) devolve o mesmo pedido.
  const existente = await db.prepare("SELECT * FROM pedidos WHERE idem_key = ?").bind(idem).first();
  if (existente) return json({ ok: true, repetido: true, codigo: existente.codigo, token: existente.token, checkout_url: existente.mp_checkout_url });

  const c = body.cliente || {}, e = body.endereco || {};
  const nome = limpa(c.nome, 120), email = limpa(c.email, 160).toLowerCase(), tel = soDigitos(c.telefone, 13), cpf = soDigitos(c.cpf, 11);
  const end = { cep: soDigitos(e.cep, 8), rua: limpa(e.rua, 160), numero: limpa(e.numero, 20), complemento: limpa(e.complemento, 80), bairro: limpa(e.bairro, 80), cidade: limpa(e.cidade, 80), uf: limpa(e.uf, 2).toUpperCase() };
  const faltando = [];
  if (nome.split(/\s+/).length < 2) faltando.push("nome completo");
  if (!emailValido(email)) faltando.push("e-mail");
  if (tel.length < 10) faltando.push("telefone com DDD");
  if (!cpfValido(cpf)) faltando.push("CPF válido");
  if (end.cep.length !== 8 || !end.rua || !end.numero || !end.bairro || !end.cidade || !/^[A-Z]{2}$/.test(end.uf)) faltando.push("endereço completo");
  if (!body.aceite_termos) faltando.push("aceite dos termos");
  if (faltando.length) return erro(400, "Confira: " + faltando.join(", ") + ".", { campos: faltando });

  const pedidosItens = Array.isArray(body.itens) ? body.itens.slice(0, 20) : [];
  if (!pedidosItens.length) return erro(400, "Carrinho vazio.");
  const pend = await pendentesPorSku(db);
  const itens = []; let modalidade = "pronta_entrega", qtdTotal = 0, prazoMax = 0;
  for (const it of pedidosItens) {
    const sku = limpa(it.sku, 80), qtd = Math.floor(Number(it.qtd));
    if (!(qtd >= 1 && qtd <= 10)) return erro(400, "Quantidade inválida.");
    const v = await db.prepare("SELECT * FROM variantes WHERE sku = ?").bind(sku).first();
    const p = v && await db.prepare("SELECT * FROM produtos WHERE id = ?").bind(v.produto_id).first();
    if (!v || !p) return erro(400, `Produto não encontrado (${sku}).`);
    const d = disponibilidade(p, v, pend, cfg);
    if (d.disp === "indisponivel" || d.disp === "esgotado") return erro(409, `${p.nome} (${v.cor}, ${v.tamanho}) não está disponível. Entre na fila de espera gratuita.`, { sku });
    if (qtd > d.max) return erro(409, `Só há ${d.max} unidade(s) de ${p.nome} (${v.cor}, ${v.tamanho}).`, { sku });
    if (d.disp === "prevenda") { modalidade = "prevenda"; prazoMax = Math.max(prazoMax, p.prazo_dias); }
    qtdTotal += qtd;
    itens.push({ sku, produto_id: p.id, nome: p.nome, cor: v.cor, tamanho: v.tamanho, qtd, preco_unit: p.preco, custo_unit: p.custo });
  }
  if (qtdTotal > Number(cfg.max_itens_pedido || 10)) return erro(400, "Limite de peças por pedido atingido.");
  const qtdPatas = itens.filter(i => ehPatas(i.produto_id)).reduce((s, i) => s + i.qtd, 0);
  if (qtdPatas) {
    const resta = await restamPatas(db, cfg);
    if (qtdPatas > resta) return erro(409, resta ? `A Coleção 01 Patas que Transformam tem só ${edicaoPatas(cfg)} peças e restam ${resta}. Ajuste a quantidade no carrinho.`
      : `A Coleção 01 Patas que Transformam esgotou: as ${edicaoPatas(cfg)} peças da edição foram vendidas.`, { codigo_erro: "edicao_esgotada", restam: resta });
  }
  if (modalidade === "prevenda" && !body.aceite_prevenda) return erro(400, "Confirme que leu as condições da pré-venda (prazo, cancelamento e reembolso).", { campos: ["aceite da pré-venda"] });

  const subtotal = itens.reduce((s, i) => s + i.preco_unit * i.qtd, 0);
  const frete = calcFrete(cfg, subtotal);
  const total = subtotal + frete;
  const custo = itens.reduce((s, i) => s + i.custo_unit * i.qtd, 0);
  const codigo = "PTF-" + aleatorio(6), token = tokenHex(24);
  const prazo = modalidade === "prevenda" ? dataMais(prazoMax) : null;

  const ins = await db.prepare(`INSERT INTO pedidos (codigo, token, idem_key, status, modalidade, nome, email, telefone, cpf, endereco, subtotal, frete, total, custo_total, aceite_termos_em, prazo_ate, utm)
    VALUES (?, ?, ?, 'aguardando_pagamento', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (idem_key) DO NOTHING`)
    .bind(codigo, token, idem, modalidade, nome, email, tel, cpf, JSON.stringify(end), subtotal, frete, total, custo, agoraISO(), prazo, JSON.stringify(utmLimpo(body.utm))).run();
  if (!ins.meta.changes) { // corrida entre dois envios simultâneos
    const p = await db.prepare("SELECT * FROM pedidos WHERE idem_key = ?").bind(idem).first();
    return json({ ok: true, repetido: true, codigo: p.codigo, token: p.token, checkout_url: p.mp_checkout_url });
  }
  const pedido = await db.prepare("SELECT * FROM pedidos WHERE codigo = ?").bind(codigo).first();
  await db.batch(itens.map(i => db.prepare("INSERT INTO pedido_itens (pedido_id, sku, produto_id, nome, cor, tamanho, qtd, preco_unit, custo_unit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(pedido.id, i.sku, i.produto_id, i.nome, i.cor, i.tamanho, i.qtd, i.preco_unit, i.custo_unit)));
  await historico(db, pedido.id, null, "aguardando_pagamento", "pedido criado");

  let pref;
  try { pref = await criarPreferencia(env, pedido, itens); }
  catch (err) {
    await db.prepare("UPDATE pedidos SET status = 'cancelado', alerta = ?, atualizado_em = datetime('now') WHERE id = ?").bind("falha ao criar pagamento: " + String(err.message).slice(0, 200), pedido.id).run();
    await historico(db, pedido.id, "aguardando_pagamento", "cancelado", "falha ao criar pagamento no Mercado Pago");
    return erro(502, "Não foi possível iniciar o pagamento agora. Nenhuma cobrança foi feita. Tente de novo em alguns minutos.");
  }
  await db.prepare("UPDATE pedidos SET mp_preference_id = ?, mp_checkout_url = ?, atualizado_em = datetime('now') WHERE id = ?").bind(pref.id, pref.url, pedido.id).run();
  await metrica(db, "checkout_criado", modalidade);
  await enviarEmail(env, db, { para: email, assunto: `Pedido ${codigo} recebido`, tipo: "pedido_recebido", ref: codigo,
    html: emailPedidoRecebido(env, { ...pedido, prazo_ate_br: prazoBr(prazo) }, itens) });
  return json({ ok: true, codigo, token, checkout_url: pref.url, total });
}

// ---------------------------------------------------------------- webhook
export async function webhookMercadoPago(env, db, req) {
  const u = new URL(req.url);
  let body = {};
  try { body = await req.json(); } catch { /* corpo vazio */ }
  const tipo = body.type || u.searchParams.get("type") || u.searchParams.get("topic");
  const dataId = String((body.data && body.data.id) || u.searchParams.get("data.id") || u.searchParams.get("id") || "");
  if (dataId && topicoGuia(tipo)) return webhookGuia(env, db, req, tipo, dataId); // Guia Pet: assinaturas recorrentes
  if (tipo !== "payment" || !dataId) return json({ ok: true, ignorado: true });
  if (!(await assinaturaValida(env, req, dataId))) return erro(401, "assinatura inválida");
  return processarPagamento(env, db, dataId);
}

// Fonte da verdade: consulta o pagamento na API do Mercado Pago (o corpo do webhook não é confiável).
export async function processarPagamento(env, db, paymentId) {
  let pg;
  try { pg = await buscarPagamento(env, paymentId); }
  catch (e) {
    // Pagamento inexistente (ex.: "Simular notificação" do painel do MP): responde 200 para não gerar reenvios.
    if (e.status === 404) return json({ ok: true, ignorado: true, motivo: "pagamento não encontrado no Mercado Pago" });
    throw e;
  }
  const codigo = pg.external_reference;
  if (String(codigo || "").startsWith("GP-")) return pagamentoGuia(env, db, pg, null); // Guia Pet (Pix mensal)
  const pedido = codigo && await db.prepare("SELECT * FROM pedidos WHERE codigo = ?").bind(codigo).first();
  const valor = Math.round(Number(pg.transaction_amount) * 100);
  const ins = await db.prepare("INSERT INTO eventos_pagamento (provedor, pagamento_id, status, pedido_codigo, valor, bruto) VALUES ('mercadopago', ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING")
    .bind(String(pg.id), String(pg.status), codigo || null, valor, JSON.stringify({ status: pg.status, status_detail: pg.status_detail, payment_method_id: pg.payment_method_id, payment_type_id: pg.payment_type_id })).run();
  if (!ins.meta.changes) return json({ ok: true, duplicado: true });
  if (!pedido) return json({ ok: true, sem_pedido: true });

  const novo = statusDoPedido(pg.status);
  const antes = pedido.status;
  if (!novo || novo === antes) return json({ ok: true, sem_mudanca: true });

  const upd = (status, extra = "", binds = []) => db.prepare(`UPDATE pedidos SET status = ?, mp_payment_id = ?, pagamento_metodo = ?, pagamento_status = ?, atualizado_em = datetime('now')${extra} WHERE id = ?`)
    .bind(status, String(pg.id), pg.payment_type_id || pg.payment_method_id || "", pg.status, ...binds, pedido.id).run();

  if (novo === "pago") {
    if (valor !== pedido.total || (pg.currency_id && pg.currency_id !== "BRL")) {
      await db.prepare("UPDATE pedidos SET alerta = ?, atualizado_em = datetime('now') WHERE id = ?").bind(`valor pago (${valor}) diferente do total (${pedido.total}): conferir antes de produzir`, pedido.id).run();
      return json({ ok: true, alerta: "valor_divergente" });
    }
    if (!["aguardando_pagamento", "recusado", "expirado", "cancelado"].includes(antes)) return json({ ok: true, sem_mudanca: true });
    const alerta = antes === "cancelado" || antes === "expirado" ? `pagamento aprovado depois de ${antes}: confirmar com o cliente ou reembolsar` : "";
    await upd("pago", ", pago_em = datetime('now'), alerta = CASE WHEN ? <> '' THEN ? ELSE alerta END", [alerta, alerta]);
    // Baixa de estoque / contagem do lote de pré-venda
    const itens = (await db.prepare("SELECT * FROM pedido_itens WHERE pedido_id = ?").bind(pedido.id).all()).results;
    for (const i of itens) {
      const v = await db.prepare("SELECT * FROM variantes WHERE sku = ?").bind(i.sku).first();
      if (v && v.estoque >= i.qtd) await db.prepare("UPDATE variantes SET estoque = estoque - ? WHERE sku = ?").bind(i.qtd, i.sku).run();
      else {
        await db.prepare("UPDATE variantes SET vendidos_prevenda = vendidos_prevenda + ? WHERE sku = ?").bind(i.qtd, i.sku).run();
        if (v && v.limite_prevenda != null && v.vendidos_prevenda + i.qtd > v.limite_prevenda)
          await db.prepare("UPDATE pedidos SET alerta = ? WHERE id = ?").bind(`lote de ${i.sku} passou do limite`, pedido.id).run();
      }
      await metrica(db, "venda_pecas", i.produto_id, i.qtd);
    }
    if (itens.some(i => ehPatas(i.produto_id))) {
      const ed = edicaoPatas(await lerConfig(db));
      if ((await vendidasPatas(db)).pecas > ed)
        await db.prepare("UPDATE pedidos SET alerta = ? WHERE id = ?").bind(`Coleção 01 passou de ${ed} peças: confirmar com o cliente ou reembolsar`, pedido.id).run();
    }
    await historico(db, pedido.id, antes, "pago", `Mercado Pago ${pg.id} (${pg.payment_type_id || ""})`);
    const p2 = await db.prepare("SELECT * FROM pedidos WHERE id = ?").bind(pedido.id).first();
    await enviarEmail(env, db, { para: pedido.email, assunto: `Pagamento confirmado: pedido ${codigo}`, tipo: "pagamento_confirmado", ref: codigo,
      html: emailPagamentoConfirmado(env, { ...p2, prazo_ate_br: prazoBr(p2.prazo_ate) }, itens) });
    return json({ ok: true, status: "pago" });
  }
  if (novo === "reembolsado") {
    if (!["pago", "em_producao", "enviado", "entregue", "reembolso_solicitado"].includes(antes)) return json({ ok: true, sem_mudanca: true });
    await upd("reembolsado");
    await estornarEstoque(db, pedido.id);
    await historico(db, pedido.id, antes, "reembolsado", `Mercado Pago ${pg.status}`);
    await enviarEmail(env, db, { para: pedido.email, assunto: `Reembolso do pedido ${codigo}`, tipo: "reembolso", ref: codigo,
      html: emailStatus(env, pedido, "Reembolso confirmado", "O Mercado Pago confirmou o reembolso do seu pedido. No PIX o valor volta na hora; no cartão, aparece na fatura conforme o banco emissor.") });
    return json({ ok: true, status: "reembolsado" });
  }
  // recusado / cancelado / aguardando: só altera pedido que ainda não foi pago
  if (antes !== "aguardando_pagamento" && antes !== "recusado") return json({ ok: true, sem_mudanca: true });
  await upd(novo);
  await historico(db, pedido.id, antes, novo, `Mercado Pago ${pg.status} ${pg.status_detail || ""}`.trim());
  return json({ ok: true, status: novo });
}

async function estornarEstoque(db, pedidoId) {
  const itens = (await db.prepare("SELECT * FROM pedido_itens WHERE pedido_id = ?").bind(pedidoId).all()).results;
  const p = await db.prepare("SELECT modalidade FROM pedidos WHERE id = ?").bind(pedidoId).first();
  for (const i of itens) {
    if (p.modalidade === "prevenda") await db.prepare("UPDATE variantes SET vendidos_prevenda = MAX(0, vendidos_prevenda - ?) WHERE sku = ?").bind(i.qtd, i.sku).run();
    else await db.prepare("UPDATE variantes SET estoque = estoque + ? WHERE sku = ?").bind(i.qtd, i.sku).run();
  }
}

// ---------------------------------------------------------------- acompanhamento e cancelamento
async function pedidoPorToken(db, codigo, token) {
  const p = await db.prepare("SELECT * FROM pedidos WHERE codigo = ?").bind(limpa(codigo, 20)).first();
  if (!p || !token || p.token !== String(token)) return null;
  return p;
}

export async function verPedido(db, codigo, token) {
  const p = await pedidoPorToken(db, codigo, token);
  if (!p) return erro(404, "Pedido não encontrado. Confira o link do e-mail.");
  const itens = (await db.prepare("SELECT * FROM pedido_itens WHERE pedido_id = ?").bind(p.id).all()).results;
  const hist = (await db.prepare("SELECT para, em FROM pedido_historico WHERE pedido_id = ? ORDER BY rowid").bind(p.id).all()).results;
  return json({ ok: true, pedido: resumoPublico(p, itens, hist) });
}

export async function cancelarPedido(env, db, codigo, token, motivo = "pedido do cliente") {
  const p = await pedidoPorToken(db, codigo, token);
  if (!p) return erro(404, "Pedido não encontrado.");
  return cancelarOuReembolsar(env, db, p, motivo);
}

export async function cancelarOuReembolsar(env, db, p, motivo) {
  if (p.status === "aguardando_pagamento" || p.status === "recusado") {
    await db.prepare("UPDATE pedidos SET status = 'cancelado', atualizado_em = datetime('now') WHERE id = ?").bind(p.id).run();
    await historico(db, p.id, p.status, "cancelado", motivo);
    await enviarEmail(env, db, { para: p.email, assunto: `Pedido ${p.codigo} cancelado`, tipo: "cancelado", ref: p.codigo,
      html: emailStatus(env, p, "Pedido cancelado", "Seu pedido foi cancelado antes do pagamento. Nenhum valor foi cobrado. Se o PIX ou boleto já tiver sido pago, o reembolso é automático.") });
    return json({ ok: true, status: "cancelado" });
  }
  if (["pago", "em_producao"].includes(p.status)) {
    if (p.status === "em_producao" && motivo === "pedido do cliente")
      return erro(409, "A produção já começou. Fale com a gente pelo e-mail ou WhatsApp para combinar troca ou devolução.");
    if (!p.mp_payment_id) return erro(409, "Pagamento sem identificação no Mercado Pago: reembolso manual necessário.");
    try { await reembolsar(env, p.mp_payment_id, `refund-${p.codigo}`); }
    catch (err) { return erro(502, "O Mercado Pago não aceitou o reembolso agora. Nenhum valor foi alterado. Tente de novo ou fale com a gente."); }
    await db.prepare("UPDATE pedidos SET status = 'reembolso_solicitado', atualizado_em = datetime('now') WHERE id = ?").bind(p.id).run();
    await historico(db, p.id, p.status, "reembolso_solicitado", motivo);
    return json({ ok: true, status: "reembolso_solicitado" });
  }
  return erro(409, `Pedido ${STATUS_TEXTO[p.status] || p.status}: não pode ser cancelado por aqui.`);
}

// ---------------------------------------------------------------- fila de espera (gratuita)
export async function entrarNaFila(env, db, body) {
  const sku = limpa(body.sku, 80), nome = limpa(body.nome, 120), email = limpa(body.email, 160).toLowerCase(), wpp = soDigitos(body.whatsapp, 13);
  if (!nome) return erro(400, "Informe seu nome.");
  if (!emailValido(email)) return erro(400, "Confira o e-mail.");
  if (wpp && wpp.length < 10) return erro(400, "WhatsApp com DDD, só números.");
  if (!body.consentimento) return erro(400, "Marque o consentimento para receber o aviso.");
  const v = await db.prepare("SELECT v.*, p.nome pnome FROM variantes v JOIN produtos p ON p.id = v.produto_id WHERE v.sku = ?").bind(sku).first();
  if (!v) return erro(400, "Modelo, cor ou tamanho não encontrado.");
  const r = await db.prepare(`INSERT INTO fila_espera (produto_id, sku, cor, tamanho, nome, email, whatsapp, consentimento_em, utm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (email, sku) DO UPDATE SET status = 'aguardando', nome = excluded.nome, whatsapp = excluded.whatsapp`)
    .bind(v.produto_id, sku, v.cor, v.tamanho, nome, email, wpp, agoraISO(), JSON.stringify(utmLimpo(body.utm))).run();
  await metrica(db, "fila_espera", v.produto_id);
  await enviarEmail(env, db, { para: email, assunto: "Você está na fila de espera", tipo: "fila_confirmacao", ref: sku,
    html: emailFilaConfirmacao(env, { nome, cor: v.cor, tamanho: v.tamanho, whatsapp: wpp }, v.pnome) });
  return json({ ok: true, mensagem: "Pronto! Você será avisado quando houver disponibilidade. Isso não é uma compra nem reserva." , novo: r.meta.changes > 0 });
}

// ---------------------------------------------------------------- expiração (cron)
export async function expirarPendentes(db) {
  const { results } = await db.prepare("SELECT id, status FROM pedidos WHERE status = 'aguardando_pagamento' AND criado_em < datetime('now', '-4 days')").all();
  for (const p of results) {
    await db.prepare("UPDATE pedidos SET status = 'expirado', atualizado_em = datetime('now') WHERE id = ? AND status = 'aguardando_pagamento'").bind(p.id).run();
    await historico(db, p.id, p.status, "expirado", "pagamento não concluído em 4 dias");
  }
  return results.length;
}

// ---------------------------------------------------------------- reenviar link de acompanhamento
// Resposta sempre igual (não revela se o pedido ou o e-mail existem).
export async function reenviarLink(env, db, body) {
  const codigo = limpa(body.codigo, 20).toUpperCase(), email = limpa(body.email, 160).toLowerCase();
  const generico = json({ ok: true, mensagem: "Se o código e o e-mail estiverem certos, o link chega em alguns minutos. Confira também o spam." });
  if (!/^PTF-[A-Z0-9]{6}$/.test(codigo) || !emailValido(email)) return generico;
  const p = await db.prepare("SELECT * FROM pedidos WHERE codigo = ? AND email = ?").bind(codigo, email).first();
  if (!p) return generico;
  const recente = await db.prepare("SELECT COUNT(*) n FROM emails WHERE ref = ? AND tipo = 'reenvio_link' AND criado_em > datetime('now', '-10 minutes')").bind(codigo).first();
  if (recente.n >= 2) return generico;
  await enviarEmail(env, db, { para: p.email, assunto: `Link do seu pedido ${p.codigo}`, tipo: "reenvio_link", ref: p.codigo,
    html: emailStatus(env, p, "Seu link de acompanhamento", `Status atual: <b>${STATUS_TEXTO[p.status] || p.status}</b>.`) });
  return generico;
}
