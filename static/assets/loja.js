/* Por Trás do Focinho — loja (carrinho, produto, checkout, pedido, fila, rastreamento). Sem dependências. */
{
  const P = window.PTF || {};
  const API = (P.api || "").replace(/\/$/, "");
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
               set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} } };
  const link = p => P.mode === "prod" ? "/" + p.replace(/^\/|\/$/g, "") + "/" : (P.root || "") + p.replace(/^\/|\/$/g, "") + "/index.html";
  const brl = v => "R$ " + Number(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const ascii = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const consentiu = () => { try { return localStorage.getItem("ptf-consent") === "all"; } catch (e) { return false; } };

  /* ---------------------------------------------------------------- rastreamento */
  const gtagEv = (n, p) => { if (typeof gtag === "function") gtag("event", n, p || {}); };
  let pixelOn = false;
  function pixel() {
    if (pixelOn || !P.pixel || !consentiu()) return;
    pixelOn = true;
    /* Meta Pixel oficial, carregado só com consentimento */
    !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    fbq("init", P.pixel); fbq("track", "PageView");
  }
  const fb = (n, p) => { pixel(); if (pixelOn && typeof fbq === "function") fbq("track", n, p || {}); };
  pixel();
  document.addEventListener("click", e => { if (e.target.closest("[data-consent='all']")) setTimeout(pixel, 50); });

  const metrica = (tipo, ref) => {
    if (!API) return;
    try { navigator.sendBeacon(API + "/api/metricas", new Blob([JSON.stringify({ tipo, ref })], { type: "text/plain" })); } catch (e) {}
  };

  /* UTMs: primeira e última origem + último conteúdo lido (atribuição por produto e conteúdo) */
  const qs = new URLSearchParams(location.search);
  const utmAgora = {};
  ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(k => { if (qs.get(k)) utmAgora[k] = qs.get(k).slice(0, 200); });
  if (Object.keys(utmAgora).length) {
    const dados = { ...utmAgora, landing: location.pathname, referrer: document.referrer.slice(0, 200) };
    if (!ls.get("ptf-utm-first")) ls.set("ptf-utm-first", dados);
    ls.set("ptf-utm-last", dados);
  } else if (!ls.get("ptf-utm-first") && document.referrer && !document.referrer.includes(location.host)) {
    ls.set("ptf-utm-first", { landing: location.pathname, referrer: document.referrer.slice(0, 200) });
  }
  if (/\/artigo\//.test(location.pathname)) ls.set("ptf-conteudo", location.pathname);
  const atribuicao = () => ({ ...(ls.get("ptf-utm-first", {})), ...(ls.get("ptf-utm-last", {})), conteudo: ls.get("ptf-conteudo", "") || "" });

  /* cliques em ofertas de afiliados (o link original não é alterado) */
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-aff]");
    if (a) {
      const [id, loja] = a.dataset.aff.split("|");
      gtagEv("click_oferta", { item_id: id, store: loja, item_list_name: a.dataset.lista || "artigo", page: location.pathname });
      gtagEv("select_item", { item_list_name: a.dataset.lista || "artigo", items: [{ item_id: id, affiliation: loja }] });
      metrica("click_oferta", id);
    }
    const promo = e.target.closest("[data-promo]");
    if (promo) gtagEv("select_promotion", { promotion_id: promo.dataset.promo, promotion_name: "Coleção Pet Lover" });
  });

  /* ---------------------------------------------------------------- catálogo e carrinho */
  let catalogoP = null;
  const catalogo = () => catalogoP || (catalogoP = API ? fetch(API + "/api/catalogo").then(r => r.json()).catch(() => null) : Promise.resolve(null));
  const carrinho = () => ls.get("ptf-cart", []);
  const salvarCarrinho = c => { ls.set("ptf-cart", c); contador(); };
  function contador() {
    const n = carrinho().reduce((s, i) => s + i.qtd, 0);
    $$("[data-cart-count]").forEach(b => { b.textContent = n; b.hidden = !n; });
  }
  contador();
  const itemGA = i => ({ item_id: i.sku, item_name: i.nome, item_brand: "Por Trás do Focinho", item_category: i.tipo || "Coleção Pet Lover", item_variant: i.cor + " / " + i.tamanho, price: i.preco, quantity: i.qtd });

  function dataMais(dias) { const d = new Date(Date.now() + dias * 86400000); return d.toLocaleDateString("pt-BR"); }

  /* ---------------------------------------------------------------- página de produto */
  const pdp = $("[data-produto]");
  if (pdp) {
    const id = pdp.dataset.produto, nome = pdp.dataset.nome, preco = Number(pdp.dataset.preco), tipo = pdp.dataset.tipo;
    const f = $(".pdp-form", pdp), fila = $(".fila-form", pdp), disp = $("[data-disp]", pdp), btn = $(".pdp-add", pdp);
    let cat = null;
    const sel = () => {
      const cor = $("input[name=cor]:checked", f), tam = $("input[name=tamanho]:checked", f);
      return { corId: cor && cor.value, corNome: cor && cor.dataset.nome, tam: tam && tam.value, sku: cor && tam ? ascii(`${id}-${cor.value}-${tam.value}`) : null };
    };
    function atualizar() {
      const s = sel();
      $("[data-cor-nome]", f).textContent = s.corNome || "";
      $$("[data-cor-fotos]", pdp).forEach(g => g.hidden = g.dataset.corFotos !== s.corId);
      fila.hidden = true; btn.hidden = false;
      if (!API) { disp.textContent = "Loja em configuração: as compras ainda não estão abertas e nada é cobrado."; btn.disabled = true; return; }
      if (!cat) { disp.textContent = "Consultando disponibilidade…"; btn.disabled = true; return; }
      const prod = (cat.produtos || []).find(p => p.id === id);
      if (!s.tam) { disp.textContent = "Escolha o tamanho."; btn.disabled = true; return; }
      const v = prod && prod.variantes.find(x => x.sku === s.sku);
      const d = v ? v.disp : "indisponivel";
      if (d === "prevenda") { disp.innerHTML = `<b>Pré-venda aberta.</b> Envio do 1º lote em até ${prod.prazo_dias} dias (até ${dataMais(prod.prazo_dias)}).`; btn.textContent = "Adicionar ao carrinho"; btn.disabled = !cat.pagamento_configurado; }
      else if (d === "pronta_entrega") { disp.innerHTML = `<b>Pronta entrega.</b> ${v.max <= 3 ? "Últimas unidades." : ""}`; btn.textContent = "Adicionar ao carrinho"; btn.disabled = !cat.pagamento_configurado; }
      else { disp.textContent = d === "esgotado" ? "Esgotado nesta cor e tamanho." : "Ainda não está à venda."; btn.disabled = true; btn.hidden = true; fila.hidden = false; }
      if (!btn.disabled) $("input[name=qtd]", f).max = Math.min(10, v.max);
      if ((d === "prevenda" || d === "pronta_entrega") && !cat.pagamento_configurado) disp.innerHTML += " Pagamento em configuração: compra ainda desligada.";
    }
    $$("input", f).forEach(i => i.addEventListener("change", atualizar));
    catalogo().then(c => { cat = c; atualizar(); });
    atualizar();
    gtagEv("view_item", { currency: "BRL", value: preco, items: [{ item_id: id, item_name: nome, item_brand: "Por Trás do Focinho", item_category: tipo, price: preco }] });
    fb("ViewContent", { content_ids: [id], content_type: "product", value: preco, currency: "BRL" });
    metrica("view_item", id);

    f.addEventListener("submit", e => {
      e.preventDefault();
      const s = sel(), qtd = Math.max(1, Math.min(10, parseInt($("input[name=qtd]", f).value, 10) || 1));
      if (!s.sku || btn.disabled) return;
      const c = carrinho(), ex = c.find(i => i.sku === s.sku);
      const img = $(`[data-cor-fotos="${s.corId}"] img`, pdp);
      if (ex) ex.qtd = Math.min(10, ex.qtd + qtd);
      else c.push({ sku: s.sku, produto_id: id, nome, tipo, cor: s.corNome, tamanho: s.tam, qtd, preco, img: img ? img.src : "", url: location.pathname });
      salvarCarrinho(c);
      const item = itemGA({ sku: s.sku, nome, tipo, cor: s.corNome, tamanho: s.tam, preco, qtd });
      gtagEv("add_to_cart", { currency: "BRL", value: preco * qtd, items: [item] });
      fb("AddToCart", { content_ids: [s.sku], content_type: "product", value: preco * qtd, currency: "BRL" });
      metrica("add_to_cart", id);
      disp.innerHTML = `Adicionado ao carrinho. <a href="${link("carrinho")}">Ver carrinho e finalizar</a>`;
    });

    fila.addEventListener("submit", async e => {
      e.preventDefault();
      const msg = $(".form-msg", fila), d = Object.fromEntries(new FormData(fila));
      if (!API) { msg.textContent = "A fila de espera abre junto com a loja. Assine a newsletter para ser avisado."; return; }
      try {
        const r = await fetch(API + "/api/fila", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ sku: sel().sku, nome: d.nome, email: d.email, whatsapp: d.whatsapp, consentimento: !!d.consentimento, utm: atribuicao() }) });
        const j = await r.json();
        msg.textContent = j.ok ? j.mensagem : j.erro;
        if (j.ok) { gtagEv("join_waitlist", { item_id: sel().sku }); gtagEv("generate_lead", { method: "fila_espera" }); fb("Lead", { content_name: "fila_espera" }); fila.reset(); }
      } catch (err) { msg.textContent = "Não conseguimos registrar agora. Tente de novo em instantes."; }
    });
  }

  /* ---------------------------------------------------------------- carrinho e resumo */
  function resumo(cat, el) {
    const c = carrinho();
    const sub = c.reduce((s, i) => s + i.preco * i.qtd, 0);
    const cfg = (cat && cat.config) || {};
    const frete = cfg.frete_gratis_acima && sub * 100 >= cfg.frete_gratis_acima ? 0 : (cfg.frete_fixo || 0) / 100;
    const prev = c.some(i => i.disp !== "pronta_entrega");
    const prazo = c.length ? Math.max(...c.map(i => i.prazo || 30)) : 30;
    const set = (s, v) => $$(s, el).forEach(x => x.textContent = v);
    set("[data-subtotal]", brl(sub));
    set("[data-frete]", cat ? (frete ? brl(frete) : "Grátis") : "calculado no pagamento");
    set("[data-total]", brl(sub + (cat ? frete : 0)));
    set("[data-prazo-dias]", prazo); set("[data-prazo-data]", dataMais(prazo));
    $$("[data-prev-aviso]", el).forEach(x => x.hidden = !prev);
    return { sub, frete, prev };
  }

  async function sincronizarPrecos() {
    const cat = await catalogo();
    if (!cat) return null;
    const c = carrinho();
    c.forEach(i => {
      const p = (cat.produtos || []).find(x => x.id === i.produto_id);
      const v = p && p.variantes.find(x => x.sku === i.sku);
      if (p) { i.preco = p.preco / 100; i.prazo = p.prazo_dias; }
      i.disp = v ? v.disp : "indisponivel";
    });
    salvarCarrinho(c);
    return cat;
  }

  const cartEl = $("[data-carrinho]");
  if (cartEl) {
    const lista = $("[data-cart-itens]", cartEl), res = $("[data-cart-resumo]", cartEl);
    let cat = null;
    function desenhar() {
      const c = carrinho();
      if (!c.length) { lista.innerHTML = `<div class="empty"><h2>Seu carrinho está vazio</h2><p>Conheça a coleção Pet Lover ou os achadinhos do momento.</p><a class="btn btn-amber" href="${link("colecao")}">Ver a coleção</a></div>`; res.hidden = true; return; }
      res.hidden = false;
      lista.innerHTML = c.map((i, n) => `<div class="ci">${i.img ? `<img src="${esc(i.img)}" alt="" width="96" height="120">` : ""}<div><a href="${esc(i.url || "#")}"><b>${esc(i.nome)}</b></a>
        <p class="small">${esc(i.cor)} · ${esc(i.tamanho)} · ${brl(i.preco)}</p>
        ${i.disp && !["prevenda", "pronta_entrega"].includes(i.disp) ? `<p class="ci-alerta">Esta variação não está mais disponível. Remova para continuar ou entre na fila de espera na página do produto.</p>` : `<p class="small">${i.disp === "pronta_entrega" ? "Pronta entrega" : "Pré-venda"}</p>`}
        <div class="ci-qtd"><button type="button" data-q="${n}|-1" aria-label="Diminuir">−</button><span>${i.qtd}</span><button type="button" data-q="${n}|1" aria-label="Aumentar">+</button><button type="button" class="linkish" data-rm="${n}">Remover</button></div></div>
        <p class="ci-tot">${brl(i.preco * i.qtd)}</p></div>`).join("");
      resumo(cat, cartEl);
      const ok = c.every(i => !i.disp || ["prevenda", "pronta_entrega"].includes(i.disp)) && API && cat && cat.pagamento_configurado;
      const ir = $("[data-ir-finalizar]", cartEl);
      ir.classList.toggle("is-off", !ok);
      ir.setAttribute("aria-disabled", String(!ok));
      if (!API || (cat && !cat.pagamento_configurado)) ir.insertAdjacentHTML("afterend", '<p class="ci-alerta" data-aviso-loja>Loja em configuração: o pagamento ainda não está aberto e nada será cobrado.</p>');
    }
    lista.addEventListener("click", e => {
      const c = carrinho(), q = e.target.closest("[data-q]"), rm = e.target.closest("[data-rm]");
      if (q) { const [n, d] = q.dataset.q.split("|").map(Number); c[n].qtd = Math.max(1, Math.min(10, c[n].qtd + d)); }
      if (rm) { const [x] = c.splice(Number(rm.dataset.rm), 1); gtagEv("remove_from_cart", { currency: "BRL", value: x.preco * x.qtd, items: [itemGA(x)] }); }
      salvarCarrinho(c); $$("[data-aviso-loja]").forEach(x => x.remove()); desenhar();
    });
    $("[data-ir-finalizar]", cartEl).addEventListener("click", e => {
      if (e.currentTarget.classList.contains("is-off")) { e.preventDefault(); return; }
      const c = carrinho();
      gtagEv("begin_checkout", { currency: "BRL", value: c.reduce((s, i) => s + i.preco * i.qtd, 0), items: c.map(itemGA) });
      fb("InitiateCheckout", { num_items: c.length, currency: "BRL" });
      metrica("begin_checkout", "carrinho");
    });
    desenhar();
    gtagEv("view_cart", { currency: "BRL", items: carrinho().map(itemGA) });
    sincronizarPrecos().then(c => { cat = c; $$("[data-aviso-loja]").forEach(x => x.remove()); desenhar(); });
  }

  /* ---------------------------------------------------------------- finalizar */
  const ck = $("[data-checkout]");
  if (ck) {
    const msg = $(".form-msg", ck), wrap = ck.parentNode;
    let cat = null;
    const mini = () => { $("[data-mini-itens]", wrap).innerHTML = carrinho().map(i => `<p class="small">${i.qtd}× ${esc(i.nome)} · ${esc(i.cor)} · ${esc(i.tamanho)} <b>${brl(i.preco * i.qtd)}</b></p>`).join(""); resumo(cat, wrap); };
    if (!carrinho().length) { ck.innerHTML = `<div class="empty"><h2>Seu carrinho está vazio</h2><a class="btn btn-amber" href="${link("colecao")}">Ver a coleção</a></div>`; }
    mini();
    sincronizarPrecos().then(c => { cat = c; mini(); });
    const cpfOk = v => { const c = v.replace(/\D/g, ""); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
      for (const t of [9, 10]) { let s = 0; for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i); if (((s * 10) % 11) % 10 !== +c[t]) return false; } return true; };
    const cep = $("input[name=cep]", ck);
    if (cep) cep.addEventListener("blur", async () => {
      const v = cep.value.replace(/\D/g, ""); if (v.length !== 8) return;
      try { const r = await (await fetch(`https://viacep.com.br/ws/${v}/json/`)).json();
        if (!r.erro) { const s = (n, x) => { const i = $(`input[name=${n}]`, ck); if (i && !i.value && x) i.value = x; };
          s("rua", r.logradouro); s("bairro", r.bairro); s("cidade", r.localidade); s("uf", r.uf); } } catch (e) {}
    });
    // Validação por campo, como nas grandes lojas: mensagem embaixo do campo e foco no primeiro que falta.
    const validar = (d, prev) => {
      const e = [];
      if ((d.nome || "").trim().split(/\s+/).length < 2) e.push(["nome", "Informe nome e sobrenome."]);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((d.email || "").trim())) e.push(["email", "Informe um e-mail válido."]);
      if ((d.telefone || "").replace(/\D/g, "").length < 10) e.push(["telefone", "Informe o celular com DDD."]);
      if (!cpfOk(d.cpf || "")) e.push(["cpf", (d.cpf || "").trim() ? "CPF inválido. Confira os números." : "Informe o CPF."]);
      if ((d.cep || "").replace(/\D/g, "").length !== 8) e.push(["cep", "Informe o CEP com 8 números."]);
      if (!/^[A-Za-z]{2}$/.test((d.uf || "").trim())) e.push(["uf", "UF com 2 letras (ex.: SP)."]);
      for (const [n, t] of [["rua", "Informe a rua."], ["numero", "Informe o número (ou S/N)."], ["bairro", "Informe o bairro."], ["cidade", "Informe a cidade."]])
        if (!(d[n] || "").trim()) e.push([n, t]);
      if (prev && !d.aceite_prevenda) e.push(["aceite_prevenda", "Marque para aceitar as condições da pré-venda."]);
      if (!d.aceite_termos) e.push(["aceite_termos", "Marque para aceitar os termos."]);
      return e;
    };
    const mostrarErros = erros => {
      $$(".campo-erro", ck).forEach(x => x.parentNode.removeChild(x));
      $$("[aria-invalid]", ck).forEach(x => { x.removeAttribute("aria-invalid"); x.removeAttribute("aria-describedby"); });
      for (const [n, t] of erros) {
        const i = $(`[name=${n}]`, ck); if (!i) continue;
        i.setAttribute("aria-invalid", "true");
        const m = document.createElement("span"); m.className = "campo-erro"; m.id = "erro-" + n; m.textContent = t;
        i.setAttribute("aria-describedby", m.id); i.closest("label").appendChild(m);
      }
    };
    let tentou = false;
    const revalidar = () => {
      if (!tentou) return;
      const er = validar(Object.fromEntries(new FormData(ck)), carrinho().some(i => i.disp !== "pronta_entrega"));
      mostrarErros(er); msg.textContent = er.length ? msg.textContent : "";
    };
    const mascara = (n, f) => { const i = $(`input[name=${n}]`, ck); if (i) i.addEventListener("input", () => { const v = f(i.value.replace(/\D/g, "")); if (v !== i.value) i.value = v; }); };
    mascara("cpf", v => v.slice(0, 11).replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4"));
    mascara("cep", v => v.slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2"));
    mascara("telefone", v => { v = v.slice(0, 11); if (!v) return ""; if (v.length <= 2) return "(" + v; if (v.length <= 6) return `(${v.slice(0, 2)}) ${v.slice(2)}`; const k = v.length === 11 ? 7 : 6; return `(${v.slice(0, 2)}) ${v.slice(2, k)}-${v.slice(k)}`; });
    $$("input", ck).forEach(i => { i.addEventListener("input", revalidar); i.addEventListener("change", revalidar); });

    ck.addEventListener("submit", async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(ck)), c = carrinho();
      const prev = c.some(i => i.disp !== "pronta_entrega");
      const erros = validar(d, prev);
      if (erros.length) {
        tentou = true; mostrarErros(erros);
        msg.textContent = erros.length === 1 ? "Falta 1 campo: " + erros[0][1] : `Faltam ${erros.length} campos. Começamos pelo primeiro.`;
        const alvo = $(`[name=${erros[0][0]}]`, ck);
        alvo.scrollIntoView({ behavior: "smooth", block: "center" }); alvo.focus({ preventScroll: true });
        return;
      }
      mostrarErros([]); msg.textContent = "";
      if (!API) { msg.textContent = "Loja em configuração: o pagamento ainda não está aberto. Nada foi cobrado."; return; }
      // Mesma chave enquanto o carrinho e o comprador não mudarem: clique duplo ou recarregar não duplica o pedido.
      const assinatura = JSON.stringify([c.map(i => [i.sku, i.qtd]), d.email, d.cpf]);
      let idem = ss.get("ptf-idem"); if (!idem || ss.get("ptf-idem-sig") !== assinatura) { idem = crypto.randomUUID(); ss.set("ptf-idem", idem); ss.set("ptf-idem-sig", assinatura); }
      const b = $("[data-pagar]", ck); b.disabled = true; msg.textContent = "Criando seu pedido…";
      try {
        const r = await fetch(API + "/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
          idem_key: idem, itens: c.map(i => ({ sku: i.sku, qtd: i.qtd })),
          cliente: { nome: d.nome, email: d.email, telefone: d.telefone, cpf: d.cpf },
          endereco: { cep: d.cep, rua: d.rua, numero: d.numero, complemento: d.complemento, bairro: d.bairro, cidade: d.cidade, uf: d.uf },
          aceite_termos: !!d.aceite_termos, aceite_prevenda: !!d.aceite_prevenda, utm: atribuicao() }) });
        const j = await r.json();
        if (!j.ok) { msg.textContent = j.erro || "Não foi possível criar o pedido."; b.disabled = false; return; }
        const peds = ls.get("ptf-pedidos", []).filter(p => p.codigo !== j.codigo);
        peds.unshift({ codigo: j.codigo, token: j.token, em: new Date().toISOString() }); ls.set("ptf-pedidos", peds.slice(0, 20));
        ls.set("ptf-cart-pedido", { codigo: j.codigo, itens: c });
        gtagEv("add_payment_info", { currency: "BRL", value: c.reduce((s, i) => s + i.preco * i.qtd, 0), items: c.map(itemGA) });
        salvarCarrinho([]);
        msg.textContent = "Levando você ao Mercado Pago…";
        location.href = j.checkout_url;
      } catch (err) { msg.textContent = "Falha de conexão. Nada foi cobrado. Tente de novo."; b.disabled = false; }
    });
  }

  /* ---------------------------------------------------------------- acompanhar pedido */
  const pedEl = $("[data-pedido]");
  if (pedEl) {
    const c = qs.get("c"), t = qs.get("t");
    const ETAPAS = ["aguardando_pagamento", "pago", "em_producao", "enviado", "entregue"];
    const NOMES = { aguardando_pagamento: "Pagamento", pago: "Confirmado", em_producao: "Produção", enviado: "Enviado", entregue: "Entregue" };
    async function carregar() {
      if (!c || !t) { pedEl.innerHTML = `<p>Abra esta página pelo link enviado por e-mail, ou <a href="${link("minha-conta")}">recupere o link do seu pedido</a>.</p>`; return; }
      if (!API) { pedEl.innerHTML = "<p>Loja em configuração.</p>"; return; }
      let j;
      try { j = await (await fetch(`${API}/api/pedidos/${encodeURIComponent(c)}?t=${encodeURIComponent(t)}`)).json(); } catch (e) { pedEl.innerHTML = "<p>Falha de conexão. Recarregue a página.</p>"; return; }
      if (!j.ok) { pedEl.innerHTML = `<p>${esc(j.erro)}</p>`; return; }
      const p = j.pedido, idx = ETAPAS.indexOf(p.status);
      const reais = v => brl(v / 100);
      pedEl.innerHTML = `<div class="ped-head"><p class="small">Pedido</p><h2>${esc(p.codigo)}</h2><p class="ped-status st-${esc(p.status)}">${esc(p.status_texto)}</p></div>
        ${idx >= 0 ? `<ol class="ped-etapas">${ETAPAS.map((s, i) => `<li class="${i <= idx ? "ok" : ""}">${NOMES[s]}</li>`).join("")}</ol>` : ""}
        ${p.status === "aguardando_pagamento" ? `<div class="prev-box"><p>Ainda não recebemos a confirmação do pagamento pelo Mercado Pago. Se você pagou com PIX, a confirmação costuma chegar em instantes; esta página atualiza sozinha.</p>${p.checkout_url ? `<a class="btn btn-amber" href="${esc(p.checkout_url)}">Pagar agora</a>` : ""}</div>` : ""}
        ${p.modalidade === "prevenda" && p.prazo_ate && ["pago", "em_producao"].includes(p.status) ? `<p><b>Pré-venda:</b> envio previsto até ${esc(p.prazo_ate.split("-").reverse().join("/"))}.</p>` : ""}
        ${p.modalidade === "prevenda" && ["pago", "em_producao"].includes(p.status) ? `<div class="prev-box cartao-cta"><p><b>É presente?</b> A peça chega depois, mas você já pode entregar um cartão-presente impresso, sem preço, com o nome de quem vai ganhar.</p><a class="btn btn-amber" href="${link("cartao-presente")}?c=${encodeURIComponent(c)}&t=${encodeURIComponent(t)}">Abrir cartão-presente</a></div>` : ""}
        ${p.rastreio ? `<p><b>Rastreio:</b> ${esc(p.rastreio)} · <a href="https://rastreamento.correios.com.br/app/index.php" target="_blank" rel="noopener">Correios</a></p>` : ""}
        <div class="ped-itens">${p.itens.map(i => `<p>${i.qtd}× ${esc(i.nome)} · ${esc(i.cor)} · ${esc(i.tamanho)} <b>${reais(i.preco_unit * i.qtd)}</b></p>`).join("")}
        <p>Frete ${reais(p.frete)} · <b>Total ${reais(p.total)}</b></p></div>
        <details><summary>Histórico</summary><ul>${p.historico.map(h => `<li>${esc(h.em)} · ${esc(h.texto)}</li>`).join("")}</ul></details>
        ${p.pode_cancelar ? `<p><button type="button" class="btn btn-ghost" data-cancelar>${p.status === "pago" ? "Cancelar e pedir reembolso" : "Cancelar pedido"}</button></p>` : ""}<p class="form-msg" role="status"></p>`;
      const cb = $("[data-cancelar]", pedEl);
      if (cb) cb.onclick = async () => {
        if (!confirm(p.status === "pago" ? "Cancelar o pedido e receber o reembolso integral pelo Mercado Pago?" : "Cancelar este pedido? Nada foi cobrado.")) return;
        const r = await (await fetch(`${API}/api/pedidos/${encodeURIComponent(c)}/cancelar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t }) })).json();
        if (r.ok) carregar(); else $(".form-msg", pedEl).textContent = r.erro;
      };
      // purchase só quando o Mercado Pago confirmou (status vindo do banco, gravado pelo webhook) e uma vez por pedido
      if (["pago", "em_producao", "enviado", "entregue"].includes(p.status) && !ls.get("ptf-purchase-" + p.codigo)) {
        const items = p.itens.map(i => ({ item_id: i.sku, item_name: i.nome, item_brand: "Por Trás do Focinho", item_variant: i.cor + " / " + i.tamanho, price: i.preco_unit / 100, quantity: i.qtd }));
        gtagEv("purchase", { transaction_id: p.codigo, currency: "BRL", value: p.total / 100, shipping: p.frete / 100, items });
        fb("Purchase", { value: p.total / 100, currency: "BRL", content_ids: p.itens.map(i => i.sku), content_type: "product" });
        ls.set("ptf-purchase-" + p.codigo, 1);
      }
      if (p.status === "aguardando_pagamento") setTimeout(carregar, 8000);
    }
    carregar();
  }

  /* ---------------------------------------------------------------- cartão-presente (imprimir ou salvar em PDF) */
  const cartaoEl = $("[data-cartao]");
  if (cartaoEl) (async () => {
    const c = qs.get("c"), t = qs.get("t");
    if (!c || !t || !API) { cartaoEl.innerHTML = `<p>Abra o cartão pelo link do seu pedido, ou <a href="${link("minha-conta")}">recupere o link do pedido</a>.</p>`; return; }
    let j;
    try { j = await (await fetch(`${API}/api/pedidos/${encodeURIComponent(c)}?t=${encodeURIComponent(t)}`)).json(); } catch (e) { cartaoEl.innerHTML = "<p>Falha de conexão. Recarregue a página.</p>"; return; }
    if (!j.ok) { cartaoEl.innerHTML = `<p>${esc(j.erro)}</p>`; return; }
    const p = j.pedido;
    if (!["pago", "em_producao", "enviado", "entregue"].includes(p.status)) {
      cartaoEl.innerHTML = `<p>O cartão é liberado assim que o Mercado Pago confirmar o pagamento. <a href="${link("pedido")}?c=${encodeURIComponent(c)}&t=${encodeURIComponent(t)}">Ver o pedido</a></p>`; return;
    }
    const natal = cartaoEl.dataset.natal === "1";
    const patas = p.itens.some(i => /patas/.test(i.produto_id || i.sku || ""));
    const ate = p.prazo_ate ? p.prazo_ate.split("-").reverse().join("/") : "";
    cartaoEl.innerHTML = `<form class="cartao-form no-print">
        <label>Título <input name="titulo" maxlength="40" value="${natal ? "Feliz Natal!" : "Um presente para você"}"></label>
        <div class="g2"><label>Para <input name="para" maxlength="40" placeholder="Nome de quem ganha"></label><label>De <input name="de" maxlength="40" placeholder="Seu nome"></label></div>
        <label>Mensagem (opcional) <textarea name="msg" maxlength="220" rows="3" placeholder="Escreva um recado curto"></textarea></label>
        <p><button type="button" class="btn btn-amber" data-imprimir>Imprimir ou salvar em PDF</button></p>
        <p class="small">O que você escreve aqui fica só neste aparelho: nada é enviado para a loja. No celular, escolha "Salvar como PDF" na tela de impressão para mandar pelo WhatsApp.</p>
      </form>
      <article class="cartao" aria-label="Cartão-presente">
        <p class="cartao-marca">Por Trás do Focinho</p>
        <h2 data-c="titulo"></h2>
        <p class="cartao-para" data-c="para"></p>
        <p>Você ganhou:</p>
        <ul class="cartao-itens">${p.itens.map(i => `<li><b>${esc(i.nome)}</b>${i.cor || i.tamanho ? ` · ${esc([i.cor, i.tamanho].filter(Boolean).join(" · "))}` : ""}${i.qtd > 1 ? ` · ${i.qtd} unidades` : ""}</li>`).join("")}</ul>
        ${p.modalidade === "prevenda" && ["pago", "em_producao"].includes(p.status) ? `<p class="cartao-prazo">Sua peça está sendo feita especialmente para você${ate ? ` e sai para entrega até <b>${esc(ate)}</b>` : ""}.</p>` : ""}
        ${patas ? `<p class="cartao-causa">Este presente também ajuda animais: parte do valor vai para ações de apoio animal da campanha Patas que Transformam.</p>` : ""}
        <p class="cartao-msg" data-c="msg"></p>
        <p class="cartao-de" data-c="de"></p>
        <p class="cartao-rodape">portrasdofocinho.com · pedido ${esc(p.codigo)}</p>
      </article>`;
    const f = $(".cartao-form", cartaoEl);
    const sync = () => {
      const v = k => f.elements[k].value.trim();
      $('[data-c="titulo"]', cartaoEl).textContent = v("titulo") || (natal ? "Feliz Natal!" : "Um presente para você");
      $('[data-c="para"]', cartaoEl).textContent = v("para") ? "Para " + v("para") : "";
      $('[data-c="msg"]', cartaoEl).textContent = v("msg");
      $('[data-c="de"]', cartaoEl).textContent = v("de") ? "Com carinho, " + v("de") : "";
    };
    f.addEventListener("input", sync); sync();
    $("[data-imprimir]", cartaoEl).onclick = () => { gtagEv("gift_card_print", { natal: natal ? 1 : 0 }); window.print(); };
  })();

  /* ---------------------------------------------------------------- minha conta */
  const meus = $("[data-meus-pedidos]");
  if (meus) {
    const peds = ls.get("ptf-pedidos", []);
    if (peds.length) meus.innerHTML = "<h2>Pedidos feitos neste aparelho</h2><ul>" + peds.map(p => `<li><a href="${link("pedido")}?c=${encodeURIComponent(p.codigo)}&t=${encodeURIComponent(p.token)}">${esc(p.codigo)}</a> <span class="small">${new Date(p.em).toLocaleDateString("pt-BR")}</span></li>`).join("") + "</ul>";
  }
  const reenv = $("[data-reenviar]");
  if (reenv) reenv.addEventListener("submit", async e => {
    e.preventDefault();
    const msg = $(".form-msg", reenv), d = Object.fromEntries(new FormData(reenv));
    if (!API) { msg.textContent = "Loja em configuração."; return; }
    try { const j = await (await fetch(API + "/api/pedidos/reenviar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(d) })).json(); msg.textContent = j.mensagem || j.erro; }
    catch (err) { msg.textContent = "Falha de conexão. Tente de novo."; }
  });
}
