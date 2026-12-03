# Por Trás do Focinho: marketplace de achadinhos e loja oficial

Relatório de 03/12/2026. Branch `loja-marketplace` (não publicada: o site no ar continua o mesmo até o merge em `main`).

**Legenda:** ✅ CONCLUÍDO E TESTADO · ⚙️ IMPLEMENTADO, AGUARDANDO CONFIGURAÇÃO · 👀 AGUARDANDO SUA APROVAÇÃO · ⏳ PENDENTE

## 1. Auditoria: o que existia

| Item | Situação encontrada |
|---|---|
| Domínio | `portrasdofocinho.com` no ar (HTTP 200). **`portrasdofocinho.com.br` e `www.portrasdofocinho.com` não respondem**: vale registrar o .com.br e apontar o www. |
| Tecnologia | Site estático em Python (`build.py` + Jinja + Markdown), GitHub Pages, build diário às 06:17 para soltar artigos agendados. |
| Conteúdo | 31 artigos publicados (mais agendados), 20 páginas, 9 categorias do blog, mídia kit, Natal do Focinho, Patas que Transformam. |
| SEO | Sitemap, robots, RSS, canonical, Open Graph, schema.org (Article, FAQ, Breadcrumb, Organization, WebSite). Search Console sem a meta de verificação preenchida. |
| Medição | GA4 `G-N0LKGNWRCN` com Consent Mode v2 (LGPD). Eventos: affiliate_click, generate_lead, article_complete, share, search, video_start. |
| Afiliados | 21 links Mercado Livre `meli.la` + tag Amazon `portrasdofoci-20`. ID do programa de afiliados ML, Petlove e Cobasi vazios no config. |
| Newsletter | Brevo com guia grátis, funcionando. |
| AdSense | Não configurado (sem client_id). |
| Painel Decap (`/admin`) | **Não funciona**: `static/admin/config.yml` ainda aponta para `SEU-USUARIO/portrasdofocinho` e não há OAuth configurado. |
| Loja | Nuvemshop "patasemfoco" com produtos de exemplo e 0 vendas; o site já mostrava "lista de espera". |
| Avisos do build | 4 atalhos `[[leia:...]]` apontam para artigos ainda agendados (somem quando eles forem publicados). |

**Backup antes das mudanças:** tag `backup/antes-da-loja-2026-12-03` (local, no commit `a0b614c`) e o arquivo `C:\Users\LENOVO\ptf-loja-backup-2026-12-03.zip`. A lista de URLs e de links de afiliado de antes está em `docs/urls-antes-da-loja.txt` e `docs/links-afiliados-antes.txt`.

## 2. O que mudou no site

| Página / recurso | O que mudou | Status |
|---|---|---|
| Cabeçalho (todas as páginas) | Logo, busca grande "O que seu pet precisa hoje?" (artigos, produtos, achadinhos e categorias), Minha conta, Carrinho com contador; barra com Categorias, Achadinhos, Ofertas, Nossa coleção, Blog, Natal, Patas que Transformam e Vídeos. No celular a barra rola de lado. | ✅ |
| Home `/` | 10 categorias com ícones, banner da coleção (com selo, frase, botão e o prazo de até 30 dias), Achadinhos do momento, vitrine Original, Para cachorros, Para gatos, Ofertas (só aparece se houver desconto conferido), Novidades, Recomendados pela redação, posts do blog, Patas que Transformam, newsletter e vídeos. Só o título da home mudou no SEO. | ✅ |
| `/achadinhos/` (mesma URL) | Ganhou as categorias e a vitrine de destaques no topo; texto e blocos antigos mantidos. | ✅ |
| `/achadinhos/<categoria>/` (10 novas) | Cachorros, Gatos, Alimentação, Brinquedos, Camas e conforto, Passeio, Higiene, Acessórios, Tecnologia pet, Moda pet. Com schema CollectionPage. | ✅ |
| `/ofertas/` | Mostra só achadinhos com desconto real e preço conferido nos últimos 7 dias. Hoje está vazia de propósito (nenhum preço conferido) e mostra os destaques. | ✅ |
| `/categorias/`, `/blog/` | Hubs novos. As 9 categorias do blog saíram do menu do topo e ficam em Blog, Categorias e rodapé; as URLs não mudaram. | ✅ |
| `/colecao/` e `/colecao/<modelo>/` | Vitrine e página de produto com cor, tamanho, quantidade, fotos frente e costas, disponibilidade, pré-venda e fila de espera. **No site publicado aparece só "chegando"** até você aprovar as artes. | 👀 |
| `/carrinho/`, `/finalizar/`, `/pedido/`, `/minha-conta/` | Carrinho, dados do comprador com preenchimento automático pelo CEP, aceite da pré-venda **antes** de pagar, acompanhamento com etapas, cancelamento e reembolso, recuperação do link por e-mail. Todas com `noindex` e fora do sitemap. | ⚙️ |
| Artigos | Vitrine de achadinhos **depois** do texto (nunca no meio). Artigos de saúde ficam sem vitrine. Títulos, descrições, canonical e schema dos 31 artigos idênticos aos de antes. | ✅ |
| Páginas de confiança | Novas: Como funciona a pré-venda, Entrega e prazos, Trocas/devoluções/reembolso (CDC art. 49 e 26), Perguntas frequentes. Atualizadas: Privacidade (dados da loja, base legal LGPD, prazos de guarda, Mercado Pago, Meta Pixel desligado) e Termos (compras e Decreto 7.962). Rodapé com coluna Loja. Nenhum depoimento, avaliação ou selo foi criado. | ✅ |
| WhatsApp, CNPJ e razão social | Campos prontos em `config.yaml` (`store.whatsapp`, `store.cnpj`, `store.razao_social`); aparecem no rodapé quando preenchidos. **CNPJ é exigência legal para vender online.** | ⏳ |

## 3. Funcionalidades novas (API da loja, pasta `loja-api/`)

**Escolha técnica:** Cloudflare Workers + D1, gratuito no volume atual, sem servidor e sem trocar o site. Detalhes em `loja-api/README.md`.

| Funcionalidade | Status |
|---|---|
| Pedidos no banco com itens, variações, total, custo, status, histórico e atribuição (UTMs, página de entrada, último artigo lido) | ✅ (testado com SQLite local) |
| Preço sempre calculado no servidor; o valor enviado pelo navegador é ignorado | ✅ |
| Idempotência: reenviar o checkout devolve o mesmo pedido, sem nova cobrança | ✅ |
| Mercado Pago Checkout Pro (PIX, cartão e outros meios) | ⚙️ falta credencial de teste |
| Confirmação **só pelo webhook**, com assinatura HMAC, rejeição de notificação antiga, consulta do pagamento na API e conferência do valor | ✅ com simulador / ⚙️ no real |
| Webhook repetido ignorado (idempotente) | ✅ |
| Cancelamento antes do pagamento; reembolso pelo Mercado Pago antes da produção; cliente não cancela sozinho depois que a produção começou | ✅ com simulador |
| Pedidos não pagos expiram em 4 dias (cron diário) | ✅ |
| Lote de pré-venda com limite por variação, pronta entrega com baixa de estoque | ✅ |
| E-mails: pedido recebido, pagamento confirmado, produção, envio com rastreio, entrega, cancelamento, reembolso, fila, reenvio de link. Sem chave fica registrado como "sem_credencial", nunca como enviado | ⚙️ falta BREVO_API_KEY e remetente |
| Fila de espera gratuita por variação, sem duplicidade, separada da pré-venda, com aviso disparado pelo painel | ✅ |
| Painel único `/gestao`: indicadores (vendas, faturamento, ticket médio, margem estimada, conversão, funil, mais vendidos, mais acessados, cliques em afiliados), pedidos (detalhe, status, rastreio, cancelar/reembolsar, reconsultar pagamento, exportar CSV), produtos próprios (preço, custo, margem, prazo, aprovado, à venda, destaque, estoque e lote por variação), afiliados (cadastro, foto, preço conferido, preço antigo só se maior, nota só com fonte, comissão, categoria, destaque, ativar/desativar), fila, e-mails, configurações (frete, pré-venda aberta) | ✅ local / ⚙️ deploy |
| Segurança do painel: senha em segredo, cookie HttpOnly + Secure + SameSite=Strict, bloqueio após 5 erros em 15 min, proteção CSRF, CSP, CPF mascarado na listagem, token do cliente nunca exposto | ✅ |
| Afiliados editados no painel entram no site no build seguinte (ou pelo botão "Publicar site agora") | ⚙️ falta `store.api_url` e, para o botão, GITHUB_TOKEN |
| Frete | ⚙️ valor fixo provisório de R$ 19,90 (editável no painel). Cálculo por CEP precisa de token do Melhor Envio ou contrato com os Correios. |

## 4. Rastreamento

| Item | Status |
|---|---|
| GA4: view_item, add_to_cart, remove_from_cart, view_cart, begin_checkout, add_payment_info, purchase (só quando o banco diz que o Mercado Pago confirmou, uma vez por pedido), click_oferta + select_item (achadinhos, com o nome da vitrine), select_promotion (banner), join_waitlist + generate_lead | ✅ implementado (ver no DebugView após publicar) |
| UTMs: primeira e última origem guardadas no navegador e gravadas no pedido e na fila; links de afiliado nunca alterados | ✅ |
| Contadores próprios sem dado pessoal (visualizações, cliques, carrinho, checkout) para o painel | ✅ |
| Meta Pixel (ViewContent, AddToCart, InitiateCheckout, Purchase, Lead), só com consentimento | ⚙️ **desligado de propósito**: a conta Meta está bloqueada. Preencher `analytics.meta_pixel_id` só depois de recuperá-la. Nada foi automatizado na Meta. |

## 5. Coleção PET LOVER: situação

11 modelos: 5 camisetas (Focinho, Orelhas, Chegar em Casa, Quem tem entende, Linguagem do Afeto), 3 moletons (Pet Lover, Orelhas, Lar) e 3 bonés (Focinho, Pet Lover, Orelhas). A direção segue a pesquisa da Coleção 01: frente discreta, costas com história, uma cor de tinta, nada infantil.

- 38 artes vetoriais (versões para malha clara e escura) e 48 mockups (frente e costas, ou frente e lateral nos bonés) em `static/colecao/`. Para gerar de novo: `node tools/colecao/gerar.mjs`.
- **Quadro de aprovação:** `docs/colecao-aprovacao.html`. Abra no navegador e marque para cada modelo: Aprovar, Alterar, Refazer ou Descartar. 👀
- Pontos para você decidir:
  1. Boné Pet Lover: com as regras de bordado (traço de 2,5 mm), o texto espaçado não cabe em 9 cm; foi desenhado com 11,5 cm. A alternativa é manter 9 cm e deixar a bordadeira aprovar espaços menores.
  2. Costas do moletom Pet Lover (focinho de 4 cm) e lateral dos bonés Focinho e Orelhas (mini focinho de 2,5 cm) são opcionais e não estavam na ficha técnica.
  3. Costas da camiseta Focinho: a linha "POR TRÁS DO FOCINHO" fica no limite de 1,2 mm com 8 cm. Confirmar com a estamparia ou subir para 9 cm.
  4. Os textos ainda são fonte e precisam virar curva no arquivo final. O arquivo de máquina de bordado (DST/PES) precisa de um digitalizador profissional.
- Nenhum arquivo final de produção foi liberado e nenhuma estampa foi publicada: no site publicado a arte não aprovada nem é copiada (o build remove e a verificação automática bloqueia).
- Para liberar um modelo: `aprovado: true` em `data/collection.yaml` (site) e "Arte aprovada" + "À venda" no painel (banco).

## 6. Preços (calculados a partir dos custos)

Cálculo completo em `docs/precificacao.md` (gerado por `tools/precificacao.py` a partir de `data/pricing.yaml`).
Fórmula (margem de 100% sobre o custo, decisão do dono em 03/12/2026): `preço = custo fixo da peça × 2 ÷ (1 − taxas sobre a venda)`, arredondado para ,90. Depois de pagar Mercado Pago (média PIX 0,99% e cartão 4,98%), imposto de 4% (Simples, a confirmar com o contador) e 3% para trocas, sobra por peça pelo menos o próprio custo. O custo inclui peça, aplicação, embalagem e frete subsidiado.

| Modelo | Custo | Preço sugerido |
|---|---:|---:|
| Camiseta Orelhas | R$ 50,50 | R$ 112,90 |
| Camiseta Quem tem, entende. | R$ 55,50 | R$ 123,90 |
| Camiseta Focinho | R$ 56,50 | R$ 125,90 |
| Camiseta Linguagem do Afeto | R$ 61,50 | R$ 136,90 |
| Camiseta Chegar em Casa | R$ 64,50 | R$ 143,90 |
| Moletom Pet Lover | R$ 106,50 | R$ 236,90 |
| Moletom Orelhas / Lar | R$ 115,50 | R$ 256,90 |
| Boné Focinho / Orelhas | R$ 43,00 | R$ 95,90 |
| Boné Pet Lover | R$ 53,00 | R$ 117,90 |

⚠️ **Os custos de peça, bordado, silk e embalagem são estimativas, não cotações.** Troque pelos valores dos fornecedores em `data/pricing.yaml`, rode `python tools/precificacao.py` e `python tools/gerar_seed.py`, e os preços se atualizam. Com custo cotado mais alto, o preço sobe junto (a margem de 100% é mantida). 👀

## 7. Testes feitos

| Teste | Resultado |
|---|---|
| 25 testes automáticos da API (`node --test loja-api/test/api.test.js`) com SQLite e **simulador** do Mercado Pago: catálogo, CORS, login, força bruta, CSRF, produto não aprovado bloqueado, validação de CPF/endereço/aceites, preço do servidor, frete, idempotência, página de retorno que **não** confirma, webhook inválido/antigo recusado, PIX aprovado, webhook repetido, cartão recusado, valor divergente, transições de status, rastreio obrigatório, cancelamento, reembolso, limite do lote, pronta entrega, falha do Mercado Pago, fila, métricas, regras de afiliados, expiração, reenvio do link | ✅ 25 de 25 |
| Fluxo completo no navegador (servidor local + simulador): produto → cor/tamanho → carrinho → dados → aceite da pré-venda → "pagamento" PIX simulado → página do pedido "Aguardando" → webhook → "Pagamento confirmado" → evento purchase uma única vez → pedido, histórico, eventos e e-mails no painel | ✅ |
| Fila de espera no navegador (variação esgotada) | ✅ |
| Celular (375 px): home, produto e menu sem rolagem lateral; menu corrigido durante o teste | ✅ |
| `tools/verificar_site.py`: 64 URLs antigas existem, 21 links de afiliado + tag Amazon intactos, 0 links internos quebrados, páginas da loja com noindex e fora do sitemap, nenhuma arte não aprovada publicada | ✅ |
| Comparação de SEO antes/depois: só o título da home mudou | ✅ |
| PIX e cartão no **sandbox real do Mercado Pago**, webhook real, e-mail real | ⏳ dependem das credenciais (seção 8) |
| Desempenho: sem bibliotecas novas; loja.css 15 KB e loja.js 24 KB; mockups em SVG de até 8 KB; imagens com lazy loading | ✅ |

O deploy do GitHub Actions agora roda os testes da API e a verificação do site **antes** de publicar: se algo crítico falhar, o site não é atualizado.

## 8. O que falta de você (exatamente)

1. **Aprovar as artes** no quadro `docs/colecao-aprovacao.html` e responder aos 4 pontos da seção 5.
2. **Custos reais** (cotações de peça, bordado, silk/DTF e embalagem) e aprovação dos preços.
3. **Conta Cloudflare** (gratuita) e seguir `loja-api/README.md`: criar o banco, publicar a API.
4. **Credenciais de TESTE do Mercado Pago** (Access Token TEST-…) e a **assinatura secreta do webhook**.
5. **Chave de API do Brevo** e um remetente verificado do domínio (ex.: `loja@portrasdofocinho.com`).
6. **CNPJ e razão social** (rodapé, nota fiscal e Mercado Pago), número de **WhatsApp** e confirmação do regime de impostos com o contador.
7. Decidir o **frete** (manter fixo ou gerar token do Melhor Envio).
8. Tabela de medidas, depois das peças-piloto.
9. Meta Pixel só depois de recuperar a conta Meta.
10. Corrigir o Decap CMS (`static/admin/config.yml`) ou usar o painel `/gestao` para afiliados.

## 9. O que está pronto para vender

**Hoje, nada está à venda, de propósito.** O fluxo de compra está pronto e testado com simulador. Para vender de verdade faltam, nesta ordem: aprovação das artes e dos preços (itens 1 e 2), API publicada com credenciais de teste (3 a 5), um teste real no sandbox (PIX, cartão, recusa, reembolso), CNPJ (6) e então a troca para as credenciais de produção. Os achadinhos de afiliados já estão prontos para ir ao ar com o merge desta branch.


## Atualização de 03/12/2026 (tarde)

- ✅ Os 11 modelos da coleção Pet Lover foram **aprovados pelo dono** e publicados no site com os preços de margem de 100%. As compras continuam desligadas (“Loja em configuração”) até a API, as credenciais do Mercado Pago e a ativação no painel.
- ✅ Razão social Aquarela Print e CNPJ 10.267.842/0001-68 no rodapé.
- ⏳ Os 4 pontos de produção do quadro de aprovação seguem as recomendações do quadro (aprovação geral do dono); confirmar com o fornecedor na cotação.
