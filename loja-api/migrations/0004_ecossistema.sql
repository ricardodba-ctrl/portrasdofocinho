-- Painel do ecossistema: contagem própria de tráfego (sem dado pessoal, sem IP, sem identificador),
-- campanhas pagas (gasto informado no painel), seguidores das redes por dia e cache das APIs externas.

-- Contadores diários agregados. tipo: visita (entrada no site), pagina (página vista), clique (oferta de afiliado), lead (inscrição no guia).
CREATE TABLE trafego (
  dia TEXT NOT NULL, tipo TEXT NOT NULL,
  origem TEXT NOT NULL DEFAULT '', meio TEXT NOT NULL DEFAULT '', campanha TEXT NOT NULL DEFAULT '',
  pagina TEXT NOT NULL DEFAULT '', item TEXT NOT NULL DEFAULT '', loja TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, tipo, origem, meio, campanha, pagina, item, loja)
);
CREATE INDEX trafego_dia ON trafego (dia, tipo);

-- Campanhas pagas (Google Ads, Meta Ads). O gasto é informado no painel; o resto vem da contagem própria (utm_campaign).
CREATE TABLE campanhas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL, plataforma TEXT NOT NULL DEFAULT 'Google Ads', utm_campaign TEXT NOT NULL DEFAULT '',
  inicio TEXT, fim TEXT, verba INTEGER, gasto INTEGER NOT NULL DEFAULT 0, gasto_em TEXT,
  meta_cpl INTEGER, ativa INTEGER NOT NULL DEFAULT 1, obs TEXT NOT NULL DEFAULT '',
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO campanhas (nome, plataforma, utm_campaign, inicio, fim, verba, meta_cpl, obs) VALUES
  ('PTF - Guia gratis - Leads', 'Google Ads', '', '2026-12-04', '2026-12-21', 45720, 800,
   'Geração de demanda, meta = inscrição no guia. Avaliar em 21/12: parar se o custo por lead passar de R$ 8; ampliar se ficar até R$ 5.');

-- Seguidores e números das redes por dia (preenchidos pelas APIs quando conectadas ou à mão no painel).
CREATE TABLE redes_dia (
  dia TEXT NOT NULL, rede TEXT NOT NULL, seguidores INTEGER, publicacoes INTEGER, visualizacoes INTEGER,
  fonte TEXT NOT NULL DEFAULT 'manual', PRIMARY KEY (dia, rede)
);

-- Cache das respostas externas (YouTube, Meta) para não estourar cota.
CREATE TABLE cache_externo (k TEXT PRIMARY KEY, v TEXT NOT NULL, em TEXT NOT NULL DEFAULT (datetime('now')));
