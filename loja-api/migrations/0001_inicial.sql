-- Loja Por Trás do Focinho — banco D1 (SQLite)
-- Valores em centavos (INTEGER) para não ter erro de arredondamento.

CREATE TABLE produtos (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,                 -- camiseta | moletom | bone
  nome TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  preco INTEGER NOT NULL,             -- centavos
  custo INTEGER NOT NULL DEFAULT 0,   -- centavos (peça + aplicação + embalagem + frete subsidiado)
  prevenda INTEGER NOT NULL DEFAULT 1,
  prazo_dias INTEGER NOT NULL DEFAULT 30,
  aprovado INTEGER NOT NULL DEFAULT 0, -- arte aprovada pelo dono
  ativo INTEGER NOT NULL DEFAULT 0,    -- à venda (só vale com aprovado = 1)
  destaque INTEGER NOT NULL DEFAULT 0,
  ordem INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE variantes (
  sku TEXT PRIMARY KEY,               -- <produto>-<cor>-<tamanho>
  produto_id TEXT NOT NULL REFERENCES produtos(id),
  cor TEXT NOT NULL,
  tamanho TEXT NOT NULL,
  estoque INTEGER NOT NULL DEFAULT 0,          -- pronta entrega
  limite_prevenda INTEGER,                     -- NULL = sem limite no lote
  vendidos_prevenda INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_variantes_produto ON variantes(produto_id);

CREATE TABLE pedidos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT NOT NULL UNIQUE,        -- PTF-XXXXXX (público)
  token TEXT NOT NULL,                -- segredo para a página de acompanhamento
  idem_key TEXT NOT NULL UNIQUE,      -- idempotência do checkout
  status TEXT NOT NULL,               -- aguardando_pagamento | pago | em_producao | enviado | entregue | cancelado | reembolsado | recusado | expirado
  modalidade TEXT NOT NULL,           -- prevenda | pronta_entrega
  nome TEXT NOT NULL, email TEXT NOT NULL, telefone TEXT NOT NULL DEFAULT '', cpf TEXT NOT NULL DEFAULT '',
  endereco TEXT NOT NULL DEFAULT '{}', -- JSON
  subtotal INTEGER NOT NULL, frete INTEGER NOT NULL, total INTEGER NOT NULL, custo_total INTEGER NOT NULL DEFAULT 0,
  aceite_termos_em TEXT NOT NULL,
  prazo_ate TEXT,                     -- data máxima estimada (pré-venda)
  mp_preference_id TEXT, mp_checkout_url TEXT, mp_payment_id TEXT, pagamento_metodo TEXT, pagamento_status TEXT,
  rastreio TEXT NOT NULL DEFAULT '',
  utm TEXT NOT NULL DEFAULT '{}',     -- atribuição (utm_*, página de entrada, referrer)
  alerta TEXT NOT NULL DEFAULT '',    -- ex.: pago acima do limite do lote
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  pago_em TEXT,
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_pedidos_status ON pedidos(status);
CREATE INDEX idx_pedidos_email ON pedidos(email);

CREATE TABLE pedido_itens (
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
  sku TEXT NOT NULL, produto_id TEXT NOT NULL, nome TEXT NOT NULL, cor TEXT NOT NULL, tamanho TEXT NOT NULL,
  qtd INTEGER NOT NULL, preco_unit INTEGER NOT NULL, custo_unit INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_itens_pedido ON pedido_itens(pedido_id);

CREATE TABLE pedido_historico (
  pedido_id INTEGER NOT NULL, de TEXT, para TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '',
  em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Idempotência do webhook: o mesmo pagamento no mesmo status só é processado uma vez.
CREATE TABLE eventos_pagamento (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provedor TEXT NOT NULL, pagamento_id TEXT NOT NULL, status TEXT NOT NULL,
  pedido_codigo TEXT, valor INTEGER, bruto TEXT,
  recebido_em TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (provedor, pagamento_id, status)
);

-- Fila de espera gratuita (produto esgotado), por variação. Não é pré-venda e não tem cobrança.
CREATE TABLE fila_espera (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  produto_id TEXT NOT NULL, sku TEXT NOT NULL, cor TEXT NOT NULL, tamanho TEXT NOT NULL,
  nome TEXT NOT NULL, email TEXT NOT NULL, whatsapp TEXT NOT NULL DEFAULT '',
  consentimento_em TEXT NOT NULL, utm TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'aguardando',   -- aguardando | avisado | removido
  avisado_em TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (email, sku)
);
CREATE INDEX idx_fila_sku ON fila_espera(sku, status);

-- Afiliados (Mercado Livre, Amazon...). Preço, desconto e nota só aparecem se preenchidos e conferidos.
CREATE TABLE afiliados (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL, para_quem TEXT NOT NULL DEFAULT '', por_que TEXT NOT NULL DEFAULT '',
  animal TEXT NOT NULL DEFAULT 'ambos', -- caes | gatos | ambos
  categoria TEXT NOT NULL DEFAULT '',   -- cachorros, gatos, alimentacao, brinquedos, camas, passeio, higiene, acessorios, tecnologia, moda
  loja TEXT NOT NULL DEFAULT 'Mercado Livre',
  link TEXT NOT NULL,                   -- link de afiliado (nunca reescrito)
  imagem TEXT NOT NULL DEFAULT '',
  preco INTEGER, preco_antigo INTEGER, preco_conferido_em TEXT,
  nota REAL, nota_qtd INTEGER, nota_fonte TEXT,
  comissao_pct REAL,
  destaque INTEGER NOT NULL DEFAULT 0, ativo INTEGER NOT NULL DEFAULT 1, ordem INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Contadores diários (sem dado pessoal): visualizações, cliques em oferta, carrinho, checkout, fila.
CREATE TABLE metricas (
  dia TEXT NOT NULL, tipo TEXT NOT NULL, ref TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, tipo, ref)
);

CREATE TABLE emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  para TEXT NOT NULL, assunto TEXT NOT NULL, tipo TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL, erro TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE login_tentativas (ip TEXT NOT NULL, em TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE config (k TEXT PRIMARY KEY, v TEXT NOT NULL);
INSERT INTO config (k, v) VALUES
  ('frete_fixo', '1990'),          -- centavos; PROVISÓRIO até integrar cálculo de frete (Melhor Envio)
  ('frete_gratis_acima', '0'),     -- 0 = desligado
  ('max_itens_pedido', '10'),
  ('prevenda_aberta', '0');        -- chave geral: só abre depois da aprovação das artes e do teste em sandbox
