// Testes de ponta a ponta do GUIA PET: Worker no Node + SQLite (D1 local) + SIMULADOR do Mercado Pago
// (assinaturas/preapproval, cobranças, Pix), do Brevo, do R2 e da IA. Nenhuma chamada real, nenhuma cobrança.
//   cd loja-api && node --test test/guia.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHmac } from "node:crypto";
import worker from "../src/index.js";
import { criarD1 } from "./d1-local.js";
import { rotinaGuia, cnpjValido } from "../src/guia.js";

const DIR = dirname(fileURLToPath(import.meta.url));
const API = "https://api.loja.test", SITE = "https://portrasdofocinho.com";
let env, db, cookie = "";

// ------------------------------------------------------------ simuladores
const mp = { pre: new Map(), puts: [], ap: new Map(), pg: new Map(), prefs: [], emails: [], ia: [], iaResposta: null };
let seq = 100;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const body = opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null;
  const ok = (j, s = 200) => new Response(JSON.stringify(j), { status: s, headers: { "content-type": "application/json" } });
  if (u.host === "mp.test") {
    assert.equal(opts.headers.authorization, "Bearer TEST-123");
    if (u.pathname === "/preapproval" && opts.method === "POST") {
      const id = "pre" + (++seq);
      mp.pre.set(id, { id, status: "pending", ...body, idem: opts.headers["x-idempotency-key"] });
      return ok({ id, init_point: "https://mp.test/subs?id=" + id, sandbox_init_point: "https://sandbox.mp.test/subs?id=" + id, status: "pending" }, 201);
    }
    let m = u.pathname.match(/^\/preapproval\/(\w+)$/);
    if (m) {
      if (!mp.pre.has(m[1])) return ok({ message: "not found" }, 404);
      if (opts.method === "PUT") { mp.puts.push({ id: m[1], body }); Object.assign(mp.pre.get(m[1]), body.status ? { status: body.status } : {}); }
      return ok(mp.pre.get(m[1]));
    }
    m = u.pathname.match(/^\/authorized_payments\/(\w+)$/);
    if (m) return mp.ap.has(m[1]) ? ok(mp.ap.get(m[1])) : ok({ message: "not found" }, 404);
    m = u.pathname.match(/^\/v1\/payments\/(\w+)$/);
    if (m) return mp.pg.has(m[1]) ? ok(mp.pg.get(m[1])) : ok({ message: "not found" }, 404);
    if (u.pathname === "/checkout/preferences") { mp.prefs.push({ body, idem: opts.headers["x-idempotency-key"] }); return ok({ id: "pref" + mp.prefs.length, init_point: "https://mp.test/pix?p=" + mp.prefs.length }, 201); }
  }
  if (u.host === "brevo.test") { mp.emails.push(body); return ok({ messageId: "x" }, 201); }
  if (u.host === "ia.test") {
    mp.ia.push(body);
    return ok({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(mp.iaResposta) }] });
  }
  return realFetch(url, opts);
};
const r2 = new Map();
const R2 = { async put(k, v, o) { r2.set(k, { body: new Uint8Array(v), o }); }, async get(k) { const x = r2.get(k); return x ? { body: x.body } : null; }, async delete(k) { r2.delete(k); } };

const req = (method, path, body, headers = {}) => worker.fetch(new Request(API + path, {
  method, headers: { "content-type": "application/json", ...headers }, body: body === undefined || body === null ? undefined : (body instanceof Uint8Array ? body : JSON.stringify(body)) }), env);
const j = async r => ({ status: r.status, body: await r.json(), headers: r.headers });
const adm = (method, path, body) => req(method, "/api/admin/guia/" + path, body, { cookie, origin: API });
const assinar = (h, ts = Date.now()) => ({ "x-signature": `ts=${ts},v1=${createHmac("sha256", env.MP_WEBHOOK_SECRET).update(`id:${h};request-id:r-${h};ts:${ts};`).digest("hex")}`, "x-request-id": "r-" + h });
const webhook = (tipo, id, h = assinar(String(id).toLowerCase())) => req("POST", `/api/webhooks/mercadopago?data.id=${id}&type=${tipo}`, { type: tipo, action: "updated", data: { id } }, h);
const emailsPara = (para, re) => mp.emails.filter(e => e.to[0].email === para && re.test(e.subject));
const tokenDe = url => Object.fromEntries(new URL(url).searchParams);

const CNPJ = "11.222.333/0001-81";
const dadosCompletos = {
  nome_fantasia: "Clínica Veterinária Teste Patinhas", razao_social: "Patinhas Teste Ltda", cnpj: CNPJ, cep: "09750-000", logradouro: "Rua Teste", numero: "100",
  bairro: "Centro", cidade: "São Bernardo do Campo", uf: "SP", responsavel: "Dra. Teste", telefone: "11 4000-0000", whatsapp: "11 98888-0000",
  email: "clinica@example.com", site: "patinhas.example", instagram: "@patinhasteste", categoria: "clinicas",
  servicos: ["clinica_geral", "vacinacao", "dermatologia", "inexistente"], horarios: { seg_sex: "8h às 19h", sab: "8h às 13h", dom: "Fechado" },
  apresentacao: "Atendemos cães e gatos com carinho, consultas e vacinação no Centro de São Bernardo.", rt_nome: "Dra. Teste", crmv_rt: "CRMV-SP 00000",
  declaracao_veracidade: true, autorizacao_imagens: true, aceite_termos: true,
};
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 2, 3]);

before(() => {
  db = criarD1(join(DIR, "..", "migrations"));
  env = { DB: db, SITE_URL: SITE, SITE_ORIGINS: SITE, API_URL: API, MP_API_BASE: "https://mp.test", MP_ACCESS_TOKEN: "TEST-123", MP_AMBIENTE: "teste",
    ADMIN_PASSWORD: "senha-forte-de-teste", SESSION_SECRET: "segredo-sessao", MP_WEBHOOK_SECRET: "segredo-webhook",
    BREVO_API_KEY: "x", BREVO_API_BASE: "https://brevo.test", EMAIL_REMETENTE: "loja@portrasdofocinho.com", EMAIL_RESPOSTA: "contato@portrasdofocinho.com" };
});

async function novaAssinatura(plano = "destaque", extra = {}) {
  return req("POST", "/api/guia/assinar", { plano, nome: "Dra. Teste Silva", email: `t${++seq}@example.com`, telefone: "11 98888-0000",
    clinica: "Clínica Teste " + seq, cidade: "São Bernardo do Campo", uf: "SP", aceite_termos: true, idem_key: crypto.randomUUID(), utm: { utm_source: "instagram" }, ...extra });
}
async function pagarCartao(codigo, status = "approved", valor) {
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(codigo).first();
  const apId = String(++seq), pgId = String(++seq);
  mp.ap.set(apId, { id: apId, preapproval_id: a.mp_preapproval_id, status: "processed", transaction_amount: (valor ?? a.preco) / 100, payment: { id: pgId, status, status_detail: status === "approved" ? "accredited" : "cc_rejected_insufficient_amount" } });
  return j(await webhook("subscription_authorized_payment", apId));
}

// ------------------------------------------------------------ vendas e planos
test("planos públicos com os preços definidos pelo dono e vendas fechadas por padrão", async () => {
  const r = await j(await req("GET", "/api/guia/planos"));
  assert.deepEqual(r.body.planos.map(p => [p.id, p.preco]), [["presenca", 7990], ["destaque", 14990], ["exclusivo", 29990]]);
  assert.equal(r.body.planos.find(p => p.recomendado).id, "destaque");
  assert.equal(r.body.vendas_abertas, false);
  const v = await j(await novaAssinatura());
  assert.equal(v.status, 503); assert.match(v.body.erro, /Nenhuma cobrança/);
  assert.equal(mp.pre.size, 0);
});

test("painel do Guia exige login; dono abre as vendas", async () => {
  assert.equal((await req("GET", "/api/admin/guia/resumo")).status, 401);
  const g = await req("GET", "/gestao/guia");
  assert.match(g.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const r = await req("POST", "/api/admin/login", { senha: "senha-forte-de-teste" }, { "cf-connecting-ip": "9.9.9.9" });
  cookie = r.headers.get("set-cookie").split(";")[0];
  assert.equal((await req("PUT", "/api/admin/guia/config", { guia_vendas_abertas: true }, { cookie, origin: "https://golpe.example" })).status, 403);
  assert.equal((await adm("PUT", "config", { guia_vendas_abertas: true })).status, 200);
});

test("checkout valida dados e aceite", async () => {
  let r = await j(await novaAssinatura("destaque", { aceite_termos: false }));
  assert.equal(r.status, 400);
  r = await j(await novaAssinatura("destaque", { email: "x" }));
  assert.equal(r.status, 400); assert.ok(r.body.campos.includes("e-mail válido"));
  r = await j(await novaAssinatura("ouro"));
  assert.equal(r.status, 400);
  r = await j(await novaAssinatura("destaque", { metodo: "pix" }));
  assert.equal(r.status, 400, "Pix mensal desligado por padrão");
  assert.equal(mp.pre.size, 0);
});

let A; // assinatura principal (Destaque, cartão)
test("cada plano abre uma assinatura recorrente mensal no Mercado Pago com o valor do banco", async () => {
  for (const [plano, valor] of [["presenca", 79.9], ["exclusivo", 299.9], ["destaque", 149.9]]) {
    const r = await j(await novaAssinatura(plano));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.match(r.body.url, /^https:\/\/sandbox\.mp\.test\/subs/);
    const pre = [...mp.pre.values()].at(-1);
    assert.equal(pre.auto_recurring.transaction_amount, valor);
    assert.equal(pre.auto_recurring.frequency_type, "months");
    assert.equal(pre.external_reference, r.body.codigo);
    assert.match(pre.back_url, /\/guia-pet\/assinatura\/\?a=GP-/);
    A = r.body;
  }
  // mesma chave de idempotência não cria outra cobrança
  const n = mp.pre.size;
  const body = { plano: "destaque", nome: "Fulano Teste", email: "dup@example.com", telefone: "11999990000", clinica: "Dup", cidade: "Santo André", uf: "SP", aceite_termos: true, idem_key: "chave-1" };
  const r1 = await j(await req("POST", "/api/guia/assinar", body)), r2b = await j(await req("POST", "/api/guia/assinar", body));
  assert.equal(r1.body.codigo, r2b.body.codigo); assert.equal(mp.pre.size, n + 1);
  assert.equal(emailsPara("dup@example.com", /pendente|aguardando/i).length, 1);
});

test("voltar para a página de sucesso NÃO confirma: formulário só abre depois do webhook", async () => {
  const t = tokenDe(A.acompanhar);
  const s = await j(await req("GET", `/api/guia/assinatura/${A.codigo}?t=${t.t}`));
  assert.equal(s.body.assinatura.status, "pendente");
  assert.equal(s.body.clinica.formulario_liberado, false);
  assert.equal((await req("GET", `/api/guia/cadastro/${A.codigo}?t=${t.t}`)).status, 402);
  assert.equal((await req("GET", `/api/guia/assinatura/${A.codigo}?t=errado`)).status, 404);
});

test("webhook sem assinatura válida: recusado no modo estrito; no padrão, conferido na API e registrado", async () => {
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(A.codigo).first();
  env.MP_WEBHOOK_ESTRITO = "1";
  try {
    const r = await webhook("subscription_preapproval", a.mp_preapproval_id, { "x-signature": "ts=1,v1=falso", "x-request-id": "x" });
    assert.equal(r.status, 401);
  } finally { delete env.MP_WEBHOOK_ESTRITO; }
  let l = await db.prepare("SELECT * FROM guia_webhooks ORDER BY id DESC").first();
  assert.equal(l.assinatura_valida, 0);
  // modo padrão: ID inexistente no Mercado Pago é ignorado e fica registrado como não assinado
  const r2 = await webhook("subscription_preapproval", "naoexiste123", { "x-signature": "ts=1,v1=falso", "x-request-id": "x" });
  assert.equal(r2.status, 200);
  l = await db.prepare("SELECT * FROM guia_webhooks ORDER BY id DESC").first();
  assert.equal(l.assinatura_valida, 0);
  assert.match(l.resultado, /não encontrado/);
  // modo padrão com ID real: o status vem da API (pendente continua pendente)
  assert.equal((await webhook("subscription_preapproval", a.mp_preapproval_id, { "x-signature": "ts=1,v1=falso", "x-request-id": "x" })).status, 200);
  assert.equal((await db.prepare("SELECT status FROM guia_assinaturas WHERE id = ?").bind(a.id).first()).status, "pendente");
  // preapproval autorizado ainda não é pagamento
  mp.pre.get(a.mp_preapproval_id).status = "authorized";
  assert.equal((await webhook("subscription_preapproval", a.mp_preapproval_id)).status, 200);
  assert.equal((await db.prepare("SELECT status FROM guia_assinaturas WHERE id = ?").bind(a.id).first()).status, "pendente");
});

test("pagamento aprovado (webhook validado): assinatura ativa, formulário liberado, e-mail com o link; webhook repetido não duplica", async () => {
  const r = await pagarCartao(A.codigo);
  assert.equal(r.status, 200); assert.equal(r.body.status, "ativa");
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(A.codigo).first();
  assert.equal(a.status, "ativa"); assert.equal(a.cobrancas_aprovadas, 1); assert.ok(a.pago_ate > new Date().toISOString().slice(0, 10));
  const c = await db.prepare("SELECT * FROM guia_clinicas WHERE assinatura_id = ?").bind(a.id).first();
  assert.equal(c.status, "aguardando_dados");
  const hist = (await db.prepare("SELECT para FROM guia_historico WHERE clinica_id = ? ORDER BY id").bind(c.id).all()).results.map(h => h.para);
  assert.deepEqual(hist.filter(x => x && x !== "ativa"), ["pagamento_pendente", "pagamento_confirmado", "aguardando_dados"]);
  const em = emailsPara(a.email, /Pagamento confirmado/);
  assert.equal(em.length, 1);
  assert.match(em[0].htmlContent, /Seja bem-vindo ao Guia Pet do Por Trás do Focinho/);
  assert.match(em[0].htmlContent, /guia-pet\/cadastro\/\?a=GP-/);
  // reenvio do MESMO evento
  const apId = [...mp.ap.keys()].at(-1);
  const d = await j(await webhook("subscription_authorized_payment", apId));
  assert.equal(d.body.duplicado, true);
  assert.equal((await db.prepare("SELECT cobrancas_aprovadas n FROM guia_assinaturas WHERE id = ?").bind(a.id).first()).n, 1);
  assert.equal(emailsPara(a.email, /Pagamento confirmado/).length, 1);
});

test("pagamento recusado no primeiro mês: nada é liberado e o cliente é avisado", async () => {
  const r = await j(await novaAssinatura("presenca"));
  const w = await pagarCartao(r.body.codigo, "rejected");
  assert.equal(w.body.status, "recusada");
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(r.body.codigo).first();
  assert.equal(emailsPara(a.email, /não aprovado/).length, 1);
  assert.equal((await req("GET", `/api/guia/cadastro/${r.body.codigo}?t=${tokenDe(r.body.acompanhar).t}`)).status, 402);
  const s = await j(await req("GET", `/api/guia/assinatura/${r.body.codigo}?t=${tokenDe(r.body.acompanhar).t}`));
  assert.ok(s.body.assinatura.checkout_url, "pode tentar de novo pelo link do Mercado Pago");
});

test("Pix mensal (quando ligado): pendente, cliente volta depois, aprovado libera", async () => {
  await adm("PUT", "config", { guia_pix_mensal: true });
  const r = await j(await novaAssinatura("presenca", { metodo: "pix" }));
  assert.equal(r.status, 200);
  const pref = mp.prefs.at(-1).body;
  assert.equal(pref.external_reference, r.body.codigo);
  assert.ok(pref.payment_methods.excluded_payment_types.some(x => x.id === "credit_card"));
  const id = String(++seq);
  mp.pg.set(id, { id, status: "pending", status_detail: "pending_waiting_transfer", external_reference: r.body.codigo, transaction_amount: 79.9, currency_id: "BRL", payment_type_id: "bank_transfer", payment_method_id: "pix" });
  let w = await j(await webhook("payment", id));
  assert.equal(w.body.pagamento, "pendente");
  const t = tokenDe(r.body.acompanhar).t;
  let s = await j(await req("GET", `/api/guia/assinatura/${r.body.codigo}?t=${t}`));
  assert.equal(s.body.assinatura.status, "pendente"); assert.ok(s.body.assinatura.checkout_url);
  mp.pg.get(id).status = "approved";
  w = await j(await webhook("payment", id));
  assert.equal(w.body.status, "ativa");
  s = await j(await req("GET", `/api/guia/assinatura/${r.body.codigo}?t=${t}`));
  assert.equal(s.body.clinica.formulario_liberado, true);
  assert.equal(s.body.assinatura.pix_renovar, true);
  const ren = await j(await req("POST", `/api/guia/assinatura/${r.body.codigo}/pix`, { t }));
  assert.match(ren.body.url, /mp\.test\/pix/);
  await adm("PUT", "config", { guia_pix_mensal: false });
});

test("valor pago diferente do contratado não ativa a assinatura", async () => {
  const r = await j(await novaAssinatura("exclusivo"));
  const w = await pagarCartao(r.body.codigo, "approved", 100);
  assert.equal(w.body.alerta, "valor_divergente");
  assert.equal((await db.prepare("SELECT status FROM guia_assinaturas WHERE codigo = ?").bind(r.body.codigo).first()).status, "pendente");
});

// ------------------------------------------------------------ formulário e fotos
test("formulário: salvamento automático, validação, fotos seguras e envio", async () => {
  const t = tokenDe(A.acompanhar).t;
  let r = await j(await req("GET", `/api/guia/cadastro/${A.codigo}?t=${t}`));
  assert.equal(r.status, 200); assert.equal(r.body.editavel, true); assert.equal(r.body.max_fotos, 8);
  r = await j(await req("PUT", `/api/guia/cadastro/${A.codigo}`, { t, etapa: 2, dados: { nome_fantasia: "Parcial", cnpj: "123" } }));
  assert.equal(r.status, 200); assert.ok(r.body.faltando.includes("1. CNPJ válido"));
  r = await j(await req("GET", `/api/guia/cadastro/${A.codigo}?t=${t}`));
  assert.equal(r.body.dados.nome_fantasia, "Parcial"); assert.equal(r.body.etapa, 2);
  r = await j(await req("POST", `/api/guia/cadastro/${A.codigo}/enviar`, { t }));
  assert.equal(r.status, 400); assert.ok(r.body.faltando.length > 3);
  // sem R2 configurado: recusa com orientação
  assert.equal((await req("POST", `/api/guia/cadastro/${A.codigo}/fotos?t=${t}&tipo=fachada`, JPG, { "content-type": "image/jpeg" })).status, 503);
  env.GUIA_FOTOS = R2;
  assert.equal((await req("POST", `/api/guia/cadastro/${A.codigo}/fotos?t=${t}&tipo=fachada`, new TextEncoder().encode("<script>alert(1)</script>"), { "content-type": "image/jpeg" })).status, 415);
  assert.equal((await req("POST", `/api/guia/cadastro/${A.codigo}/fotos?t=${t}&tipo=virus`, JPG, { "content-type": "image/jpeg" })).status, 400);
  const f = await j(await req("POST", `/api/guia/cadastro/${A.codigo}/fotos?t=${t}&tipo=fachada`, JPG, { "content-type": "image/jpeg" }));
  assert.equal(f.status, 200); assert.equal(f.body.foto.mime, "image/jpeg");
  // foto de clínica não publicada não é pública
  assert.equal((await req("GET", `/api/guia/fotos/${f.body.foto.id}`)).status, 404);
  assert.equal((await req("GET", `/api/guia/fotos/${f.body.foto.id}?a=${A.codigo}&t=${t}`)).status, 200);
  // limite de fotos do plano Presença (3)
  const outra = await j(await req("GET", "/api/admin/guia/clinicas?status=aguardando_dados", null, { cookie }));
  assert.ok(outra.body.clinicas.length >= 1);
  r = await j(await req("POST", `/api/guia/cadastro/${A.codigo}/enviar`, { t, dados: dadosCompletos }));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.status, "cadastro_recebido");
  assert.equal((await req("PUT", `/api/guia/cadastro/${A.codigo}`, { t, dados: { nome_fantasia: "Depois" } })).status, 409, "depois de enviado, só a equipe edita");
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(A.codigo).first();
  assert.equal(emailsPara(a.email, /recebemos o cadastro/i).length, 1);
  assert.equal(emailsPara("contato@portrasdofocinho.com", /Novo cadastro/).length, 1);
  const tar = await db.prepare("SELECT * FROM guia_tarefas WHERE tipo = 'revisao'").first();
  assert.match(tar.titulo, /Revisar cadastro/);
  const c = await db.prepare("SELECT dados FROM guia_clinicas WHERE assinatura_id = ?").bind(a.id).first();
  assert.deepEqual(JSON.parse(c.dados).servicos, ["clinica_geral", "vacinacao", "dermatologia"], "serviço inexistente descartado");
});

test("uma clínica nunca acessa os dados de outra", async () => {
  const outra = await db.prepare("SELECT codigo FROM guia_assinaturas WHERE status = 'ativa' AND codigo <> ?").bind(A.codigo).first();
  const tA = tokenDe(A.acompanhar).t;
  assert.equal((await req("GET", `/api/guia/cadastro/${outra.codigo}?t=${tA}`)).status, 404);
  assert.equal((await req("PUT", `/api/guia/cadastro/${outra.codigo}`, { t: tA, dados: { nome_fantasia: "invasão" } })).status, 404);
  assert.equal((await req("GET", `/api/guia/assinatura/${outra.codigo}?t=${tA}`)).status, 404);
  assert.ok(cnpjValido(CNPJ)); assert.ok(!cnpjValido("11.111.111/1111-11"));
});

// ------------------------------------------------------------ produção, aprovação, publicação
let CID;
test("equipe gera o perfil (IA só revisa texto; avisos para revisão humana), aprova e publica", async () => {
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(A.codigo).first();
  CID = (await db.prepare("SELECT id FROM guia_clinicas WHERE assinatura_id = ?").bind(a.id).first()).id;
  env.ANTHROPIC_API_KEY = "test"; env.ANTHROPIC_API_BASE = "https://ia.test";
  mp.iaResposta = { descricao: "A melhor clínica da região, com atendimento de cães e gatos.", resumo: "Consultas e vacinação no Centro.", titulo_seo: "Clínica Teste Patinhas · São Bernardo", descricao_seo: "Consultas e vacinação." };
  let r = await j(await adm("POST", `clinicas/${CID}/gerar-perfil`, {}));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.perfil.servicos, ["Clínica geral", "Vacinação", "Dermatologia"], "serviços vêm do formulário, não da IA");
  assert.ok(r.body.avisos.some(x => /introduziu "melhor"/.test(x)), "superlativo inventado pela IA é sinalizado");
  assert.match(mp.ia[0].system, /Não invente serviços/);
  assert.equal(mp.ia[0].output_config.format.type, "json_schema");
  let c = await j(await adm("GET", `clinicas/${CID}`));
  assert.equal(c.body.clinica.status, "em_producao");
  assert.equal(c.body.clinica.slug, "clinica-veterinaria-teste-patinhas");
  // equipe edita o texto, tira o superlativo, coloca coordenadas e destaque
  assert.equal((await adm("PUT", `clinicas/${CID}`, { perfil: { descricao: "Atendimento de cães e gatos com consultas e vacinação." }, lat: -23.6939, lng: -46.5650, posicao_destaque: 1 })).status, 200);
  assert.equal((await adm("POST", `clinicas/${CID}/status`, { para: "publicado", aprovado: true })).status, 409, "não pula a aprovação");
  assert.equal((await adm("POST", `clinicas/${CID}/status`, { para: "aguardando_aprovacao" })).status, 200);
  r = await j(await adm("POST", `clinicas/${CID}/status`, { para: "publicado", aprovado: true }));
  assert.equal(r.status, 409); assert.ok(r.body.faltando.includes("CRMV verificado pela equipe"));
  await adm("PUT", `clinicas/${CID}`, { crmv_verificado: true });
  assert.equal((await adm("POST", `clinicas/${CID}/status`, { para: "publicado" })).status, 400, "exige confirmação explícita de aprovação humana");
  r = await j(await adm("POST", `clinicas/${CID}/status`, { para: "publicado", aprovado: true }));
  assert.equal(r.status, 200); assert.equal(r.body.publicar_site, true);
  assert.equal(emailsPara(a.email, /está no ar/).length, 1);
  assert.match(emailsPara(a.email, /está no ar/)[0].htmlContent, /guia-pet\/sao-bernardo-do-campo\/clinica-veterinaria-teste-patinhas\//);
  delete env.ANTHROPIC_API_KEY;
});

// ------------------------------------------------------------ busca, perfis públicos, métricas
test("busca por nome, cidade e categoria; patrocinados separados; sem dados privados", async () => {
  let r = await j(await req("GET", "/api/guia/busca?cidade=Sao%20Bernardo%20do%20Campo"));
  assert.equal(r.body.total, 1);
  assert.equal(r.body.patrocinados.length, 1, "plano Destaque com posição 1 vai para o bloco Patrocinado");
  assert.equal(r.body.resultados[0].nome, "Clínica Veterinária Teste Patinhas");
  assert.equal((await j(await req("GET", "/api/guia/busca?q=patinhas"))).body.total, 1);
  assert.equal((await j(await req("GET", "/api/guia/busca?cat=clinicas&esp=vacinacao"))).body.total, 1);
  assert.equal((await j(await req("GET", "/api/guia/busca?cat=hoteis"))).body.total, 0);
  assert.equal((await j(await req("GET", "/api/guia/busca?cidade=santo-andre"))).body.total, 0, "nunca inventa clínicas");
  assert.equal((await j(await req("GET", "/api/guia/busca?h24=1"))).body.total, 0);
  const g = await j(await req("GET", "/api/guia/busca?lat=-23.70&lng=-46.56"));
  assert.ok(g.body.resultados[0].distancia_km < 2);
  const p = await j(await req("GET", "/api/guia/publicos"));
  assert.equal(p.body.clinicas.length, 1);
  const txt = JSON.stringify(p.body);
  for (const privado of ["11.222.333", "Patinhas Teste Ltda", "declaracao_veracidade", "clinica@example.com"]) assert.ok(!txt.includes(privado), "não vaza " + privado);
  assert.equal(p.body.clinicas[0].selo, "Destaque");
  assert.ok(!/preco|14990/.test(JSON.stringify(p.body.clinicas[0])), "selo sem valores");
  const foto = p.body.clinicas[0].fotos[0];
  assert.equal((await req("GET", new URL(foto.url).pathname)).status, 200, "foto pública depois de publicado");
});

test("cliques em WhatsApp e visualizações viram métricas da clínica", async () => {
  assert.equal((await req("POST", "/api/guia/ev", { id: CID, tipo: "whatsapp", origem: "busca" })).status, 200);
  await req("POST", "/api/guia/ev", { id: CID, tipo: "view", origem: "perfil" });
  assert.equal((await req("POST", "/api/guia/ev", { id: CID, tipo: "consulta" })).status, 400);
  const c = await j(await adm("GET", `clinicas/${CID}`));
  assert.ok(c.body.metricas_30d.some(m => m.tipo === "whatsapp" && m.origem === "busca" && m.n === 1));
  const d = await j(await adm("GET", "resumo"));
  assert.equal(d.body.publicadas, 1);
  assert.equal(d.body.mrr, 14990 + 7990);
});

// ------------------------------------------------------------ renovação, inadimplência, cancelamento
test("renovação próxima avisa por e-mail; cobrança recusada = inadimplente; regulariza e volta", async () => {
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(A.codigo).first();
  db.raw.exec(`UPDATE guia_assinaturas SET pago_ate = date('now','+3 days') WHERE id = ${a.id}`);
  let out = await rotinaGuia(env, db);
  assert.ok(out.renovacao >= 1);
  assert.equal(emailsPara(a.email, /renova em/).length, 1);
  await rotinaGuia(env, db);
  assert.equal(emailsPara(a.email, /renova em/).length, 1, "não repete o aviso");
  // cobrança do mês seguinte recusada
  const w = await pagarCartao(A.codigo, "rejected");
  assert.equal(w.body.status, "vencida");
  // período acabou há mais de 10 dias: perfil sai do ar
  db.raw.exec(`UPDATE guia_assinaturas SET pago_ate = date('now','-11 days') WHERE id = ${a.id}`);
  out = await rotinaGuia(env, db);
  assert.equal(out.retiradas, 1);
  assert.equal((await db.prepare("SELECT status FROM guia_clinicas WHERE id = ?").bind(CID).first()).status, "suspenso");
  assert.equal((await j(await req("GET", "/api/guia/busca"))).body.total, 0);
  // MP tenta de novo e aprova: volta ao ar
  const ok = await pagarCartao(A.codigo, "approved");
  assert.equal(ok.body.status, "ativa");
  assert.equal((await db.prepare("SELECT status FROM guia_clinicas WHERE id = ?").bind(CID).first()).status, "publicado");
});

test("inadimplência pela rotina: sem cobrança aprovada 3 dias depois do vencimento", async () => {
  const r = await j(await novaAssinatura("presenca")); await pagarCartao(r.body.codigo);
  db.raw.exec(`UPDATE guia_assinaturas SET pago_ate = date('now','-4 days') WHERE codigo = '${r.body.codigo}'`);
  const out = await rotinaGuia(env, db);
  assert.ok(out.vencidas >= 1);
  assert.equal((await db.prepare("SELECT status FROM guia_assinaturas WHERE codigo = ?").bind(r.body.codigo).first()).status, "vencida");
});

test("cadastro incompleto recebe lembrete", async () => {
  const r = await j(await novaAssinatura("presenca")); await pagarCartao(r.body.codigo);
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(r.body.codigo).first();
  db.raw.exec(`UPDATE guia_clinicas SET atualizado_em = datetime('now','-4 days') WHERE assinatura_id = ${a.id}`);
  await rotinaGuia(env, db);
  assert.equal(emailsPara(a.email, /falta pouco/).length, 1);
});

test("cupom de 50% por 1 mês: 1ª cobrança com desconto, depois volta ao valor cheio no Mercado Pago", async () => {
  assert.equal((await adm("POST", "cupons", { codigo: "abc50", tipo: "pct", valor: 50, meses: 1, campanha: "lançamento ABC", usos_max: 10 })).status, 200);
  const r = await j(await novaAssinatura("destaque", { cupom: "ABC50" }));
  assert.equal(r.status, 200);
  assert.equal([...mp.pre.values()].at(-1).auto_recurring.transaction_amount, 74.95);
  await pagarCartao(r.body.codigo);
  const put = mp.puts.at(-1);
  assert.equal(put.body.auto_recurring.transaction_amount, 149.9);
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(r.body.codigo).first();
  assert.equal(a.preco, 14990);
  assert.equal((await db.prepare("SELECT usos FROM guia_cupons WHERE codigo = 'ABC50'").first()).usos, 1);
  assert.equal((await j(await novaAssinatura("destaque", { cupom: "NAOEXISTE" }))).status, 400);
});

test("cliente cancela: Mercado Pago cancelado, perfil fica até o fim do período pago e depois sai", async () => {
  const t = tokenDe(A.acompanhar).t;
  const r = await j(await req("POST", `/api/guia/assinatura/${A.codigo}/cancelar`, { t, motivo: "teste" }));
  assert.equal(r.status, 200);
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(A.codigo).first();
  assert.equal(a.status, "cancelada");
  assert.equal(mp.puts.find(p => p.id === a.mp_preapproval_id && p.body.status === "cancelled") != null, true);
  assert.equal((await db.prepare("SELECT status FROM guia_clinicas WHERE id = ?").bind(CID).first()).status, "publicado", "fica até o fim do período pago");
  assert.equal(emailsPara(a.email, /cancelada/).length, 1);
  db.raw.exec(`UPDATE guia_assinaturas SET pago_ate = date('now','-1 day') WHERE id = ${a.id}`);
  await rotinaGuia(env, db);
  assert.equal((await db.prepare("SELECT status FROM guia_clinicas WHERE id = ?").bind(CID).first()).status, "cancelado");
  // exclusão conforme retenção
  assert.equal((await adm("DELETE", `clinicas/${CID}`)).status, 200);
  const c = await db.prepare("SELECT * FROM guia_clinicas WHERE id = ?").bind(CID).first();
  assert.equal(c.dados, "{}"); assert.equal(c.status, "excluido");
  assert.equal(r2.size, 0, "fotos apagadas do R2");
  assert.ok((await db.prepare("SELECT COUNT(*) n FROM guia_pagamentos WHERE assinatura_id = ?").bind(a.id).first()).n >= 1, "registro financeiro mantido");
});

test("prospecção: lead, contato individual com modelo, respeito a quem não quer contato", async () => {
  const r = await j(await adm("POST", "leads", { nome: "Clínica Prospect", cidade: "Diadema", whatsapp: "11 97777-0000", origem: "indicação" }));
  assert.equal(r.status, 200);
  let l = await j(await adm("GET", "leads/" + r.body.id));
  assert.match(l.body.whatsapp_link, /^https:\/\/wa\.me\/5511977770000\?text=Ol%C3%A1!%20Tudo%20bem/);
  const c = await j(await adm("POST", `leads/${r.body.id}/contato`, { canal: "whatsapp", nota: "enviei os planos", retornar_em: "2026-12-20" }));
  assert.equal(c.body.status, "primeiro_contato");
  await adm("PUT", "leads/" + r.body.id, { status: "sem_interesse", nao_contatar: true });
  l = await j(await adm("GET", "leads/" + r.body.id));
  assert.equal(l.body.whatsapp_link, "");
  assert.equal((await adm("POST", `leads/${r.body.id}/contato`, { canal: "whatsapp" })).status, 409);
  const t = await j(await adm("GET", "tarefas"));
  assert.ok(t.body.tarefas.some(x => /Retornar contato/.test(x.titulo)));
});

test("painel: planos e modelos editáveis; logs de webhooks", async () => {
  assert.equal((await adm("PUT", "planos/presenca", { preco: "89,90" })).status, 200);
  assert.equal((await j(await req("GET", "/api/guia/planos"))).body.planos[0].preco, 8990);
  await adm("PUT", "planos/presenca", { preco: "79,90" });
  assert.equal((await adm("PUT", "modelos/publicado", { assunto: "No ar: {{clinica}}", corpo: "Link: {{link_perfil}}" })).status, 200);
  const lg = await j(await adm("GET", "logs"));
  assert.ok(lg.body.webhooks.length > 5);
  assert.ok(lg.body.pagamentos.some(p => p.status === "recusado"));
  const csv = await adm("GET", "exportar?tipo=assinaturas");
  assert.match(csv.headers.get("content-type"), /text\/csv/);
});
