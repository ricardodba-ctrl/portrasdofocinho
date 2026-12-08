// GUIA PET — API do painel (/api/admin/guia/...). Só com login do painel (mesmo cookie de /gestao).
import { hoje } from "./util.js";
import {
  json, erro, limpa, soDigitos, emailValido, slugify, STATUS_CLINICA, STATUS_ASSINATURA, CATEGORIAS_VET, TIPOS_FOTO,
  links, historico, mudarClinica, notificar, salvarFoto, servirFoto, apagarFoto, perfilPublico, urlPerfil, preencher,
} from "./guia-base.js";
import { cancelarAssinatura, sincronizarPreapproval, registrarPagamento, pagamentoGuia, faltandoNoCadastro, limparDados } from "./guia.js";
import { gerarPerfil } from "./guia-ia.js";
import { buscarAssinaturaMP, mudarAssinaturaMP, mudarValorMP, buscarPagamentoMP } from "./guia-mp.js";

const LEAD_STATUS = ["novo", "primeiro_contato", "aguardando_retorno", "interessado", "proposta_enviada", "negociacao", "convertido", "sem_interesse"];
const centavos = v => (v === "" || v == null ? null : Math.round(Number(String(v).replace(/\./g, "").replace(",", ".")) * 100));
const csv = (rows, nome) => {
  const cols = Object.keys(rows[0] || { vazio: "" });
  const t = [cols.join(";"), ...rows.map(r => cols.map(c => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\n");
  return new Response("﻿" + t, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename=${nome}.csv` } });
};

// Transições permitidas pela equipe. Publicar sempre exige aprovação humana explícita (este painel).
const TRANS = {
  aguardando_dados: ["cadastro_recebido", "cancelado"],
  cadastro_recebido: ["em_producao", "aguardando_dados", "cancelado"],
  em_producao: ["aguardando_aprovacao", "cancelado"],
  aguardando_aprovacao: ["publicado", "em_producao", "cancelado"],
  publicado: ["suspenso", "em_producao", "cancelado"],
  suspenso: ["publicado", "em_producao", "cancelado"],
  pagamento_pendente: ["cancelado"], pagamento_confirmado: ["aguardando_dados", "cancelado"], cancelado: [],
};

async function carregar(db, id) {
  const c = await db.prepare("SELECT * FROM guia_clinicas WHERE id = ?").bind(Number(id)).first();
  if (!c) return null;
  const a = c.assinatura_id ? await db.prepare("SELECT * FROM guia_assinaturas WHERE id = ?").bind(c.assinatura_id).first() : null;
  return { c, a };
}

function podePublicar(c, a) {
  const p = JSON.parse(c.perfil || "{}");
  const f = [];
  if (!a || a.status !== "ativa") f.push("assinatura ativa (pagamento em dia)");
  if (!p.nome) f.push("nome no perfil");
  if (!c.slug || !c.cidade_slug) f.push("endereço da página (cidade e slug)");
  if (!p.endereco) f.push("endereço");
  if (!p.telefone && !p.whatsapp) f.push("telefone ou WhatsApp");
  if (!p.descricao && !p.resumo) f.push("descrição");
  if (CATEGORIAS_VET.has(c.categoria) && !c.crmv_verificado) f.push("CRMV verificado pela equipe");
  return f;
}

export async function rotaAdminGuia(env, db, req, partes) {
  const m = req.method, u = new URL(req.url);
  const [rec, id, acao, sub] = partes;
  const ct = req.headers.get("content-type") || "";
  const body = m === "GET" || m === "DELETE" || !ct.includes("json") ? {} : await req.json().catch(() => ({}));
  const por = "painel";

  // ------------------------------------------------ dashboard
  if (rec === "resumo" && m === "GET") {
    const porStatus = (await db.prepare("SELECT status, COUNT(*) n FROM guia_clinicas GROUP BY status").all()).results;
    const assin = (await db.prepare("SELECT status, COUNT(*) n, COALESCE(SUM(preco),0) soma FROM guia_assinaturas GROUP BY status").all()).results;
    const mrr = assin.filter(x => x.status === "ativa").reduce((s, x) => s + x.soma, 0);
    const receita = await db.prepare("SELECT COALESCE(SUM(valor),0) total, COUNT(*) n FROM guia_pagamentos WHERE status = 'aprovado'").first();
    const receita30 = await db.prepare("SELECT COALESCE(SUM(valor),0) total, COUNT(*) n FROM guia_pagamentos WHERE status = 'aprovado' AND criado_em >= datetime('now','-30 days')").first();
    const porCidade = (await db.prepare("SELECT cidade, uf, COUNT(*) n, SUM(status = 'publicado') publicadas FROM guia_clinicas WHERE status NOT IN ('cancelado','excluido') GROUP BY cidade, uf ORDER BY n DESC").all()).results;
    const porPlano = (await db.prepare("SELECT plano_id, COUNT(*) n, COALESCE(SUM(preco),0) mrr FROM guia_assinaturas WHERE status = 'ativa' GROUP BY plano_id").all()).results;
    const tarefas = await db.prepare("SELECT COUNT(*) n FROM guia_tarefas WHERE status = 'aberta'").first();
    const leads = (await db.prepare("SELECT status, COUNT(*) n FROM guia_leads GROUP BY status").all()).results;
    const met = (await db.prepare("SELECT tipo, SUM(n) n FROM guia_metricas WHERE dia >= date('now','-30 days') GROUP BY tipo").all()).results;
    const n = s => (porStatus.find(x => x.status === s) || {}).n || 0;
    const na = s => (assin.find(x => x.status === s) || {}).n || 0;
    return json({ ok: true, clinicas_total: porStatus.reduce((s, x) => s + x.n, 0), publicadas: n("publicado"),
      em_revisao: n("cadastro_recebido") + n("em_producao") + n("aguardando_aprovacao"), aguardando_dados: n("aguardando_dados"),
      assinaturas_ativas: na("ativa"), pendentes: na("pendente"), vencidas: na("vencida"), canceladas: na("cancelada"), suspensas: na("suspensa"),
      mrr, ticket_medio: na("ativa") ? Math.round(mrr / na("ativa")) : 0, receita_total: receita.total, pagamentos_aprovados: receita.n,
      receita_30d: receita30.total, por_status: porStatus, por_cidade: porCidade, por_plano: porPlano, tarefas_abertas: tarefas.n, leads, metricas_30d: met,
      meta: { pagantes: 30, ticket: 15000, mrr: 450000 } });
  }

  // ------------------------------------------------ clínicas
  if (rec === "clinicas") {
    if (m === "GET" && !id) {
      const st = u.searchParams.get("status");
      const sql = `SELECT c.id, c.status, c.slug, c.cidade_slug, c.cidade, c.uf, c.bairro, c.categoria, c.plano_id, c.posicao_destaque, c.crmv_verificado,
        c.atualizado_em, c.publicado_em, a.codigo, a.status astatus, a.clinica_nome, a.email, a.pago_ate,
        json_extract(c.perfil, '$.nome') perfil_nome, json_extract(c.dados, '$.nome_fantasia') nome_fantasia
        FROM guia_clinicas c LEFT JOIN guia_assinaturas a ON a.id = c.assinatura_id ${st ? "WHERE c.status = ?" : "WHERE c.status <> 'excluido'"} ORDER BY c.atualizado_em DESC LIMIT 500`;
      const rows = (await (st ? db.prepare(sql).bind(st) : db.prepare(sql)).all()).results;
      return json({ ok: true, clinicas: rows.map(r => ({ ...r, status_texto: STATUS_CLINICA[r.status], astatus_texto: STATUS_ASSINATURA[r.astatus] })) });
    }
    const x = id && await carregar(db, id);
    if (!x) return erro(404, "Clínica não encontrada.");
    const { c, a } = x;
    if (m === "GET" && !acao) {
      const fotos = (await db.prepare("SELECT * FROM guia_fotos WHERE clinica_id = ? ORDER BY capa DESC, ordem, id").bind(c.id).all()).results
        .map(f => ({ ...f, url: `/api/admin/guia/fotos/${f.id}` }));
      const hist = (await db.prepare("SELECT * FROM guia_historico WHERE clinica_id = ? OR (assinatura_id = ? AND clinica_id IS NULL) ORDER BY id DESC LIMIT 100").bind(c.id, c.assinatura_id).all()).results;
      const pags = a ? (await db.prepare("SELECT * FROM guia_pagamentos WHERE assinatura_id = ? ORDER BY id DESC").bind(a.id).all()).results : [];
      const met = (await db.prepare("SELECT tipo, origem, SUM(n) n FROM guia_metricas WHERE clinica_id = ? AND dia >= date('now','-30 days') GROUP BY tipo, origem ORDER BY n DESC").bind(c.id).all()).results;
      const tar = (await db.prepare("SELECT * FROM guia_tarefas WHERE clinica_id = ? ORDER BY id DESC").bind(c.id).all()).results;
      const plano = await db.prepare("SELECT * FROM guia_planos WHERE id = ?").bind(c.plano_id).first();
      const l = a ? await links(env, a.codigo) : null;
      const d = JSON.parse(c.dados || "{}");
      return json({ ok: true, clinica: { ...c, dados: d, perfil: JSON.parse(c.perfil || "{}"), perfil_avisos: JSON.parse(c.perfil_avisos || "[]"),
        status_texto: STATUS_CLINICA[c.status], url: urlPerfil(env, c), transicoes: TRANS[c.status] || [] },
        assinatura: a ? { ...a, status_texto: STATUS_ASSINATURA[a.status], link_formulario: l.formulario, link_assinatura: l.assinatura } : null,
        faltando_cadastro: faltandoNoCadastro(d), faltando_publicar: podePublicar(c, a), plano, fotos, historico: hist, pagamentos: pags, metricas_30d: met, tarefas: tar,
        previa: perfilPublico(env, c, fotos.map(f => ({ ...f })), plano) });
    }
    if (m === "PUT" && !acao) {
      const perfil = body.perfil && typeof body.perfil === "object" ? { ...JSON.parse(c.perfil || "{}"), ...sanitizePerfil(body.perfil) } : JSON.parse(c.perfil || "{}");
      const dados = body.dados && typeof body.dados === "object" ? limparDados(JSON.parse(c.dados || "{}"), body.dados) : JSON.parse(c.dados || "{}");
      const v = {
        cidade: limpa(body.cidade ?? c.cidade, 80), uf: limpa(body.uf ?? c.uf, 2).toUpperCase(), bairro: limpa(body.bairro ?? c.bairro, 80),
        slug: body.slug !== undefined ? slugify(body.slug) || null : c.slug,
        lat: body.lat !== undefined ? (body.lat === "" ? null : Number(body.lat)) : c.lat, lng: body.lng !== undefined ? (body.lng === "" ? null : Number(body.lng)) : c.lng,
        categoria: limpa(body.categoria ?? c.categoria, 30), posicao_destaque: body.posicao_destaque !== undefined ? Math.max(0, Number(body.posicao_destaque) || 0) : c.posicao_destaque,
        destaque_regional: body.destaque_regional !== undefined ? (body.destaque_regional ? 1 : 0) : c.destaque_regional,
        crmv_verificado: body.crmv_verificado !== undefined ? (body.crmv_verificado ? 1 : 0) : c.crmv_verificado,
      };
      if ((v.lat != null && !(v.lat >= -34 && v.lat <= 6)) || (v.lng != null && !(v.lng >= -74 && v.lng <= -28))) return erro(400, "Coordenadas fora do Brasil. Use o formato -23.69, -46.56.");
      if (!(await db.prepare("SELECT slug FROM guia_categorias WHERE slug = ?").bind(v.categoria).first())) return erro(400, "Categoria inválida.");
      const cidadeSlug = slugify(v.cidade);
      if (v.slug === "categoria") return erro(400, "Slug reservado.");
      if (v.slug && await db.prepare("SELECT id FROM guia_clinicas WHERE cidade_slug = ? AND slug = ? AND id <> ?").bind(cidadeSlug, v.slug, c.id).first()) return erro(409, "Já existe uma página com esse endereço nesta cidade.");
      await db.prepare(`UPDATE guia_clinicas SET perfil = ?, dados = ?, cidade = ?, uf = ?, bairro = ?, cidade_slug = ?, slug = ?, lat = ?, lng = ?, categoria = ?, posicao_destaque = ?, destaque_regional = ?,
        crmv_verificado = ?, crmv_verificado_em = CASE WHEN ? = 1 AND crmv_verificado = 0 THEN datetime('now') ELSE crmv_verificado_em END, atualizado_em = datetime('now') WHERE id = ?`)
        .bind(JSON.stringify(perfil), JSON.stringify(dados), v.cidade, v.uf, v.bairro, cidadeSlug, v.slug, v.lat, v.lng, v.categoria, v.posicao_destaque, v.destaque_regional, v.crmv_verificado, v.crmv_verificado, c.id).run();
      if (v.crmv_verificado && !c.crmv_verificado) await historico(db, { clinica_id: c.id, motivo: "CRMV verificado pela equipe", por });
      return json({ ok: true });
    }
    if (m === "POST" && acao === "gerar-perfil") {
      const g = await gerarPerfil(env, c);
      const slug = c.slug || g.slug;
      const livre = !(await db.prepare("SELECT id FROM guia_clinicas WHERE cidade_slug = ? AND slug = ? AND id <> ?").bind(c.cidade_slug, slug, c.id).first());
      await db.prepare("UPDATE guia_clinicas SET perfil = ?, perfil_avisos = ?, slug = ?, atualizado_em = datetime('now') WHERE id = ?")
        .bind(JSON.stringify(g.perfil), JSON.stringify(g.avisos), livre ? slug : `${slug}-${c.id}`, c.id).run();
      await historico(db, { clinica_id: c.id, motivo: `perfil gerado (${g.perfil.gerado_por})`, por });
      if (c.status === "cadastro_recebido") { await mudarClinica(db, c, "em_producao", "perfil gerado", por); if (a) await notificar(env, db, "em_producao", a, c); }
      return json({ ok: true, perfil: g.perfil, avisos: g.avisos });
    }
    if (m === "POST" && acao === "status") {
      const para = String(body.para || "");
      if (!(TRANS[c.status] || []).includes(para)) return erro(409, `Não dá para ir de "${STATUS_CLINICA[c.status]}" para "${STATUS_CLINICA[para] || para}".`);
      if (para === "publicado") {
        const f = podePublicar(c, a);
        if (f.length) return erro(409, "Antes de publicar, falta: " + f.join("; ") + ".", { faltando: f });
        if (!body.aprovado) return erro(400, "Confirme a aprovação humana do perfil (campo aprovado).");
      }
      const antes = c.status;
      const motivo = limpa(body.motivo, 300) || (para === "publicado" ? "aprovado e publicado" : para === "em_producao" && antes === "aguardando_aprovacao" ? "reprovado: voltar para produção" : "painel");
      await mudarClinica(db, c, para, motivo, por, para === "publicado" ? ", publicado_em = COALESCE(publicado_em, datetime('now')), aprovado_por = 'painel'" : "");
      if (a && para === "publicado" && antes === "aguardando_aprovacao") await notificar(env, db, "publicado", a, c);
      if (a && para === "em_producao" && antes === "cadastro_recebido") await notificar(env, db, "em_producao", a, c);
      await db.prepare("UPDATE guia_tarefas SET status = 'feita', feita_em = datetime('now') WHERE clinica_id = ? AND tipo = 'revisao' AND status = 'aberta' AND ? = 'publicado'").bind(c.id, para).run();
      return json({ ok: true, status: para, publicar_site: para === "publicado" || para === "suspenso" || para === "cancelado" });
    }
    if (m === "POST" && acao === "plano") {
      const plano = await db.prepare("SELECT * FROM guia_planos WHERE id = ?").bind(String(body.plano_id || "")).first();
      if (!plano || !a) return erro(400, "Plano ou assinatura inválidos.");
      if (a.mp_preapproval_id && env.MP_ACCESS_TOKEN) {
        try { await mudarValorMP(env, a.mp_preapproval_id, plano.preco); } catch (e) { return erro(502, "Mercado Pago recusou a troca de valor: " + e.message); }
      }
      await db.prepare("UPDATE guia_assinaturas SET plano_id = ?, preco_cheio = ?, preco = ?, cupom_meses = 0, atualizada_em = datetime('now') WHERE id = ?").bind(plano.id, plano.preco, plano.preco, a.id).run();
      await db.prepare("UPDATE guia_clinicas SET plano_id = ?, posicao_destaque = CASE WHEN ? = 1 THEN posicao_destaque ELSE 0 END WHERE id = ?").bind(plano.id, plano.destaque_busca, c.id).run();
      await historico(db, { clinica_id: c.id, assinatura_id: a.id, motivo: `plano trocado de ${a.plano_id} para ${plano.id} (${plano.preco})`, por });
      return json({ ok: true, aviso: a.metodo === "pix" ? "Pix: o novo valor vale a partir da próxima cobrança." : "Novo valor enviado ao Mercado Pago para as próximas cobranças." });
    }
    if (m === "POST" && acao === "fotos") return salvarFoto(env, db, c, u.searchParams.get("tipo") || "outra", req, "equipe");
    if (m === "POST" && acao === "reenviar") {
      if (!a) return erro(400, "Sem assinatura.");
      const chave = String(body.modelo || "");
      if (!["pagamento_aprovado", "cadastro_incompleto", "publicado", "pagamento_pendente"].includes(chave)) return erro(400, "Modelo inválido.");
      return json({ ok: true, status: await notificar(env, db, chave, a, c) });
    }
    if (m === "DELETE" && !acao) {
      // Exclusão conforme retenção: apaga dados pessoais, perfil e fotos. Mantém o registro financeiro (obrigação fiscal).
      if (!["cancelado", "suspenso"].includes(c.status)) return erro(409, "Só dá para excluir clínica cancelada ou suspensa. Cancele a assinatura antes.");
      for (const f of (await db.prepare("SELECT * FROM guia_fotos WHERE clinica_id = ?").bind(c.id).all()).results) await apagarFoto(env, db, f);
      await db.prepare("UPDATE guia_clinicas SET dados = '{}', perfil = '{}', perfil_avisos = '[]', slug = NULL, lat = NULL, lng = NULL, status = 'excluido', atualizado_em = datetime('now') WHERE id = ?").bind(c.id).run();
      await db.prepare("DELETE FROM guia_metricas WHERE clinica_id = ?").bind(c.id).run();
      await historico(db, { clinica_id: c.id, de: c.status, para: "excluido", motivo: limpa(body.motivo || u.searchParams.get("motivo"), 200) || "exclusão a pedido / retenção", por });
      return json({ ok: true });
    }
  }
  if (rec === "fotos" && id) {
    const f = await db.prepare("SELECT * FROM guia_fotos WHERE id = ?").bind(Number(id)).first();
    if (!f) return erro(404, "Foto não encontrada.");
    if (m === "GET") { const r = await servirFoto(env, f); r.headers.set("cache-control", "private, no-store"); return r; }
    if (m === "PUT") {
      if (body.capa) await db.prepare("UPDATE guia_fotos SET capa = 0 WHERE clinica_id = ?").bind(f.clinica_id).run();
      await db.prepare("UPDATE guia_fotos SET publica = ?, capa = ?, ordem = ?, tipo = ? WHERE id = ?")
        .bind(body.publica === undefined ? f.publica : (body.publica ? 1 : 0), body.capa === undefined ? f.capa : (body.capa ? 1 : 0), body.ordem === undefined ? f.ordem : Number(body.ordem) || 0, TIPOS_FOTO[body.tipo] ? body.tipo : f.tipo, f.id).run();
      return json({ ok: true });
    }
    if (m === "DELETE") { await apagarFoto(env, db, f); return json({ ok: true }); }
  }

  // ------------------------------------------------ assinaturas
  if (rec === "assinaturas") {
    if (m === "GET" && !id) {
      const st = u.searchParams.get("status");
      const sql = "SELECT a.*, c.id clinica_id, c.status cstatus FROM guia_assinaturas a LEFT JOIN guia_clinicas c ON c.assinatura_id = a.id" + (st ? " WHERE a.status = ?" : "") + " ORDER BY a.id DESC LIMIT 500";
      const rows = (await (st ? db.prepare(sql).bind(st) : db.prepare(sql)).all()).results;
      return json({ ok: true, assinaturas: rows.map(r => ({ ...r, status_texto: STATUS_ASSINATURA[r.status] })) });
    }
    const a = id && await db.prepare("SELECT * FROM guia_assinaturas WHERE codigo = ?").bind(id).first();
    if (!a) return erro(404, "Assinatura não encontrada.");
    if (m === "GET" && !acao) {
      const pags = (await db.prepare("SELECT * FROM guia_pagamentos WHERE assinatura_id = ? ORDER BY id DESC").bind(a.id).all()).results;
      const hist = (await db.prepare("SELECT * FROM guia_historico WHERE assinatura_id = ? ORDER BY id DESC").bind(a.id).all()).results;
      const em = (await db.prepare("SELECT * FROM emails WHERE ref = ? ORDER BY id DESC").bind(a.codigo).all()).results;
      return json({ ok: true, assinatura: { ...a, status_texto: STATUS_ASSINATURA[a.status], ...(await links(env, a.codigo)), token: undefined }, pagamentos: pags, historico: hist, emails: em });
    }
    if (m === "POST" && acao === "cancelar") return cancelarAssinatura(env, db, a.codigo, body, "painel");
    if (m === "POST" && (acao === "suspender" || acao === "reativar")) {
      const para = acao === "suspender" ? "suspensa" : "ativa";
      if (acao === "suspender" && !["ativa", "vencida"].includes(a.status)) return erro(409, "Só assinatura ativa ou vencida pode ser suspensa.");
      if (acao === "reativar" && a.status !== "suspensa") return erro(409, "Só assinatura suspensa pode ser reativada.");
      if (a.mp_preapproval_id && env.MP_ACCESS_TOKEN) {
        try { await mudarAssinaturaMP(env, a.mp_preapproval_id, acao === "suspender" ? "paused" : "authorized"); } catch (e) { return erro(502, "Mercado Pago: " + e.message); }
      }
      await db.prepare("UPDATE guia_assinaturas SET status = ?, atualizada_em = datetime('now') WHERE id = ?").bind(para, a.id).run();
      await historico(db, { assinatura_id: a.id, de: a.status, para, motivo: limpa(body.motivo, 200) || "painel", por });
      const c = await db.prepare("SELECT * FROM guia_clinicas WHERE assinatura_id = ?").bind(a.id).first();
      if (c && acao === "suspender" && c.status === "publicado") await mudarClinica(db, c, "suspenso", "assinatura suspensa", por);
      return json({ ok: true });
    }
    if (m === "POST" && acao === "reconsultar") {
      if (!env.MP_ACCESS_TOKEN) return erro(503, "Mercado Pago não configurado.");
      if (body.payment_id) {
        const pg = await buscarPagamentoMP(env, String(body.payment_id));
        if (String(pg.external_reference) !== a.codigo) {
          // Cobrança de assinatura no cartão: registra pelo vínculo da assinatura.
          return json({ ok: true, ...(await registrarPagamento(env, db, a, { id: pg.id, status_mp: pg.status, detalhe: pg.status_detail, valor: Math.round(Number(pg.transaction_amount) * 100), metodo: pg.payment_type_id || "cartao", moeda: pg.currency_id })) });
        }
        return pagamentoGuia(env, db, pg, null);
      }
      if (!a.mp_preapproval_id) return erro(400, "Sem assinatura no Mercado Pago. Informe o ID do pagamento.");
      return json({ ok: true, ...(await sincronizarPreapproval(env, db, await buscarAssinaturaMP(env, a.mp_preapproval_id))) });
    }
  }

  // ------------------------------------------------ comercial: planos, cupons, conversões, exportação
  if (rec === "planos") {
    if (m === "GET") return json({ ok: true, planos: (await db.prepare("SELECT * FROM guia_planos ORDER BY ordem").all()).results.map(p => ({ ...p, beneficios: JSON.parse(p.beneficios) })) });
    if (m === "PUT" && id) {
      const p = await db.prepare("SELECT * FROM guia_planos WHERE id = ?").bind(id).first();
      if (!p) return erro(404, "Plano não encontrado.");
      const preco = body.preco !== undefined ? centavos(body.preco) : p.preco;
      if (!(preco >= 100)) return erro(400, "Preço inválido.");
      const ben = Array.isArray(body.beneficios) ? body.beneficios.map(b => limpa(b, 200)).filter(Boolean).slice(0, 15) : JSON.parse(p.beneficios);
      await db.prepare("UPDATE guia_planos SET nome = ?, preco = ?, beneficios = ?, max_fotos = ?, destaque_busca = ?, recomendado = ?, ativo = ?, atualizado_em = datetime('now') WHERE id = ?")
        .bind(limpa(body.nome ?? p.nome, 40), preco, JSON.stringify(ben), Math.min(30, Math.max(1, Number(body.max_fotos ?? p.max_fotos))),
          body.destaque_busca === undefined ? p.destaque_busca : (body.destaque_busca ? 1 : 0), body.recomendado === undefined ? p.recomendado : (body.recomendado ? 1 : 0),
          body.ativo === undefined ? p.ativo : (body.ativo ? 1 : 0), id).run();
      return json({ ok: true, aviso: preco !== p.preco ? "Novo preço vale para novas assinaturas. Assinaturas atuais mantêm o valor contratado (troque pelo painel da clínica se combinado com o cliente)." : "" });
    }
  }
  if (rec === "cupons") {
    if (m === "GET") return json({ ok: true, cupons: (await db.prepare("SELECT * FROM guia_cupons ORDER BY criado_em DESC").all()).results });
    if (m === "POST" || (m === "PUT" && id)) {
      const codigo = m === "POST" ? limpa(body.codigo, 30).toUpperCase().replace(/[^A-Z0-9-]/g, "") : id;
      if (!codigo) return erro(400, "Informe o código.");
      const tipo = body.tipo === "valor" ? "valor" : "pct";
      const valor = tipo === "valor" ? centavos(body.valor) : Math.round(Number(body.valor));
      if (!(valor > 0) || (tipo === "pct" && valor > 100)) return erro(400, "Desconto inválido.");
      const vals = [tipo, valor, Math.max(0, Number(body.meses) || 0), limpa(body.planos, 60), limpa(body.campanha, 60), /^\d{4}-\d{2}-\d{2}$/.test(body.validade || "") ? body.validade : null,
        body.usos_max === "" || body.usos_max == null ? null : Math.max(0, Number(body.usos_max)), body.ativo === undefined ? 1 : (body.ativo ? 1 : 0)];
      if (m === "POST") {
        const r = await db.prepare("INSERT INTO guia_cupons (tipo, valor, meses, planos, campanha, validade, usos_max, ativo, codigo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING").bind(...vals, codigo).run();
        if (!r.meta.changes) return erro(409, "Cupom já existe.");
      } else await db.prepare("UPDATE guia_cupons SET tipo = ?, valor = ?, meses = ?, planos = ?, campanha = ?, validade = ?, usos_max = ?, ativo = ? WHERE codigo = ?").bind(...vals, codigo).run();
      return json({ ok: true, codigo });
    }
  }
  if (rec === "conversoes" && m === "GET") {
    const porCupom = (await db.prepare("SELECT COALESCE(a.cupom,'(sem cupom)') cupom, COALESCE(cp.campanha,'') campanha, COUNT(*) assinaturas, SUM(a.cobrancas_aprovadas > 0) pagantes FROM guia_assinaturas a LEFT JOIN guia_cupons cp ON cp.codigo = a.cupom GROUP BY 1, 2 ORDER BY pagantes DESC").all()).results;
    const porOrigem = (await db.prepare("SELECT COALESCE(json_extract(utm,'$.utm_source'),'(direto)') origem, COALESCE(json_extract(utm,'$.utm_campaign'),'') campanha, COUNT(*) assinaturas, SUM(cobrancas_aprovadas > 0) pagantes FROM guia_assinaturas GROUP BY 1, 2 ORDER BY pagantes DESC").all()).results;
    const porPlano = (await db.prepare("SELECT plano_id, COUNT(*) iniciadas, SUM(cobrancas_aprovadas > 0) pagantes FROM guia_assinaturas GROUP BY plano_id").all()).results;
    const leads = await db.prepare("SELECT COUNT(*) total, SUM(status = 'convertido') convertidos FROM guia_leads").first();
    return json({ ok: true, por_cupom: porCupom, por_origem: porOrigem, por_plano: porPlano, leads });
  }
  if (rec === "exportar" && m === "GET") {
    const t = u.searchParams.get("tipo") || "assinaturas";
    if (t === "assinaturas") return csv((await db.prepare("SELECT codigo, status, plano_id, preco, cupom, metodo, nome, email, telefone, clinica_nome, cidade, uf, pago_ate, cobrancas_aprovadas, criada_em, cancelada_em FROM guia_assinaturas ORDER BY id").all()).results, "guia-assinaturas");
    if (t === "pagamentos") return csv((await db.prepare("SELECT a.codigo, p.mp_payment_id, p.status, p.valor, p.metodo, p.criado_em FROM guia_pagamentos p JOIN guia_assinaturas a ON a.id = p.assinatura_id ORDER BY p.id").all()).results, "guia-pagamentos");
    if (t === "clinicas") return csv((await db.prepare("SELECT c.id, c.status, json_extract(c.perfil,'$.nome') nome, c.cidade, c.uf, c.bairro, c.categoria, c.plano_id, c.publicado_em FROM guia_clinicas c WHERE c.status <> 'excluido' ORDER BY c.id").all()).results, "guia-clinicas");
    if (t === "leads") return csv((await db.prepare("SELECT * FROM guia_leads ORDER BY id").all()).results, "guia-leads");
    return erro(400, "tipo inválido");
  }

  // ------------------------------------------------ geografia
  if (rec === "cidades") {
    if (m === "GET") {
      const cs = (await db.prepare("SELECT g.*, (SELECT COUNT(*) FROM guia_clinicas c WHERE c.cidade_slug = g.slug AND c.status = 'publicado') publicadas FROM guia_cidades g ORDER BY prioridade, nome").all()).results;
      const bairros = (await db.prepare("SELECT cidade, bairro, COUNT(*) n FROM guia_clinicas WHERE status = 'publicado' AND bairro <> '' GROUP BY cidade, bairro ORDER BY cidade, n DESC").all()).results;
      const categorias = (await db.prepare("SELECT g.*, (SELECT COUNT(*) FROM guia_clinicas c WHERE c.categoria = g.slug AND c.status = 'publicado') publicadas FROM guia_categorias g ORDER BY prioridade").all()).results;
      return json({ ok: true, cidades: cs, bairros, categorias });
    }
    if (m === "POST" || m === "PUT") {
      const nome = limpa(body.nome, 80), uf = limpa(body.uf, 2).toUpperCase();
      const slug = m === "PUT" ? id : slugify(nome);
      if (!slug || !nome || !/^[A-Z]{2}$/.test(uf)) return erro(400, "Informe nome e UF.");
      await db.prepare(`INSERT INTO guia_cidades (slug, nome, uf, regiao, ativa, prioridade, destaque_texto) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (slug) DO UPDATE SET nome = excluded.nome, uf = excluded.uf, regiao = excluded.regiao, ativa = excluded.ativa, prioridade = excluded.prioridade, destaque_texto = excluded.destaque_texto`)
        .bind(slug, nome, uf, limpa(body.regiao, 40), body.ativa === undefined ? 1 : (body.ativa ? 1 : 0), Number(body.prioridade) || 0, limpa(body.destaque_texto, 300)).run();
      return json({ ok: true, slug });
    }
  }
  if (rec === "categorias" && m === "PUT" && id) {
    const r = await db.prepare("UPDATE guia_categorias SET nome = ?, prioridade = ?, ativa = ? WHERE slug = ?").bind(limpa(body.nome, 60), Number(body.prioridade) || 0, body.ativa ? 1 : 0, id).run();
    return r.meta.changes ? json({ ok: true }) : erro(404, "Categoria não encontrada.");
  }

  // ------------------------------------------------ prospecção
  if (rec === "leads") {
    if (m === "GET" && !id) {
      const st = u.searchParams.get("status");
      const rows = (await (st ? db.prepare("SELECT * FROM guia_leads WHERE status = ? ORDER BY atualizado_em DESC").bind(st) : db.prepare("SELECT * FROM guia_leads ORDER BY atualizado_em DESC LIMIT 1000")).all()).results;
      return json({ ok: true, leads: rows, status: LEAD_STATUS });
    }
    if (m === "POST" && !id) {
      const v = leadVals(body);
      if (!v.nome) return erro(400, "Informe o nome do estabelecimento.");
      if (v.email && !emailValido(v.email)) return erro(400, "E-mail inválido.");
      const r = await db.prepare("INSERT INTO guia_leads (nome, cidade, bairro, telefone, whatsapp, email, site, instagram, contato, origem, obs, status, nao_contatar) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(v.nome, v.cidade, v.bairro, v.telefone, v.whatsapp, v.email, v.site, v.instagram, v.contato, v.origem, v.obs, v.status, v.nao_contatar).run();
      return json({ ok: true, id: r.meta.last_row_id });
    }
    const l = id && await db.prepare("SELECT * FROM guia_leads WHERE id = ?").bind(Number(id)).first();
    if (!l) return erro(404, "Lead não encontrado.");
    if (m === "GET") {
      const contatos = (await db.prepare("SELECT * FROM guia_lead_contatos WHERE lead_id = ? ORDER BY id DESC").bind(l.id).all()).results;
      const tarefas = (await db.prepare("SELECT * FROM guia_tarefas WHERE lead_id = ? ORDER BY id DESC").bind(l.id).all()).results;
      const modelos = (await db.prepare("SELECT * FROM guia_modelos WHERE chave LIKE 'abordagem_%'").all()).results;
      const vars = { nome: l.contato || "", clinica: l.nome };
      const wa = soDigitos(l.whatsapp || l.telefone);
      const mw = modelos.find(x => x.chave === "abordagem_whatsapp"), me = modelos.find(x => x.chave === "abordagem_email");
      return json({ ok: true, lead: l, contatos, tarefas,
        whatsapp_link: !l.nao_contatar && wa.length >= 10 && mw ? `https://wa.me/${wa.length <= 11 ? "55" + wa : wa}?text=${encodeURIComponent(preencher(mw.corpo, vars))}` : "",
        email_link: !l.nao_contatar && l.email && me ? `mailto:${l.email}?subject=${encodeURIComponent(preencher(me.assunto, vars))}&body=${encodeURIComponent(preencher(me.corpo, vars))}` : "" });
    }
    if (m === "PUT") {
      const v = leadVals({ ...l, ...body });
      await db.prepare("UPDATE guia_leads SET nome=?, cidade=?, bairro=?, telefone=?, whatsapp=?, email=?, site=?, instagram=?, contato=?, origem=?, obs=?, status=?, nao_contatar=?, atualizado_em=datetime('now') WHERE id=?")
        .bind(v.nome, v.cidade, v.bairro, v.telefone, v.whatsapp, v.email, v.site, v.instagram, v.contato, v.origem, v.obs, v.status, v.nao_contatar, l.id).run();
      return json({ ok: true });
    }
    if (m === "POST" && acao === "contato") {
      if (l.nao_contatar) return erro(409, "Este contato pediu para não ser procurado.");
      const canal = ["whatsapp", "email", "telefone", "presencial", "instagram"].includes(body.canal) ? body.canal : "outro";
      await db.prepare("INSERT INTO guia_lead_contatos (lead_id, canal, nota) VALUES (?, ?, ?)").bind(l.id, canal, limpa(body.nota, 500)).run();
      const novo = l.status === "novo" ? "primeiro_contato" : (LEAD_STATUS.includes(body.status) ? body.status : l.status);
      await db.prepare("UPDATE guia_leads SET status = ?, atualizado_em = datetime('now') WHERE id = ?").bind(novo, l.id).run();
      if (body.retornar_em && /^\d{4}-\d{2}-\d{2}$/.test(body.retornar_em)) await db.prepare("INSERT INTO guia_tarefas (lead_id, tipo, titulo, vence_em) VALUES (?, 'contato', ?, ?)").bind(l.id, `Retornar contato: ${l.nome}`, body.retornar_em).run();
      return json({ ok: true, status: novo });
    }
    if (m === "DELETE") { await db.prepare("DELETE FROM guia_lead_contatos WHERE lead_id = ?").bind(l.id).run(); await db.prepare("DELETE FROM guia_leads WHERE id = ?").bind(l.id).run(); return json({ ok: true }); }
  }
  if (rec === "tarefas") {
    if (m === "GET") return json({ ok: true, tarefas: (await db.prepare(`SELECT t.*, json_extract(c.dados,'$.nome_fantasia') clinica, l.nome lead FROM guia_tarefas t
      LEFT JOIN guia_clinicas c ON c.id = t.clinica_id LEFT JOIN guia_leads l ON l.id = t.lead_id WHERE t.status = ? ORDER BY COALESCE(t.vence_em, '9999'), t.id`).bind(u.searchParams.get("status") || "aberta").all()).results });
    if (m === "POST" && !id) {
      const titulo = limpa(body.titulo, 200);
      if (!titulo) return erro(400, "Informe o título.");
      await db.prepare("INSERT INTO guia_tarefas (clinica_id, lead_id, tipo, titulo, vence_em, obs) VALUES (?, ?, ?, ?, ?, ?)").bind(body.clinica_id || null, body.lead_id || null, limpa(body.tipo, 20) || "geral", titulo, /^\d{4}-\d{2}-\d{2}$/.test(body.vence_em || "") ? body.vence_em : null, limpa(body.obs, 500)).run();
      return json({ ok: true });
    }
    if (m === "PUT" && id) {
      const st = ["aberta", "feita", "cancelada"].includes(body.status) ? body.status : "feita";
      await db.prepare("UPDATE guia_tarefas SET status = ?, feita_em = CASE WHEN ? = 'feita' THEN datetime('now') ELSE feita_em END WHERE id = ?").bind(st, st, Number(id)).run();
      return json({ ok: true });
    }
  }

  // ------------------------------------------------ modelos de mensagem, logs
  if (rec === "modelos") {
    if (m === "GET") return json({ ok: true, modelos: (await db.prepare("SELECT * FROM guia_modelos ORDER BY chave").all()).results });
    if (m === "PUT" && id) {
      const corpo = String(body.corpo || "").slice(0, 4000);
      if (!corpo.trim()) return erro(400, "O texto não pode ficar vazio.");
      const r = await db.prepare("UPDATE guia_modelos SET assunto = ?, corpo = ?, atualizado_em = datetime('now') WHERE chave = ?").bind(limpa(body.assunto, 160), corpo, id).run();
      return r.meta.changes ? json({ ok: true }) : erro(404, "Modelo não encontrado.");
    }
  }
  if (rec === "logs" && m === "GET") {
    return json({ ok: true,
      webhooks: (await db.prepare("SELECT * FROM guia_webhooks ORDER BY id DESC LIMIT 200").all()).results,
      pagamentos: (await db.prepare("SELECT p.*, a.codigo, a.clinica_nome FROM guia_pagamentos p JOIN guia_assinaturas a ON a.id = p.assinatura_id ORDER BY p.id DESC LIMIT 200").all()).results,
      emails: (await db.prepare("SELECT * FROM emails WHERE tipo LIKE 'guia_%' ORDER BY id DESC LIMIT 200").all()).results });
  }
  if (rec === "config") {
    if (m === "GET") {
      const { results } = await db.prepare("SELECT k, v FROM config WHERE k LIKE 'guia_%'").all();
      return json({ ok: true, config: Object.fromEntries(results.map(r => [r.k, r.v])), integracoes: integracoesGuia(env) });
    }
    if (m === "PUT") {
      for (const k of ["guia_vendas_abertas", "guia_pix_mensal"]) if (body[k] !== undefined)
        await db.prepare("INSERT INTO config (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, body[k] ? "1" : "0").run();
      return json({ ok: true });
    }
  }
  return erro(404, "Rota do Guia Pet não encontrada.");
}

function sanitizePerfil(p) {
  const out = {};
  const txt = { nome: 120, titulo_seo: 70, descricao_seo: 170, resumo: 240, descricao: 3000, endereco: 240, cep: 9, telefone: 20, whatsapp: 13, site: 200, instagram: 60, facebook: 200, rt: 120, crmv: 30, registro: 60 };
  for (const [k, n] of Object.entries(txt)) if (p[k] !== undefined) out[k] = String(p[k] ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
  if (out.whatsapp !== undefined) out.whatsapp = soDigitos(out.whatsapp, 13);
  if (out.site && !/^https:\/\//.test(out.site)) out.site = out.site.startsWith("http://") ? out.site : "https://" + out.site.replace(/^\/+/, "");
  for (const k of ["servicos", "especialidades"]) if (p[k] !== undefined) out[k] = (Array.isArray(p[k]) ? p[k] : String(p[k]).split(/\n|,/)).map(s => limpa(s, 80)).filter(Boolean).slice(0, 30);
  if (p.horarios !== undefined && typeof p.horarios === "object") out.horarios = Object.fromEntries(["seg_sex", "sab", "dom", "feriados"].map(k => [k, limpa(p.horarios[k], 120)]));
  for (const k of ["h24", "emergencia"]) if (p[k] !== undefined) out[k] = Boolean(p[k]);
  return out;
}

function leadVals(b) {
  return { nome: limpa(b.nome, 160), cidade: limpa(b.cidade, 80), bairro: limpa(b.bairro, 80), telefone: limpa(b.telefone, 20), whatsapp: limpa(b.whatsapp, 20),
    email: limpa(b.email, 160).toLowerCase(), site: limpa(b.site, 200), instagram: limpa(b.instagram, 80), contato: limpa(b.contato, 120), origem: limpa(b.origem, 120),
    obs: limpa(b.obs, 2000), status: LEAD_STATUS.includes(b.status) ? b.status : "novo", nao_contatar: b.nao_contatar ? 1 : 0 };
}

export function integracoesGuia(env) {
  return {
    assinatura_cartao: env.MP_ACCESS_TOKEN ? "Mercado Pago configurado (preapproval)" : "falta MP_ACCESS_TOKEN",
    webhook: env.MP_WEBHOOK_SECRET ? "assinatura do webhook configurada" : "falta MP_WEBHOOK_SECRET",
    fotos_r2: env.GUIA_FOTOS ? "R2 configurado" : "falta o bucket R2 (binding GUIA_FOTOS): envio de fotos desligado",
    ia_perfil: env.ANTHROPIC_API_KEY ? "IA de revisão de texto configurada" : "desligada (perfil gerado sem IA; configure ANTHROPIC_API_KEY)",
    email: env.BREVO_API_KEY ? "Brevo configurado" : "falta BREVO_API_KEY",
    whatsapp: "sem integração (abordagem 1 a 1 por link wa.me)",
    hoje: hoje(),
  };
}
