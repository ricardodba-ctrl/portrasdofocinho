// Mercado Pago — Checkout Pro (PIX, cartão, boleto e saldo na conta) + webhook com assinatura.
// Documentação: https://www.mercadopago.com.br/developers/pt/docs/checkout-pro
import { hmacHex, iguaisSeguro } from "./util.js";

const base = env => env.MP_API_BASE || "https://api.mercadopago.com";

export const mpConfigurado = env => Boolean(env.MP_ACCESS_TOKEN);

export async function mpFetch(env, path, opts = {}) {
  const r = await fetch(base(env) + path, {
    ...opts,
    headers: { authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, "content-type": "application/json", ...(opts.headers || {}) },
  });
  const txt = await r.text();
  let body; try { body = JSON.parse(txt); } catch { body = { raw: txt }; }
  if (!r.ok) {
    const e = new Error(`Mercado Pago ${r.status}: ${body.message || txt.slice(0, 200)}`);
    e.status = r.status; e.body = body; throw e;
  }
  return body;
}

// Dados que o cliente já informou na loja: o Mercado Pago preenche o formulário (boleto, Pix) com eles
// em vez de pedir tudo de novo.
export function dadosDoComprador(pedido) {
  const so = v => String(v || "").replace(/\D/g, "");
  const partes = String(pedido.nome || "").trim().split(/\s+/);
  let end = {};
  try { end = typeof pedido.endereco === "string" ? JSON.parse(pedido.endereco || "{}") : (pedido.endereco || {}); } catch { end = {}; }
  const payer = { name: partes[0] || "", surname: partes.slice(1).join(" "), email: pedido.email };
  const cpf = so(pedido.cpf);
  if (cpf.length === 11) payer.identification = { type: "CPF", number: cpf };
  const tel = so(pedido.telefone);
  if (tel.length >= 10) payer.phone = { area_code: tel.slice(0, 2), number: tel.slice(2) };
  if (so(end.cep).length === 8) payer.address = { zip_code: so(end.cep), street_name: String(end.rua || ""), street_number: String(end.numero || "") };
  return payer;
}

// Cria a preferência de pagamento. O valor cobrado vem do banco, nunca do navegador.
export async function criarPreferencia(env, pedido, itens) {
  const site = env.SITE_URL.replace(/\/$/, "");
  const api = env.API_URL.replace(/\/$/, "");
  const volta = `${site}/pedido/?c=${encodeURIComponent(pedido.codigo)}&t=${encodeURIComponent(pedido.token)}`;
  const items = itens.map(i => ({
    id: i.sku, title: `${i.nome} · ${i.cor} · ${i.tamanho}`.slice(0, 250), quantity: i.qtd,
    unit_price: i.preco_unit / 100, currency_id: "BRL", category_id: "fashion",
  }));
  if (pedido.frete > 0) items.push({ id: "frete", title: "Frete", quantity: 1, unit_price: pedido.frete / 100, currency_id: "BRL" });
  const body = {
    items,
    external_reference: pedido.codigo,
    payer: dadosDoComprador(pedido),
    back_urls: { success: volta, pending: volta, failure: volta },
    auto_return: "approved",
    notification_url: `${api}/api/webhooks/mercadopago`,
    statement_descriptor: "PORTRASDOFOCINHO",
    metadata: { pedido: pedido.codigo, modalidade: pedido.modalidade },
    expires: true,
    expiration_date_to: new Date(Date.now() + 3 * 86400000).toISOString().replace("Z", "-00:00"),
  };
  const pref = await mpFetch(env, "/checkout/preferences", {
    method: "POST", body: JSON.stringify(body), headers: { "x-idempotency-key": `pref-${pedido.codigo}` },
  });
  const sandbox = (env.MP_AMBIENTE || "teste") === "teste";
  return { id: pref.id, url: (sandbox && pref.sandbox_init_point) || pref.init_point };
}

export const buscarPagamento = (env, id) => mpFetch(env, `/v1/payments/${encodeURIComponent(id)}`);

export const reembolsar = (env, paymentId, chave) =>
  mpFetch(env, `/v1/payments/${encodeURIComponent(paymentId)}/refunds`, {
    method: "POST", body: "{}", headers: { "x-idempotency-key": chave },
  });

// Valida o cabeçalho x-signature (ts=...,v1=...) com a chave secreta do webhook.
// Manifesto oficial: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"
export async function assinaturaValida(env, req, dataId) {
  if (!env.MP_WEBHOOK_SECRET) return false;
  const sig = req.headers.get("x-signature") || "";
  const reqId = req.headers.get("x-request-id") || "";
  const partes = Object.fromEntries(sig.split(",").map(p => p.trim().split("=")).filter(p => p.length === 2));
  if (!partes.ts || !partes.v1) return false;
  // Rejeita notificações com mais de 15 minutos (ts em milissegundos ou segundos).
  const ts = Number(partes.ts); const ms = ts > 1e12 ? ts : ts * 1000;
  if (!Number.isFinite(ms) || Math.abs(Date.now() - ms) > 15 * 60 * 1000) return false;
  const id = /^[a-z0-9]+$/i.test(dataId) ? String(dataId).toLowerCase() : dataId;
  let manifesto = `id:${id};`;
  if (reqId) manifesto += `request-id:${reqId};`;
  manifesto += `ts:${partes.ts};`;
  const esperado = await hmacHex(env.MP_WEBHOOK_SECRET, manifesto);
  return iguaisSeguro(esperado, partes.v1);
}

// Decide se um aviso de webhook segue para processamento.
// A fonte da verdade é sempre a consulta à API do Mercado Pago com o nosso token (o corpo do aviso nunca é usado),
// então um aviso sem assinatura válida só pode provocar uma reconsulta de um ID real da nossa conta.
// Por isso, sem MP_WEBHOOK_ESTRITO=1, aceitamos avisos com assinatura que não confere (ex.: chave secreta
// desatualizada), com ID em formato válido e limite por minuto. Com MP_WEBHOOK_ESTRITO=1, só com assinatura válida.
const semAssinatura = { min: 0, n: 0 };
export async function avisoAceito(env, req, dataId) {
  const valida = await assinaturaValida(env, req, dataId);
  if (valida) return { valida: true, aceito: true };
  if (String(env.MP_WEBHOOK_ESTRITO || "") === "1") return { valida: false, aceito: false, motivo: "assinatura inválida" };
  if (!/^[a-z0-9-]{1,64}$/i.test(String(dataId || ""))) return { valida: false, aceito: false, motivo: "id inválido" };
  const min = Math.floor(Date.now() / 60000);
  if (semAssinatura.min !== min) { semAssinatura.min = min; semAssinatura.n = 0; }
  if (++semAssinatura.n > 60) return { valida: false, aceito: false, motivo: "limite de avisos sem assinatura" };
  console.warn(`webhook MP sem assinatura válida (conferido na API): ${dataId}`);
  return { valida: false, aceito: true };
}

// Tradução do status do Mercado Pago para o status do pedido.
export function statusDoPedido(mpStatus) {
  return ({
    approved: "pago", authorized: "aguardando_pagamento", pending: "aguardando_pagamento", in_process: "aguardando_pagamento",
    in_mediation: "pago", rejected: "recusado", cancelled: "cancelado", refunded: "reembolsado", charged_back: "reembolsado",
  })[mpStatus] || null;
}
