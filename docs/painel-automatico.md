# Painel do ecossistema: deixar tudo automático

O painel fica em `https://ptf-loja.ptf-loja-api.workers.dev/gestao`, aba **Ecossistema**.

| Bloco | Como atualiza |
|---|---|
| Visitas, origens, cliques, inscrições | Automático (contagem própria do site) |
| Loja (vendas, funil) | Automático |
| YouTube | Automático (feed público; inscritos aproximados) |
| Gasto do Google Ads | Automático, de hora em hora |
| Instagram e Facebook | Automático depois do passo 2; até lá, à mão na própria aba |

## 1. Google Ads (já ligado em 04/12/2026)

O script **PTF - painel da loja** roda **de hora em hora** dentro do Google Ads (Ferramentas > Ações em massa > Scripts) e envia gasto, cliques e impressões das campanhas com nome começando por **PTF**. As outras campanhas da conta não saem do Google Ads.

Não há token colado: na primeira execução o script criou a própria chave, guardou no seu Google Drive (arquivo `ptf-painel-google-ads.chave`) e se registrou na loja, que guarda só o hash. Se um dia precisar reconectar (por exemplo, se apagar esse arquivo), clique em **Conectar Google Ads** na aba Ecossistema e rode o script em até 30 minutos.

## 2. Instagram e Facebook (uma vez, uns 10 minutos)

A Meta só libera os números por um token de acesso, que precisa ser criado por você.

1. Entre em **developers.facebook.com** com a conta que administra a página e crie um app do tipo **Empresa**, com o nome "PTF painel".
2. Em **Ferramentas > Explorador da Graph API**, escolha o app, clique em **Gerar token** e marque as permissões `pages_show_list`, `pages_read_engagement`, `read_insights`, `instagram_basic` e `instagram_manage_insights`.
3. Troque por um token de página que não expira: no Explorador, consulte `me/accounts`, copie o `access_token` da página **Por Trás do Focinho** e, no **Depurador de token de acesso**, clique em **Estender token de acesso**.
4. No computador, dentro da pasta `loja-api`, rode o comando abaixo e cole o token quando ele pedir:

```powershell
npx wrangler@4 secret put META_TOKEN
```

Pronto: em até 3 horas o painel passa a mostrar seguidores, publicações, curtidas e comentários sozinho.

## 3. Opcional: YouTube com números exatos

O painel já mostra os vídeos e as visualizações. Para o número exato de inscritos, crie uma chave da **YouTube Data API v3** no Google Cloud (restrita a essa API) e rode `npx wrangler@4 secret put YOUTUBE_API_KEY`.
