-- GUIA PET: diretório de clínicas veterinárias e serviços pet, com assinatura mensal paga pelo estabelecimento.
-- Fluxo: assinatura paga (webhook validado) -> formulário -> produção pela equipe -> aprovação humana -> publicado.
-- Dados separados: perfil (público, só depois de aprovado) x dados (formulário: pessoais e comerciais, nunca públicos).

-- Planos (preços e benefícios editáveis no painel). Preços em centavos.
CREATE TABLE guia_planos (
  id TEXT PRIMARY KEY,                       -- presenca | destaque | exclusivo
  nome TEXT NOT NULL,
  preco INTEGER NOT NULL,
  beneficios TEXT NOT NULL DEFAULT '[]',     -- JSON: lista de textos exibidos na página de vendas
  max_fotos INTEGER NOT NULL DEFAULT 3,
  destaque_busca INTEGER NOT NULL DEFAULT 0, -- 1 = pode aparecer no bloco "Patrocinado"
  recomendado INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1,
  ordem INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO guia_planos (id, nome, preco, beneficios, max_fotos, destaque_busca, recomendado, ordem) VALUES
 ('presenca', 'Presença', 7990, '["Perfil profissional da clínica","Dados de contato, endereço e mapa","Horários de atendimento","Até 3 fotos","Aparece na busca da sua cidade","Página própria no Guia Pet"]', 3, 0, 0, 1),
 ('destaque', 'Destaque', 14990, '["Tudo do plano Presença","Posição privilegiada no bloco Patrocinado da busca","Até 8 fotos","Lista de especialidades","Botão de contato em destaque","Relatório básico de visualizações e cliques","Espaços de destaque no site conforme disponibilidade"]', 8, 1, 1, 2),
 ('exclusivo', 'Exclusivo', 29990, '["Tudo do plano Destaque","Espaço premium regional","Até 15 fotos","1 post mensal nas redes do Por Trás do Focinho, mediante aprovação editorial","Relatório mensal de visualizações e cliques","Destaque em campanhas do Guia Pet","Sem exclusividade geográfica absoluta: outras clínicas da região podem anunciar"]', 15, 1, 0, 3);

-- Cupons e campanhas. tipo: pct (percentual) | valor (centavos). meses: 0 = desconto em todas as cobranças.
CREATE TABLE guia_cupons (
  codigo TEXT PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('pct','valor')),
  valor INTEGER NOT NULL,
  meses INTEGER NOT NULL DEFAULT 0,
  planos TEXT NOT NULL DEFAULT '',            -- vazio = todos; senão lista separada por vírgula
  campanha TEXT NOT NULL DEFAULT '',
  validade TEXT,                              -- AAAA-MM-DD (inclusive); NULL = sem validade
  usos_max INTEGER,                           -- NULL = ilimitado
  usos INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Assinatura (contrato com o estabelecimento). Nunca guarda dados de cartão: o cartão fica no Mercado Pago.
-- status: pendente | ativa | vencida (inadimplente) | suspensa | cancelada | recusada
CREATE TABLE guia_assinaturas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT NOT NULL UNIQUE,                -- GP-XXXXXXXX (external_reference no Mercado Pago)
  plano_id TEXT NOT NULL REFERENCES guia_planos(id),
  preco_cheio INTEGER NOT NULL,
  preco INTEGER NOT NULL,                     -- valor cobrado por mês (com cupom)
  cupom TEXT, cupom_meses INTEGER NOT NULL DEFAULT 0,
  metodo TEXT NOT NULL DEFAULT 'cartao',      -- cartao (recorrente, preapproval) | pix (mensal avulso)
  status TEXT NOT NULL DEFAULT 'pendente',
  nome TEXT NOT NULL, email TEXT NOT NULL, telefone TEXT NOT NULL DEFAULT '',
  clinica_nome TEXT NOT NULL, cidade TEXT NOT NULL DEFAULT '', uf TEXT NOT NULL DEFAULT '',
  mp_preapproval_id TEXT UNIQUE, mp_status TEXT, checkout_url TEXT,
  pago_ate TEXT,                              -- AAAA-MM-DD: período já pago
  cobrancas_aprovadas INTEGER NOT NULL DEFAULT 0,
  aviso_renovacao_em TEXT,
  utm TEXT NOT NULL DEFAULT '{}',
  idem_key TEXT UNIQUE,
  cancelada_em TEXT, motivo_cancelamento TEXT,
  criada_em TEXT NOT NULL DEFAULT (datetime('now')),
  atualizada_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX guia_assinaturas_status ON guia_assinaturas(status);

-- Transações (histórico financeiro) e log bruto de webhooks.
-- status: aprovado | pendente | recusado | cancelado | estornado
CREATE TABLE guia_pagamentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assinatura_id INTEGER NOT NULL REFERENCES guia_assinaturas(id),
  mp_payment_id TEXT NOT NULL,
  status TEXT NOT NULL,
  status_mp TEXT, detalhe TEXT,
  valor INTEGER NOT NULL DEFAULT 0,
  metodo TEXT,
  origem TEXT NOT NULL DEFAULT 'webhook',
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (mp_payment_id, status)               -- idempotência: o mesmo evento nunca conta duas vezes
);
CREATE TABLE guia_webhooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL, data_id TEXT NOT NULL, request_id TEXT,
  assinatura_valida INTEGER NOT NULL, resultado TEXT NOT NULL DEFAULT '',
  recebido_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Estabelecimento. status do fluxo:
-- pagamento_pendente -> pagamento_confirmado -> aguardando_dados -> cadastro_recebido -> em_producao
--   -> aguardando_aprovacao -> publicado ; e também suspenso | cancelado | excluido
CREATE TABLE guia_clinicas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assinatura_id INTEGER UNIQUE REFERENCES guia_assinaturas(id),
  status TEXT NOT NULL DEFAULT 'pagamento_pendente',
  slug TEXT, cidade_slug TEXT, cidade TEXT NOT NULL DEFAULT '', uf TEXT NOT NULL DEFAULT '', bairro TEXT NOT NULL DEFAULT '',
  lat REAL, lng REAL,
  categoria TEXT NOT NULL DEFAULT 'clinicas',
  plano_id TEXT,
  posicao_destaque INTEGER NOT NULL DEFAULT 0,  -- 0 = sem destaque; 1, 2, 3... ordem no bloco Patrocinado
  destaque_regional INTEGER NOT NULL DEFAULT 0,
  dados TEXT NOT NULL DEFAULT '{}',             -- formulário (PRIVADO: CNPJ, razão social, responsável, RT...)
  etapa INTEGER NOT NULL DEFAULT 1,             -- última etapa salva do formulário (1..6)
  perfil TEXT NOT NULL DEFAULT '{}',            -- perfil público montado pela equipe (só sai na API depois de publicado)
  perfil_avisos TEXT NOT NULL DEFAULT '[]',     -- avisos da geração automática para a revisão humana
  crmv_verificado INTEGER NOT NULL DEFAULT 0, crmv_verificado_em TEXT,
  enviado_em TEXT, aprovado_por TEXT, publicado_em TEXT, aviso_incompleto_em TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX guia_clinicas_url ON guia_clinicas(cidade_slug, slug) WHERE slug IS NOT NULL;
CREATE INDEX guia_clinicas_status ON guia_clinicas(status);

CREATE TABLE guia_historico (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clinica_id INTEGER, assinatura_id INTEGER,
  de TEXT, para TEXT, motivo TEXT NOT NULL DEFAULT '', por TEXT NOT NULL DEFAULT 'sistema',
  em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Fotos no Cloudflare R2 (binding GUIA_FOTOS). Aqui só os metadados.
CREATE TABLE guia_fotos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clinica_id INTEGER NOT NULL REFERENCES guia_clinicas(id),
  tipo TEXT NOT NULL,                           -- fachada | recepcao | interno | equipe | logo | outra
  chave TEXT NOT NULL UNIQUE,                   -- chave no R2
  mime TEXT NOT NULL, bytes INTEGER NOT NULL,
  publica INTEGER NOT NULL DEFAULT 1,           -- a equipe pode esconder uma foto
  capa INTEGER NOT NULL DEFAULT 0,
  ordem INTEGER NOT NULL DEFAULT 0,
  enviada_por TEXT NOT NULL DEFAULT 'cliente',
  criada_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Tarefas da equipe (revisão de cadastro, contato com lead...).
CREATE TABLE guia_tarefas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clinica_id INTEGER, lead_id INTEGER,
  tipo TEXT NOT NULL, titulo TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'aberta',        -- aberta | feita | cancelada
  vence_em TEXT, obs TEXT NOT NULL DEFAULT '',
  criada_em TEXT NOT NULL DEFAULT (datetime('now')), feita_em TEXT
);

-- Métricas por clínica: contadores diários (sem dado pessoal). tipo: view | whatsapp | telefone | site | rota
-- Clique NÃO é consulta nem cliente conquistado: é só um clique.
CREATE TABLE guia_metricas (
  dia TEXT NOT NULL, clinica_id INTEGER NOT NULL, tipo TEXT NOT NULL, origem TEXT NOT NULL DEFAULT 'direto', n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, clinica_id, tipo, origem)
);

-- Modelos de mensagem editáveis no painel (notificações e abordagem comercial).
-- Variáveis: {{nome}} {{clinica}} {{plano}} {{link_formulario}} {{link_assinatura}} {{link_perfil}} {{data}}
CREATE TABLE guia_modelos (
  chave TEXT PRIMARY KEY, canal TEXT NOT NULL DEFAULT 'email', assunto TEXT NOT NULL DEFAULT '', corpo TEXT NOT NULL,
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO guia_modelos (chave, canal, assunto, corpo) VALUES
 ('pagamento_aprovado', 'email', 'Pagamento confirmado: bem-vindo ao Guia Pet', 'Olá! Seja bem-vindo ao Guia Pet do Por Trás do Focinho. Seu pagamento foi confirmado.

Agora precisamos de algumas informações para preparar o perfil profissional da sua clínica. Preencha o formulário pelo link abaixo. Nossa equipe cuidará da criação e publicação do seu anúncio.

{{link_formulario}}

Você pode salvar e continuar depois pelo mesmo link.'),
 ('pagamento_pendente', 'email', 'Guia Pet: aguardando a confirmação do pagamento', 'Olá, {{nome}}! Recebemos sua assinatura do plano {{plano}} para {{clinica}}. O pagamento ainda está pendente no Mercado Pago. Assim que ele for confirmado, enviamos o link do formulário.

Acompanhe aqui: {{link_assinatura}}'),
 ('pagamento_recusado', 'email', 'Guia Pet: pagamento não aprovado', 'Olá, {{nome}}! O Mercado Pago não aprovou o pagamento da assinatura do Guia Pet ({{clinica}}). Nada foi publicado e nenhum valor foi cobrado por esta tentativa.

Você pode tentar de novo com outro cartão: {{link_assinatura}}'),
 ('cadastro_incompleto', 'email', 'Guia Pet: falta pouco para o perfil da sua clínica', 'Olá, {{nome}}! O formulário de {{clinica}} ainda não foi enviado. Sem ele não conseguimos preparar o perfil.

Continue de onde parou: {{link_formulario}}'),
 ('cadastro_recebido', 'email', 'Guia Pet: recebemos o cadastro de {{clinica}}', 'Olá, {{nome}}! Recebemos as informações de {{clinica}}. Nossa equipe vai revisar os dados e produzir o perfil. Avisamos por e-mail em cada etapa. Nada é publicado sem a revisão da equipe.'),
 ('em_producao', 'email', 'Guia Pet: o perfil de {{clinica}} está em produção', 'Olá, {{nome}}! O perfil de {{clinica}} entrou em produção. Se precisarmos de algo, entramos em contato.'),
 ('publicado', 'email', 'Guia Pet: {{clinica}} está no ar', 'Olá, {{nome}}! O perfil de {{clinica}} foi publicado no Guia Pet:

{{link_perfil}}

Viu algo para corrigir? Responda este e-mail.'),
 ('renovacao_proxima', 'email', 'Guia Pet: sua assinatura renova em {{data}}', 'Olá, {{nome}}! A assinatura do Guia Pet de {{clinica}} (plano {{plano}}) renova em {{data}}.

Gerencie aqui: {{link_assinatura}}'),
 ('cancelada', 'email', 'Guia Pet: assinatura cancelada', 'Olá, {{nome}}! A assinatura do Guia Pet de {{clinica}} foi cancelada. Não haverá novas cobranças. O perfil fica no ar até o fim do período já pago ({{data}}) e depois é retirado.'),
 ('abordagem_whatsapp', 'whatsapp', '', 'Olá! Tudo bem? Somos do Por Trás do Focinho, um portal sobre comportamento, saúde e vida com pets. Estamos lançando nosso Guia Pet, um diretório para tutores encontrarem clínicas veterinárias na região. Posso enviar os planos e explicar como funciona?'),
 ('abordagem_email', 'email', 'Guia Pet do Por Trás do Focinho: sua clínica no diretório', 'Olá! Tudo bem? Somos do Por Trás do Focinho, um portal sobre comportamento, saúde e vida com pets. Estamos lançando nosso Guia Pet, um diretório para tutores encontrarem clínicas veterinárias na região.

Posso enviar os planos e explicar como funciona? Se preferir não receber novos contatos, é só responder "não".');

-- Geografia: cidades atendidas e categorias. Páginas regionais só aparecem quando há clínica publicada.
CREATE TABLE guia_cidades (
  slug TEXT PRIMARY KEY, nome TEXT NOT NULL, uf TEXT NOT NULL, regiao TEXT NOT NULL DEFAULT '',
  ativa INTEGER NOT NULL DEFAULT 1, prioridade INTEGER NOT NULL DEFAULT 0, destaque_texto TEXT NOT NULL DEFAULT ''
);
INSERT INTO guia_cidades (slug, nome, uf, regiao, prioridade) VALUES
 ('sao-bernardo-do-campo', 'São Bernardo do Campo', 'SP', 'ABC', 1),
 ('santo-andre', 'Santo André', 'SP', 'ABC', 2),
 ('sao-caetano-do-sul', 'São Caetano do Sul', 'SP', 'ABC', 3),
 ('diadema', 'Diadema', 'SP', 'ABC', 4),
 ('maua', 'Mauá', 'SP', 'ABC', 5),
 ('ribeirao-pires', 'Ribeirão Pires', 'SP', 'ABC', 6),
 ('rio-grande-da-serra', 'Rio Grande da Serra', 'SP', 'ABC', 7);

CREATE TABLE guia_categorias (
  slug TEXT PRIMARY KEY, nome TEXT NOT NULL, prioridade INTEGER NOT NULL DEFAULT 0, ativa INTEGER NOT NULL DEFAULT 1
);
INSERT INTO guia_categorias (slug, nome, prioridade) VALUES
 ('clinicas', 'Clínicas veterinárias', 1), ('hospitais', 'Hospitais veterinários', 2), ('24h', 'Atendimento 24h', 3),
 ('especialistas', 'Especialistas', 4), ('pet-shops', 'Pet shops', 5), ('banho-e-tosa', 'Banho e tosa', 6),
 ('hoteis', 'Hotéis', 7), ('creches', 'Creches', 8), ('adestradores', 'Adestradores', 9), ('fisioterapia', 'Fisioterapia', 10);

-- Prospecção comercial (sem envio em massa: cada contato é individual e registrado).
-- status: novo | primeiro_contato | aguardando_retorno | interessado | proposta_enviada | negociacao | convertido | sem_interesse
CREATE TABLE guia_leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL, cidade TEXT NOT NULL DEFAULT '', bairro TEXT NOT NULL DEFAULT '',
  telefone TEXT NOT NULL DEFAULT '', whatsapp TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  site TEXT NOT NULL DEFAULT '', instagram TEXT NOT NULL DEFAULT '', contato TEXT NOT NULL DEFAULT '',
  origem TEXT NOT NULL DEFAULT '',              -- de onde veio o contato (base pública, indicação...): registro para a LGPD
  nao_contatar INTEGER NOT NULL DEFAULT 0,      -- pediu para não receber contato
  obs TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'novo',
  assinatura_id INTEGER,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')), atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE guia_lead_contatos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL, canal TEXT NOT NULL, nota TEXT NOT NULL DEFAULT '',
  em TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO config (k, v) VALUES ('guia_vendas_abertas', '0'), ('guia_pix_mensal', '0');
