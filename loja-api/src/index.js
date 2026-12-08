// API da loja Por Trás do Focinho — Cloudflare Worker + D1.
import { json, erro, limpa } from "./util.js";
import { catalogo, campanha, checkout, webhookMercadoPago, verPedido, cancelarPedido, entrarNaFila, metrica, expirarPendentes, reenviarLink } from "./loja.js";
import { autenticado, login, logout, rotaAdmin, integracoes } from "./admin.js";
import { paginaGestao } from "./gestao.js";
import { registrarEvento, sincronizarGoogleAds, parearGoogleAds } from "./ecossistema.js";
import { rotaGuia, rotinaGuia } from "./guia-rotas.js";
import { rotaAdminGuia } from "./guia-admin.js";
import { paginaGuia } from "./guia-painel.js";

const METRICAS_OK = new Set(["view_item", "click_oferta", "add_to_cart", "begin_checkout", "view_cart"]);

function cors(env, req) {
  const origem = req.headers.get("origin") || "";
  const permitidas = (env.SITE_ORIGINS || env.SITE_URL || "").split(",").map(s => s.trim().replace(/\/$/, "")).filter(Boolean);
  if (!permitidas.includes(origem)) return {};
  return { "access-control-allow-origin": origem, "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "origin" };
}

const comHeaders = (resp, extra) => {
  const h = new Headers(resp.headers);
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "strict-origin-when-cross-origin");
  return new Response(resp.body, { status: resp.status, headers: h });
};

async function rotear(req, env) {
  const db = env.DB;
  const u = new URL(req.url);
  const path = u.pathname.replace(/\/+$/, "") || "/";
  const m = req.method;
  const partes = path.split("/").filter(Boolean); // ["api", ...]

  if (path === "/gestao") return new Response(paginaGestao(), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY",
    "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src * data:; connect-src 'self'; frame-ancestors 'none'" } });
  if (path === "/gestao/guia") return new Response(paginaGuia(), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY",
    "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'" } });
  if (partes[0] !== "api") return erro(404, "Não encontrado.");

  const r = partes[1];
  if (r === "saude") return json({ ok: true, integracoes: Object.fromEntries(Object.entries(integracoes(env)).map(([k, v]) => [k, !/^falta|desligad/.test(v)])) });
  if (r === "catalogo" && m === "GET") return json(await catalogo(env, db), 200, { "cache-control": "public, max-age=60" });
  if (r === "campanha" && m === "GET") return json(await campanha(db), 200, { "cache-control": "public, max-age=60" });
  if (r === "checkout" && m === "POST") return checkout(env, db, await req.json().catch(() => ({})));
  if (r === "webhooks" && partes[2] === "mercadopago" && m === "POST") return webhookMercadoPago(env, db, req);
  if (r === "pedidos" && partes[2] === "reenviar" && m === "POST") return reenviarLink(env, db, await req.json().catch(() => ({})));
  if (r === "pedidos" && partes[2]) {
    if (m === "GET" && !partes[3]) return verPedido(db, partes[2], u.searchParams.get("t"));
    if (m === "POST" && partes[3] === "cancelar") { const b = await req.json().catch(() => ({})); return cancelarPedido(env, db, partes[2], b.t); }
  }
  if (r === "fila" && m === "POST") return entrarNaFila(env, db, await req.json().catch(() => ({})));
  if (r === "ev" && m === "POST") return registrarEvento(env, db, req);
  if (r === "guia") return rotaGuia(env, db, req, partes.slice(2));
  if (r === "integracoes" && partes[2] === "google-ads" && partes[3] === "parear" && m === "POST") return parearGoogleAds(env, db, req);
  if (r === "integracoes" && partes[2] === "google-ads" && !partes[3] && m === "POST") return sincronizarGoogleAds(env, db, req);
  if (r === "metricas" && m === "POST") {
    const b = await req.json().catch(() => ({}));
    if (!METRICAS_OK.has(b.tipo)) return erro(400, "tipo inválido");
    await metrica(db, b.tipo, limpa(b.ref || "-", 80));
    return json({ ok: true });
  }

  if (r === "admin") {
    // Proteção CSRF: o painel só aceita escrita vinda da própria origem da API.
    if (m !== "GET" && req.headers.get("origin") && req.headers.get("origin") !== u.origin) return erro(403, "Origem não permitida.");
    if (partes[2] === "login" && m === "POST") return login(env, db, req);
    if (partes[2] === "logout" && m === "POST") return logout();
    if (!(await autenticado(env, req))) return erro(401, "Faça login.");
    if (partes[2] === "guia") return rotaAdminGuia(env, db, req, partes.slice(3));
    return rotaAdmin(env, db, req, partes.slice(2));
  }
  return erro(404, "Rota não encontrada.");
}

export default {
  async fetch(req, env) {
    const c = cors(env, req);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: c });
    try {
      const resp = await rotear(req, env);
      const admin = new URL(req.url).pathname.startsWith("/api/admin") || new URL(req.url).pathname.startsWith("/gestao");
      return comHeaders(resp, admin ? { "cache-control": "no-store" } : c);
    } catch (e) {
      console.error("erro", e && e.stack || e);
      return comHeaders(erro(500, "Erro interno. Nenhuma cobrança foi feita por causa dele."), c);
    }
  },
  async scheduled(_ev, env) {
    await expirarPendentes(env.DB);
    try { console.log("guia", JSON.stringify(await rotinaGuia(env, env.DB))); } catch (e) { console.error("guia rotina", e && e.stack || e); }
  },
};
