// Utilidades sem dependências (Web Crypto + Fetch), iguais no Cloudflare Workers e no Node 24.

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

export const erro = (status, mensagem, extra = {}) => json({ ok: false, erro: mensagem, ...extra }, status);

export const agoraISO = () => new Date().toISOString().replace("T", " ").slice(0, 19);

export const hoje = () => new Date().toISOString().slice(0, 10);

const enc = new TextEncoder();

export async function hmacHex(segredo, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// Comparação em tempo constante (via HMAC de ambos os lados, evita vazar tamanho e conteúdo).
export async function iguaisSeguro(a, b) {
  const k = "cmp";
  const [x, y] = await Promise.all([hmacHex(k, String(a)), hmacHex(k, String(b))]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0 && String(a).length === String(b).length;
}

export function aleatorio(n = 24, alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789") {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map(x => alfabeto[x % alfabeto.length]).join("");
}

export const tokenHex = (bytes = 24) => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, "0")).join("");

export const brl = c => "R$ " + (c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const emailValido = e => typeof e === "string" && e.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export const limpa = (s, max = 200) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

export const soDigitos = (s, max = 20) => String(s ?? "").replace(/\D/g, "").slice(0, max);

export function cpfValido(cpf) {
  const c = soDigitos(cpf, 11);
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (const t of [9, 10]) {
    let s = 0;
    for (let i = 0; i < t; i++) s += Number(c[i]) * (t + 1 - i);
    if (((s * 10) % 11) % 10 !== Number(c[t])) return false;
  }
  return true;
}

// Só guarda chaves de atribuição conhecidas, com tamanho limitado.
export function utmLimpo(u) {
  const ok = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "landing", "referrer", "conteudo"];
  const out = {};
  if (u && typeof u === "object") for (const k of ok) if (u[k]) out[k] = limpa(u[k], 200);
  return out;
}

export function dataMais(dias, base = new Date()) {
  const d = new Date(base.getTime() + dias * 86400000);
  return d.toISOString().slice(0, 10);
}
