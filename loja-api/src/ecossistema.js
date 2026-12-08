// Painel do ecossistema: contagem própria de tráfego do site, campanhas, loja e redes (YouTube, Instagram, Facebook).
// A contagem não guarda dado pessoal: nada de IP, cookie ou identificador; só contadores por dia.
import { json, erro, hoje, limpa, agoraISO, iguaisSeguro } from "./util.js";

const TIPOS = new Set(["visita", "pagina", "clique", "lead"]);
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|pingdom|facebookexternalhit|whatsapp|curl|wget|python|node-fetch/i;
const tok = (s, max = 60) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9._+-]/g, "").slice(0, max);
const caminho = s => { const p = String(s ?? "").split(/[?#]/)[0].replace(/[^A-Za-z0-9/_.-]/g, "").slice(0, 120); return p.startsWith("/") ? p : ""; };
const PAGOS = "status IN ('pago','em_producao','enviado','entregue')";

// ------------------------------------------------------------------ coleta (POST /api/ev, chamado pelo site com sendBeacon)
export async function registrarEvento(env, db, req) {
  const permitidas = (env.SITE_ORIGINS || env.SITE_URL || "").split(",").map(s => s.trim().replace(/\/$/, "")).filter(Boolean);
  const origem = req.headers.get("origin");
  if (origem && !permitidas.includes(origem)) return erro(403, "Origem não permitida.");
  if (BOT.test(req.headers.get("user-agent") || "")) return new Response(null, { status: 204 });
  let b = {};
  try { b = JSON.parse((await req.text()).slice(0, 2000)); } catch { return erro(400, "corpo inválido"); }
  const t = String(b.t || "");
  if (!TIPOS.has(t)) return erro(400, "tipo inválido");
  const linha = {
    origem: tok(b.o) || "direto", meio: tok(b.m), campanha: tok(b.c, 80),
    pagina: t === "visita" || t === "pagina" || t === "lead" || t === "clique" ? caminho(b.p) : "",
    item: t === "clique" ? tok(b.i, 80) : "", loja: t === "clique" ? tok(b.l, 30) : "",
  };
  if (t === "clique" && !linha.item) return erro(400, "item obrigatório");
  await db.prepare(`INSERT INTO trafego (dia, tipo, origem, meio, campanha, pagina, item, loja, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT (dia, tipo, origem, meio, campanha, pagina, item, loja) DO UPDATE SET n = n + 1`)
    .bind(hoje(), t, linha.origem, linha.meio, linha.campanha, linha.pagina, linha.item, linha.loja).run();
  return new Response(null, { status: 204 });
}

const refOrigem = r => { try { return r ? tok(new URL(r).hostname.replace(/^(www|m|l|lm)\./, "").split(".")[0]) : "direto"; } catch { return "direto"; } };

// Agrupa as origens em canais que fazem sentido para o negócio.
export function canal(origem, meio) {
  const o = origem || "direto", m = meio || "";
  if (/cpc|ppc|paid|ads|pago/.test(m) || o === "google-ads" || o === "gads") return "Anúncios";
  if (/youtube|^yt$/.test(o)) return "YouTube";
  if (/instagram|^ig$/.test(o)) return "Instagram";
  if (/facebook|^fb$|meta/.test(o)) return "Facebook";
  if (/email|e-mail|newsletter|brevo/.test(o) || m === "email") return "E-mail";
  if (/whatsapp|^wa$/.test(o)) return "WhatsApp";
  if (/google|bing|duckduckgo|yahoo|ecosia|yandex/.test(o)) return "Busca (Google e outros)";
  if (o === "direto") return "Direto";
  if (o === "nao-informado") return "Não informado (sem consentimento)";
  return "Outros sites";
}

// ------------------------------------------------------------------ resumo (GET /api/admin/ecossistema?dias=30)
export async function resumoEcossistema(env, db, dias) {
  const desde = `date('now', '-${dias - 1} days')`;
  const tr = (await db.prepare(`SELECT dia, tipo, origem, meio, campanha, pagina, item, loja, n FROM trafego WHERE dia >= ${desde}`).all()).results;
  const soma = (f) => tr.filter(f).reduce((s, x) => s + x.n, 0);
  const totais = { visitas: soma(x => x.tipo === "visita"), paginas: soma(x => x.tipo === "pagina"), cliques: soma(x => x.tipo === "clique"), leads: soma(x => x.tipo === "lead"),
    cliques_ml: soma(x => x.tipo === "clique" && x.loja === "mercadolivre"), cliques_amazon: soma(x => x.tipo === "clique" && x.loja === "amazon") };

  // série diária
  const dias_ = [];
  for (let i = dias - 1; i >= 0; i--) dias_.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  const serie = dias_.map(d => ({ dia: d, visitas: soma(x => x.dia === d && x.tipo === "visita"), cliques: soma(x => x.dia === d && x.tipo === "clique"), leads: soma(x => x.dia === d && x.tipo === "lead") }));

  // pedidos pagos no período, com a origem guardada no pedido
  const ped = (await db.prepare(`SELECT codigo, total, utm, pago_em FROM pedidos WHERE ${PAGOS} AND pago_em >= ${desde}`).all()).results
    .map(p => { let u = {}; try { u = JSON.parse(p.utm || "{}"); } catch {} return { ...p, origem: tok(u.utm_source) || refOrigem(u.referrer), meio: tok(u.utm_medium), campanha: tok(u.utm_campaign, 80) }; });

  // por canal
  const canais = {};
  const add = (k, campo, n) => { canais[k] = canais[k] || { canal: k, visitas: 0, cliques: 0, leads: 0, pedidos: 0, faturamento: 0 }; canais[k][campo] += n; };
  for (const x of tr) { if (x.tipo === "visita") add(canal(x.origem, x.meio), "visitas", x.n); if (x.tipo === "clique") add(canal(x.origem, x.meio), "cliques", x.n); if (x.tipo === "lead") add(canal(x.origem, x.meio), "leads", x.n); }
  for (const p of ped) { add(canal(p.origem, p.meio), "pedidos", 1); add(canal(p.origem, p.meio), "faturamento", p.total); }

  // origens detalhadas (origem / meio)
  const origens = {};
  for (const x of tr.filter(x => x.tipo === "visita" || x.tipo === "clique" || x.tipo === "lead")) {
    const k = x.origem + (x.meio ? " / " + x.meio : "");
    origens[k] = origens[k] || { origem: k, canal: canal(x.origem, x.meio), visitas: 0, cliques: 0, leads: 0 };
    origens[k][x.tipo === "visita" ? "visitas" : x.tipo === "clique" ? "cliques" : "leads"] += x.n;
  }

  // páginas mais vistas e páginas de entrada
  const porPagina = {};
  for (const x of tr.filter(x => x.tipo === "pagina" || x.tipo === "visita")) {
    porPagina[x.pagina] = porPagina[x.pagina] || { pagina: x.pagina || "/", vistas: 0, entradas: 0 };
    porPagina[x.pagina][x.tipo === "pagina" ? "vistas" : "entradas"] += x.n;
  }

  // produtos clicados (afiliados), com a origem que mais trouxe cliques
  const prods = {};
  for (const x of tr.filter(x => x.tipo === "clique")) {
    const k = x.item + "|" + x.loja;
    prods[k] = prods[k] || { item: x.item, loja: x.loja, cliques: 0, canais: {}, paginas: {} };
    prods[k].cliques += x.n;
    const c = canal(x.origem, x.meio); prods[k].canais[c] = (prods[k].canais[c] || 0) + x.n;
    prods[k].paginas[x.pagina] = (prods[k].paginas[x.pagina] || 0) + x.n;
  }
  const nomes = Object.fromEntries((await db.prepare("SELECT id, nome, loja FROM afiliados").all()).results.map(a => [a.id, a.nome]));
  const topo = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  const produtos = Object.values(prods).sort((a, b) => b.cliques - a.cliques).slice(0, 25)
    .map(p => ({ item: p.item, nome: nomes[p.item] || p.item, loja: p.loja, cliques: p.cliques, canal_principal: topo(p.canais), pagina_principal: topo(p.paginas) }));

  // campanhas: as cadastradas (com gasto) + as que aparecem só pela utm_campaign
  const cads = (await db.prepare("SELECT * FROM campanhas ORDER BY ativa DESC, inicio DESC, id DESC").all()).results;
  const porCamp = {};
  const addC = (k, campo, n) => { porCamp[k] = porCamp[k] || { visitas: 0, cliques: 0, leads: 0, pedidos: 0, faturamento: 0 }; porCamp[k][campo] += n; };
  for (const x of tr) if (x.campanha) addC(x.campanha, { visita: "visitas", clique: "cliques", lead: "leads" }[x.tipo] || "_", x.tipo === "pagina" ? 0 : x.n);
  for (const p of ped) if (p.campanha) { addC(p.campanha, "pedidos", 1); addC(p.campanha, "faturamento", p.total); }
  const campanhas = cads.map(c => {
    const k = tok(c.utm_campaign, 80), d = (k && porCamp[k]) || { visitas: 0, cliques: 0, leads: 0, pedidos: 0, faturamento: 0 };
    return { ...c, ...d, cpl: d.leads ? Math.round(c.gasto / d.leads) : null, roas: c.gasto && d.faturamento ? d.faturamento / c.gasto : null, cadastrada: true };
  });
  const ligadas = new Set(cads.map(c => tok(c.utm_campaign, 80)).filter(Boolean));
  for (const [k, d] of Object.entries(porCamp)) if (!ligadas.has(k)) campanhas.push({ nome: k, utm_campaign: k, plataforma: "—", ...d, cadastrada: false });

  // loja própria
  const loja = await db.prepare(`SELECT COUNT(*) vendas, COALESCE(SUM(total),0) faturamento FROM pedidos WHERE ${PAGOS} AND pago_em >= ${desde}`).first();
  const met = (await db.prepare(`SELECT tipo, SUM(n) n FROM metricas WHERE dia >= ${desde} GROUP BY tipo`).all()).results;
  const m = t => met.find(x => x.tipo === t)?.n || 0;

  return {
    dias, totais, serie, coleta_desde: (await db.prepare("SELECT MIN(dia) d FROM trafego").first())?.d || null,
    canais: Object.values(canais).sort((a, b) => b.visitas - a.visitas || b.cliques - a.cliques),
    origens: Object.values(origens).sort((a, b) => b.visitas - a.visitas).slice(0, 25),
    paginas: Object.values(porPagina).sort((a, b) => b.vistas - a.vistas).slice(0, 20),
    produtos, campanhas,
    loja: { vendas: loja.vendas, faturamento: loja.faturamento, ticket_medio: loja.vendas ? Math.round(loja.faturamento / loja.vendas) : 0,
      funil: { visitas_produto: m("view_item"), carrinho: m("add_to_cart"), checkout: m("begin_checkout"), pagos: loja.vendas } },
  };
}

// ------------------------------------------------------------------ campanhas (CRUD no painel)
const centavos = v => (v === "" || v == null ? null : Math.round(Number(String(v).replace(/\./g, "").replace(",", ".")) * 100));
const data = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? v : null);
export async function salvarCampanha(db, id, b) {
  const nome = limpa(b.nome, 120);
  if (!nome) return erro(400, "Informe o nome da campanha.");
  const gasto = centavos(b.gasto) ?? 0, verba = centavos(b.verba), meta = centavos(b.meta_cpl);
  if (gasto < 0 || (verba != null && verba < 0)) return erro(400, "Valores negativos não são permitidos.");
  const vals = [nome, limpa(b.plataforma || "Google Ads", 40), tok(b.utm_campaign, 80), data(b.inicio), data(b.fim), verba, gasto, agoraISO(), meta, b.ativa === false || b.ativa === 0 ? 0 : 1, limpa(b.obs, 400)];
  if (id) {
    const r = await db.prepare("UPDATE campanhas SET nome=?, plataforma=?, utm_campaign=?, inicio=?, fim=?, verba=?, gasto=?, gasto_em=?, meta_cpl=?, ativa=?, obs=?, atualizado_em=datetime('now') WHERE id=?").bind(...vals, Number(id)).run();
    if (!r.meta.changes) return erro(404, "Campanha não encontrada.");
  } else await db.prepare("INSERT INTO campanhas (nome, plataforma, utm_campaign, inicio, fim, verba, gasto, gasto_em, meta_cpl, ativa, obs) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(...vals).run();
  return json({ ok: true });
}

// ------------------------------------------------------------------ Google Ads (script da conta -> POST /api/integracoes/google-ads)
// O script roda dentro do Google Ads, uma vez por dia, e manda só as campanhas "PTF". Autenticação por token compartilhado.
// Pareamento: o script gera a própria chave na primeira execução e a registra aqui, só enquanto o painel
// mantém o pareamento aberto (30 min). A loja guarda apenas o hash; ninguém precisa copiar token.
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const cfg = async (db, k) => (await db.prepare("SELECT v FROM config WHERE k = ?").bind(k).first())?.v ?? null;
const setCfg = (db, k, v) => db.prepare("INSERT INTO config (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, v).run();

export async function abrirPareamentoAds(db) {
  const ate = new Date(Date.now() + 30 * 60000).toISOString().replace("T", " ").slice(0, 19);
  await setCfg(db, "ads_pareamento_ate", ate);
  return json({ ok: true, aberto_ate: ate });
}

export async function parearGoogleAds(env, db, req) {
  let b = {}; try { b = JSON.parse((await req.text()).slice(0, 2000)); } catch { return erro(400, "corpo inválido"); }
  const chave = String(b.chave || "");
  if (chave.length < 40 || chave.length > 200) return erro(400, "Chave inválida.");
  const ate = await cfg(db, "ads_pareamento_ate");
  if (!ate || ate < agoraISO()) return erro(403, "Pareamento fechado. Abra no painel (Ecossistema > Campanhas > Conectar Google Ads) e rode o script de novo.");
  await setCfg(db, "ads_chave_hash", await sha256(chave));
  await db.prepare("DELETE FROM config WHERE k = 'ads_pareamento_ate'").run();
  return json({ ok: true, mensagem: "Script pareado." });
}

export async function estadoAds(env, db) {
  return { pareado: !!(await cfg(db, "ads_chave_hash")) || !!env.ADS_SYNC_TOKEN, pareamento_ate: await cfg(db, "ads_pareamento_ate") };
}

export async function sincronizarGoogleAds(env, db, req) {
  const hash = await cfg(db, "ads_chave_hash");
  if (!env.ADS_SYNC_TOKEN && !hash) return erro(503, "Integração desligada: pareie o script do Google Ads.");
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ok = (env.ADS_SYNC_TOKEN && await iguaisSeguro(auth, env.ADS_SYNC_TOKEN)) || (hash && auth && await iguaisSeguro(await sha256(auth), hash));
  if (!ok) return erro(401, "Token inválido.");
  let b = {}; try { b = JSON.parse((await req.text()).slice(0, 50000)); } catch { return erro(400, "corpo inválido"); }
  const lista = Array.isArray(b.campanhas) ? b.campanhas.slice(0, 50) : [];
  let atualizadas = 0, novas = 0;
  for (const c of lista) {
    const id = String(c.id ?? "").replace(/\D/g, "").slice(0, 20), nome = limpa(c.nome, 120);
    const custo = Number(c.custo);
    if (!id || !nome || !Number.isFinite(custo) || custo < 0) continue;
    const vals = [Math.round(custo * 100), Math.max(0, Math.round(Number(c.cliques) || 0)), Math.max(0, Math.round(Number(c.impressoes) || 0)), Math.max(0, Number(c.conversoes) || 0)];
    const ex = await db.prepare("SELECT id FROM campanhas WHERE ads_id = ? OR (ads_id IS NULL AND nome = ?) ORDER BY ads_id IS NULL LIMIT 1").bind(id, nome).first();
    if (ex) {
      await db.prepare("UPDATE campanhas SET ads_id = ?, gasto = ?, cliques = ?, impressoes = ?, conversoes = ?, gasto_em = ?, gasto_fonte = 'google-ads', atualizado_em = datetime('now') WHERE id = ?")
        .bind(id, ...vals, agoraISO(), ex.id).run();
      atualizadas++;
    } else {
      await db.prepare("INSERT INTO campanhas (nome, plataforma, ads_id, gasto, cliques, impressoes, conversoes, gasto_em, gasto_fonte, ativa) VALUES (?, 'Google Ads', ?, ?, ?, ?, ?, ?, 'google-ads', ?)")
        .bind(nome, id, ...vals, agoraISO(), c.ativa === false ? 0 : 1).run();
      novas++;
    }
  }
  return json({ ok: true, recebidas: lista.length, atualizadas, novas });
}

// ------------------------------------------------------------------ redes sociais
async function cache(db, k, horas, buscar) {
  const c = await db.prepare(`SELECT v FROM cache_externo WHERE k = ? AND em >= datetime('now', '-${horas} hours')`).bind(k).first();
  if (c) return JSON.parse(c.v);
  const v = await buscar();
  if (v && !v.erro) await db.prepare("INSERT INTO cache_externo (k, v, em) VALUES (?, ?, datetime('now')) ON CONFLICT (k) DO UPDATE SET v = excluded.v, em = excluded.em").bind(k, JSON.stringify(v)).run();
  return v;
}
const xml = (s, tag) => (s.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1] || "";
const desescapa = s => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
export function lerFeedYouTube(texto) {
  return [...texto.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    id: xml(e, "yt:videoId"), titulo: desescapa(xml(e, "title")), publicado: xml(e, "published").slice(0, 10),
    views: Number((e.match(/<media:statistics views="(\d+)"/) || [])[1] || 0),
  }));
}
export function lerInscritos(texto) {
  const m = texto.match(/([\d.,]+)\s*(mil|mi)?\s*inscritos/i);
  if (!m) return null;
  const n = Number(m[1].replace(/\./g, "").replace(",", "."));
  return Math.round(n * (m[2] === "mil" ? 1000 : m[2] === "mi" ? 1e6 : 1));
}

async function youtube(env, db) {
  const id = env.YT_CHANNEL_ID;
  if (!id) return { conectado: false, erro: "Falta YT_CHANNEL_ID." };
  return cache(db, "youtube", 3, async () => {
    try {
      if (env.YOUTUBE_API_KEY) {
        const k = encodeURIComponent(env.YOUTUBE_API_KEY), base = env.YT_API_BASE || "https://www.googleapis.com/youtube/v3";
        const ch = await (await fetch(`${base}/channels?part=statistics,contentDetails&id=${id}&key=${k}`)).json();
        const c = ch.items?.[0]; if (!c) return { erro: "YouTube API: canal não encontrado ou chave recusada." };
        const pl = await (await fetch(`${base}/playlistItems?part=contentDetails&maxResults=12&playlistId=${c.contentDetails.relatedPlaylists.uploads}&key=${k}`)).json();
        const ids = (pl.items || []).map(i => i.contentDetails.videoId).join(",");
        const vs = ids ? await (await fetch(`${base}/videos?part=statistics,snippet&id=${ids}&key=${k}`)).json() : { items: [] };
        return { conectado: true, fonte: "YouTube Data API", inscritos: Number(c.statistics.subscriberCount), aproximado: false,
          views_total: Number(c.statistics.viewCount), videos_total: Number(c.statistics.videoCount),
          videos: (vs.items || []).map(v => ({ id: v.id, titulo: v.snippet.title, publicado: v.snippet.publishedAt.slice(0, 10), views: Number(v.statistics.viewCount || 0), likes: Number(v.statistics.likeCount || 0), comentarios: Number(v.statistics.commentCount || 0) })) };
      }
      const feed = await fetch(`${env.YT_FEED_BASE || "https://www.youtube.com"}/feeds/videos.xml?channel_id=${id}`);
      if (!feed.ok) return { erro: `Feed do YouTube respondeu ${feed.status}.` };
      const videos = lerFeedYouTube(await feed.text());
      let inscritos = null;
      try { const pg = await fetch(`${env.YT_FEED_BASE || "https://www.youtube.com"}/channel/${id}`, { headers: { "accept-language": "pt-BR", "user-agent": "Mozilla/5.0" } }); if (pg.ok) inscritos = lerInscritos(await pg.text()); } catch {}
      return { conectado: true, fonte: "feed público (sem chave de API)", inscritos, aproximado: true, videos };
    } catch (e) { return { erro: "YouTube indisponível agora: " + String(e.message || e).slice(0, 120) }; }
  });
}

async function meta(env, db) {
  if (!env.META_TOKEN) return { conectado: false };
  return cache(db, "meta", 3, async () => {
    try {
      const g = env.META_API_BASE || "https://graph.facebook.com/v21.0", t = encodeURIComponent(env.META_TOKEN);
      const get = async p => { const r = await (await fetch(`${g}/${p}${p.includes("?") ? "&" : "?"}access_token=${t}`)).json(); if (r.error) throw new Error(r.error.message); return r; };
      const out = { conectado: true, fonte: "Graph API da Meta" };
      if (env.META_PAGE_ID) { const p = await get(`${env.META_PAGE_ID}?fields=name,followers_count,fan_count`); out.facebook = { nome: p.name, seguidores: p.followers_count ?? p.fan_count ?? null }; }
      if (env.META_IG_ID) {
        const i = await get(`${env.META_IG_ID}?fields=username,followers_count,media_count`);
        const md = await get(`${env.META_IG_ID}/media?fields=caption,media_type,like_count,comments_count,timestamp,permalink&limit=12`);
        out.instagram = { usuario: i.username, seguidores: i.followers_count, publicacoes: i.media_count,
          posts: (md.data || []).map(x => ({ legenda: String(x.caption || "").split("\n")[0].slice(0, 90), tipo: x.media_type, curtidas: x.like_count ?? 0, comentarios: x.comments_count ?? 0, publicado: String(x.timestamp || "").slice(0, 10), link: x.permalink })) };
      }
      return out;
    } catch (e) { return { erro: "Meta recusou a consulta: " + String(e.message || e).slice(0, 160) }; }
  });
}

async function guardarDia(db, rede, seguidores, publicacoes, visualizacoes, fonte) {
  if (seguidores == null && publicacoes == null && visualizacoes == null) return;
  // dado de API não sobrescreve número digitado à mão no mesmo dia, e vice-versa só se for manual
  await db.prepare(`INSERT INTO redes_dia (dia, rede, seguidores, publicacoes, visualizacoes, fonte) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (dia, rede) DO UPDATE SET seguidores = COALESCE(excluded.seguidores, seguidores), publicacoes = COALESCE(excluded.publicacoes, publicacoes),
      visualizacoes = COALESCE(excluded.visualizacoes, visualizacoes), fonte = excluded.fonte WHERE redes_dia.fonte <> 'manual' OR excluded.fonte = 'manual'`)
    .bind(hoje(), rede, seguidores, publicacoes, visualizacoes, fonte).run();
}

export async function redes(env, db) {
  const [yt, mt] = await Promise.all([youtube(env, db), meta(env, db)]);
  if (yt && !yt.erro && yt.conectado) await guardarDia(db, "youtube", yt.inscritos ?? null, yt.videos_total ?? null, yt.views_total ?? null, yt.aproximado ? "pagina" : "api");
  if (mt?.instagram) await guardarDia(db, "instagram", mt.instagram.seguidores ?? null, mt.instagram.publicacoes ?? null, null, "api");
  if (mt?.facebook) await guardarDia(db, "facebook", mt.facebook.seguidores ?? null, null, null, "api");
  const hist = (await db.prepare("SELECT * FROM redes_dia WHERE dia >= date('now', '-120 days') ORDER BY dia").all()).results;
  const ultimo = r => hist.filter(h => h.rede === r && h.seguidores != null).slice(-1)[0] || null;
  const ha30 = r => hist.filter(h => h.rede === r && h.seguidores != null && h.dia <= new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)).slice(-1)[0] || null;
  const resumo = r => { const u = ultimo(r), a = ha30(r); return u ? { seguidores: u.seguidores, dia: u.dia, fonte: u.fonte, variacao_30d: a ? u.seguidores - a.seguidores : null } : null; };
  return {
    youtube: { ...yt, resumo: resumo("youtube") },
    instagram: { conectado: !!mt?.instagram, erro: mt?.erro, usuario: "portrasdofocinho.oficial", ...(mt?.instagram || {}), resumo: resumo("instagram") },
    facebook: { conectado: !!mt?.facebook, erro: mt?.erro, ...(mt?.facebook || {}), resumo: resumo("facebook") },
    historico: hist,
  };
}

export async function salvarRede(db, b) {
  const rede = ["youtube", "instagram", "facebook"].includes(b.rede) ? b.rede : null;
  if (!rede) return erro(400, "Rede inválida.");
  const n = v => (v === "" || v == null ? null : Math.round(Number(String(v).replace(/\D/g, ""))));
  const seg = n(b.seguidores);
  if (seg == null || seg < 0) return erro(400, "Informe o número de seguidores.");
  await guardarDia(db, rede, seg, n(b.publicacoes), null, "manual");
  return json({ ok: true });
}
