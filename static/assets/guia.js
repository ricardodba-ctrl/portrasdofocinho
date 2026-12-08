/* GUIA PET — busca, mapa, perfil, planos, checkout, área do assinante e formulário em 6 etapas.
   Fala com a API (window.PTF.api). Sem API configurada, mostra aviso e não cobra nada. */
(function () {
  "use strict";
  var P = window.PTF || {}, API = (P.api || "").replace(/\/$/, ""), ROOT = (P.root || "/");
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var brl = function (c) { return "R$ " + (c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); };
  var qs = new URLSearchParams(window.GP_QS || location.search);
  function api(path, opt) {
    opt = opt || {};
    if (!API) return Promise.reject(new Error("O Guia Pet está em configuração. Nenhuma cobrança foi feita."));
    return fetch(API + "/api/guia/" + path, { method: opt.method || "GET", headers: opt.raw ? { "content-type": opt.type } : { "content-type": "application/json" },
      body: opt.raw || (opt.body ? JSON.stringify(opt.body) : undefined) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, erro: "Resposta inválida." }; }).then(function (j) { j._status = r.status; if (!j.ok) { var e = new Error(j.erro || "Erro"); e.j = j; throw e; } return j; }); });
  }
  function ev(id, tipo, origem) {
    if (!API || !id) return;
    var b = JSON.stringify({ id: id, tipo: tipo, origem: origem || "perfil" });
    try { if (navigator.sendBeacon) navigator.sendBeacon(API + "/api/guia/ev", new Blob([b], { type: "text/plain" })); else fetch(API + "/api/guia/ev", { method: "POST", body: b, keepalive: true }); } catch (e) { }
    if (window.gtag) gtag("event", "guia_" + tipo, { clinica_id: id, origem: origem });
  }
  var wa = function (d) { d = String(d || "").replace(/\D/g, ""); return d.length >= 10 ? "https://wa.me/" + (d.length <= 11 ? "55" + d : d) + "?text=" + encodeURIComponent("Olá! Encontrei vocês no Guia Pet do Por Trás do Focinho.") : ""; };
  var rota = function (c) { return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(c.lat != null ? c.lat + "," + c.lng : (c.endereco || c.nome + " " + c.cidade)); };
  var tel = function (t) { var d = String(t || "").replace(/\D/g, ""); return d.length >= 10 ? "tel:+55" + d : ""; };
  var href = function (u) { return P.mode === "preview" ? ROOT + u.replace(/^\//, "") + "index.html" : u; };
  var PIN = '<svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm-2.6 4.3a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Zm5.2 0a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2ZM8 9a1 1 0 1 1 0 2 1 1 0 0 1 0-2Zm8 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2Zm-4 1.4c1.6 0 3 1.5 3 2.7 0 .9-.8 1.3-1.6 1.3-.6 0-.9-.3-1.4-.3s-.8.3-1.4.3c-.8 0-1.6-.4-1.6-1.3 0-1.2 1.4-2.7 3-2.7Z"/></svg>';

  // ---------------------------------------------------------------- mapa (Leaflet, carregado só quando precisa)
  var leafletP = null;
  function leaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletP) return leafletP;
    leafletP = new Promise(function (ok, no) {
      var css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="; css.crossOrigin = ""; document.head.appendChild(css);
      var s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      s.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="; s.crossOrigin = ""; s.onload = function () { ok(window.L); }; s.onerror = no; document.head.appendChild(s);
    });
    return leafletP;
  }
  function mapa(el, pontos, centro) {
    if (!el) return;
    leaflet().then(function (L) {
      if (el._mapa) { el._mapa.remove(); }
      var m = L.map(el, { scrollWheelZoom: false }); el._mapa = m;
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
      var b = [];
      pontos.filter(function (c) { return c.lat != null && c.lng != null; }).forEach(function (c) {
        var mk = L.marker([c.lat, c.lng]).addTo(m);
        mk.bindPopup("<b>" + esc(c.nome) + "</b><br>" + esc(c.bairro || c.cidade) + (c.url ? '<br><a href="' + esc(href(c.url)) + '">Conhecer</a>' : ""));
        b.push([c.lat, c.lng]);
      });
      if (centro) { L.circleMarker(centro, { radius: 7, color: "#1E8A6E" }).addTo(m).bindPopup("Você está aqui"); b.push(centro); }
      if (b.length) m.fitBounds(b, { padding: [30, 30], maxZoom: 15 }); else m.setView([-23.69, -46.56], 11); // ABC
    }).catch(function () { el.innerHTML = '<p class="small" style="padding:12px">Não foi possível carregar o mapa.</p>'; });
  }

  // ---------------------------------------------------------------- cartão de resultado
  function card(c, origem) {
    var foto = c.fotos && c.fotos[0];
    var tags = (c.h24 ? ['<li class="urg">24h</li>'] : []).concat(c.emergencia ? ['<li class="urg">Emergência</li>'] : [])
      .concat((c.especialidades.length ? c.especialidades : c.servicos).slice(0, 4).map(function (s) { return "<li>" + esc(s) + "</li>"; }));
    var h = c.horarios || {}, hor = h.seg_sex ? "Seg a sex: " + h.seg_sex + (h.sab ? " · Sáb: " + h.sab : "") : "";
    var w = wa(c.whatsapp), t = tel(c.telefone);
    return '<article class="gp-card" data-id="' + c.id + '">' +
      (foto ? '<img src="' + esc(foto.url) + '" alt="Foto de ' + esc(c.nome) + '" loading="lazy" width="150" height="130">' : '<div class="gp-ph">' + PIN + "</div>") +
      '<div><h3><a href="' + esc(href(c.url)) + '" data-ev="perfil">' + esc(c.nome) + "</a></h3>" +
      '<p class="loc">' + esc([c.bairro, c.cidade + "/" + c.uf].filter(Boolean).join(" · ")) + (c.distancia_km != null ? ' · <span class="gp-dist">' + String(c.distancia_km).replace(".", ",") + " km</span>" : "") + "</p>" +
      (c.endereco ? '<p class="gp-hor">' + esc(c.endereco) + "</p>" : "") +
      (c.resumo ? '<p class="res">' + esc(c.resumo) + "</p>" : "") + '<ul class="gp-tags">' + tags.join("") + "</ul>" + (hor ? '<p class="gp-hor">' + esc(hor) + "</p>" : "") + "</div>" +
      '<div class="gp-acts">' + (w ? '<a class="btn wpp" href="' + w + '" target="_blank" rel="noopener" data-ev="whatsapp">WhatsApp</a>' : "") +
      (t ? '<a class="btn btn-gp-ghost" href="' + t + '" data-ev="telefone">Ligar</a>' : "") +
      '<a class="btn btn-gp-ghost" href="' + rota(c) + '" target="_blank" rel="noopener" data-ev="rota">Como chegar</a>' +
      '<a class="btn btn-gp" href="' + esc(href(c.url)) + '">Conhecer clínica</a></div></article>';
  }
  function ligarEventos(box, origem) {
    box.addEventListener("click", function (e) {
      var a = e.target.closest("[data-ev]"); if (!a) return;
      var art = a.closest("[data-id]"); var tipo = a.getAttribute("data-ev");
      if (art && tipo !== "perfil") ev(Number(art.getAttribute("data-id")), tipo, origem);
    });
  }

  // ---------------------------------------------------------------- busca (/guia-pet/)
  var busca = $("[data-gp-busca]");
  if (busca) {
    var form = $("form", busca), res = $("[data-gp-res]"), mapEl = $("[data-gp-mapa]"), geo = null;
    ligarEventos(res, "busca");
    var cat = qs.get("cat") || "";
    $$("[data-cat]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-cat") === cat));
      b.addEventListener("click", function () { cat = b.getAttribute("data-cat") === cat ? "" : b.getAttribute("data-cat"); $$("[data-cat]").forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-cat") === cat)); }); buscar(); });
    });
    ["q", "cidade", "esp"].forEach(function (k) { if (qs.get(k) && form.elements[k]) form.elements[k].value = qs.get(k); });
    function params() {
      var f = form.elements, p = new URLSearchParams(), txt = (f.q.value || "").trim();
      if (f.cidade.value) p.set("cidade", f.cidade.value);
      if (cat) p.set("cat", cat);
      if (f.esp.value) p.set("esp", f.esp.value);
      if (f.h24.checked) p.set("h24", "1");
      if (f.emerg.checked) p.set("emerg", "1");
      if (geo) { p.set("lat", geo[0]); p.set("lng", geo[1]); }
      var cep = txt.replace(/\D/g, "");
      if (cep.length === 8 && /^[\d\-. ]+$/.test(txt)) {
        return fetch("https://viacep.com.br/ws/" + cep + "/json/").then(function (r) { return r.json(); }).then(function (v) {
          if (v && !v.erro) { p.set("cidade", v.localidade); p.set("uf", v.uf); if (v.bairro) p.set("bairro", v.bairro); }
          return { p: p, cepInfo: v && !v.erro ? v : null };
        }).catch(function () { return { p: p }; });
      }
      if (txt) p.set("q", txt);
      return Promise.resolve({ p: p });
    }
    function buscar(e) {
      if (e) e.preventDefault();
      res.innerHTML = '<p class="small">Buscando…</p>';
      params().then(function (x) {
        return api("busca?" + x.p.toString()).then(function (r) {
          var html = "";
          if (r.patrocinados.length) html += '<section class="gp-patro" aria-label="Anúncios patrocinados"><div class="gp-sec-h"><span class="gp-label">Patrocinado</span><span class="small">Anúncio pago. Não é recomendação técnica.</span></div><div class="gp-list">' + r.patrocinados.map(function (c) { return card(c, "patrocinado"); }).join("") + "</div></section>";
          html += '<div class="gp-sec-h"><h2>' + (r.total ? r.total + (r.total === 1 ? " estabelecimento" : " estabelecimentos") : "Nenhum estabelecimento encontrado") + "</h2>" +
            (r.total ? '<span class="small">' + (geo ? "Ordem: distância" : "Ordem: alfabética") + "</span>" : "") + "</div>";
          if (r.total) html += '<div class="gp-list">' + r.resultados.map(function (c) { return card(c, "busca"); }).join("") + "</div>";
          else html += '<div class="gp-vazio"><p><b>Ainda não há estabelecimentos cadastrados com esses filtros.</b> O Guia Pet está começando por São Bernardo do Campo e pelo ABC e só mostra estabelecimentos reais, cadastrados e aprovados pela equipe.</p><p class="small">Em caso de emergência, procure o serviço veterinário 24h mais próximo de você.</p><p><a class="btn btn-gp" href="' + href("/anuncie-sua-clinica/") + '">É de uma clínica? Apareça no Guia Pet</a></p></div>';
          html += '<p class="gp-aviso">Todos os estabelecimentos do Guia Pet são anunciantes. As informações são fornecidas por eles e revisadas pela equipe; o anúncio não é certificação, garantia nem recomendação técnica.</p>';
          res.innerHTML = html;
          r.resultados.forEach(function (c) { ev(c.id, "view", "busca"); });
          if (mapEl) { mapEl.hidden = !r.total && !geo; if (!mapEl.hidden) mapa(mapEl, r.resultados, geo); }
          if (window.gtag) gtag("event", "guia_busca", { resultados: r.total });
        });
      }).catch(function (err) { res.innerHTML = '<div class="gp-vazio"><p>' + esc(err.message) + "</p></div>"; });
    }
    form.addEventListener("submit", buscar);
    $$("select, input[type=checkbox]", form).forEach(function (x) { x.addEventListener("change", function () { buscar(); }); });
    var gb = $("[data-gp-geo]");
    if (gb) gb.addEventListener("click", function () {
      if (!navigator.geolocation) { gb.textContent = "Seu navegador não permite localização."; return; }
      gb.textContent = "Pedindo permissão…";
      navigator.geolocation.getCurrentPosition(function (pos) {
        geo = [Math.round(pos.coords.latitude * 1000) / 1000, Math.round(pos.coords.longitude * 1000) / 1000]; // ~100 m: não precisamos de mais precisão
        form.elements.cidade.value = ""; gb.textContent = "Usando sua localização (até 30 km)"; buscar();
      }, function () { gb.textContent = "Localização não autorizada. Busque por cidade, bairro ou CEP."; }, { maximumAge: 600000, timeout: 10000 });
    });
    buscar();
  }

  // ---------------------------------------------------------------- perfil da clínica
  var perfil = $("[data-gp-perfil]");
  if (perfil) {
    var id = Number(perfil.getAttribute("data-gp-perfil"));
    ev(id, "view", qs.get("utm_source") || (document.referrer.indexOf("/guia-pet") > -1 ? "busca" : "direto"));
    perfil.addEventListener("click", function (e) { var a = e.target.closest("[data-ev]"); if (a) ev(id, a.getAttribute("data-ev"), "perfil"); });
    var pm = $("[data-gp-mapa-perfil]");
    if (pm) mapa(pm, [{ lat: Number(pm.getAttribute("data-lat")), lng: Number(pm.getAttribute("data-lng")), nome: pm.getAttribute("data-nome") }]);
  }
  var regional = $("[data-gp-regional]");
  if (regional) { ligarEventos(regional, "regional"); try { var pts = JSON.parse($("#gp-pontos").textContent); mapa($("[data-gp-mapa]"), pts); } catch (e) { } }

  // ---------------------------------------------------------------- planos (preços editáveis no painel)
  var planos = $("[data-gp-planos]");
  if (planos && API) api("planos").then(function (r) {
    r.planos.forEach(function (p) {
      var el = $('[data-plano="' + p.id + '"]'); if (!el) return;
      $(".preco b", el).textContent = brl(p.preco);
      if (p.beneficios.length) $("ul", el).innerHTML = p.beneficios.map(function (b) { return "<li>" + esc(b) + "</li>"; }).join("");
    });
    if (!r.vendas_abertas) $$("[data-gp-aviso-vendas]").forEach(function (x) { x.hidden = false; });
  }).catch(function () { });

  // ---------------------------------------------------------------- checkout (/guia-pet/assinar/)
  var ass = $("[data-gp-assinar]");
  if (ass) {
    var f = $("form", ass), msg = $("[data-msg]", ass), plano = qs.get("plano") || "destaque";
    if (f.elements.plano) f.elements.plano.value = plano;
    var idem = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random();
    api("planos").then(function (r) {
      f.elements.plano.innerHTML = r.planos.map(function (p) { return '<option value="' + p.id + '"' + (p.id === plano ? " selected" : "") + ">" + esc(p.nome) + " · " + brl(p.preco) + "/mês</option>"; }).join("");
      if (r.pix_mensal) $("[data-pix]", ass).hidden = false;
      if (!r.vendas_abertas) { msg.innerHTML = '<span class="gp-erro">As contratações ainda não foram abertas. Nenhuma cobrança será feita. Escreva para contato@portrasdofocinho.com para entrar na lista de lançamento.</span>'; }
      f.elements.cidade.innerHTML = r.cidades.map(function (c) { return '<option value="' + esc(c.nome) + '" data-uf="' + c.uf + '">' + esc(c.nome) + "/" + c.uf + "</option>"; }).join("") + '<option value="">Outra cidade…</option>';
    }).catch(function (e) { msg.innerHTML = '<span class="gp-erro">' + esc(e.message) + "</span>"; });
    f.elements.cidade.addEventListener("change", function () { var o = f.elements.cidade.selectedOptions[0]; $("[data-outra]", ass).hidden = !!o.value; if (o.value) f.elements.uf.value = o.getAttribute("data-uf"); });
    f.addEventListener("submit", function (e) {
      e.preventDefault(); var el = f.elements, bt = $("button[type=submit]", f);
      var utm = {}; try { utm = JSON.parse(sessionStorage.getItem("ptf-utm") || "{}"); } catch (x) { }
      ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) { if (qs.get(k)) utm[k] = qs.get(k); });
      bt.disabled = true; msg.textContent = "Abrindo o pagamento seguro do Mercado Pago…";
      api("assinar", { method: "POST", body: { plano: el.plano.value, nome: el.nome.value, email: el.email.value, telefone: el.telefone.value, clinica: el.clinica.value,
        cidade: el.cidade.value || el.cidade_outra.value, uf: el.uf.value, cupom: el.cupom.value, metodo: el.metodo ? (el.metodo.value || "cartao") : "cartao",
        aceite_termos: el.aceite.checked, idem_key: idem, utm: utm } })
        .then(function (r) { if (window.gtag) gtag("event", "begin_checkout", { item_id: "guia-" + el.plano.value }); try { localStorage.setItem("gp-assinatura", r.acompanhar); } catch (x) { } location.href = r.url; })
        .catch(function (err) { bt.disabled = false; msg.innerHTML = '<span class="gp-erro">' + esc(err.message) + "</span>"; });
    });
  }

  // ---------------------------------------------------------------- área do assinante (/guia-pet/assinatura/)
  var area = $("[data-gp-assinatura]");
  if (area) {
    var cod = qs.get("a"), tk = qs.get("t"), tent = 0;
    if (!cod || !tk) { area.innerHTML = '<p>Abra esta página pelo link que enviamos por e-mail.</p>'; }
    else (function carregar() {
      api("assinatura/" + encodeURIComponent(cod) + "?t=" + encodeURIComponent(tk)).then(function (r) {
        var a = r.assinatura, c = r.clinica || {}, l = "?a=" + encodeURIComponent(cod) + "&t=" + encodeURIComponent(tk);
        var h = '<div class="box"><p class="gp-etapa">Assinatura ' + esc(a.codigo) + "</p><h2>" + esc(a.clinica) + "</h2><p>Plano <b>" + esc(a.plano) + "</b> · " + brl(a.preco) + "/mês" +
          (a.preco < a.preco_cheio ? " (com cupom)" : "") + " · " + (a.metodo === "pix" ? "Pix mensal" : "cartão, renovação automática") + "</p>" +
          "<p>Assinatura: <b>" + esc(a.status_texto) + "</b>" + (a.pago_ate ? " · período pago até " + a.pago_ate.split("-").reverse().join("/") : "") + "</p>" +
          (c.status_texto ? "<p>Perfil: <b>" + esc(c.status_texto) + "</b></p>" : "") + "</div>";
        if (a.status === "pendente") h += '<div class="gp-ok"><p><b>Aguardando a confirmação do Mercado Pago.</b> Assim que o pagamento for confirmado, liberamos o formulário aqui e enviamos o link por e-mail. Você pode fechar esta página e voltar depois pelo link do e-mail.</p>' + (a.checkout_url ? '<p><a class="btn btn-gp-ghost" href="' + esc(a.checkout_url) + '">Abrir o pagamento de novo</a></p>' : "") + "</div>";
        if (a.status === "recusada") h += '<div class="gp-vazio"><p><b>O pagamento não foi aprovado.</b> Nenhum valor foi cobrado por esta tentativa.</p>' + (a.checkout_url ? '<p><a class="btn btn-gp" href="' + esc(a.checkout_url) + '">Tentar com outro cartão</a></p>' : "") + "</div>";
        if (c.formulario_liberado) h += '<div class="gp-ok"><p><b>Pagamento confirmado!</b> Agora precisamos das informações da clínica. Você pode salvar e continuar depois.</p><p><a class="btn btn-gp" href="' + href("/guia-pet/cadastro/") + l + '">Preencher o formulário</a></p></div>';
        if (c.perfil_url) h += '<p><a class="btn btn-gp" href="' + esc(c.perfil_url) + '">Ver o perfil publicado</a></p>';
        if (a.pix_renovar) h += '<p><button class="btn btn-amber" data-pix>Pagar o próximo mês com Pix</button></p>';
        if (r.pagamentos.length) h += "<h3>Pagamentos</h3><ul>" + r.pagamentos.map(function (p) { return "<li>" + esc(p.criado_em.slice(0, 10).split("-").reverse().join("/")) + " · " + brl(p.valor) + " · " + esc(p.status) + "</li>"; }).join("") + "</ul>";
        if (a.pode_cancelar) h += '<details><summary>Cancelar assinatura</summary><p class="small">Sem multa. Não haverá novas cobranças. O perfil fica no ar até o fim do período já pago. Veja a <a href="' + href("/guia-pet/termos/") + '">política de cancelamento</a>.</p><label>Motivo (opcional) <input data-motivo></label><p><button class="btn btn-ghost" data-cancelar>Confirmar cancelamento</button></p></details>';
        area.innerHTML = h;
        var bc = $("[data-cancelar]", area);
        if (bc) bc.addEventListener("click", function () { if (!confirm("Cancelar a assinatura do Guia Pet?")) return; bc.disabled = true; api("assinatura/" + encodeURIComponent(cod) + "/cancelar", { method: "POST", body: { t: tk, motivo: $("[data-motivo]", area).value } }).then(carregar).catch(function (e) { alert(e.message); bc.disabled = false; }); });
        var bp = $("[data-pix]", area);
        if (bp) bp.addEventListener("click", function () { api("assinatura/" + encodeURIComponent(cod) + "/pix", { method: "POST", body: { t: tk } }).then(function (x) { location.href = x.url; }).catch(function (e) { alert(e.message); }); });
        if (a.status === "pendente" && tent++ < 24) setTimeout(carregar, 5000);
      }).catch(function (e) { area.innerHTML = '<p class="gp-erro">' + esc(e.message) + "</p>"; });
    })();
  }

  // ---------------------------------------------------------------- formulário em 6 etapas (/guia-pet/cadastro/)
  var cad = $("[data-gp-cadastro]");
  if (cad) {
    var C = qs.get("a"), T = qs.get("t"), estado = null, etapa = 1, timer = null;
    var ETAPAS = ["Dados do estabelecimento", "Contato", "Serviços", "Horários", "Fotos", "Apresentação e responsável técnico"];
    var inp = function (k, rot, o) { o = o || {}; var v = estado.dados[k] == null ? "" : estado.dados[k];
      return "<label>" + rot + (o.req ? " *" : "") + (o.tipo === "area" ? '<textarea name="' + k + '" maxlength="' + (o.max || 2500) + '" rows="' + (o.rows || 5) + '">' + esc(v) + "</textarea>" : '<input name="' + k + '" value="' + esc(v) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + (o.mode ? ' inputmode="' + o.mode + '"' : "") + (o.auto ? ' autocomplete="' + o.auto + '"' : "") + ">") + (o.dica ? '<span class="small">' + o.dica + "</span>" : "") + "</label>"; };
    var chk = function (k, rot) { return '<label style="display:flex;gap:8px;font-weight:400"><input type="checkbox" name="' + k + '"' + (estado.dados[k] ? " checked" : "") + "> <span>" + rot + "</span></label>"; };
    function corpo() {
      var d = estado.dados;
      if (etapa === 1) return '<div class="g2">' + inp("nome_fantasia", "Nome comercial", { req: 1 }) + inp("razao_social", "Razão social") + inp("cnpj", "CNPJ", { req: 1, mode: "numeric", ph: "00.000.000/0000-00" }) + inp("cep", "CEP", { req: 1, mode: "numeric", dica: "Preenchemos o endereço pelo CEP." }) + "</div>" +
        '<div class="g2">' + inp("logradouro", "Rua / avenida", { req: 1 }) + inp("numero", "Número", { req: 1 }) + inp("complemento", "Complemento") + inp("bairro", "Bairro", { req: 1 }) + inp("cidade", "Cidade", { req: 1 }) + inp("uf", "UF", { req: 1, ph: "SP" }) + "</div>";
      if (etapa === 2) return '<div class="g2">' + inp("responsavel", "Responsável pelo cadastro", { req: 1, auto: "name" }) + inp("telefone", "Telefone", { mode: "tel", auto: "tel" }) + inp("whatsapp", "WhatsApp", { mode: "tel", dica: "Aparece no botão de contato." }) + inp("email", "E-mail", { req: 1, auto: "email" }) + inp("site", "Site") + inp("instagram", "Instagram", { ph: "@suaclinica" }) + inp("facebook", "Facebook") + "</div>";
      if (etapa === 3) return "<label>Categoria principal<select name=\"categoria\">" + estado.categorias.map(function (c) { return '<option value="' + c.slug + '"' + (d.categoria === c.slug ? " selected" : "") + ">" + esc(c.nome) + "</option>"; }).join("") + "</select></label>" +
        '<fieldset><legend><b>Serviços oferecidos *</b></legend><div class="gp-servs">' + Object.keys(estado.servicos).map(function (k) { return '<label><input type="checkbox" name="serv" value="' + k + '"' + ((d.servicos || []).indexOf(k) > -1 ? " checked" : "") + "> " + esc(estado.servicos[k]) + "</label>"; }).join("") + "</div></fieldset>" +
        inp("servicos_outros", "Outros serviços (separados por vírgula)", { tipo: "area", rows: 2, max: 400 }) + '<p class="small">Marque só o que o estabelecimento oferece de fato. A equipe confere antes de publicar.</p>';
      if (etapa === 4) { var h = d.horarios || {};
        return '<div class="g2">' + Object.keys(estado.dias).map(function (k) { return "<label>" + estado.dias[k] + '<input name="h_' + k + '" value="' + esc(h[k] || "") + '" placeholder="Ex.: 8h às 18h, ou Fechado"></label>'; }).join("") + "</div>" +
          chk("h24", "Atendimento 24 horas, todos os dias (a equipe confirma antes de publicar)") + chk("emergencia", "Atende emergências"); }
      if (etapa === 5) return '<p class="small">Envie JPG, PNG ou WebP de até 5 MB, de preferência na horizontal (4:3), bem iluminadas e sem textos sobrepostos. Seu plano (' + esc(estado.plano) + ") permite até " + estado.max_fotos + " fotos. Só envie fotos que você tem direito de usar.</p>" +
        (estado.fotos_configuradas ? "" : '<p class="gp-erro">O envio de fotos ainda está sendo configurado. Envie o formulário assim mesmo: a equipe pede as fotos por e-mail.</p>') +
        '<div class="gp-fotos">' + estado.fotos.map(function (f) { return '<div class="gp-foto"><img src="' + esc(f.url) + '" alt="' + esc(estado.tipos_foto[f.tipo] || f.tipo) + '">' + esc(estado.tipos_foto[f.tipo] || f.tipo) + '<br><button type="button" class="linkish" data-del="' + f.id + '">Remover</button></div>'; }).join("") + "</div>" +
        (estado.fotos_configuradas && estado.fotos.length < estado.max_fotos ? '<div class="g2"><label>Tipo da foto<select name="ftipo">' + Object.keys(estado.tipos_foto).map(function (k) { return '<option value="' + k + '">' + estado.tipos_foto[k] + "</option>"; }).join("") + '</select></label><label>Arquivo<input type="file" name="farq" accept="image/jpeg,image/png,image/webp"></label></div><div data-prev></div>' : "");
      return inp("apresentacao", "O que você gostaria que os tutores soubessem sobre o seu estabelecimento?", { req: 1, tipo: "area", rows: 7, dica: "Conte como é o atendimento, para quais animais, diferenciais que vocês conseguem comprovar. Evite \"melhor\", \"número 1\" e promessas: as regras de publicidade do CFMV não permitem." }) +
        inp("extras", "Informações adicionais", { tipo: "area", rows: 3, max: 1500 }) +
        '<div class="g2">' + inp("rt_nome", "Responsável técnico (médico-veterinário)", { req: 1 }) + inp("crmv_rt", "CRMV do responsável técnico", { req: 1, ph: "CRMV-SP 00000" }) + inp("registro_estabelecimento", "Registro do estabelecimento no CRMV (se houver)") + "</div>" +
        chk("declaracao_veracidade", "Declaro que as informações são verdadeiras e que avisarei o Guia Pet sobre qualquer mudança. *") +
        chk("autorizacao_imagens", "Autorizo o uso das imagens enviadas no perfil do Guia Pet e declaro ter direito sobre elas. *") +
        chk("aceite_termos", 'Li e aceito os <a href="' + href("/guia-pet/termos/") + '" target="_blank">termos do anunciante</a> e a <a href="' + href("/guia-pet/privacidade/") + '" target="_blank">política de privacidade do Guia Pet</a>. *');
    }
    function coletar() {
      var f = $("form", cad), d = {}, els = f.elements;
      $$("input[name], textarea[name], select[name]", f).forEach(function (x) {
        if (x.name === "serv" || x.name === "ftipo" || x.name === "farq" || x.name.indexOf("h_") === 0) return;
        d[x.name] = x.type === "checkbox" ? x.checked : x.value;
      });
      if (etapa === 3) d.servicos = $$("input[name=serv]:checked", f).map(function (x) { return x.value; });
      if (etapa === 4) { d.horarios = {}; Object.keys(estado.dias).forEach(function (k) { d.horarios[k] = els["h_" + k].value; }); }
      Object.keys(d).forEach(function (k) { estado.dados[k] = d[k]; });
      return d;
    }
    function salvar() {
      clearTimeout(timer); var s = $("[data-salvo]", cad);
      return api("cadastro/" + encodeURIComponent(C), { method: "PUT", body: { t: T, etapa: etapa, dados: coletar() } })
        .then(function () { if (s) s.textContent = "Salvo automaticamente às " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + "."; })
        .catch(function (e) { if (s) s.innerHTML = '<span class="gp-erro">' + esc(e.message) + "</span>"; });
    }
    function desenhar() {
      cad.innerHTML = '<div class="gp-prog" aria-hidden="true">' + ETAPAS.map(function (_, i) { return '<i class="' + (i < etapa ? "on" : "") + '"></i>'; }).join("") + "</div>" +
        '<p class="gp-etapa">Etapa ' + etapa + " de 6</p><h2>" + ETAPAS[etapa - 1] + '</h2><form class="gp-form" novalidate>' + corpo() +
        '<p class="gp-salvo" data-salvo aria-live="polite"></p><p data-err class="gp-erro" aria-live="assertive"></p><div class="gp-nav">' + (etapa > 1 ? '<button type="button" class="btn btn-ghost" data-ant>Voltar</button>' : "<span></span>") +
        (etapa < 6 ? '<button type="submit" class="btn btn-gp">Salvar e continuar</button>' : '<button type="submit" class="btn btn-gp">Enviar para a equipe</button>') + "</div></form>";
      var f = $("form", cad);
      f.addEventListener("input", function (e) { if (e.target.type !== "file") { clearTimeout(timer); timer = setTimeout(salvar, 1500); } });
      f.addEventListener("change", function (e) { if (e.target.type === "checkbox" || e.target.tagName === "SELECT") { clearTimeout(timer); timer = setTimeout(salvar, 600); } });
      var ant = $("[data-ant]", f); if (ant) ant.addEventListener("click", function () { salvar(); etapa--; desenhar(); scrollTo(0, cad.offsetTop - 90); });
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        if (etapa < 6) { salvar(); etapa++; desenhar(); scrollTo(0, cad.offsetTop - 90); return; }
        var bt = $("button[type=submit]", f); bt.disabled = true;
        api("cadastro/" + encodeURIComponent(C) + "/enviar", { method: "POST", body: { t: T, dados: coletar() } }).then(function () {
          if (window.gtag) gtag("event", "guia_cadastro_enviado");
          cad.innerHTML = '<div class="gp-ok"><h2>Cadastro enviado!</h2><p>Nossa equipe vai revisar as informações e preparar o perfil. Você recebe um e-mail em cada etapa, e nada é publicado antes da revisão.</p></div>';
        }).catch(function (err) { bt.disabled = false; $("[data-err]", f).innerHTML = esc(err.message); });
      });
      if (etapa === 1) { var cep = f.elements.cep; cep.addEventListener("blur", function () { var c = cep.value.replace(/\D/g, ""); if (c.length !== 8) return;
        fetch("https://viacep.com.br/ws/" + c + "/json/").then(function (r) { return r.json(); }).then(function (v) { if (v.erro) return; [["logradouro", v.logradouro], ["bairro", v.bairro], ["cidade", v.localidade], ["uf", v.uf]].forEach(function (p) { if (!f.elements[p[0]].value && p[1]) f.elements[p[0]].value = p[1]; }); salvar(); }).catch(function () { }); }); }
      if (etapa === 5) {
        var arq = f.elements.farq;
        if (arq) arq.addEventListener("change", function () {
          var file = arq.files[0], err = $("[data-err]", f); err.textContent = ""; if (!file) return;
          if (["image/jpeg", "image/png", "image/webp"].indexOf(file.type) < 0) { err.textContent = "Formato não aceito. Use JPG, PNG ou WebP."; return; }
          if (file.size > 5 * 1024 * 1024) { err.textContent = "A foto tem mais de 5 MB. Reduza e tente de novo."; return; }
          var prev = $("[data-prev]", f); prev.innerHTML = '<p class="small">Enviando…</p>';
          api("cadastro/" + encodeURIComponent(C) + "/fotos?t=" + encodeURIComponent(T) + "&tipo=" + f.elements.ftipo.value, { method: "POST", raw: file, type: file.type })
            .then(recarregar).catch(function (e) { prev.innerHTML = ""; err.textContent = e.message; });
        });
        $$("[data-del]", f).forEach(function (b) { b.addEventListener("click", function () { api("cadastro/" + encodeURIComponent(C) + "/fotos/" + b.getAttribute("data-del") + "?t=" + encodeURIComponent(T), { method: "DELETE" }).then(recarregar); }); });
      }
    }
    function recarregar() {
      return api("cadastro/" + encodeURIComponent(C) + "?t=" + encodeURIComponent(T)).then(function (r) {
        estado = r;
        if (!r.editavel) { cad.innerHTML = '<div class="gp-ok"><h2>' + esc(r.status_texto) + "</h2><p>O formulário já foi enviado. Para corrigir algo, responda o e-mail da equipe.</p></div>"; return; }
        if (!r.dados.uf) r.dados.uf = "SP";
        desenhar();
      });
    }
    if (!C || !T) cad.innerHTML = "<p>Abra o formulário pelo link que enviamos por e-mail depois da confirmação do pagamento.</p>";
    else api("cadastro/" + encodeURIComponent(C) + "?t=" + encodeURIComponent(T)).then(function (r) { estado = r; etapa = Math.min(6, Math.max(1, r.etapa || 1)); return r.editavel ? (r.dados.uf || (r.dados.uf = "SP"), desenhar()) : recarregar(); })
      .catch(function (e) { cad.innerHTML = '<div class="gp-vazio"><p>' + esc(e.message) + "</p>" + (e.j && e.j.aguardando_pagamento ? '<p><a class="btn btn-gp" href="' + href("/guia-pet/assinatura/") + (window.GP_QS || location.search) + '">Ver a situação do pagamento</a></p>' : "") + "</div>"; });
  }
})();
