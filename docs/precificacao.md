# Precificação das coleções Pet Lover e Patas que Transformam

Gerado por `tools/precificacao.py` a partir de `data/pricing.yaml`. **Custos de peça, aplicação e embalagem são estimativas ainda não cotadas**: troque pelos valores dos fornecedores e rode o script de novo.

## Fórmula

`preço = custos fixos da peça × (1 + margem sobre o custo) ÷ (1 − taxas sobre a venda)`, arredondado para cima em ,90.

- Taxa de pagamento média: 50,0% em PIX a 1,0% e o resto no cartão a 5,0% (Mercado Pago, recebimento na hora).
- Imposto sobre a venda: 4,0% (Simples, faixa inicial; confirmar com o contador).
- Reserva para trocas e defeitos: 3,0%.
- Margem sobre o custo: 100,0% (decisão do dono em 03/12/2026). Depois de pagar taxas, imposto e trocas, cada peça deixa de sobra pelo menos o próprio custo (paga anúncio, fotos, amostras, estrutura e lucro).
- Frete: o cliente paga o frete do checkout; a loja ainda absorve a parte indicada por peça (frete subsidiado).
- Patas que Transformam (premium): peça e embalagem premium; a doação por peça entra no preço sem margem (a loja não lucra sobre a doação).

## Resumo

| Modelo | Custo fixo | Preço calculado | Preço sugerido | Sobra por peça | Sobre o custo | Sobre o preço |
|---|---:|---:|---:|---:|---:|---:|
| Camiseta Focinho | R$ 56,50 | R$ 125,53 | **R$ 125,90** | R$ 56,83 | 100,6% | 45,1% |
| Camiseta Orelhas | R$ 50,50 | R$ 112,20 | **R$ 112,90** | R$ 51,13 | 101,2% | 45,3% |
| Camiseta Chegar em Casa | R$ 64,50 | R$ 143,31 | **R$ 143,90** | R$ 65,03 | 100,8% | 45,2% |
| Camiseta Quem tem, entende. | R$ 55,50 | R$ 123,31 | **R$ 123,90** | R$ 56,03 | 101,0% | 45,2% |
| Camiseta Linguagem do Afeto | R$ 61,50 | R$ 136,64 | **R$ 136,90** | R$ 61,73 | 100,4% | 45,1% |
| Moletom Pet Lover | R$ 106,50 | R$ 236,63 | **R$ 236,90** | R$ 106,75 | 100,2% | 45,1% |
| Moletom Orelhas | R$ 115,50 | R$ 256,62 | **R$ 256,90** | R$ 115,75 | 100,2% | 45,1% |
| Moletom Lar | R$ 115,50 | R$ 256,62 | **R$ 256,90** | R$ 115,75 | 100,2% | 45,1% |
| Boné Focinho | R$ 43,00 | R$ 95,54 | **R$ 95,90** | R$ 43,32 | 100,8% | 45,2% |
| Boné Pet Lover | R$ 53,00 | R$ 117,76 | **R$ 117,90** | R$ 53,13 | 100,2% | 45,1% |
| Boné Orelhas | R$ 43,00 | R$ 95,54 | **R$ 95,90** | R$ 43,32 | 100,8% | 45,2% |
| Camiseta Horizonte | R$ 124,00 | R$ 253,29 | **R$ 253,90** | R$ 104,55 | 100,5% | 41,2% |
| Camiseta Recomeço | R$ 122,00 | R$ 248,85 | **R$ 248,90** | R$ 102,05 | 100,0% | 41,0% |
| Moletom Patas que Transformam | R$ 224,00 | R$ 458,81 | **R$ 458,90** | R$ 189,08 | 100,0% | 41,2% |
| Boné Selo Patas | R$ 89,00 | R$ 181,08 | **R$ 181,90** | R$ 74,74 | 101,0% | 41,1% |

Comparação com o mercado (pesquisa da Coleção 01, 25/11/2026): básicas premium de algodão pima custam cerca de R$ 119,90 e camisetas texturizadas premium R$ 139,90. A pesquisa sugeria R$ 129 a 139 para camisetas bordadas. Com margem de 100% sobre o custo, os preços ficam acima dessa faixa; vale medir a aceitação na fila de espera e na pré-venda.

## Cálculo por modelo

### Camiseta Focinho

| Item | Valor |
|---|---:|
| Peça lisa (camiseta) | R$ 30,00 |
| Aplicação: bordado pequeno | R$ 9,00 |
| Aplicação: silk pequeno | R$ 6,00 |
| Embalagem, etiqueta e cartão | R$ 3,50 |
| Frete subsidiado pela loja | R$ 8,00 |
| **Custo fixo da peça** | **R$ 56,50** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 125,90 |
| Taxas em reais | R$ 12,57 |
| Sobra por peça | R$ 56,83 (100,6% do custo, 45,1% do preço) |

### Camiseta Orelhas

| Item | Valor |
|---|---:|
| Peça lisa (camiseta) | R$ 30,00 |
| Aplicação: bordado pequeno | R$ 9,00 |
| Embalagem, etiqueta e cartão | R$ 3,50 |
| Frete subsidiado pela loja | R$ 8,00 |
| **Custo fixo da peça** | **R$ 50,50** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 112,90 |
| Taxas em reais | R$ 11,27 |
| Sobra por peça | R$ 51,13 (101,2% do custo, 45,3% do preço) |

### Camiseta Chegar em Casa

| Item | Valor |
|---|---:|
| Peça lisa (camiseta) | R$ 30,00 |
| Aplicação: bordado pequeno | R$ 9,00 |
| Aplicação: silk grande | R$ 14,00 |
| Embalagem, etiqueta e cartão | R$ 3,50 |
| Frete subsidiado pela loja | R$ 8,00 |
| **Custo fixo da peça** | **R$ 64,50** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 143,90 |
| Taxas em reais | R$ 14,37 |
| Sobra por peça | R$ 65,03 (100,8% do custo, 45,2% do preço) |

### Camiseta Quem tem, entende.

| Item | Valor |
|---|---:|
| Peça lisa (camiseta) | R$ 30,00 |
| Aplicação: silk grande | R$ 14,00 |
| Embalagem, etiqueta e cartão | R$ 3,50 |
| Frete subsidiado pela loja | R$ 8,00 |
| **Custo fixo da peça** | **R$ 55,50** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 123,90 |
| Taxas em reais | R$ 12,37 |
| Sobra por peça | R$ 56,03 (101,0% do custo, 45,2% do preço) |

### Camiseta Linguagem do Afeto

| Item | Valor |
|---|---:|
| Peça lisa (camiseta) | R$ 30,00 |
| Aplicação: silk pequeno | R$ 6,00 |
| Aplicação: silk grande | R$ 14,00 |
| Embalagem, etiqueta e cartão | R$ 3,50 |
| Frete subsidiado pela loja | R$ 8,00 |
| **Custo fixo da peça** | **R$ 61,50** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 136,90 |
| Taxas em reais | R$ 13,67 |
| Sobra por peça | R$ 61,73 (100,4% do custo, 45,1% do preço) |

### Moletom Pet Lover

| Item | Valor |
|---|---:|
| Peça lisa (moletom) | R$ 78,00 |
| Aplicação: bordado medio | R$ 14,00 |
| Embalagem, etiqueta e cartão | R$ 4,50 |
| Frete subsidiado pela loja | R$ 10,00 |
| **Custo fixo da peça** | **R$ 106,50** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 236,90 |
| Taxas em reais | R$ 23,65 |
| Sobra por peça | R$ 106,75 (100,2% do custo, 45,1% do preço) |

### Moletom Orelhas

| Item | Valor |
|---|---:|
| Peça lisa (moletom) | R$ 78,00 |
| Aplicação: bordado pequeno | R$ 9,00 |
| Aplicação: silk grande | R$ 14,00 |
| Embalagem, etiqueta e cartão | R$ 4,50 |
| Frete subsidiado pela loja | R$ 10,00 |
| **Custo fixo da peça** | **R$ 115,50** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 256,90 |
| Taxas em reais | R$ 25,65 |
| Sobra por peça | R$ 115,75 (100,2% do custo, 45,1% do preço) |

### Moletom Lar

| Item | Valor |
|---|---:|
| Peça lisa (moletom) | R$ 78,00 |
| Aplicação: bordado pequeno | R$ 9,00 |
| Aplicação: silk grande | R$ 14,00 |
| Embalagem, etiqueta e cartão | R$ 4,50 |
| Frete subsidiado pela loja | R$ 10,00 |
| **Custo fixo da peça** | **R$ 115,50** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 256,90 |
| Taxas em reais | R$ 25,65 |
| Sobra por peça | R$ 115,75 (100,2% do custo, 45,1% do preço) |

### Boné Focinho

| Item | Valor |
|---|---:|
| Peça lisa (bone) | R$ 22,00 |
| Aplicação: bordado pequeno | R$ 9,00 |
| Embalagem, etiqueta e cartão | R$ 4,00 |
| Frete subsidiado pela loja | R$ 8,00 |
| **Custo fixo da peça** | **R$ 43,00** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 95,90 |
| Taxas em reais | R$ 9,58 |
| Sobra por peça | R$ 43,32 (100,8% do custo, 45,2% do preço) |

### Boné Pet Lover

| Item | Valor |
|---|---:|
| Peça lisa (bone) | R$ 22,00 |
| Aplicação: bordado medio | R$ 14,00 |
| Aplicação: bordado lateral | R$ 5,00 |
| Embalagem, etiqueta e cartão | R$ 4,00 |
| Frete subsidiado pela loja | R$ 8,00 |
| **Custo fixo da peça** | **R$ 53,00** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 117,90 |
| Taxas em reais | R$ 11,77 |
| Sobra por peça | R$ 53,13 (100,2% do custo, 45,1% do preço) |

### Boné Orelhas

| Item | Valor |
|---|---:|
| Peça lisa (bone) | R$ 22,00 |
| Aplicação: bordado pequeno | R$ 9,00 |
| Embalagem, etiqueta e cartão | R$ 4,00 |
| Frete subsidiado pela loja | R$ 8,00 |
| **Custo fixo da peça** | **R$ 43,00** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 95,90 |
| Taxas em reais | R$ 9,58 |
| Sobra por peça | R$ 43,32 (100,8% do custo, 45,2% do preço) |

### Camiseta Horizonte

| Item | Valor |
|---|---:|
| Peça lisa premium (camiseta) | R$ 45,00 |
| Aplicação: bordado 2cores pequeno | R$ 14,00 |
| Aplicação: silk 2cores grande | R$ 22,00 |
| Aplicação: etiqueta numerada | R$ 3,00 |
| Caixa de presente e cartão numerado | R$ 12,00 |
| Frete subsidiado pela loja | R$ 8,00 |
| Doação Patas que Transformam (sem margem) | R$ 20,00 |
| **Custo fixo da peça** | **R$ 124,00** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 253,90 |
| Taxas em reais | R$ 25,35 |
| Sobra por peça | R$ 104,55 (100,5% do custo, 41,2% do preço) |

### Camiseta Recomeço

| Item | Valor |
|---|---:|
| Peça lisa premium (camiseta) | R$ 45,00 |
| Aplicação: bordado 2cores medio | R$ 20,00 |
| Aplicação: silk grande | R$ 14,00 |
| Aplicação: etiqueta numerada | R$ 3,00 |
| Caixa de presente e cartão numerado | R$ 12,00 |
| Frete subsidiado pela loja | R$ 8,00 |
| Doação Patas que Transformam (sem margem) | R$ 20,00 |
| **Custo fixo da peça** | **R$ 122,00** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 248,90 |
| Taxas em reais | R$ 24,85 |
| Sobra por peça | R$ 102,05 (100,0% do custo, 41,0% do preço) |

### Moletom Patas que Transformam

| Item | Valor |
|---|---:|
| Peça lisa premium (moletom) | R$ 120,00 |
| Aplicação: bordado 2cores medio | R$ 20,00 |
| Aplicação: silk 2cores grande | R$ 22,00 |
| Aplicação: etiqueta numerada | R$ 3,00 |
| Caixa de presente e cartão numerado | R$ 14,00 |
| Frete subsidiado pela loja | R$ 10,00 |
| Doação Patas que Transformam (sem margem) | R$ 35,00 |
| **Custo fixo da peça** | **R$ 224,00** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 458,90 |
| Taxas em reais | R$ 45,82 |
| Sobra por peça | R$ 189,08 (100,0% do custo, 41,2% do preço) |

### Boné Selo Patas

| Item | Valor |
|---|---:|
| Peça lisa premium (bone) | R$ 35,00 |
| Aplicação: bordado 2cores pequeno | R$ 14,00 |
| Aplicação: bordado lateral | R$ 5,00 |
| Aplicação: etiqueta numerada | R$ 3,00 |
| Caixa de presente e cartão numerado | R$ 9,00 |
| Frete subsidiado pela loja | R$ 8,00 |
| Doação Patas que Transformam (sem margem) | R$ 15,00 |
| **Custo fixo da peça** | **R$ 89,00** |
| Taxas sobre a venda (pagamento 3,0% + imposto + trocas) | 10,0% |
| Preço sugerido | R$ 181,90 |
| Taxas em reais | R$ 18,16 |
| Sobra por peça | R$ 74,74 (101,0% do custo, 41,1% do preço) |

