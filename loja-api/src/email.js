// E-mail transacional via Brevo (a conta da newsletter já existe). Sem chave, o e-mail NÃO é enviado
// e fica registrado como "sem_credencial" na tabela emails — nunca fingimos que foi enviado.
import { brl, esc } from "./util.js";

export async function enviarEmail(env, db, { para, assunto, html, tipo, ref = "" }) {
  let status = "enviado", errMsg = "";
  if (!env.BREVO_API_KEY || !env.EMAIL_REMETENTE) {
    status = "sem_credencial"; errMsg = "BREVO_API_KEY ou EMAIL_REMETENTE não configurados";
  } else {
    try {
      const r = await fetch((env.BREVO_API_BASE || "https://api.brevo.com") + "/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          sender: { name: "Por Trás do Focinho", email: env.EMAIL_REMETENTE },
          to: [{ email: para }], subject: assunto, htmlContent: html,
          ...(env.EMAIL_RESPOSTA ? { replyTo: { email: env.EMAIL_RESPOSTA } } : {}),
        }),
      });
      if (!r.ok) { status = "falhou"; errMsg = `Brevo ${r.status}: ${(await r.text()).slice(0, 300)}`; }
    } catch (e) { status = "falhou"; errMsg = String(e.message || e).slice(0, 300); }
  }
  await db.prepare("INSERT INTO emails (para, assunto, tipo, ref, status, erro) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(para, assunto, tipo, ref, status, errMsg).run();
  return status;
}

const moldura = (titulo, corpo) => `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#FFF6E5;font-family:Arial,sans-serif;color:#15252B">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font:700 20px Georgia,serif;color:#0E3B43;margin:0 0 16px">Por Trás do Focinho</p>
<div style="background:#fff;border-radius:12px;padding:24px">
<h1 style="font:700 22px Georgia,serif;color:#0E3B43;margin:0 0 12px">${esc(titulo)}</h1>${corpo}</div>
<p style="font-size:12px;color:#53666B;margin-top:16px">Você recebeu este e-mail por causa de uma ação sua no site portrasdofocinho.com. Dúvidas: responda este e-mail.</p>
</div></body></html>`;

const tabelaItens = itens => `<table style="width:100%;border-collapse:collapse;font-size:14px">${itens.map(i =>
  `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${esc(i.nome)} · ${esc(i.cor)} · ${esc(i.tamanho)} × ${i.qtd}</td><td style="text-align:right;border-bottom:1px solid #eee">${brl(i.preco_unit * i.qtd)}</td></tr>`).join("")}</table>`;

export function emailPedidoRecebido(env, p, itens) {
  const link = `${env.SITE_URL}/pedido/?c=${encodeURIComponent(p.codigo)}&t=${encodeURIComponent(p.token)}`;
  return moldura(`Recebemos seu pedido ${p.codigo}`, `
<p>Olá, ${esc(p.nome.split(" ")[0])}! Seu pedido foi registrado e está <b>aguardando a confirmação do pagamento</b> pelo Mercado Pago.</p>
${tabelaItens(itens)}
<p style="text-align:right">Frete: ${brl(p.frete)}<br><b>Total: ${brl(p.total)}</b></p>
${p.modalidade === "prevenda" ? `<p><b>Pré-venda:</b> a produção começa depois da confirmação do pagamento. Prazo máximo estimado de envio do 1º lote: até ${esc(p.prazo_ate_br)}. Você pode cancelar e receber o valor de volta até o início da produção.</p>` : ""}
<p><a href="${link}" style="display:inline-block;background:#F4A62A;color:#2A1D1B;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:700">Acompanhar pedido</a></p>`);
}

export function emailPagamentoConfirmado(env, p, itens) {
  const link = `${env.SITE_URL}/pedido/?c=${encodeURIComponent(p.codigo)}&t=${encodeURIComponent(p.token)}`;
  return moldura(`Pagamento confirmado: pedido ${p.codigo}`, `
<p>Obrigado, ${esc(p.nome.split(" ")[0])}! O Mercado Pago confirmou o pagamento do seu pedido.</p>
${tabelaItens(itens)}
<p style="text-align:right"><b>Total pago: ${brl(p.total)}</b></p>
${p.modalidade === "prevenda" ? `<p>Sua peça entra no lote de produção. Prazo máximo estimado de envio: até ${esc(p.prazo_ate_br)}. Avisaremos por e-mail em cada etapa.</p>
<p><b>É presente?</b> Imprima o <a href="${env.SITE_URL}/cartao-presente/?c=${encodeURIComponent(p.codigo)}&t=${encodeURIComponent(p.token)}">cartão-presente</a> (ou salve em PDF) para entregar enquanto a peça não chega. Ele não mostra preço.</p>` : "<p>Vamos separar e enviar seu pedido. Você recebe o código de rastreio por e-mail.</p>"}
<p><a href="${link}" style="display:inline-block;background:#F4A62A;color:#2A1D1B;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:700">Acompanhar pedido</a></p>`);
}

export function emailStatus(env, p, titulo, texto) {
  const link = `${env.SITE_URL}/pedido/?c=${encodeURIComponent(p.codigo)}&t=${encodeURIComponent(p.token)}`;
  return moldura(titulo, `<p>${texto}</p><p><a href="${link}">Acompanhar pedido ${esc(p.codigo)}</a></p>`);
}

export function emailFilaDisponivel(env, f, produtoNome) {
  return moldura(`${produtoNome} está disponível`, `
<p>Olá, ${esc(f.nome.split(" ")[0])}! Você pediu para ser avisado quando <b>${esc(produtoNome)}</b> na cor ${esc(f.cor)}, tamanho ${esc(f.tamanho)}, estivesse disponível.</p>
<p>Ele está disponível agora, enquanto durar o estoque ou o lote. Este aviso não é uma reserva.</p>
<p><a href="${env.SITE_URL}/colecao/${encodeURIComponent(f.produto_id)}/" style="display:inline-block;background:#F4A62A;color:#2A1D1B;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:700">Ver o produto</a></p>
<p style="font-size:12px">Não quer mais receber avisos? Responda este e-mail com "sair".</p>`);
}

export function emailFilaConfirmacao(env, f, produtoNome) {
  return moldura("Você está na fila de espera", `
<p>Olá, ${esc(f.nome.split(" ")[0])}! Anotamos seu interesse em <b>${esc(produtoNome)}</b> (${esc(f.cor)}, ${esc(f.tamanho)}).</p>
<p>A fila de espera é gratuita e <b>não é uma compra nem uma reserva</b>. Quando houver disponibilidade, você recebe um aviso por e-mail${f.whatsapp ? " ou WhatsApp" : ""}.</p>`);
}
