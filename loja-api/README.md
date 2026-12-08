# API da loja Por Trás do Focinho

Checkout, pedidos, webhook do Mercado Pago, fila de espera, métricas e painel de gestão (`/gestao`).
Roda num **Cloudflare Worker** com banco **D1** (SQLite). O site continua estático no GitHub Pages; só a parte que precisa de servidor fica aqui.

## Por que Cloudflare Workers + D1

- **Custo zero no começo**: o plano gratuito cobre 100 mil requisições por dia e 5 GB de banco, muito acima do volume de uma pré-venda.
- **Sem servidor para manter**, sem dependências (nenhum `npm install` em produção) e com HTTPS automático.
- Não troca nada do que já funciona: o site, o build diário e o GitHub Pages ficam iguais.
- Alternativas avaliadas: Supabase + Vercel (dois serviços para configurar), Nuvemshop (já paga R$ 69/mês, não integra com o site e tem a marca errada). O Mercado Pago Checkout Pro foi escolhido porque o dono já usa Mercado Pago e ele cobre PIX, cartão e boleto sem a loja tocar em dados de cartão.

## O que falta para ligar (passo a passo)

Tudo abaixo precisa da conta do dono. Nada disso foi feito em nome dele.

1. **Conta Cloudflare** (gratuita) em <https://dash.cloudflare.com/sign-up>.
2. No computador, dentro desta pasta:
   ```
   npx wrangler@4 login
   npx wrangler@4 d1 create ptf-loja
   ```
   Copie o `database_id` mostrado para `wrangler.toml`.
3. Crie as tabelas e o catálogo: `npx wrangler@4 d1 migrations apply ptf-loja --remote`
4. **Mercado Pago — credenciais de TESTE** (Seu negócio → Configurações → Credenciais → Credenciais de teste) e cadastre os segredos:
   ```
   npx wrangler@4 secret put MP_ACCESS_TOKEN        (Access Token de teste, começa com TEST-)
   npx wrangler@4 secret put ADMIN_PASSWORD         (senha forte, só sua)
   npx wrangler@4 secret put SESSION_SECRET         (texto aleatório longo)
   ```
5. Publique: `npx wrangler@4 deploy`. Anote a URL (`https://ptf-loja.<subdominio>.workers.dev`) e coloque em `API_URL` no `wrangler.toml` e em `store.api_url` no `config.yaml` do site.
6. **Webhook**: no painel do Mercado Pago → Suas integrações → Webhooks → modo de teste, URL `https://ptf-loja.<subdominio>.workers.dev/api/webhooks/mercadopago`, evento **Pagamentos**. Copie a **assinatura secreta** e rode `npx wrangler@4 secret put MP_WEBHOOK_SECRET`. Com a chave certa, o aviso é aceito pela assinatura. Sem ela (ou com a chave desatualizada), o aviso ainda é processado, porque o status é sempre consultado na API do Mercado Pago com o nosso token; para exigir a assinatura, defina a variável `MP_WEBHOOK_ESTRITO=1`.
7. **E-mail (Brevo, conta já existente)**: verifique o remetente `loja@portrasdofocinho.com` (ou outro do domínio) em Brevo → Remetentes e domínios, crie uma chave de API v3 e rode `npx wrangler@4 secret put BREVO_API_KEY`. Preencha `EMAIL_REMETENTE` no `wrangler.toml`. Sem isso, os e-mails ficam registrados como “sem_credencial” na aba E-mails do painel.
8. Faça um **pedido de teste no sandbox** com um usuário de teste comprador do Mercado Pago e cartões de teste (<https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/additional-content/your-integrations/test/cards>): PIX, cartão aprovado, cartão recusado, cancelamento e reembolso. Confira cada pedido em `/gestao`.
9. Só depois: aprove as artes no painel, ative os modelos, abra a pré-venda (Configurações), troque `MP_ACCESS_TOKEN` pelo token de **produção**, mude `MP_AMBIENTE` para `producao` e cadastre o webhook de produção.
10. Opcional: `GITHUB_TOKEN` (token fino com permissão *Actions: write* só neste repositório) para o botão “Publicar site agora”.

## Testes locais (sem conta, sem cobrança)

```
node --test test/api.test.js           # 25 testes do fluxo completo com simulador do Mercado Pago
node test/servidor-local.js            # site + API + simulador em http://localhost:8787 (painel: /gestao, senha demo-local)
```

Para o servidor local, gere o site apontando para ele: `PTF_API_URL=http://localhost:8787 python build.py --preview`.
Os testes usam SQLite do Node no lugar do D1 e um **simulador** do Mercado Pago: provam a lógica da loja, mas não substituem o teste no sandbox real (passo 8).

## Rotas

| Rota | Uso |
|---|---|
| `GET /api/catalogo` | preços, disponibilidade por variação, afiliados ativos |
| `POST /api/checkout` | cria pedido (preço vem do banco) e preferência no Mercado Pago; idempotente |
| `POST /api/webhooks/mercadopago` | única forma de confirmar pagamento; assinatura obrigatória; idempotente |
| `GET /api/pedidos/:codigo?t=` | acompanhamento |
| `POST /api/pedidos/:codigo/cancelar` | cancelamento / reembolso pelo cliente |
| `POST /api/pedidos/reenviar` | reenvia o link do pedido para o e-mail da compra |
| `POST /api/fila` | fila de espera gratuita por variação |
| `POST /api/metricas` | contadores sem dado pessoal |
| `/gestao` e `/api/admin/*` | painel (senha + cookie HttpOnly, SameSite=Strict, bloqueio após 5 erros) |
