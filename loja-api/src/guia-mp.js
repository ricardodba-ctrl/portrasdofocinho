// GUIA PET — Mercado Pago: assinatura recorrente no cartão (Preapproval, "assinatura sem plano associado")
// e Pix mensal avulso (Checkout Pro, sem renovação automática). Nenhum dado de cartão passa por aqui.
// Docs: https://www.mercadopago.com.br/developers/pt/docs/subscriptions
import { mpFetch } from "./mercadopago.js";
import { site, apiBase, links } from "./guia-base.js";

export async function criarAssinaturaMP(env, a, plano) {
  const l = await links(env, a.codigo);
  const body = {
    reason: `Guia Pet · Plano ${plano.nome}`.slice(0, 250),
    external_reference: a.codigo,
    payer_email: a.email,
    auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: a.preco / 100, currency_id: "BRL" },
    back_url: l.assinatura,
    status: "pending",
  };
  const r = await mpFetch(env, "/preapproval", { method: "POST", body: JSON.stringify(body), headers: { "x-idempotency-key": `gp-pre-${a.codigo}` } });
  const sandbox = (env.MP_AMBIENTE || "teste") === "teste";
  return { id: r.id, url: (sandbox && r.sandbox_init_point) || r.init_point, status: r.status };
}

export const buscarAssinaturaMP = (env, id) => mpFetch(env, `/preapproval/${encodeURIComponent(id)}`);
export const buscarCobrancaMP = (env, id) => mpFetch(env, `/authorized_payments/${encodeURIComponent(id)}`);
export const buscarPagamentoMP = (env, id) => mpFetch(env, `/v1/payments/${encodeURIComponent(id)}`);

// status: "cancelled" | "paused" | "authorized"
export const mudarAssinaturaMP = (env, id, status) =>
  mpFetch(env, `/preapproval/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ status }) });
export const mudarValorMP = (env, id, centavos) =>
  mpFetch(env, `/preapproval/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ auto_recurring: { transaction_amount: centavos / 100, currency_id: "BRL" } }) });

// Pix: uma preferência por mês, só com Pix. A confirmação vem pelo webhook "payment" (external_reference = código).
export async function criarPixMP(env, a, plano, competencia) {
  const l = await links(env, a.codigo);
  const body = {
    items: [{ id: `guia-${plano.id}`, title: `Guia Pet · Plano ${plano.nome} · 1 mês`, quantity: 1, unit_price: a.preco / 100, currency_id: "BRL", category_id: "services" }],
    external_reference: a.codigo,
    payer: { email: a.email },
    payment_methods: { excluded_payment_types: [{ id: "credit_card" }, { id: "debit_card" }, { id: "ticket" }, { id: "prepaid_card" }], installments: 1 },
    back_urls: { success: l.assinatura, pending: l.assinatura, failure: l.assinatura },
    auto_return: "approved",
    notification_url: `${apiBase(env)}/api/webhooks/mercadopago`,
    statement_descriptor: "PORTRASDOFOCINHO",
    metadata: { guia: a.codigo, competencia },
    expires: true,
    expiration_date_to: new Date(Date.now() + 3 * 86400000).toISOString().replace("Z", "-00:00"),
  };
  const r = await mpFetch(env, "/checkout/preferences", { method: "POST", body: JSON.stringify(body), headers: { "x-idempotency-key": `gp-pix-${a.codigo}-${competencia}` } });
  const sandbox = (env.MP_AMBIENTE || "teste") === "teste";
  return { id: r.id, url: (sandbox && r.sandbox_init_point) || r.init_point };
}

export { site };
