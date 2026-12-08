// Servidor local de DEMONSTRAÇÃO: roda o Worker da loja no Node, com SQLite no lugar do D1 e um
// SIMULADOR do Mercado Pago (nenhuma chamada real, nenhuma cobrança). Serve também o site gerado (dist/).
//   node loja-api/test/servidor-local.js        -> http://localhost:8787 (site) e /gestao (senha: demo-local)
// Para o site apontar para esta API: PTF_API_URL=http://localhost:8787 python build.py
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createHmac, randomUUID } from "node:crypto";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../src/index.js";
import { criarD1 } from "./d1-local.js";

const DIR = dirname(fileURLToPath(import.meta.url));
const DIST = process.env.PTF_SITE_DIR || join(DIR, "..", "..", "preview");
const PORT = Number(process.env.PORT || 8787);
const BASE = `http://localhost:${PORT}`;
const db = criarD1(join(DIR, "..", "migrations"));
// Demonstração: aprova e ativa 3 modelos e abre a pré-venda (no banco real isso só acontece pelo painel, após aprovação do dono).
db.raw.exec(`UPDATE produtos SET aprovado = 1, ativo = 1 WHERE id IN ('cam-focinho','mol-pet-lover','bone-focinho');
  UPDATE config SET v = '1' WHERE k = 'prevenda_aberta'; UPDATE variantes SET estoque = 3 WHERE sku = 'bone-focinho-areia-unico';
  UPDATE variantes SET limite_prevenda = 0 WHERE sku = 'cam-focinho-preto-gg';`);

const env = { DB: db, SITE_URL: BASE, SITE_ORIGINS: BASE, API_URL: BASE, MP_API_BASE: BASE + "/__mp", MP_ACCESS_TOKEN: "TEST-simulador", MP_AMBIENTE: "teste",
  MP_WEBHOOK_SECRET: "segredo-simulador", ADMIN_PASSWORD: "demo-local", SESSION_SECRET: randomUUID(), YT_CHANNEL_ID: "UChkO9tLpTVU3cuWNKCF1kAQ" };

// ---------------- simulador do Mercado Pago (só para a demonstração local)
const prefs = new Map(), pagamentos = new Map();
let seq = 5000;
async function simuladorMP(req, url, body) {
  const ok = (j, s = 200) => new Response(JSON.stringify(j), { status: s, headers: { "content-type": "application/json" } });
  if (url.pathname === "/__mp/checkout/preferences" && req.method === "POST") {
    const id = "pref-" + randomUUID().slice(0, 8); prefs.set(id, body);
    return ok({ id, init_point: `${BASE}/__mp/pagar?pref=${id}`, sandbox_init_point: `${BASE}/__mp/pagar?pref=${id}` }, 201);
  }
  let m = url.pathname.match(/^\/__mp\/v1\/payments\/(\d+)$/);
  if (m) return pagamentos.has(m[1]) ? ok(pagamentos.get(m[1])) : ok({ message: "not found" }, 404);
  m = url.pathname.match(/^\/__mp\/v1\/payments\/(\d+)\/refunds$/);
  if (m) { const p = pagamentos.get(m[1]); p.status = "refunded"; setTimeout(() => notificar(m[1]), 300); return ok({ id: 1, status: "approved" }, 201); }
  if (url.pathname === "/__mp/pagar") {
    const pref = prefs.get(url.searchParams.get("pref"));
    if (!pref) return new Response("Preferência não encontrada", { status: 404 });
    const total = pref.items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SIMULADOR Mercado Pago</title>
<body style="font-family:system-ui;max-width:520px;margin:40px auto;padding:0 16px"><p style="background:#FFF1D6;padding:10px;border-radius:8px"><b>SIMULADOR LOCAL</b> — não é o Mercado Pago real. Nenhuma cobrança.</p>
<h1>Pagar pedido ${pref.external_reference}</h1><ul>${pref.items.map(i => `<li>${i.quantity}× ${i.title} — R$ ${i.unit_price.toFixed(2)}</li>`).join("")}</ul><p><b>Total: R$ ${total.toFixed(2)}</b></p>
<form method="post" action="/__mp/pagar?pref=${url.searchParams.get("pref")}"><button name="r" value="pix" style="padding:12px 18px">Pagar com PIX (aprovado)</button>
<button name="r" value="cartao" style="padding:12px 18px">Cartão aprovado</button> <button name="r" value="recusado" style="padding:12px 18px">Cartão recusado</button></form></body>`,
      { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  return null;
}
async function notificar(id) {
  const ts = Date.now(), reqId = randomUUID();
  const v1 = createHmac("sha256", env.MP_WEBHOOK_SECRET).update(`id:${id};request-id:${reqId};ts:${ts};`).digest("hex");
  const r = await worker.fetch(new Request(`${BASE}/api/webhooks/mercadopago?data.id=${id}&type=payment`, { method: "POST",
    headers: { "content-type": "application/json", "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": reqId }, body: JSON.stringify({ type: "payment", data: { id } }) }), env);
  console.log("webhook simulado", id, r.status, await r.text());
}

const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".xml": "application/xml" };
http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  try {
    if (url.pathname.startsWith("/__mp/")) {
      if (url.pathname === "/__mp/pagar" && req.method === "POST") {
        const pref = prefs.get(url.searchParams.get("pref")); const r = new URLSearchParams(raw).get("r");
        const id = String(++seq);
        pagamentos.set(id, { id: Number(id), status: r === "recusado" ? "rejected" : "approved", status_detail: r === "recusado" ? "cc_rejected_other_reason" : "accredited",
          external_reference: pref.external_reference, transaction_amount: Math.round(pref.items.reduce((s, i) => s + i.unit_price * i.quantity, 0) * 100) / 100,
          currency_id: "BRL", payment_type_id: r === "pix" ? "bank_transfer" : "credit_card" });
        setTimeout(() => notificar(id), 1500); // o webhook chega depois do retorno, como no real
        res.writeHead(302, { location: pref.back_urls.success }); return res.end();
      }
      const r = await simuladorMP(req, url, raw ? JSON.parse(raw) : null);
      if (r) { res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer())); }
    }
    if (url.pathname.startsWith("/api/") || url.pathname === "/gestao" || url.pathname === "/gestao/guia") {
      const r = await worker.fetch(new Request(url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : raw }), env);
      const h = Object.fromEntries(r.headers); res.writeHead(r.status, h); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let f = join(DIST, decodeURIComponent(url.pathname));
    if (!extname(f)) f = join(f, "index.html");
    const data = await readFile(f).catch(() => null);
    if (!data) { res.writeHead(404, { "content-type": "text/html; charset=utf-8" }); return res.end(await readFile(join(DIST, "404.html")).catch(() => "404")); }
    res.writeHead(200, { "content-type": TIPOS[extname(f)] || "application/octet-stream" }); res.end(data);
  } catch (e) { console.error(e); res.writeHead(500); res.end(String(e)); }
}).listen(PORT, () => console.log(`Demonstração local em ${BASE} (painel: ${BASE}/gestao, senha demo-local)`));
