// GUIA PET — rotas públicas: planos, assinatura (checkout), acompanhamento, formulário em 6 etapas, fotos,
// busca, perfis publicados, métricas; webhooks do Mercado Pago e rotina diária (renovação, inadimplência).
import { aleatorio, hoje, utmLimpo, cpfValido } from "./util.js";
import { assinaturaValida, mpConfigurado } from "./mercadopago.js";
import {
  json, erro, limpa, soDigitos, emailValido, slugify, SERVICOS, TIPOS_FOTO, DIAS, STATUS_CLINICA, STATUS_ASSINATURA,
  tokenValido, links, lerCfg, historico, mudarClinica, tarefa, notificar, avisarEquipe, salvarFoto, servirFoto, apagarFoto,
  urlFoto, publicadas, perfilPublico, urlPerfil,
} from "./guia-base.js";
import { criarAssinaturaMP, criarPixMP, buscarAssinaturaMP, buscarCobrancaMP, mudarAssinaturaMP, mudarValorMP } from "./guia-mp.js";

const CACHE = { "cache-control": "public, max-age=60" };

// ------------------------------------------------------------ planos e cupons
export async function planosPublicos(db) {
  const cfg = await lerCfg(db);
  const planos = (await db.prepare("SELECT id, nome, preco, beneficios, max_fotos, recomendado, ordem FROM guia_planos WHERE ativo = 1 ORDER BY ordem").all()).results
    .map(p => ({ ...p, beneficios: JSON.parse(p.beneficios || "[]"), recomendado: Boolean(p.recomendado) }));
  const categorias = (await db.prepare("SELECT slug, nome FROM guia_categorias WHERE ativa = 1 ORDER BY prioridade").all()).results;
  const cidades = (await db.prepare("SELECT slug, nome, uf, regiao FROM guia_cidades WHERE ativa = 1 ORDER BY prioridade, nome").all()).results;
  return { ok: true, planos, categorias, cidades, servicos: SERVICOS, vendas_abertas: cfg.guia_vendas_abertas === "1", pix_mensal: cfg.guia_pix_mensal === "1" };
}

export async function aplicarCupom(db, codigo, plano) {
  if (!codigo) return { preco: plano.preco, cupom: null, meses: 0 };
  const c = await db.prepare("SELECT * FROM guia_cupons WHERE codigo = ? COLLATE NOCASE").bind(limpa(codigo, 40).toUpperCase()).first();
  if (!c || !c.ativo) return { erro: "Cupom inválido." };
  if (c.validade && c.validade < hoje()) return { erro: "Cupom expirado." };
  if (c.usos_max != null && c.usos >= c.usos_max) return { erro: "Cupom esgotado." };
  if (c.planos && !c.planos.split(",").map(s => s.trim()).includes(plano.id)) return { erro: "Cupom não vale para este plano." };
  const desc = c.tipo === "pct" ? Math.round(plano.preco * Math.min(100, c.valor) / 100) : c.valor;
  const preco = Math.max(100, plano.preco - desc);
  return { preco, cupom: c.codigo, meses: c.meses, desconto: plano.preco - preco };
}

// ------------------------------------------------------------ contratar (checkout)
export async function assinar(env, db, b) {
  const cfg = await lerCfg(db);
  if (cfg.guia_vendas_abertas !== "1") return erro(503, "As vendas do Guia Pet ainda não foram abertas. Nenhuma cobrança foi feita. Deixe seu contato em contato@portrasdofocinho.com.");
  if (!mpConfigurado(env)) return erro(503, "Pagamento em configuração. Nenhuma cobrança foi feita.");
  const plano = await db.prepare("SELECT * FROM guia_planos WHERE id = ? AND ativo = 1").bind(String(b.plano || "")).first();
  if (!plano) return erro(400, "Plano inválido.");
  const metodo = b.metodo === "pix" ? "pix" : "cartao";
  if (metodo === "pix" && cfg.guia_pix_mensal !== "1") return erro(400, "Pix mensal não está disponível. Use o cartão (assinatura recorrente).");
  const d = { nome: limpa(b.nome, 120), email: limpa(b.email, 160).toLowerCase(), telefone: soDigitos(b.telefone, 13),
    clinica: limpa(b.clinica, 120), cidade: limpa(b.cidade, 80), uf: limpa(b.uf, 2).toUpperCase() };
  const faltam = [];
  if (d.nome.length < 3) faltam.push("nome do responsável");
  if (!emailValido(d.email)) faltam.push("e-mail válido");
  if (d.telefone.length < 10) faltam.push("telefone com DDD");
  if (d.clinica.length < 2) faltam.push("nome do estabelecimento");
  if (!d.cidade || !/^[A-Z]{2}$/.test(d.uf)) faltam.push("cidade e UF");
  if (faltam.length) return erro(400, "Confira: " + faltam.join(", ") + ".", { campos: faltam });
  if (!b.aceite_termos) return erro(400, "É preciso aceitar os termos do anunciante e a política de privacidade.");
  const idem = limpa(b.idem_key, 80) || null;
  if (idem) {
    const ja = await db.prepare("SELECT * FROM guia_assinaturas WHERE idem_key = ?").bind(idem).first();
    if (ja && ja.checkout_url) return json({ ok: true, codigo: ja.codigo, url: ja.checkout_url, acompanhar: (await links(env, ja.codigo)).assinatura, repetido: true });
  }
  const cup = await aplicarCupom(db, b.cupom, plano);
  if (cup.erro) return erro(400, cup.erro);

  const codigo = "GP-" + aleatorio(8);
  const ins = await db.prepare(`INSERT INTO guia_assinaturas (codigo, plano_id, preco_cheio, preco, cupom, cupom_meses, metodo, nome, email, telefone, clinica_nome, cidade, uf, utm, idem_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(codigo, plano.id, plano.preco, cup.preco, cup.cupom, cup.meses || 0, metodo,
    d.nome, d.email, d.telefone, d.clinica, d.cidade, d.uf, JSON.stringify(utmLimpo(b.utm)), idem).run();
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE id = ?").bind(ins.meta.last_row_id).first();
  const cidadeSlug = slugify(d.cidade);
  const ci = await db.prepare(`INSERT INTO guia_clinicas (assinatura_id, status, cidade, uf, cidade_slug, plano_id, dados)
    VALUES (?, 'pagamento_pendente', ?, ?, ?, ?, ?)`).bind(a.id, d.cidade, d.uf, cidadeSlug, plano.id,
    JSON.stringify({ nome_fantasia: d.clinica, responsavel: d.nome, email: d.email, telefone: d.telefone, cidade: d.cidade, uf: d.uf })).run();
  await historico(db, { clinica_id: ci.meta.last_row_id, assinatura_id: a.id, para: "pagamento_pendente", motivo: `assinatura ${plano.nome} (${metodo})` });

  try {
    const r = metodo === "pix" ? await criarPixMP(env, a, plano, hoje().slice(0, 7)) : await criarAssinaturaMP(env, a, plano);
    await db.prepare("UPDATE guia_assinaturas SET mp_preapproval_id = ?, checkout_url = ?, atualizada_em = datetime('now') WHERE id = ?")
      .bind(metodo === "cartao" ? r.id : null, r.url, a.id).run();
    await notificar(env, db, "pagamento_pendente", a);
    return json({ ok: true, codigo, url: r.url, acompanhar: (await links(env, codigo)).assinatura });
  } catch (e) {
    console.error("guia mp", e.message);
    await db.prepare("UPDATE guia_assinaturas SET status = 'cancelada', motivo_cancelamento = ?, cancelada_em = datetime('now') WHERE id = ?").bind("falha ao abrir o checkout: " + String(e.message).slice(0, 200), a.id).run();
    await db.prepare("UPDATE guia_clinicas SET status = 'cancelado' WHERE assinatura_id = ?").bind(a.id).run();
    return erro(502, "Não foi possível abrir o pagamento agora. Nenhuma cobrança foi feita. Tente de novo em alguns minutos.");
  }
}

// ------------------------------------------------------------ área do assinante (link privado)
async function porCodigo(env, db, codigo, t) {
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(String(codigo || "")).first();
  if (!a || !(await tokenValido(env, a.codigo, t))) return null;
  const c = await db.prepare("SELECT * FROM guia_clinicas WHERE assinatura_id = ?").bind(a.id).first();
  return { a, c };
}
const pago = a => ["ativa", "vencida", "suspensa", "cancelada"].includes(a.status) && a.cobrancas_aprovadas > 0;

export async function verAssinatura(env, db, codigo, t) {
  const x = await porCodigo(env, db, codigo, t);
  if (!x) return erro(404, "Assinatura não encontrada. Confira o link recebido por e-mail.");
  const { a, c } = x;
  const plano = await db.prepare("SELECT nome FROM guia_planos WHERE id = ?").bind(a.plano_id).first();
  const pags = (await db.prepare("SELECT status, valor, metodo, criado_em FROM guia_pagamentos WHERE assinatura_id = ? ORDER BY id DESC LIMIT 24").bind(a.id).all()).results;
  const cfg = await lerCfg(db);
  return json({ ok: true, assinatura: {
    codigo: a.codigo, plano: plano ? plano.nome : a.plano_id, preco: a.preco, preco_cheio: a.preco_cheio, metodo: a.metodo,
    status: a.status, status_texto: STATUS_ASSINATURA[a.status], pago_ate: a.pago_ate, clinica: a.clinica_nome,
    checkout_url: a.status === "pendente" || a.status === "recusada" ? a.checkout_url : null,
    pode_cancelar: ["pendente", "ativa", "vencida", "suspensa"].includes(a.status),
    pix_renovar: a.metodo === "pix" && cfg.guia_pix_mensal === "1" && ["ativa", "vencida", "pendente"].includes(a.status),
  }, clinica: c ? { status: c.status, status_texto: STATUS_CLINICA[c.status], formulario_liberado: pago(a) && ["aguardando_dados", "pagamento_confirmado"].includes(c.status),
    perfil_url: c.status === "publicado" ? urlPerfil(env, c) : null } : null,
    pagamentos: pags });
}

export async function cancelarAssinatura(env, db, codigo, b, por = "cliente") {
  const x = por === "cliente" ? await porCodigo(env, db, codigo, b.t) : await (async () => {
    const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(codigo).first();
    return a ? { a, c: await db.prepare("SELECT * FROM guia_clinicas WHERE assinatura_id = ?").bind(a.id).first() } : null; })();
  if (!x) return erro(404, "Assinatura não encontrada.");
  const { a, c } = x;
  if (a.status === "cancelada") return json({ ok: true, ja_cancelada: true });
  if (a.mp_preapproval_id && mpConfigurado(env)) {
    try { await mudarAssinaturaMP(env, a.mp_preapproval_id, "cancelled"); }
    catch (e) { if (e.status !== 404) return erro(502, "Não conseguimos cancelar no Mercado Pago agora. Tente de novo ou escreva para contato@portrasdofocinho.com."); }
  }
  const motivo = limpa(b.motivo, 300) || (por === "cliente" ? "pedido do cliente" : "painel");
  await db.prepare("UPDATE guia_assinaturas SET status = 'cancelada', cancelada_em = datetime('now'), motivo_cancelamento = ?, atualizada_em = datetime('now') WHERE id = ?").bind(motivo, a.id).run();
  await historico(db, { assinatura_id: a.id, clinica_id: c && c.id, de: a.status, para: "cancelada", motivo, por });
  // Perfil fica no ar até o fim do período pago; sem período pago, sai já.
  if (c && (!a.pago_ate || a.pago_ate < hoje()) && c.status !== "cancelado") await mudarClinica(db, c, "cancelado", "assinatura cancelada", por);
  await notificar(env, db, "cancelada", { ...a, pago_ate: a.pago_ate || hoje() }, c);
  return json({ ok: true });
}

export async function renovarPix(env, db, codigo, b) {
  const x = await porCodigo(env, db, codigo, b.t);
  if (!x) return erro(404, "Assinatura não encontrada.");
  const { a } = x;
  const cfg = await lerCfg(db);
  if (a.metodo !== "pix" || cfg.guia_pix_mensal !== "1") return erro(400, "Esta assinatura não usa Pix mensal.");
  if (!["ativa", "vencida", "pendente"].includes(a.status)) return erro(409, "Assinatura não pode ser renovada neste status.");
  const plano = await db.prepare("SELECT * FROM guia_planos WHERE id = ?").bind(a.plano_id).first();
  const competencia = `${hoje().slice(0, 7)}-${a.cobrancas_aprovadas}`;
  const r = await criarPixMP(env, a, plano, competencia);
  return json({ ok: true, url: r.url });
}

// ------------------------------------------------------------ formulário (6 etapas, salvamento automático)
const CAMPOS = {
  nome_fantasia: 120, razao_social: 160, cnpj: 18, cep: 9, logradouro: 160, numero: 20, complemento: 80, bairro: 80, cidade: 80, uf: 2,
  responsavel: 120, telefone: 20, whatsapp: 20, email: 160, site: 200, instagram: 120, facebook: 200,
  categoria: 30, servicos_outros: 400,
  apresentacao: 2500, extras: 1500, rt_nome: 120, crmv_rt: 30, registro_estabelecimento: 60,
};
export function cnpjValido(v) {
  const c = soDigitos(v, 14);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const calc = n => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += Number(c[i]) * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13]);
}
export function limparDados(antigos, b) {
  const d = { ...antigos };
  for (const [k, max] of Object.entries(CAMPOS)) if (b[k] !== undefined) d[k] = limpa(b[k], max);
  if (d.uf) d.uf = d.uf.toUpperCase();
  if (b.servicos !== undefined) d.servicos = (Array.isArray(b.servicos) ? b.servicos : []).filter(s => SERVICOS[s]);
  if (b.horarios !== undefined) d.horarios = Object.fromEntries(Object.keys(DIAS).map(k => [k, limpa((b.horarios || {})[k], 120)]));
  for (const k of ["h24", "emergencia", "declaracao_veracidade", "autorizacao_imagens", "aceite_termos"]) if (b[k] !== undefined) d[k] = Boolean(b[k]);
  return d;
}
export function faltandoNoCadastro(d) {
  const f = [];
  if (!d.nome_fantasia) f.push("1. Nome comercial");
  if (!cnpjValido(d.cnpj)) f.push("1. CNPJ válido");
  if (soDigitos(d.cep).length !== 8) f.push("1. CEP");
  if (!d.logradouro || !d.numero || !d.bairro || !d.cidade || !/^[A-Z]{2}$/.test(d.uf || "")) f.push("1. Endereço completo");
  if (!d.responsavel) f.push("2. Responsável");
  if (soDigitos(d.telefone).length < 10 && soDigitos(d.whatsapp).length < 10) f.push("2. Telefone ou WhatsApp com DDD");
  if (!emailValido(d.email)) f.push("2. E-mail");
  if (!(d.servicos || []).length && !d.servicos_outros) f.push("3. Pelo menos um serviço");
  const h = d.horarios || {};
  if (!d.h24 && !h.seg_sex && !h.sab && !h.dom) f.push("4. Horários de atendimento");
  if (!d.apresentacao || d.apresentacao.length < 40) f.push("6. Apresentação (mínimo de 40 caracteres)");
  if (!d.rt_nome || !d.crmv_rt) f.push("6. Responsável técnico e CRMV");
  if (!d.declaracao_veracidade) f.push("Declaração de veracidade");
  if (!d.autorizacao_imagens) f.push("Autorização de uso de imagens");
  if (!d.aceite_termos) f.push("Aceite dos termos e da privacidade");
  return f;
}
const EDITAVEL = new Set(["pagamento_confirmado", "aguardando_dados"]);

async function cadastroAcesso(env, db, codigo, t) {
  const x = await porCodigo(env, db, codigo, t);
  if (!x) return { r: erro(404, "Cadastro não encontrado. Confira o link recebido por e-mail.") };
  if (!pago(x.a)) return { r: erro(402, "O formulário é liberado depois da confirmação do pagamento pelo Mercado Pago.", { aguardando_pagamento: true }) };
  if (!x.c) return { r: erro(404, "Cadastro não encontrado.") };
  return x;
}

export async function verCadastro(env, db, codigo, t) {
  const x = await cadastroAcesso(env, db, codigo, t); if (x.r) return x.r;
  const { a, c } = x;
  const plano = await db.prepare("SELECT nome, max_fotos FROM guia_planos WHERE id = ?").bind(c.plano_id).first();
  const fotos = (await db.prepare("SELECT id, tipo, mime, bytes FROM guia_fotos WHERE clinica_id = ? ORDER BY ordem, id").bind(c.id).all()).results
    .map(f => ({ ...f, url: `${urlFoto(env, f.id)}?a=${encodeURIComponent(a.codigo)}&t=${encodeURIComponent(t)}` }));
  const categorias = (await db.prepare("SELECT slug, nome FROM guia_categorias WHERE ativa = 1 ORDER BY prioridade").all()).results;
  return json({ ok: true, codigo: a.codigo, plano: plano.nome, max_fotos: plano.max_fotos, status: c.status, status_texto: STATUS_CLINICA[c.status],
    editavel: EDITAVEL.has(c.status), etapa: c.etapa, dados: JSON.parse(c.dados || "{}"), fotos, servicos: SERVICOS, tipos_foto: TIPOS_FOTO, dias: DIAS, categorias,
    fotos_configuradas: Boolean(env.GUIA_FOTOS) });
}

export async function salvarCadastro(env, db, codigo, b) {
  const x = await cadastroAcesso(env, db, codigo, b.t); if (x.r) return x.r;
  const { c } = x;
  if (!EDITAVEL.has(c.status)) return erro(409, "O cadastro já foi enviado. Para corrigir algo, responda o e-mail da equipe.");
  const d = limparDados(JSON.parse(c.dados || "{}"), b.dados || {});
  const etapa = Math.min(6, Math.max(1, Number(b.etapa) || c.etapa));
  await db.prepare("UPDATE guia_clinicas SET dados = ?, etapa = MAX(etapa, ?), atualizado_em = datetime('now') WHERE id = ?").bind(JSON.stringify(d), etapa, c.id).run();
  return json({ ok: true, salvo_em: new Date().toISOString(), faltando: faltandoNoCadastro(d) });
}

export async function enviarCadastro(env, db, codigo, b) {
  const x = await cadastroAcesso(env, db, codigo, b.t); if (x.r) return x.r;
  const { a, c } = x;
  if (!EDITAVEL.has(c.status)) return erro(409, "O cadastro já foi enviado.");
  const d = limparDados(JSON.parse(c.dados || "{}"), b.dados || {});
  const falta = faltandoNoCadastro(d);
  if (falta.length) return erro(400, "Faltam informações: " + falta.join("; ") + ".", { faltando: falta });
  d.aceites_em = new Date().toISOString();
  const cat = (await db.prepare("SELECT slug FROM guia_categorias WHERE slug = ?").bind(d.categoria || "").first()) ? d.categoria : "clinicas";
  await db.prepare(`UPDATE guia_clinicas SET dados = ?, etapa = 6, cidade = ?, uf = ?, bairro = ?, cidade_slug = ?, categoria = ?, enviado_em = datetime('now') WHERE id = ?`)
    .bind(JSON.stringify(d), d.cidade, d.uf, d.bairro, slugify(d.cidade), cat, c.id).run();
  await mudarClinica(db, c, "cadastro_recebido", "formulário enviado pelo cliente", "cliente");
  await tarefa(db, { clinica_id: c.id, tipo: "revisao", titulo: `Revisar cadastro de ${d.nome_fantasia} (${d.cidade}/${d.uf})` });
  await notificar(env, db, "cadastro_recebido", a, c);
  await avisarEquipe(env, db, `Novo cadastro: ${d.nome_fantasia}`, `${d.nome_fantasia} (${d.cidade}/${d.uf}) enviou o formulário. Assinatura ${a.codigo}. Revise, gere o perfil e envie para aprovação.`, a.codigo);
  return json({ ok: true, status: "cadastro_recebido" });
}

export async function fotoCliente(env, db, codigo, t, tipo, req) {
  const x = await cadastroAcesso(env, db, codigo, t); if (x.r) return x.r;
  if (!EDITAVEL.has(x.c.status)) return erro(409, "O cadastro já foi enviado. Mande novas fotos respondendo o e-mail da equipe.");
  return salvarFoto(env, db, x.c, tipo, req, "cliente");
}
export async function apagarFotoCliente(env, db, codigo, t, id) {
  const x = await cadastroAcesso(env, db, codigo, t); if (x.r) return x.r;
  if (!EDITAVEL.has(x.c.status)) return erro(409, "O cadastro já foi enviado.");
  const f = await db.prepare("SELECT * FROM guia_fotos WHERE id = ? AND clinica_id = ?").bind(Number(id), x.c.id).first();
  if (!f) return erro(404, "Foto não encontrada.");
  await apagarFoto(env, db, f);
  return json({ ok: true });
}

// Foto pública: só de clínica publicada e marcada como pública. Dono do cadastro vê as suas pelo link privado.
export async function fotoPublica(env, db, id, u) {
  const f = await db.prepare("SELECT f.*, c.status cstatus, c.assinatura_id FROM guia_fotos f JOIN guia_clinicas c ON c.id = f.clinica_id WHERE f.id = ?").bind(Number(id)).first();
  if (!f) return erro(404, "Foto não encontrada.");
  if (f.publica && f.cstatus === "publicado") return servirFoto(env, f);
  const a = u.searchParams.get("a"), t = u.searchParams.get("t");
  const dono = a && await db.prepare("SELECT id FROM guia_assinaturas WHERE codigo = ? AND id = ?").bind(a, f.assinatura_id).first();
  if (dono && await tokenValido(env, a, t)) { const r = await servirFoto(env, f); r.headers.set("cache-control", "private, no-store"); return r; }
  return erro(404, "Foto não encontrada.");
}

// ------------------------------------------------------------ busca pública
const dist = (a, b, c, d) => { const R = 6371, r = x => x * Math.PI / 180; const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const norm = s => slugify(s || "");

export async function busca(env, db, u) {
  const q = Object.fromEntries(["cidade", "uf", "bairro", "cat", "esp", "q", "lat", "lng", "h24", "emerg", "raio"].map(k => [k, u.searchParams.get(k) || ""]));
  let lista = await publicadas(env, db);
  if (q.cidade) lista = lista.filter(c => c.cidade_slug === norm(q.cidade));
  if (q.uf) lista = lista.filter(c => c.uf === q.uf.toUpperCase().slice(0, 2));
  if (q.bairro) lista = lista.filter(c => norm(c.bairro) === norm(q.bairro));
  if (q.cat) lista = lista.filter(c => c.categoria === q.cat || (q.cat === "24h" && c.h24));
  if (q.esp) { const e = norm(SERVICOS[q.esp] || q.esp); lista = lista.filter(c => [...c.servicos, ...c.especialidades].some(s => norm(s) === e)); }
  if (q.h24 === "1") lista = lista.filter(c => c.h24);
  if (q.emerg === "1") lista = lista.filter(c => c.emergencia);
  if (q.q) { const t = norm(q.q); lista = lista.filter(c => norm(`${c.nome} ${c.bairro} ${c.cidade}`).includes(t)); }
  const lat = Number(q.lat), lng = Number(q.lng);
  const geo = q.lat && q.lng && Number.isFinite(lat) && Number.isFinite(lng);
  if (geo) {
    lista = lista.map(c => ({ ...c, distancia_km: c.lat != null && c.lng != null ? Math.round(dist(lat, lng, c.lat, c.lng) * 10) / 10 : null }));
    const raio = Math.min(200, Number(q.raio) || 30);
    lista = lista.filter(c => c.distancia_km != null && c.distancia_km <= raio).sort((a, b) => a.distancia_km - b.distancia_km);
  } else lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  // Patrocinados: separados e rotulados. Os resultados orgânicos seguem ordem neutra (distância ou nome), sem peso do plano.
  const patrocinados = lista.filter(c => c.destaque)
    .sort((a, b) => (b.plano === "exclusivo") - (a.plano === "exclusivo") || a.posicao_destaque - b.posicao_destaque).slice(0, 3);
  return json({ ok: true, total: lista.length, patrocinados, resultados: lista }, 200, CACHE);
}

export async function perfisPublicados(env, db) {
  const lista = await publicadas(env, db);
  const cidades = (await db.prepare("SELECT slug, nome, uf, regiao, destaque_texto FROM guia_cidades WHERE ativa = 1").all()).results;
  const categorias = (await db.prepare("SELECT slug, nome, prioridade FROM guia_categorias WHERE ativa = 1 ORDER BY prioridade").all()).results;
  return json({ ok: true, gerado_em: new Date().toISOString(), clinicas: lista, cidades, categorias, servicos: SERVICOS }, 200, CACHE);
}

// ------------------------------------------------------------ métricas por clínica (cliques não são consultas)
const EV = new Set(["view", "whatsapp", "telefone", "site", "rota", "instagram"]);
export async function evento(db, b) {
  if (!EV.has(b.tipo)) return erro(400, "tipo inválido");
  const c = await db.prepare("SELECT id FROM guia_clinicas WHERE id = ? AND status = 'publicado'").bind(Number(b.id) || 0).first();
  if (!c) return json({ ok: true, ignorado: true });
  const origem = String(b.origem || "direto").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) || "direto";
  await db.prepare("INSERT INTO guia_metricas (dia, clinica_id, tipo, origem, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT (dia, clinica_id, tipo, origem) DO UPDATE SET n = n + 1")
    .bind(hoje(), c.id, b.tipo, origem).run();
  return json({ ok: true });
}

// ------------------------------------------------------------ webhooks Mercado Pago (assinatura validada)
export const topicoGuia = t => /^(subscription_preapproval|subscription_authorized_payment|preapproval|authorized_payment)$/.test(String(t || ""));

async function logWebhook(db, tipo, dataId, req, valida, resultado) {
  await db.prepare("INSERT INTO guia_webhooks (tipo, data_id, request_id, assinatura_valida, resultado) VALUES (?, ?, ?, ?, ?)")
    .bind(String(tipo).slice(0, 60), String(dataId).slice(0, 60), (req && req.headers.get("x-request-id") || "").slice(0, 80), valida ? 1 : 0, String(resultado).slice(0, 300)).run();
}

export async function webhookGuia(env, db, req, tipo, dataId) {
  const valida = await assinaturaValida(env, req, dataId);
  if (!valida) { await logWebhook(db, tipo, dataId, req, false, "assinatura inválida"); return erro(401, "assinatura inválida"); }
  let r;
  try {
    if (/preapproval$/.test(tipo)) r = await sincronizarPreapproval(env, db, await buscarAssinaturaMP(env, dataId));
    else {
      const ap = await buscarCobrancaMP(env, dataId);
      const a = ap.preapproval_id && await db.prepare("SELECT * FROM guia_assinaturas WHERE mp_preapproval_id = ?").bind(ap.preapproval_id).first();
      if (!a) r = { ignorado: "cobrança sem assinatura do Guia Pet" };
      else if (!ap.payment || !ap.payment.id) r = { ignorado: `cobrança ${ap.status} ainda sem pagamento` };
      else r = await registrarPagamento(env, db, a, { id: ap.payment.id, status_mp: ap.payment.status, detalhe: ap.payment.status_detail, valor: Math.round(Number(ap.transaction_amount) * 100), metodo: "cartao" });
    }
  } catch (e) {
    if (e.status === 404) r = { ignorado: "não encontrado no Mercado Pago" };
    else { await logWebhook(db, tipo, dataId, req, true, "erro: " + e.message); throw e; }
  }
  await logWebhook(db, tipo, dataId, req, true, JSON.stringify(r));
  return json({ ok: true, ...r });
}

// Pagamento avulso (Pix) ou pagamento de assinatura que chegou pelo tópico "payment".
export async function pagamentoGuia(env, db, pg, req) {
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(String(pg.external_reference)).first();
  let r;
  if (!a) r = { ignorado: "assinatura não encontrada" };
  else r = await registrarPagamento(env, db, a, { id: pg.id, status_mp: pg.status, detalhe: pg.status_detail, valor: Math.round(Number(pg.transaction_amount) * 100),
    metodo: pg.payment_type_id === "bank_transfer" || pg.payment_method_id === "pix" ? "pix" : (pg.payment_type_id || "cartao"), moeda: pg.currency_id });
  await logWebhook(db, "payment", String(pg.id), req, true, JSON.stringify(r));
  return json({ ok: true, ...r });
}

export async function sincronizarPreapproval(env, db, pa) {
  const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE mp_preapproval_id = ? OR codigo = ?").bind(String(pa.id), String(pa.external_reference || "")).first();
  if (!a) return { ignorado: "assinatura não encontrada" };
  await db.prepare("UPDATE guia_assinaturas SET mp_preapproval_id = ?, mp_status = ?, atualizada_em = datetime('now') WHERE id = ?").bind(String(pa.id), pa.status, a.id).run();
  const c = await db.prepare("SELECT * FROM guia_clinicas WHERE assinatura_id = ?").bind(a.id).first();
  if (pa.status === "cancelled" && a.status !== "cancelada") {
    await db.prepare("UPDATE guia_assinaturas SET status = 'cancelada', cancelada_em = datetime('now'), motivo_cancelamento = COALESCE(motivo_cancelamento, 'cancelada no Mercado Pago') WHERE id = ?").bind(a.id).run();
    await historico(db, { assinatura_id: a.id, clinica_id: c && c.id, de: a.status, para: "cancelada", motivo: "Mercado Pago: preapproval cancelled" });
    if (c && (!a.pago_ate || a.pago_ate < hoje()) && !["cancelado", "excluido"].includes(c.status)) await mudarClinica(db, c, "cancelado", "assinatura cancelada no Mercado Pago");
    if (a.cobrancas_aprovadas > 0) await notificar(env, db, "cancelada", { ...a, pago_ate: a.pago_ate || hoje() }, c);
    return { status: "cancelada" };
  }
  if (pa.status === "paused" && a.status === "ativa") {
    await db.prepare("UPDATE guia_assinaturas SET status = 'suspensa' WHERE id = ?").bind(a.id).run();
    await historico(db, { assinatura_id: a.id, de: a.status, para: "suspensa", motivo: "Mercado Pago: preapproval paused" });
    return { status: "suspensa" };
  }
  if (pa.status === "authorized" && a.status === "suspensa") {
    await db.prepare("UPDATE guia_assinaturas SET status = 'ativa' WHERE id = ?").bind(a.id).run();
    await historico(db, { assinatura_id: a.id, de: a.status, para: "ativa", motivo: "Mercado Pago: preapproval authorized" });
    return { status: "ativa" };
  }
  return { status: a.status, mp: pa.status };
}

const STATUS_PG = { approved: "aprovado", authorized: "pendente", pending: "pendente", in_process: "pendente", in_mediation: "aprovado",
  rejected: "recusado", cancelled: "cancelado", refunded: "estornado", charged_back: "estornado" };

export async function registrarPagamento(env, db, a, p) {
  const st = STATUS_PG[p.status_mp];
  if (!st) return { ignorado: `status ${p.status_mp}` };
  const ins = await db.prepare("INSERT INTO guia_pagamentos (assinatura_id, mp_payment_id, status, status_mp, detalhe, valor, metodo) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING")
    .bind(a.id, String(p.id), st, p.status_mp, limpa(p.detalhe, 120), p.valor || 0, p.metodo || "").run();
  if (!ins.meta.changes) return { duplicado: true };
  const c = await db.prepare("SELECT * FROM guia_clinicas WHERE assinatura_id = ?").bind(a.id).first();

  if (st === "aprovado") {
    if (p.valor !== a.preco || (p.moeda && p.moeda !== "BRL")) {
      await historico(db, { assinatura_id: a.id, clinica_id: c && c.id, motivo: `ALERTA: valor pago ${p.valor} diferente do contratado ${a.preco}. Conferir antes de liberar.` });
      await avisarEquipe(env, db, `Valor divergente em ${a.codigo}`, `Pagamento ${p.id}: ${p.valor} centavos; contratado ${a.preco}. A assinatura não foi ativada automaticamente.`, a.codigo);
      return { alerta: "valor_divergente" };
    }
    const base = a.pago_ate && a.pago_ate > hoje() ? a.pago_ate : hoje();
    await db.prepare("UPDATE guia_assinaturas SET status = 'ativa', pago_ate = date(?, '+1 month'), cobrancas_aprovadas = cobrancas_aprovadas + 1, aviso_renovacao_em = NULL, atualizada_em = datetime('now') WHERE id = ?").bind(base, a.id).run();
    await historico(db, { assinatura_id: a.id, clinica_id: c && c.id, de: a.status, para: "ativa", motivo: `pagamento ${p.id} aprovado (${p.metodo})` });
    const primeiro = a.cobrancas_aprovadas === 0;
    if (primeiro && a.cupom) await db.prepare("UPDATE guia_cupons SET usos = usos + 1 WHERE codigo = ?").bind(a.cupom).run();
    if (c && primeiro && c.status === "pagamento_pendente") {
      await mudarClinica(db, c, "pagamento_confirmado", `pagamento ${p.id} confirmado por webhook`);
      await mudarClinica(db, c, "aguardando_dados", "link do formulário enviado");
      await notificar(env, db, "pagamento_aprovado", a, c);
      await avisarEquipe(env, db, `Nova assinatura paga: ${a.clinica_nome}`, `${a.clinica_nome} (${a.cidade}/${a.uf}) pagou o plano ${a.plano_id}. Aguardando o formulário.`, a.codigo);
    } else if (c && c.status === "suspenso" && ["vencida", "suspensa"].includes(a.status) && c.publicado_em) {
      await mudarClinica(db, c, "publicado", "pagamento regularizado");
    }
    // Cupom por tempo limitado: depois de N cobranças, volta ao preço cheio no Mercado Pago.
    const n = a.cobrancas_aprovadas + 1;
    if (a.metodo === "cartao" && a.cupom_meses > 0 && n >= a.cupom_meses && a.preco < a.preco_cheio && a.mp_preapproval_id) {
      try {
        await mudarValorMP(env, a.mp_preapproval_id, a.preco_cheio);
        await db.prepare("UPDATE guia_assinaturas SET preco = preco_cheio WHERE id = ?").bind(a.id).run();
        await historico(db, { assinatura_id: a.id, motivo: `cupom ${a.cupom} encerrado: valor volta para ${a.preco_cheio}` });
      } catch (e) { await historico(db, { assinatura_id: a.id, motivo: "ERRO ao voltar o valor cheio no Mercado Pago: " + e.message }); }
    }
    return { status: "ativa" };
  }
  if (st === "pendente") {
    if (a.status === "pendente") await notificar(env, db, "pagamento_pendente", a, c);
    return { status: a.status, pagamento: "pendente" };
  }
  if (st === "recusado" || st === "cancelado") {
    if (a.status === "ativa") {
      await db.prepare("UPDATE guia_assinaturas SET status = 'vencida', atualizada_em = datetime('now') WHERE id = ?").bind(a.id).run();
      await historico(db, { assinatura_id: a.id, clinica_id: c && c.id, de: "ativa", para: "vencida", motivo: `cobrança ${p.id} ${st} (${p.detalhe || ""})` });
    } else if (a.status === "pendente") {
      await db.prepare("UPDATE guia_assinaturas SET status = 'recusada', atualizada_em = datetime('now') WHERE id = ?").bind(a.id).run();
      await historico(db, { assinatura_id: a.id, de: "pendente", para: "recusada", motivo: `pagamento ${p.id} ${st}` });
    }
    if (st === "recusado") await notificar(env, db, "pagamento_recusado", a, c);
    return { status: a.status === "ativa" ? "vencida" : a.status === "pendente" ? "recusada" : a.status };
  }
  if (st === "estornado") {
    await db.prepare("UPDATE guia_assinaturas SET status = 'suspensa', atualizada_em = datetime('now') WHERE id = ?").bind(a.id).run();
    await historico(db, { assinatura_id: a.id, clinica_id: c && c.id, de: a.status, para: "suspensa", motivo: `pagamento ${p.id} estornado/contestado` });
    if (c && c.status === "publicado") await mudarClinica(db, c, "suspenso", "pagamento estornado");
    await avisarEquipe(env, db, `Estorno em ${a.codigo}`, `Pagamento ${p.id} foi estornado ou contestado. Assinatura suspensa.`, a.codigo);
    return { status: "suspensa" };
  }
  return { status: a.status };
}

// ------------------------------------------------------------ rotina diária
export async function rotinaGuia(env, db) {
  const out = { renovacao: 0, vencidas: 0, retiradas: 0, incompletos: 0, expiradas: 0 };
  // 1) Aviso de renovação (5 dias antes do fim do período pago).
  const ren = (await db.prepare(`SELECT * FROM guia_assinaturas WHERE status = 'ativa' AND pago_ate IS NOT NULL
    AND pago_ate <= date('now', '+5 days') AND pago_ate >= date('now') AND (aviso_renovacao_em IS NULL)`).all()).results;
  for (const a of ren) { await notificar(env, db, "renovacao_proxima", a); await db.prepare("UPDATE guia_assinaturas SET aviso_renovacao_em = date('now') WHERE id = ?").bind(a.id).run(); out.renovacao++; }
  // 2) Inadimplência: período pago acabou há mais de 3 dias sem nova cobrança aprovada.
  const venc = (await db.prepare("SELECT * FROM guia_assinaturas WHERE status = 'ativa' AND pago_ate < date('now', '-3 days')").all()).results;
  for (const a of venc) {
    await db.prepare("UPDATE guia_assinaturas SET status = 'vencida', atualizada_em = datetime('now') WHERE id = ?").bind(a.id).run();
    await historico(db, { assinatura_id: a.id, de: "ativa", para: "vencida", motivo: `sem pagamento desde ${a.pago_ate}` }); out.vencidas++;
  }
  // 3) Retira do ar: vencida há mais de 7 dias, ou cancelada com período pago encerrado.
  const tirar = (await db.prepare(`SELECT c.*, a.status astatus, a.pago_ate FROM guia_clinicas c JOIN guia_assinaturas a ON a.id = c.assinatura_id
    WHERE c.status IN ('publicado','em_producao','aguardando_aprovacao','cadastro_recebido','aguardando_dados','pagamento_confirmado')
    AND ((a.status = 'vencida' AND a.pago_ate < date('now', '-10 days')) OR (a.status = 'cancelada' AND (a.pago_ate IS NULL OR a.pago_ate < date('now'))))`).all()).results;
  for (const c of tirar) { await mudarClinica(db, c, c.astatus === "cancelada" ? "cancelado" : "suspenso", c.astatus === "cancelada" ? "fim do período pago da assinatura cancelada" : "inadimplência"); out.retiradas++; }
  // 4) Lembrete de cadastro incompleto (3 dias depois do pagamento; repete a cada 7 dias).
  const inc = (await db.prepare(`SELECT c.*, a.codigo FROM guia_clinicas c JOIN guia_assinaturas a ON a.id = c.assinatura_id WHERE c.status = 'aguardando_dados'
    AND c.atualizado_em < datetime('now', '-3 days') AND (c.aviso_incompleto_em IS NULL OR c.aviso_incompleto_em < datetime('now', '-7 days'))`).all()).results;
  for (const c of inc) {
    const a = await db.prepare("SELECT * FROM guia_assinaturas WHERE id = ?").bind(c.assinatura_id).first();
    await notificar(env, db, "cadastro_incompleto", a, c);
    await db.prepare("UPDATE guia_clinicas SET aviso_incompleto_em = datetime('now') WHERE id = ?").bind(c.id).run(); out.incompletos++;
  }
  // 5) Checkout nunca concluído (7 dias): encerra sem cobrança.
  const exp = (await db.prepare("SELECT * FROM guia_assinaturas WHERE status IN ('pendente','recusada') AND cobrancas_aprovadas = 0 AND criada_em < datetime('now', '-7 days')").all()).results;
  for (const a of exp) {
    if (a.mp_preapproval_id && mpConfigurado(env)) { try { await mudarAssinaturaMP(env, a.mp_preapproval_id, "cancelled"); } catch { /* já expirada no MP */ } }
    await db.prepare("UPDATE guia_assinaturas SET status = 'cancelada', cancelada_em = datetime('now'), motivo_cancelamento = 'checkout não concluído em 7 dias' WHERE id = ?").bind(a.id).run();
    await db.prepare("UPDATE guia_clinicas SET status = 'cancelado' WHERE assinatura_id = ? AND status = 'pagamento_pendente'").bind(a.id).run();
    await historico(db, { assinatura_id: a.id, de: a.status, para: "cancelada", motivo: "checkout não concluído em 7 dias" }); out.expiradas++;
  }
  return out;
}

export { perfilPublico, cpfValido, TIPOS_FOTO };
