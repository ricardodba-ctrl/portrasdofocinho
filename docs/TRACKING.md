# Padrão universal de rastreamento — todos os projetos

Versão 1 · 30/11/2026. Vale para Por Trás do Focinho, Altar da Cura, Gráfico Vivo, Tails Decoded, Zodiac Secrets, Guias para famílias e qualquer projeto novo.

Caminho que queremos medir:
**Conteúdo → Origem → Clique → Site/Link → Produto → Venda → Comissão**

## 1. Regras de nomenclatura

- Tudo minúsculo, sem acento, sem espaço. Separador: `_` (underline).
- Um nome por origem. Nunca `YouTube`, `yt` e `youtube` ao mesmo tempo: só `youtube`.
- Todo conteúdo tem um ID rastreável. Todo link de campanha tem um ID único.
- `utm_term` só em anúncio de pesquisa (palavra-chave). Não usar em orgânico.

## 2. Valores permitidos

| Parâmetro | Valores |
|---|---|
| `utm_source` | `youtube`, `instagram`, `tiktok`, `facebook`, `pinterest`, `newsletter`, `whatsapp`, `google`, `site` |
| `utm_medium` | `shorts`, `video`, `community_post`, `bio`, `story`, `reel`, `post`, `email`, `cpc` (pago), `paid_video` (pago), `referral` |
| `utm_campaign` | `<projeto>_<tema>` ex.: `ptf_pata`, `ptf_natal2026`, `adc_oracao_cura`, `gv_ftmo`, `zod_2027` |
| `utm_content` | ID do conteúdo: `yt_<videoId>` (ex.: `yt_nz43qptcukg`), `ig_<data>_<slug>`, `nl_<aaaammdd>` |

Prefixos de projeto: `ptf` Por Trás do Focinho · `adc` Altar da Cura · `gv` Gráfico Vivo · `td` Tails Decoded · `zod` Zodiac Secrets · `gpf` Guias para famílias · `bod` Brasil Orlando Drive.

Pago e orgânico nunca dividem o mesmo `utm_medium`: pago é sempre `cpc` ou `paid_video`.

### Exemplo — descrição/comentário fixado de um Short

```
https://portrasdofocinho.com/artigo/por-que-o-cachorro-coloca-a-pata-em-voce/?utm_source=youtube&utm_medium=shorts&utm_campaign=ptf_pata&utm_content=yt_nz43qptcukg
```

## 3. Eventos GA4 (site portrasdofocinho.com)

| Evento | Quando | Parâmetros | Conversão? |
|---|---|---|---|
| `affiliate_click` | clique em produto afiliado (`data-aff`) | `item_id`, `store`, `link_domain`, `placement`, `page`, `utm_*` da visita | Sim (principal) |
| `outbound_click` | clique em link externo que não é afiliado | `link_domain`, `link_url`, `placement`, `page`, `utm_*` | Não |
| `cta_click` | clique em elemento com `data-cta="<id>"` | `cta_id`, `placement`, `page`, `utm_*` | Não |
| `generate_lead` | inscrição na newsletter enviada | `method` | Sim (principal) |
| `article_complete` | leitor chegou ao fim do artigo | `page` | Não |
| `video_start` | play no vídeo incorporado | `video_id` | Não |
| `search`, `share` | busca interna e compartilhamento | `search_term`, `method` | Não |

`placement` padrão: `product_button`, `product_image`, `home_picks`, `article_body`, `header`, `footer`, `page`.

Não existe evento `purchase` no site: a venda acontece no Mercado Livre/Amazon. A venda é conferida **no painel do afiliado**, nunca simulada no GA4.

### Configuração que precisa ser feita dentro do GA4 (painel)

1. Administrador → Definições personalizadas → criar dimensões de evento: `item_id`, `store`, `placement`, `link_domain`, `cta_id`.
2. Administrador → Eventos → marcar `affiliate_click` e `generate_lead` como eventos principais.
3. Administrador → Fluxos de dados → Configurar tag → Definir tráfego interno → regra `traffic_type = internal`; depois Filtros de dados → ativar o filtro "Internal Traffic".
4. Tráfego interno: abra uma vez `https://portrasdofocinho.com/?ptf_internal=1` em cada navegador/celular seu. Para desfazer: `?ptf_internal=0`.

## 4. Links de afiliado

- Mercado Livre: gerar o link no painel de afiliados escolhendo **etiqueta de rastreamento** por canal (`ptf_site`, `ptf_youtube`, `ptf_instagram`). O painel mostra vendas por etiqueta.
- Amazon: criar IDs de rastreamento adicionais na conta (`portrasdofoci-20` = site; criar um para YouTube). Usar sempre o link gerado pela própria Amazon.
- Não encurtar nem redirecionar links de afiliado por domínio próprio (`/go/`) antes de confirmar nas regras de cada programa. Até lá, o clique é medido no site pelo evento `affiliate_click` e a venda pelo painel do afiliado.

## 5. Registro central

Cada link novo entra na Central de Links (planilha `central-de-links.csv`) com: ID, projeto, canal, conteúdo, produto, plataforma, link original, link rastreável, data, status. Cliques e vendas são atualizados toda segunda-feira a partir do GA4 e dos painéis de afiliados.
