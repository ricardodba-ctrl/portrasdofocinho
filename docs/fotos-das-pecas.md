# Fotos reais das peças: roteiro e como publicar

As páginas de produto mostram hoje mockups ilustrativos. Foto real vende peça de R$ 125 a R$ 459 e reduz troca por "achei diferente". Quando uma cor ganha foto, a foto **substitui os mockups daquela cor** automaticamente, com a legenda "Foto real". As cores sem foto continuam com o mockup.

## Como publicar

1. Salve as fotos em `static/colecao/<id-da-peça>/fotos/`.
2. Nome do arquivo: `<cor>-<número>.jpg`. Exemplo: `static/colecao/cam-patas-horizonte/fotos/cru-1.jpg`. A ordem do número é a ordem na galeria; a foto 1 vira a capa.
3. Formato: vertical 4:5, **1600 × 2000 px**, JPG qualidade 80, **até 400 KB**. O verificador do site avisa quando uma foto passa de 600 KB.
4. Me avise, ou faça um commit com as fotos: o site publica sozinho.

## O que fotografar (por cor)

| Nº | Foto | Por quê |
|---|---|---|
| 1 | Peça vestida, frente, corpo inteiro ou da cintura para cima | Capa: mostra caimento e tamanho real |
| 2 | Costas vestida (camisetas e moletons com arte nas costas) | A arte principal de várias peças fica nas costas |
| 3 | Detalhe de perto: bordado, estampa e textura da malha | Prova de qualidade, principalmente na linha premium |
| 4 | Em uso com o pet: passeio, rua, parque | É o que a marca vende: a vida com o animal |
| 5 | Peça dobrada ou estendida em fundo neutro | Mostra a cor sem filtro de luz |
| 6 (só Patas) | Etiqueta numerada, caixa de presente e cartão | A edição de 100 peças precisa ser vista para valer o preço |

Bonés: 1 de frente na cabeça, 2 lateral, 3 detalhe do bordado, 4 em uso.

**Como fotografar com celular:** luz natural de janela ou sombra aberta (sem sol direto), fundo liso claro ou parede neutra, celular na altura do peito, modo retrato desligado para não borrar a peça. Mesma luz e enquadramento em todas as cores de um modelo. Cor fiel vale mais que filtro bonito: o cliente reclama quando a peça chega diferente.

**Pessoas e pets nas fotos:** peça autorização por escrito de quem aparecer, inclusive para uso em anúncios. Não use foto de banco de imagem como se fosse da peça, nem foto gerada por IA como "foto real".

## Prioridade

1. **Patas que Transformam** (4 modelos, 8 cores): é a coleção mais cara e a que vai ser lançada para a lista.
2. **Pet Lover em destaque**: Camiseta Focinho, Camiseta Orelhas, Boné Orelhas (o produto mais visto na loja).
3. O restante da Pet Lover.

## Pastas e cores de cada peça

| Peça | Pasta | Cores (nome do arquivo) |
|---|---|---|
| Camiseta Horizonte | `cam-patas-horizonte` | `cru`, `floresta` |
| Camiseta Recomeço | `cam-patas-recomeco` | `vinho`, `cru` |
| Moletom Patas que Transformam | `mol-patas-transformam` | `floresta`, `vinho` |
| Boné Selo Patas | `bone-patas-selo` | `floresta`, `cru` |
| Camiseta Focinho | `cam-focinho` | `off-white`, `preto`, `areia` |
| Camiseta Orelhas | `cam-orelhas` | `preto`, `off-white` |
| Camiseta Chegar em Casa | `cam-chegar-em-casa` | `off-white`, `areia` |
| Camiseta Quem tem, entende. | `cam-quem-tem-entende` | `areia`, `preto` |
| Camiseta Linguagem do Afeto | `cam-linguagem-do-afeto` | `preto`, `chumbo` |
| Moletom Pet Lover | `mol-pet-lover` | `preto`, `areia`, `oliva` |
| Moletom Orelhas | `mol-orelhas` | `chumbo`, `off-white` |
| Moletom Lar | `mol-lar` | `preto`, `oliva` |
| Boné Focinho | `bone-focinho` | `preto`, `areia`, `oliva` |
| Boné Pet Lover | `bone-pet-lover` | `off-white`, `preto` |
| Boné Orelhas | `bone-orelhas` | `chumbo`, `areia` |

Exemplo completo para a Camiseta Horizonte na cor cru: `static/colecao/cam-patas-horizonte/fotos/cru-1.jpg` (frente vestida), `cru-2.jpg` (costas), `cru-3.jpg` (bordado), `cru-4.jpg` (com o pet), `cru-5.jpg` (dobrada), `cru-6.jpg` (caixa e etiqueta).
