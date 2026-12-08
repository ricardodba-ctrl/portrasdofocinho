// GUIA PET — constantes, links privados, notificações e regras comuns (público e painel).
import { json, erro, hmacHex, iguaisSeguro, esc, limpa, soDigitos, emailValido, brl } from "./util.js";
import { enviarEmail } from "./email.js";

export { json, erro, esc, limpa, soDigitos, emailValido, brl };

export const SERVICOS = {
  clinica_geral: "Clínica geral", consultas: "Consultas", vacinacao: "Vacinação", cirurgias: "Cirurgias",
  exames: "Exames laboratoriais", imagem: "Diagnóstico por imagem", dermatologia: "Dermatologia", cardiologia: "Cardiologia",
  ortopedia: "Ortopedia", odontologia: "Odontologia", internacao: "Internação", emergencia: "Emergência",
  atendimento_24h: "Atendimento 24h", domiciliar: "Atendimento domiciliar",
};
export const TIPOS_FOTO = { fachada: "Fachada", recepcao: "Recepção", interno: "Ambiente interno", equipe: "Equipe", logo: "Logo", outra: "Outra" };
export const DIAS = { seg_sex: "Segunda a sexta", sab: "Sábado", dom: "Domingo", feriados: "Feriados" };

export const STATUS_CLINICA = {
  pagamento_pendente: "Pagamento pendente", pagamento_confirmado: "Pagamento confirmado", aguardando_dados: "Aguardando dados",
  cadastro_recebido: "Cadastro recebido", em_producao: "Em produção", aguardando_aprovacao: "Aguardando aprovação",
  publicado: "Publicado", suspenso: "Suspenso", cancelado: "Cancelado", excluido: "Excluído (dados apagados)",
};
export const STATUS_ASSINATURA = {
  pendente: "Pagamento pendente", ativa: "Ativa", vencida: "Vencida (inadimplente)", suspensa: "Suspensa",
  cancelada: "Cancelada", recusada: "Pagamento recusado",
};
// Categorias de saúde exigem CRMV verificado antes de publicar.
export const CATEGORIAS_VET = new Set(["clinicas", "hospitais", "24h", "especialistas", "fisioterapia"]);

export const slugify = s => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

export const site = env => String(env.SITE_URL || "").replace(/\/$/, "");
export const apiBase = env => String(env.API_URL || "").replace(/\/$/, "");

// Token do link privado = HMAC do código. Não precisa ser guardado e não dá para adivinhar.
const segredo = env => env.GUIA_TOKEN_SECRET || env.SESSION_SECRET || "";
export async function tokenDe(env, codigo) {
  if (!segredo(env)) throw new Error("Configure SESSION_SECRET (ou GUIA_TOKEN_SECRET) para gerar links privados do Guia Pet.");
  return (await hmacHex(segredo(env), "guia:" + codigo)).slice(0, 40);
}
export async function tokenValido(env, codigo, t) {
  if (!segredo(env) || !t || typeof t !== "string") return false;
  return iguaisSeguro(await tokenDe(env, codigo), t);
}
export async function links(env, codigo) {
  const t = await tokenDe(env, codigo);
  const q = `?a=${encodeURIComponent(codigo)}&t=${t}`;
  return { formulario: `${site(env)}/guia-pet/cadastro/${q}`, assinatura: `${site(env)}/guia-pet/assinatura/${q}`, token: t };
}
export const urlPerfil = (env, c) => c.cidade_slug && c.slug ? `${site(env)}/guia-pet/${c.cidade_slug}/${c.slug}/` : "";

export async function lerCfg(db) {
  const { results } = await db.prepare("SELECT k, v FROM config WHERE k LIKE 'guia_%'").all();
  return Object.fromEntries(results.map(r => [r.k, r.v]));
}

export async function historico(db, { clinica_id = null, assinatura_id = null, de = null, para = null, motivo = "", por = "sistema" }) {
  await db.prepare("INSERT INTO guia_historico (clinica_id, assinatura_id, de, para, motivo, por) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(clinica_id, assinatura_id, de, para, String(motivo).slice(0, 500), por).run();
}

export async function mudarClinica(db, c, para, motivo = "", por = "sistema", extra = "") {
  await db.prepare(`UPDATE guia_clinicas SET status = ?, atualizado_em = datetime('now')${extra} WHERE id = ?`).bind(para, c.id).run();
  await historico(db, { clinica_id: c.id, assinatura_id: c.assinatura_id, de: c.status, para, motivo, por });
  c.status = para;
}

export async function tarefa(db, { clinica_id = null, lead_id = null, tipo, titulo, vence_em = null }) {
  await db.prepare("INSERT INTO guia_tarefas (clinica_id, lead_id, tipo, titulo, vence_em) VALUES (?, ?, ?, ?, ?)").bind(clinica_id, lead_id, tipo, titulo, vence_em).run();
}

// ------------------------------------------------------------ notificações (modelos editáveis no painel)
export function preencher(texto, vars) {
  return String(texto).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] ?? ""));
}
const autolink = s => s.replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:#0E3B43;font-weight:700">$1</a>');
export const moldura = (titulo, corpoHtml) => `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#FFF6E5;font-family:Arial,sans-serif;color:#15252B">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font:700 20px Georgia,serif;color:#0E3B43;margin:0 0 16px">Por Trás do Focinho · <span style="color:#1E8A6E">Guia Pet</span></p>
<div style="background:#fff;border-radius:12px;padding:24px">
<h1 style="font:700 21px Georgia,serif;color:#0E3B43;margin:0 0 12px">${esc(titulo)}</h1>${corpoHtml}</div>
<p style="font-size:12px;color:#53666B;margin-top:16px">Você recebeu este e-mail por causa da assinatura do Guia Pet em portrasdofocinho.com. Dúvidas: responda este e-mail.</p>
</div></body></html>`;

export async function varsDe(env, db, a, c) {
  const l = await links(env, a.codigo);
  const plano = await db.prepare("SELECT nome FROM guia_planos WHERE id = ?").bind(a.plano_id).first();
  const br = d => (d ? d.split("-").reverse().join("/") : "");
  return { nome: String(a.nome || "").split(" ")[0], clinica: a.clinica_nome, plano: plano ? plano.nome : a.plano_id,
    link_formulario: l.formulario, link_assinatura: l.assinatura, link_perfil: c ? urlPerfil(env, c) : "", data: br(a.pago_ate) };
}

export async function notificar(env, db, chave, a, c = null) {
  const m = await db.prepare("SELECT * FROM guia_modelos WHERE chave = ?").bind(chave).first();
  if (!m || !a || !emailValido(a.email)) return "sem_modelo";
  const vars = await varsDe(env, db, a, c);
  const html = moldura(preencher(m.assunto, vars), preencher(esc(m.corpo), Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, esc(v)])))
    .split(/\n{2,}/).map(p => `<p>${autolink(p.replace(/\n/g, "<br>"))}</p>`).join(""));
  return enviarEmail(env, db, { para: a.email, assunto: preencher(m.assunto, vars), html, tipo: "guia_" + chave, ref: a.codigo });
}

// Aviso interno para a equipe (cadastro recebido etc.).
export async function avisarEquipe(env, db, assunto, texto, ref = "") {
  const para = env.GUIA_EMAIL_EQUIPE || env.EMAIL_RESPOSTA;
  if (!para) return "sem_destino";
  return enviarEmail(env, db, { para, assunto: "[Guia Pet] " + assunto, tipo: "guia_equipe", ref,
    html: moldura(assunto, `<p>${esc(texto)}</p><p><a href="${apiBase(env)}/gestao/guia">Abrir o painel do Guia Pet</a></p>`) });
}

// ------------------------------------------------------------ fotos (Cloudflare R2)
export const FOTO_MAX_BYTES = 5 * 1024 * 1024;
export function tipoImagem(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}
export async function salvarFoto(env, db, c, tipo, req, por = "cliente") {
  if (!env.GUIA_FOTOS) return erro(503, "Envio de fotos ainda não configurado (armazenamento R2). Você pode enviar o restante do formulário e mandar as fotos depois.");
  if (!TIPOS_FOTO[tipo]) return erro(400, "Tipo de foto inválido.");
  const plano = await db.prepare("SELECT max_fotos FROM guia_planos WHERE id = ?").bind(c.plano_id).first();
  const { n } = await db.prepare("SELECT COUNT(*) n FROM guia_fotos WHERE clinica_id = ?").bind(c.id).first();
  const max = plano ? plano.max_fotos : 3;
  if (n >= max) return erro(409, `Seu plano permite até ${max} fotos. Apague uma para enviar outra.`);
  const len = Number(req.headers.get("content-length") || 0);
  if (len > FOTO_MAX_BYTES) return erro(413, "Foto acima de 5 MB. Reduza o tamanho e tente de novo.");
  const buf = await req.arrayBuffer();
  if (!buf.byteLength) return erro(400, "Arquivo vazio.");
  if (buf.byteLength > FOTO_MAX_BYTES) return erro(413, "Foto acima de 5 MB. Reduza o tamanho e tente de novo.");
  const mime = tipoImagem(buf);
  if (!mime) return erro(415, "Formato não aceito. Envie JPG, PNG ou WebP.");
  const chave = `guia/${c.id}/${tipo}-${crypto.randomUUID()}.${mime.split("/")[1].replace("jpeg", "jpg")}`;
  await env.GUIA_FOTOS.put(chave, buf, { httpMetadata: { contentType: mime, cacheControl: "public, max-age=86400" } });
  const r = await db.prepare("INSERT INTO guia_fotos (clinica_id, tipo, chave, mime, bytes, ordem, capa, enviada_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(c.id, tipo, chave, mime, buf.byteLength, n, tipo === "fachada" && n === 0 ? 1 : 0, por).run();
  return json({ ok: true, foto: { id: r.meta.last_row_id, tipo, mime, bytes: buf.byteLength } });
}
export async function servirFoto(env, f) {
  if (!env.GUIA_FOTOS) return erro(404, "Foto indisponível.");
  const o = await env.GUIA_FOTOS.get(f.chave);
  if (!o) return erro(404, "Foto não encontrada.");
  return new Response(o.body, { headers: { "content-type": f.mime, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } });
}
export async function apagarFoto(env, db, f) {
  if (env.GUIA_FOTOS) await env.GUIA_FOTOS.delete(f.chave);
  await db.prepare("DELETE FROM guia_fotos WHERE id = ?").bind(f.id).run();
}
export const urlFoto = (env, id) => `${apiBase(env)}/api/guia/fotos/${id}`;

// ------------------------------------------------------------ perfil público (o que pode sair na API e no site)
export function perfilPublico(env, c, fotos = [], plano = null) {
  const p = JSON.parse(c.perfil || "{}");
  const fs = fotos.filter(f => f.publica).sort((a, b) => b.capa - a.capa || a.ordem - b.ordem);
  return {
    id: c.id, slug: c.slug, cidade_slug: c.cidade_slug, url: `/guia-pet/${c.cidade_slug}/${c.slug}/`,
    nome: p.nome || "", titulo_seo: p.titulo_seo || "", descricao_seo: p.descricao_seo || "",
    resumo: p.resumo || "", descricao: p.descricao || "",
    categoria: c.categoria, cidade: c.cidade, uf: c.uf, bairro: c.bairro,
    endereco: p.endereco || "", cep: p.cep || "", lat: c.lat, lng: c.lng,
    telefone: p.telefone || "", whatsapp: p.whatsapp || "", site: p.site || "", instagram: p.instagram || "", facebook: p.facebook || "",
    servicos: Array.isArray(p.servicos) ? p.servicos : [], especialidades: Array.isArray(p.especialidades) ? p.especialidades : [],
    horarios: p.horarios || {}, h24: Boolean(p.h24), emergencia: Boolean(p.emergencia),
    rt: p.rt || "", crmv: p.crmv || "", crmv_verificado: Boolean(c.crmv_verificado),
    fotos: fs.map(f => ({ id: f.id, tipo: f.tipo, url: urlFoto(env, f.id), capa: Boolean(f.capa) })),
    selo: plano ? plano.nome : "", plano: c.plano_id, destaque: Boolean(plano && plano.destaque_busca && c.posicao_destaque > 0),
    posicao_destaque: c.posicao_destaque, destaque_regional: Boolean(c.destaque_regional),
    publicado_em: c.publicado_em, atualizado_em: c.atualizado_em,
  };
}

export async function publicadas(env, db) {
  const cs = (await db.prepare("SELECT * FROM guia_clinicas WHERE status = 'publicado' ORDER BY cidade_slug, slug").all()).results;
  if (!cs.length) return [];
  const fotos = (await db.prepare("SELECT f.* FROM guia_fotos f JOIN guia_clinicas c ON c.id = f.clinica_id WHERE c.status = 'publicado'").all()).results;
  const planos = Object.fromEntries((await db.prepare("SELECT * FROM guia_planos").all()).results.map(p => [p.id, p]));
  return cs.map(c => perfilPublico(env, c, fotos.filter(f => f.clinica_id === c.id), planos[c.plano_id]));
}
