-- Gasto das campanhas atualizado automaticamente (script do Google Ads -> /api/integracoes/google-ads).
ALTER TABLE campanhas ADD COLUMN ads_id TEXT;
ALTER TABLE campanhas ADD COLUMN cliques INTEGER;
ALTER TABLE campanhas ADD COLUMN impressoes INTEGER;
ALTER TABLE campanhas ADD COLUMN conversoes REAL;
ALTER TABLE campanhas ADD COLUMN gasto_fonte TEXT NOT NULL DEFAULT 'manual';
UPDATE campanhas SET ads_id = '24601572616' WHERE nome = 'PTF - Guia gratis - Leads';
