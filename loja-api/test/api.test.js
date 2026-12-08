// Testes de ponta a ponta da API da loja, rodando o Worker no Node com SQLite (D1 local)
// e um SIMULADOR do Mercado Pago e do Brevo (fetch interceptado). Nenhuma chamada real, nenhuma cobrança.
//   cd loja-api && node --test test/
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHmac } from "node:crypto";
import worker from "../src/index.js";
import { criarD1 } from "./d1-local.js";
import { expirarPendentes } from "../src/loja.js";
import { canal } from "../src/ecossistema.js";

const DIR = dirname(fileURLToPath(import.meta.url));
const API = "https://api.loja.test";
const SITE = "https://portrasdofocinho.com";
let env, db;

// ------------------------------------------------------------ simulador Mercado Pago + Brevo
const mp = { prefs: [], pagamentos: new Map(), reembolsos: [], emails: [], falharPref: false };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const body = opts.body ? JSON.parse(opts.body) : null;
  const ok = (j, s = 200) => new Response(JSON.stringify(j), { status: s, headers: { "content-type": "application/json" } });
  if (u.host === "mp.test") {
    assert.equal(opts.headers.authorization, "Bearer TEST-123", "usa o token de teste");
    if (u.pathname === "/checkout/preferences") {
      if (mp.falharPref) return ok({ message: "erro simulado" }, 500);
      mp.prefs.push({ body, idem: opts.headers["x-idempotency-key"] });
      return ok({ id: "pref-" + mp.prefs.length, init_point: "https://mp.test/checkout?pref=" + mp.prefs.length, sandbox_init_point: "https://sandbox.mp.test/checkout?pref=" + mp.prefs.length });
    }
    let m = u.pathname.match(/^\/v1\/payments\/(\w+)\/refunds$/);
    if (m) { mp.reembolsos.push({ id: m[1], idem: opts.headers["x-idempotency-key"] }); return ok({ id: 1, status: "approved" }, 201); }
    m = u.pathname.match(/^\/v1\/payments\/(\w+)$/);
    if (m) return mp.pagamentos.has(m[1]) ? ok(mp.pagamentos.get(m[1])) : ok({ message: "not found" }, 404);
  }
  if (u.host === "brevo.test") { mp.emails.push(body); return ok({ messageId: "x" }, 201); }
  if (u.host === "api.github.com") return new Response(null, { status: 204 });
  if (u.host === "yt.test" && u.pathname === "/feeds/videos.xml") return new Response("<feed><entry><yt:videoId>abc123</yt:videoId><title>Por que o gato &amp; o pote</title><published>2026-12-03T10:00:00+00:00</published><media:group><media:community><media:statistics views=\"1234\"/></media:community></media:group></entry></feed>", { status: 200 });
  if (u.host === "yt.test" && u.pathname.startsWith("/channel/")) return new Response("<html>... 10,8 mil inscritos ...</html>", { status: 200 });
  return realFetch(url, opts);
};

const req = (method, path, body, headers = {}) => worker.fetch(new Request(API + path, {
  method, headers: { "content-type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined }), env);
const j = async r => ({ status: r.status, body: await r.json(), headers: r.headers });
let cookie = "";
const adm = (method, path, body) => req(method, "/api/admin/" + path, body, { cookie, origin: API });

function assinarWebhook(dataId, reqId = "req-1", ts = Date.now()) {
  const v1 = createHmac("sha256", env.MP_WEBHOOK_SECRET).update(`id:${dataId};request-id:${reqId};ts:${ts};`).digest("hex");
  return { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": reqId };
}
const webhook = (id, h = assinarWebhook(id)) => req("POST", `/api/webhooks/mercadopago?data.id=${id}&type=payment`, { type: "payment", action: "payment.updated", data: { id } }, h);

const cliente = { nome: "Maria Teste da Silva", email: "maria@example.com", telefone: "11 98888-7777", cpf: "529.982.247-25" };
const endereco = { cep: "09750-000", rua: "Rua Teste", numero: "100", bairro: "Centro", cidade: "São Bernardo do Campo", uf: "SP" };
const novoCheckout = (itens, extra = {}) => ({ idem_key: crypto.randomUUID(), itens, cliente, endereco, aceite_termos: true, aceite_prevenda: true, utm: { utm_source: "instagram", utm_campaign: "lancamento", hack: "x" }, ...extra });

before(() => {
  db = criarD1(join(DIR, "..", "migrations"));
  env = { DB: db, SITE_URL: SITE, SITE_ORIGINS: SITE + ",http://localhost:8000", API_URL: API, MP_API_BASE: "https://mp.test",
    ADMIN_PASSWORD: "senha-forte-de-teste", SESSION_SECRET: "segredo-sessao", MP_WEBHOOK_SECRET: "segredo-webhook", YT_CHANNEL_ID: "UCteste", YT_FEED_BASE: "https://yt.test" };
});

// ------------------------------------------------------------ catálogo e segurança básica
test("catálogo: 15 modelos (11 Pet Lover + 4 Patas que Transformam) fora de venda, 129 variações e 21 afiliados com links preservados", async () => {
  const { status, body } = await j(await req("GET", "/api/catalogo"));
  assert.equal(status, 200);
  assert.equal(body.produtos.length, 15);
  assert.equal(body.produtos.reduce((s, p) => s + p.variantes.length, 0), 129);
  assert.ok(body.produtos.every(p => !p.a_venda && p.variantes.every(v => v.disp === "indisponivel")));
  assert.equal(body.afiliados.length, 21);
  assert.ok(body.afiliados.every(a => /^https:\/\/meli\.la\/\w+$/.test(a.link)));
  assert.equal(body.pagamento_configurado, false);
});

test("sem credencial do Mercado Pago o checkout recusa sem cobrar", async () => {
  const r = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-m", qtd: 1 }])));
  assert.equal(r.status, 503);
  assert.match(r.body.erro, /Nenhuma cobrança/);
  env.MP_ACCESS_TOKEN = "TEST-123"; env.MP_AMBIENTE = "teste";
});

test("CORS só libera o site", async () => {
  const ok = await req("GET", "/api/catalogo", null, { origin: SITE });
  assert.equal(ok.headers.get("access-control-allow-origin"), SITE);
  const nao = await req("GET", "/api/catalogo", null, { origin: "https://golpe.example" });
  assert.equal(nao.headers.get("access-control-allow-origin"), null);
});

test("painel: exige login, bloqueia força bruta e CSRF", async () => {
  assert.equal((await req("GET", "/api/admin/pedidos")).status, 401);
  const g = await req("GET", "/gestao");
  assert.match(g.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  for (let i = 0; i < 5; i++) assert.equal((await req("POST", "/api/admin/login", { senha: "errada" }, { "cf-connecting-ip": "1.2.3.4" })).status, 401);
  assert.equal((await req("POST", "/api/admin/login", { senha: "senha-forte-de-teste" }, { "cf-connecting-ip": "1.2.3.4" })).status, 429);
  const r = await req("POST", "/api/admin/login", { senha: "senha-forte-de-teste" }, { "cf-connecting-ip": "5.6.7.8" });
  assert.equal(r.status, 200);
  const sc = r.headers.get("set-cookie");
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Secure/);
  cookie = sc.split(";")[0];
  assert.equal((await req("PUT", "/api/admin/config", { prevenda_aberta: true }, { cookie, origin: "https://golpe.example" })).status, 403);
  assert.equal((await req("GET", "/api/admin/pedidos", null, { cookie: "ptf_adm=99999999999999.falsa" })).status, 401);
});

test("produto sem arte aprovada não pode ser ativado nem vendido", async () => {
  assert.equal((await adm("PUT", "produtos/cam-focinho", { aprovado: false })).status, 200);
  assert.equal((await adm("PUT", "produtos/cam-focinho", { ativo: true })).status, 409);
  const r = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-m", qtd: 1 }])));
  assert.equal(r.status, 409);
  assert.equal(mp.prefs.length, 0);
});

test("aprovar, ativar e abrir a pré-venda pelo painel", async () => {
  assert.equal((await adm("PUT", "produtos/cam-focinho", { aprovado: true, ativo: true })).status, 200);
  assert.equal((await adm("PUT", "produtos/bone-focinho", { aprovado: true, ativo: true })).status, 200);
  assert.equal((await adm("PUT", "produtos/cam-focinho", { prazo_dias: 45 })).status, 400, "prazo acima de 30 dias é recusado");
  const c = await j(await req("GET", "/api/catalogo"));
  assert.equal(c.body.produtos.find(p => p.id === "cam-focinho").variantes[0].disp, "esgotado", "pré-venda fechada = esgotado");
  assert.equal((await adm("PUT", "config", { prevenda_aberta: true })).status, 200);
  const c2 = await j(await req("GET", "/api/catalogo"));
  assert.ok(c2.body.produtos.find(p => p.id === "cam-focinho").variantes.every(v => v.disp === "prevenda"));
});

// ------------------------------------------------------------ checkout
test("checkout valida dados do comprador e aceite da pré-venda", async () => {
  let r = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-m", qtd: 1 }], { cliente: { ...cliente, cpf: "111.111.111-11" } })));
  assert.equal(r.status, 400); assert.ok(r.body.campos.includes("CPF válido"));
  r = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-m", qtd: 1 }], { aceite_prevenda: false })));
  assert.equal(r.status, 400); assert.match(r.body.erro, /pré-venda/);
  r = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-m", qtd: 0 }])));
  assert.equal(r.status, 400);
  r = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "nao-existe", qtd: 1 }])));
  assert.equal(r.status, 400);
  assert.equal(mp.prefs.length, 0);
});

let pedidoA;
test("checkout cria pedido com preço do banco, frete e preferência no Mercado Pago (ambiente de teste)", async () => {
  const body = novoCheckout([{ sku: "cam-focinho-preto-m", qtd: 2, preco: 1 }, { sku: "bone-focinho-areia-unico", qtd: 1 }]);
  const r = await j(await req("POST", "/api/checkout", body));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.total, 2 * 12590 + 9590 + 1990, "preço vem do banco; o preço enviado pelo navegador é ignorado");
  assert.match(r.body.checkout_url, /^https:\/\/sandbox\.mp\.test/, "em teste usa o sandbox_init_point");
  const pref = mp.prefs.at(-1);
  assert.equal(pref.body.external_reference, r.body.codigo);
  assert.equal(pref.body.notification_url, API + "/api/webhooks/mercadopago");
  assert.equal(pref.idem, "pref-" + r.body.codigo);
  assert.deepEqual(pref.body.items.map(i => i.unit_price), [125.9, 95.9, 19.9]);
  pedidoA = { ...r.body, idem: body.idem_key };
  const p = await db.prepare("SELECT * FROM pedidos WHERE codigo = ?").bind(r.body.codigo).first();
  assert.equal(p.status, "aguardando_pagamento");
  assert.equal(p.modalidade, "prevenda");
  assert.ok(p.prazo_ate);
  assert.deepEqual(JSON.parse(p.utm), { utm_source: "instagram", utm_campaign: "lancamento" }, "guarda só UTMs conhecidas");
  const em = await db.prepare("SELECT * FROM emails WHERE ref = ?").bind(r.body.codigo).first();
  assert.equal(em.status, "sem_credencial", "sem chave do Brevo o e-mail não é enviado e isso fica registrado");
});

test("idempotência: reenviar o mesmo checkout não cria outro pedido nem outra cobrança", async () => {
  const antes = mp.prefs.length;
  const r = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-m", qtd: 2 }], { idem_key: pedidoA.idem })));
  assert.equal(r.body.repetido, true);
  assert.equal(r.body.codigo, pedidoA.codigo);
  assert.equal(mp.prefs.length, antes);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM pedidos").first()).n, 1);
});

test("a página de retorno NÃO confirma pagamento: só o webhook confirma", async () => {
  const r = await j(await req("GET", `/api/pedidos/${pedidoA.codigo}?t=${pedidoA.token}`));
  assert.equal(r.body.pedido.status, "aguardando_pagamento");
  assert.ok(r.body.pedido.checkout_url);
  assert.equal((await req("GET", `/api/pedidos/${pedidoA.codigo}?t=token-errado`)).status, 404);
});

// ------------------------------------------------------------ webhook
test("webhook com assinatura inválida ou antiga é recusado no modo estrito", async () => {
  mp.pagamentos.set("9001", { id: 9001, status: "approved", external_reference: pedidoA.codigo, transaction_amount: pedidoA.total / 100, currency_id: "BRL", payment_type_id: "bank_transfer" });
  env.MP_WEBHOOK_ESTRITO = "1";
  try {
    assert.equal((await webhook("9001", { "x-signature": "ts=1,v1=abc", "x-request-id": "r" })).status, 401);
    assert.equal((await webhook("9001", assinarWebhook("9001", "r", Date.now() - 3600_000))).status, 401);
  } finally { delete env.MP_WEBHOOK_ESTRITO; }
  const p = await db.prepare("SELECT status FROM pedidos WHERE codigo = ?").bind(pedidoA.codigo).first();
  assert.equal(p.status, "aguardando_pagamento");
});

test("webhook sem assinatura válida (modo padrão) só reconsulta o Mercado Pago: ID inexistente não muda nada", async () => {
  const r = await webhook("77777", { "x-signature": "ts=1,v1=abc", "x-request-id": "r" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).ignorado, true);
  assert.equal((await webhook("../x", { "x-signature": "ts=1,v1=abc", "x-request-id": "r" })).status, 401, "ID fora do formato");
  const p = await db.prepare("SELECT status FROM pedidos WHERE codigo = ?").bind(pedidoA.codigo).first();
  assert.equal(p.status, "aguardando_pagamento");
});

test("webhook PIX aprovado confirma o pedido, conta o lote e registra e-mail", async () => {
  env.BREVO_API_KEY = "xkeysib-teste"; env.EMAIL_REMETENTE = "loja@portrasdofocinho.com"; env.BREVO_API_BASE = "https://brevo.test";
  const r = await j(await webhook("9001"));
  assert.equal(r.body.status, "pago");
  const p = await db.prepare("SELECT * FROM pedidos WHERE codigo = ?").bind(pedidoA.codigo).first();
  assert.equal(p.status, "pago"); assert.equal(p.mp_payment_id, "9001"); assert.equal(p.pagamento_metodo, "bank_transfer"); assert.ok(p.pago_em);
  const v = await db.prepare("SELECT vendidos_prevenda FROM variantes WHERE sku = 'cam-focinho-preto-m'").first();
  assert.equal(v.vendidos_prevenda, 2);
  assert.equal(mp.emails.at(-1).to[0].email, "maria@example.com");
  assert.match(mp.emails.at(-1).subject, /Pagamento confirmado/);
});

test("webhook repetido é ignorado (idempotente)", async () => {
  const n = mp.emails.length;
  const r = await j(await webhook("9001", assinarWebhook("9001", "req-2")));
  assert.equal(r.body.duplicado, true);
  assert.equal((await db.prepare("SELECT vendidos_prevenda FROM variantes WHERE sku = 'cam-focinho-preto-m'").first()).vendidos_prevenda, 2);
  assert.equal(mp.emails.length, n);
});

test("cartão recusado e valor divergente não confirmam pedido", async () => {
  const b = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "bone-focinho-preto-unico", qtd: 1 }])));
  mp.pagamentos.set("9002", { id: 9002, status: "rejected", status_detail: "cc_rejected_insufficient_amount", external_reference: b.body.codigo, transaction_amount: b.body.total / 100, payment_type_id: "credit_card" });
  assert.equal((await j(await webhook("9002"))).body.status, "recusado");
  mp.pagamentos.set("9003", { id: 9003, status: "approved", external_reference: b.body.codigo, transaction_amount: 1.0, currency_id: "BRL", payment_type_id: "credit_card" });
  assert.equal((await j(await webhook("9003"))).body.alerta, "valor_divergente");
  let p = await db.prepare("SELECT * FROM pedidos WHERE codigo = ?").bind(b.body.codigo).first();
  assert.equal(p.status, "recusado"); assert.match(p.alerta, /diferente/);
  mp.pagamentos.set("9004", { id: 9004, status: "approved", external_reference: b.body.codigo, transaction_amount: b.body.total / 100, currency_id: "BRL", payment_type_id: "credit_card" });
  assert.equal((await j(await webhook("9004"))).body.status, "pago", "nova tentativa no cartão aprovada");
});

// ------------------------------------------------------------ pós-venda
test("painel: transições de status, rastreio obrigatório e e-mails", async () => {
  assert.equal((await adm("POST", `pedidos/${pedidoA.codigo}/status`, { status: "entregue" })).status, 409);
  assert.equal((await adm("POST", `pedidos/${pedidoA.codigo}/status`, { status: "em_producao" })).status, 200);
  assert.equal((await adm("POST", `pedidos/${pedidoA.codigo}/status`, { status: "enviado" })).status, 400);
  assert.equal((await adm("POST", `pedidos/${pedidoA.codigo}/status`, { status: "enviado", rastreio: "AA123456789BR" })).status, 200);
  const r = await j(await req("GET", `/api/pedidos/${pedidoA.codigo}?t=${pedidoA.token}`));
  assert.equal(r.body.pedido.status, "enviado"); assert.equal(r.body.pedido.rastreio, "AA123456789BR");
  assert.deepEqual(r.body.pedido.historico.map(h => h.para), ["aguardando_pagamento", "pago", "em_producao", "enviado"]);
  const d = await j(await adm("GET", `pedidos/${pedidoA.codigo}`));
  assert.equal(d.body.pedido.token, undefined, "o painel não expõe o token do cliente");
});

test("cancelamento antes do pagamento e reembolso de pedido pago (pré-venda)", async () => {
  const a = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-off-white-g", qtd: 1 }])));
  let c = await j(await req("POST", `/api/pedidos/${a.body.codigo}/cancelar`, { t: a.body.token }));
  assert.equal(c.body.status, "cancelado");

  const b = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-areia-p", qtd: 1 }])));
  mp.pagamentos.set("9010", { id: 9010, status: "approved", external_reference: b.body.codigo, transaction_amount: b.body.total / 100, currency_id: "BRL", payment_type_id: "credit_card" });
  await webhook("9010");
  assert.equal((await db.prepare("SELECT vendidos_prevenda v FROM variantes WHERE sku = 'cam-focinho-areia-p'").first()).v, 1);
  c = await j(await req("POST", `/api/pedidos/${b.body.codigo}/cancelar`, { t: b.body.token }));
  assert.equal(c.body.status, "reembolso_solicitado");
  assert.deepEqual(mp.reembolsos.at(-1), { id: "9010", idem: "refund-" + b.body.codigo });
  mp.pagamentos.set("9010", { ...mp.pagamentos.get("9010"), status: "refunded" });
  assert.equal((await j(await webhook("9010"))).body.status, "reembolsado");
  assert.equal((await db.prepare("SELECT vendidos_prevenda v FROM variantes WHERE sku = 'cam-focinho-areia-p'").first()).v, 0, "devolve a vaga do lote");
  assert.equal((await req("POST", `/api/pedidos/${b.body.codigo}/cancelar`, { t: "errado" })).status, 404);
});

test("cliente não cancela sozinho depois que a produção começou", async () => {
  const b = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-areia-m", qtd: 1 }])));
  mp.pagamentos.set("9011", { id: 9011, status: "approved", external_reference: b.body.codigo, transaction_amount: b.body.total / 100, currency_id: "BRL", payment_type_id: "credit_card" });
  await webhook("9011");
  await adm("POST", `pedidos/${b.body.codigo}/status`, { status: "em_producao" });
  assert.equal((await req("POST", `/api/pedidos/${b.body.codigo}/cancelar`, { t: b.body.token })).status, 409);
});

test("limite do lote: esgota a variação e bloqueia novos pedidos", async () => {
  assert.equal((await adm("PUT", "variantes/cam-focinho-preto-g", { limite_prevenda: 1 })).status, 200);
  const a = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-g", qtd: 2 }])));
  assert.equal(a.status, 409, "pede 2 com 1 vaga");
  const b = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-g", qtd: 1 }])));
  assert.equal(b.status, 200);
  mp.pagamentos.set("9020", { id: 9020, status: "approved", external_reference: b.body.codigo, transaction_amount: b.body.total / 100, currency_id: "BRL" });
  await webhook("9020");
  const c = await j(await req("GET", "/api/catalogo"));
  assert.equal(c.body.produtos.find(p => p.id === "cam-focinho").variantes.find(v => v.sku === "cam-focinho-preto-g").disp, "esgotado");
  assert.equal((await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-g", qtd: 1 }]))).status, 409);
});

test("pronta entrega: estoque baixa no pagamento", async () => {
  await adm("PUT", "variantes/bone-focinho-oliva-unico", { estoque: 2 });
  const c = await j(await req("GET", "/api/catalogo"));
  assert.equal(c.body.produtos.find(p => p.id === "bone-focinho").variantes.find(v => v.sku === "bone-focinho-oliva-unico").disp, "pronta_entrega");
  const b = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "bone-focinho-oliva-unico", qtd: 2 }], { aceite_prevenda: false })));
  assert.equal(b.status, 200, JSON.stringify(b.body));
  mp.pagamentos.set("9030", { id: 9030, status: "approved", external_reference: b.body.codigo, transaction_amount: b.body.total / 100, currency_id: "BRL" });
  await webhook("9030");
  assert.equal((await db.prepare("SELECT estoque FROM variantes WHERE sku = 'bone-focinho-oliva-unico'").first()).estoque, 0);
  const p = await db.prepare("SELECT modalidade FROM pedidos WHERE codigo = ?").bind(b.body.codigo).first();
  assert.equal(p.modalidade, "pronta_entrega");
});

test("falha do Mercado Pago ao criar pagamento: pedido cancelado, nada cobrado", async () => {
  mp.falharPref = true;
  const r = await j(await req("POST", "/api/checkout", novoCheckout([{ sku: "cam-focinho-preto-p", qtd: 1 }])));
  mp.falharPref = false;
  assert.equal(r.status, 502); assert.match(r.body.erro, /Nenhuma cobrança/);
});

// ------------------------------------------------------------ fila de espera e métricas
test("fila de espera gratuita por variação, sem duplicar, com aviso pelo painel", async () => {
  const f = { sku: "mol-pet-lover-preto-m", nome: "João", email: "joao@example.com", whatsapp: "11977776666", consentimento: true, utm: { utm_source: "youtube" } };
  assert.equal((await req("POST", "/api/fila", { ...f, consentimento: false })).status, 400);
  assert.equal((await req("POST", "/api/fila", { ...f, email: "ruim" })).status, 400);
  const r = await j(await req("POST", "/api/fila", f));
  assert.equal(r.status, 200); assert.match(r.body.mensagem, /não é uma compra/);
  await req("POST", "/api/fila", f);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM fila_espera").first()).n, 1);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM pedidos WHERE email = 'joao@example.com'").first()).n, 0, "fila não gera pedido nem cobrança");
  const av = await j(await adm("POST", "fila/avisar", { sku: "mol-pet-lover-preto-m" }));
  assert.equal(av.body.avisados, 1);
  assert.equal((await db.prepare("SELECT status FROM fila_espera").first()).status, "avisado");
});

test("métricas e indicadores do painel", async () => {
  assert.equal((await req("POST", "/api/metricas", { tipo: "apagar_tudo" })).status, 400);
  for (let i = 0; i < 10; i++) await req("POST", "/api/metricas", { tipo: "view_item", ref: "cam-focinho" });
  await req("POST", "/api/metricas", { tipo: "click_oferta", ref: "ml-fonte-agua" });
  await req("POST", "/api/metricas", { tipo: "begin_checkout", ref: "carrinho" });
  const r = await j(await adm("GET", "resumo?dias=30"));
  assert.equal(r.status, 200);
  assert.ok(r.body.vendas >= 5); assert.ok(r.body.faturamento > 0);
  assert.equal(r.body.ticket_medio, Math.round(r.body.faturamento / r.body.vendas));
  assert.equal(r.body.funil.view_item, 10);
  assert.equal(r.body.cliques_afiliados[0].ref, "ml-fonte-agua");
  assert.equal(r.body.mais_vendidos[0].produto_id, "cam-focinho");
});

test("afiliados: desconto e nota só com dados reais; link https obrigatório", async () => {
  assert.equal((await adm("PUT", "afiliados/ml-fonte-agua", { preco: "89,90", preco_antigo: "79,90" })).status, 400);
  assert.equal((await adm("PUT", "afiliados/ml-fonte-agua", { nota: "4.8" })).status, 400, "nota sem fonte");
  assert.equal((await adm("PUT", "afiliados/ml-fonte-agua", { link: "javascript:alert(1)" })).status, 400);
  assert.equal((await adm("PUT", "afiliados/ml-fonte-agua", { preco: "79,90", preco_antigo: "99,90" })).status, 200);
  const a = await db.prepare("SELECT * FROM afiliados WHERE id = 'ml-fonte-agua'").first();
  assert.equal(a.preco, 7990); assert.equal(a.preco_antigo, 9990); assert.ok(a.preco_conferido_em);
  assert.equal(a.link, "https://meli.la/2dnErNg", "link de afiliado intacto");
  assert.equal((await adm("POST", "afiliados", { id: "novo-teste", nome: "Produto novo", link: "https://meli.la/abc", categoria: "passeio", animal: "caes" })).status, 200);
  assert.equal((await adm("POST", "afiliados", { id: "novo-teste", nome: "Duplicado", link: "https://meli.la/abc" })).status, 409);
});

test("pedidos não pagos expiram após 4 dias", async () => {
  await db.prepare("UPDATE pedidos SET criado_em = datetime('now', '-5 days') WHERE status = 'aguardando_pagamento'").run();
  const n = await expirarPendentes(db);
  assert.ok(n >= 0);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM pedidos WHERE status = 'aguardando_pagamento'").first()).n, 0);
});

test("minha conta: reenvio do link não revela se o pedido existe", async () => {
  const n = mp.emails.length;
  const a = await j(await req("POST", "/api/pedidos/reenviar", { codigo: pedidoA.codigo, email: "outra@example.com" }));
  const b = await j(await req("POST", "/api/pedidos/reenviar", { codigo: pedidoA.codigo, email: "maria@example.com" }));
  assert.equal(a.body.mensagem, b.body.mensagem);
  assert.equal(mp.emails.length, n + 1, "só o e-mail certo recebe");
  assert.match(mp.emails.at(-1).htmlContent, new RegExp(pedidoA.token));
});

test("webhook de pagamento inexistente (simulação do painel do MP) é ignorado com 200", async () => {
  const id = "999999999", ts = Date.now(), reqId = "req-sim";
  const v1 = (await import("node:crypto")).createHmac("sha256", env.MP_WEBHOOK_SECRET).update(`id:${id};request-id:${reqId};ts:${ts};`).digest("hex");
  const r = await worker.fetch(new Request(`${API}/api/webhooks/mercadopago?data.id=${id}&type=payment`, { method: "POST",
    headers: { "content-type": "application/json", "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": reqId }, body: JSON.stringify({ type: "payment", data: { id } }) }), env);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).ignorado, true);
});

test("preferência leva CPF, telefone e endereço do comprador (Mercado Pago não pede de novo)", async () => {
  const { dadosDoComprador } = await import("../src/mercadopago.js");
  const p = dadosDoComprador({ nome: "Maria da Silva", email: "m@ex.com", cpf: "529.982.247-25", telefone: "(11) 98765-4321",
    endereco: JSON.stringify({ cep: "09750-000", rua: "Rua A", numero: "10" }) });
  assert.deepEqual(p, { name: "Maria", surname: "da Silva", email: "m@ex.com", identification: { type: "CPF", number: "52998224725" },
    phone: { area_code: "11", number: "987654321" }, address: { zip_code: "09750000", street_name: "Rua A", street_number: "10" } });
  assert.deepEqual(dadosDoComprador({ nome: "Ana", email: "a@ex.com" }), { name: "Ana", surname: "", email: "a@ex.com" });
});

test("contador da campanha: só camisetas Patas com pagamento confirmado", async () => {
  const antes = (await j(await req("GET", "/api/campanha"))).body;
  assert.equal(antes.ok, true);
  const novo = async (status, itens, uf = "SP") => {
    const c = "PTF-CMP" + Math.random().toString(36).slice(2, 8).toUpperCase();
    const { meta } = await db.prepare(`INSERT INTO pedidos (codigo, token, idem_key, status, modalidade, nome, email, endereco, subtotal, frete, total, aceite_termos_em)
      VALUES (?, 't', ?, ?, 'prevenda', 'Teste', 't@example.com', ?, 0, 0, 0, datetime('now'))`).bind(c, c, status, JSON.stringify({ uf })).run();
    for (const [produto, qtd] of itens) await db.prepare(`INSERT INTO pedido_itens (pedido_id, sku, produto_id, nome, cor, tamanho, qtd, preco_unit)
      VALUES (?, ?, ?, 'x', 'x', 'M', ?, 100)`).bind(meta.last_row_id, produto + "-x-m", produto, qtd).run();
  };
  await novo("pago", [["cam-patas-horizonte", 2], ["mol-patas-transformam", 1], ["cam-focinho", 5]]);
  await novo("entregue", [["cam-patas-recomeco", 1]], "mg");
  await novo("aguardando_pagamento", [["cam-patas-horizonte", 3]]);
  await novo("reembolsado", [["cam-patas-recomeco", 4]]);
  const r = await j(await req("GET", "/api/campanha"));
  assert.equal(r.status, 200);
  assert.equal(r.body.camisetas - antes.camisetas, 3, "2 + 1 camisetas Patas pagas; Pet Lover, não pagas e reembolsadas ficam de fora");
  assert.equal(r.body.pecas - antes.pecas, 4, "inclui o moletom Patas");
  assert.match(r.headers.get("cache-control"), /max-age=60/);
  assert.deepEqual(r.body.regioes.slice(0, 2), [{ uf: "SP", pecas: 3 }, { uf: "MG", pecas: 1 }], "placar por estado: só peças Patas pagas, sigla em maiúscula");
  assert.ok(!JSON.stringify(r.body).includes("example.com"), "placar não expõe dados de cliente");
});

test("Coleção 01 é edição única: o total de peças Patas não passa do limite", async () => {
  assert.equal((await adm("PUT", "produtos/cam-patas-horizonte", { aprovado: true, ativo: true })).status, 200);
  const sku = (await db.prepare("SELECT sku FROM variantes WHERE produto_id = 'cam-patas-horizonte' ORDER BY sku LIMIT 1").first()).sku;
  const ed = n => db.prepare("INSERT INTO config (k, v) VALUES ('edicao_patas', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(String(n)).run();
  await ed(1000);
  const base = (await j(await req("GET", "/api/campanha"))).body;
  const ocupadas = 1000 - base.restam; // vendidas + reservadas por pedidos abertos
  await ed(ocupadas + 2);
  let c = await j(await req("GET", "/api/campanha"));
  assert.equal(c.body.edicao, ocupadas + 2); assert.equal(c.body.restam, 2);
  const cat = await j(await req("GET", "/api/catalogo"));
  assert.equal(cat.body.produtos.find(p => p.id === "cam-patas-horizonte").variantes[0].max, 2, "catálogo limita ao que resta da edição");
  const r3 = await j(await req("POST", "/api/checkout", novoCheckout([{ sku, qtd: 3 }])));
  assert.equal(r3.status, 409); assert.match(r3.body.erro, /restam 2/);
  const r2 = await j(await req("POST", "/api/checkout", novoCheckout([{ sku, qtd: 2 }])));
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  c = await j(await req("GET", "/api/campanha"));
  assert.equal(c.body.restam, 0, "pedido aberto reserva as peças");
  const cat2 = await j(await req("GET", "/api/catalogo"));
  assert.ok(cat2.body.produtos.find(p => p.id === "cam-patas-horizonte").variantes.every(v => v.disp === "esgotado"), "edição esgotada");
  const r1 = await j(await req("POST", "/api/checkout", novoCheckout([{ sku, qtd: 1 }])));
  assert.equal(r1.status, 409); assert.match(r1.body.erro, /esgotou/);
  await db.prepare("DELETE FROM config WHERE k = 'edicao_patas'").run();
});

// ------------------------------------------------------------ painel do ecossistema
const ev = (corpo, headers = {}) => worker.fetch(new Request(API + "/api/ev", { method: "POST", headers: { "content-type": "text/plain", origin: SITE, "user-agent": "Mozilla/5.0", ...headers }, body: JSON.stringify(corpo) }), env);

test("contagem própria: aceita eventos do site, recusa origem estranha, tipo inválido e não conta robôs", async () => {
  assert.equal((await ev({ t: "visita", o: "youtube", m: "shorts", c: "Pata-Short", p: "/artigo/pata/?x=1" })).status, 204);
  assert.equal((await ev({ t: "pagina", o: "youtube", p: "/artigo/pata/" })).status, 204);
  assert.equal((await ev({ t: "visita", o: "direto", p: "/" })).status, 204);
  assert.equal((await ev({ t: "clique", o: "youtube", m: "shorts", p: "/artigo/pata/", i: "ml-pote-racao", l: "Mercado Livre" })).status, 204);
  assert.equal((await ev({ t: "lead", o: "google", m: "cpc", c: "guia", p: "/newsletter/" })).status, 204);
  assert.equal((await ev({ t: "visita", o: "google", m: "cpc", c: "guia", p: "/newsletter/" })).status, 204);
  assert.equal((await ev({ t: "visita" }, { origin: "https://malicioso.example" })).status, 403);
  assert.equal((await ev({ t: "apagar" })).status, 400);
  assert.equal((await ev({ t: "clique" })).status, 400, "clique sem item");
  assert.equal((await ev({ t: "visita", o: "bot" }, { "user-agent": "Googlebot/2.1" })).status, 204);
  const n = (await db.prepare("SELECT SUM(n) n FROM trafego WHERE tipo = 'visita'").first()).n;
  assert.equal(n, 3, "robô e origem estranha não contam");
  const linha = await db.prepare("SELECT * FROM trafego WHERE tipo = 'visita' AND origem = 'youtube'").first();
  assert.equal(linha.pagina, "/artigo/pata/", "guarda só o caminho, sem parâmetros");
  assert.equal(linha.campanha, "pata-short");
});

test("canais: agrupa as origens em canais do negócio", () => {
  assert.equal(canal("google", "cpc"), "Anúncios");
  assert.equal(canal("google", "referral"), "Busca (Google e outros)");
  assert.equal(canal("youtube", "shorts"), "YouTube");
  assert.equal(canal("instagram", "bio"), "Instagram");
  assert.equal(canal("facebook", ""), "Facebook");
  assert.equal(canal("direto", ""), "Direto");
  assert.equal(canal("hawaii", ""), "Outros sites");
});

test("painel do ecossistema: visitas, canais, produtos clicados e custo por inscrição da campanha", async () => {
  assert.equal((await req("GET", "/api/admin/ecossistema")).status, 401, "exige login");
  const camp = await db.prepare("SELECT id FROM campanhas WHERE nome = 'PTF - Guia gratis - Leads'").first();
  assert.ok(camp, "campanha do guia já vem cadastrada");
  assert.equal((await adm("PUT", "campanhas/" + camp.id, { nome: "PTF - Guia gratis - Leads", utm_campaign: "guia", gasto: "6,50", verba: "457,20", meta_cpl: "8", inicio: "2026-12-04", fim: "2026-12-21" })).status, 200);
  assert.equal((await adm("POST", "campanhas", { nome: "" })).status, 400);
  const r = await j(await adm("GET", "ecossistema?dias=7"));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.totais.visitas, 3); assert.equal(r.body.totais.cliques, 1); assert.equal(r.body.totais.leads, 1);
  assert.equal(r.body.totais.cliques_ml, 1, "clique em 'Mercado Livre' conta no contador do ML"); assert.equal(r.body.totais.cliques_amazon, 0);
  assert.equal(r.body.serie.length, 7);
  assert.equal(r.body.canais.find(c => c.canal === "YouTube").cliques, 1);
  assert.equal(r.body.canais.find(c => c.canal === "Anúncios").leads, 1);
  const p = r.body.produtos[0];
  assert.equal(p.item, "ml-pote-racao"); assert.equal(p.canal_principal, "YouTube"); assert.equal(p.pagina_principal, "/artigo/pata/");
  const c = r.body.campanhas.find(x => x.nome === "PTF - Guia gratis - Leads");
  assert.equal(c.leads, 1); assert.equal(c.visitas, 1); assert.equal(c.gasto, 650); assert.equal(c.cpl, 650);
  assert.ok(r.body.campanhas.some(x => x.nome === "pata-short" && !x.cadastrada), "campanha só com utm aparece também");
});

test("redes: YouTube pelo feed público (sem chave) e seguidores do Instagram informados à mão", async () => {
  const r = await j(await adm("GET", "redes"));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.youtube.videos[0].views, 1234);
  assert.equal(r.body.youtube.videos[0].titulo, "Por que o gato & o pote");
  assert.equal(r.body.youtube.inscritos, 10800); assert.equal(r.body.youtube.aproximado, true);
  assert.equal(r.body.instagram.conectado, false);
  assert.equal((await adm("POST", "redes", { rede: "instagram", seguidores: "12", publicacoes: "3" })).status, 200);
  assert.equal((await adm("POST", "redes", { rede: "tiktok", seguidores: "1" })).status, 400);
  const r2 = await j(await adm("GET", "redes"));
  assert.equal(r2.body.instagram.resumo.seguidores, 12); assert.equal(r2.body.instagram.resumo.fonte, "manual");
  assert.equal(r2.body.youtube.resumo.seguidores, 10800);
});

test("Google Ads: o script atualiza gasto, cliques e impressões só com o token certo", async () => {
  const ads = (corpo, tk) => worker.fetch(new Request(API + "/api/integracoes/google-ads", { method: "POST", headers: { "content-type": "text/plain", authorization: "Bearer " + tk }, body: JSON.stringify(corpo) }), env);
  const lote = { campanhas: [{ id: "24601572616", nome: "PTF - Guia gratis - Leads", custo: 18.16, cliques: 50, impressoes: 4128, conversoes: 0, ativa: true }, { id: "999", nome: "PTF - Nova", custo: 1.5, cliques: 2, impressoes: 30 }] };
  assert.equal((await ads(lote, "x")).status, 503, "sem token configurado fica desligado");
  env.ADS_SYNC_TOKEN = "token-ads-teste";
  assert.equal((await ads(lote, "errado")).status, 401);
  const r = await j(await ads(lote, "token-ads-teste"));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.atualizadas, 1); assert.equal(r.body.novas, 1);
  const c = await db.prepare("SELECT * FROM campanhas WHERE ads_id = '24601572616'").first();
  assert.equal(c.gasto, 1816); assert.equal(c.cliques, 50); assert.equal(c.impressoes, 4128); assert.equal(c.gasto_fonte, "google-ads");
  assert.equal(c.utm_campaign, "guia", "mantém a utm informada no painel");
  const r2 = await j(await ads({ campanhas: [{ id: "24601572616", nome: "PTF - Guia gratis - Leads", custo: 20 }] }, "token-ads-teste"));
  assert.equal(r2.body.atualizadas, 1);
  assert.equal((await db.prepare("SELECT gasto FROM campanhas WHERE ads_id = '24601572616'").first()).gasto, 2000);
  const e = await j(await adm("GET", "ecossistema?dias=7"));
  assert.equal(e.body.campanhas.find(x => x.nome === "PTF - Guia gratis - Leads").cpl, 2000);
  delete env.ADS_SYNC_TOKEN;
});

test("Google Ads: o script se pareia sozinho só com o pareamento aberto no painel", async () => {
  const post = (p, corpo, h = {}) => worker.fetch(new Request(API + "/api/integracoes/google-ads" + p, { method: "POST", headers: { "content-type": "text/plain", ...h }, body: JSON.stringify(corpo) }), env);
  const chave = "a".repeat(20) + crypto.randomUUID();
  assert.equal((await post("/parear", { chave })).status, 403, "fechado por padrão");
  assert.equal((await post("", { campanhas: [] }, { authorization: "Bearer " + chave })).status, 503);
  assert.equal((await adm("POST", "google-ads/parear")).status, 200);
  assert.equal((await post("/parear", { chave: "curta" })).status, 400);
  assert.equal((await post("/parear", { chave })).status, 200);
  assert.equal((await post("/parear", { chave: "b".repeat(50) })).status, 403, "fecha depois do primeiro pareamento");
  assert.equal((await post("", { campanhas: [] }, { authorization: "Bearer outra" })).status, 401);
  const r = await j(await post("", { campanhas: [{ id: "24601572616", nome: "PTF - Guia gratis - Leads", custo: 25 }] }, { authorization: "Bearer " + chave }));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.atualizadas, 1);
  assert.equal((await db.prepare("SELECT gasto FROM campanhas WHERE ads_id = '24601572616'").first()).gasto, 2500);
  assert.equal((await j(await adm("GET", "google-ads"))).body.pareado, true);
  const hash = (await db.prepare("SELECT v FROM config WHERE k = 'ads_chave_hash'").first()).v;
  assert.notEqual(hash, chave, "guarda só o hash");
});
