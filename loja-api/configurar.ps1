# Configura e publica a API da loja Por Trás do Focinho (Cloudflare Worker + D1), do zero.
# Rode no PowerShell, dentro da pasta loja-api:
#   powershell -ExecutionPolicy Bypass -File .\configurar.ps1
# O script faz tudo o que dá para automatizar. Você só:
#   1. entra (ou cria a conta) na Cloudflare quando o navegador abrir;
#   2. cola as chaves do Mercado Pago e do Brevo quando ele pedir (a digitação fica oculta);
#   3. escolhe a senha do painel /gestao.
# Nenhuma chave é gravada em arquivo do projeto nem aparece na tela. Pode rodar de novo quantas vezes quiser.
# "Continue": o wrangler escreve avisos no stderr; falhas reais são tratadas pelo código de saída.
$ErrorActionPreference = "Continue"
# Antivírus/proxy que inspecionam HTTPS: usa os certificados confiáveis do Windows.
$env:NODE_OPTIONS = "--use-system-ca"
Set-Location $PSScriptRoot
$toml = Join-Path $PSScriptRoot "wrangler.toml"
$cfgSite = Join-Path (Split-Path $PSScriptRoot -Parent) "config.yaml"

function Titulo($t) { Write-Host ""; Write-Host "== $t" -ForegroundColor Cyan }
# (no PowerShell 5.1, @args não chega a comandos externos: copiar para $a)
function Wr { $a = $args; & npx --yes wrangler@4 $a; if ($LASTEXITCODE -ne 0) { throw "wrangler $($a -join ' ') falhou (código $LASTEXITCODE)" } }
function WrSaida { $a = $args; $o = & npx --yes wrangler@4 $a 2>&1 | Out-String; if ($LASTEXITCODE -ne 0) { Write-Host $o; throw "wrangler $($a -join ' ') falhou" }; return $o }
function LerOculto($pergunta) {
  $s = Read-Host -AsSecureString $pergunta
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
function TrocarNoToml($chave, $valor) {
  $t = [IO.File]::ReadAllText($toml)
  $t = [regex]::Replace($t, "(?m)^$chave\s*=\s*""[^""]*""", "$chave = ""$valor""")
  [IO.File]::WriteAllText($toml, $t, (New-Object Text.UTF8Encoding $false))
}
function Aleatorio($n) { $b = New-Object byte[] $n; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); return [Convert]::ToBase64String($b) }

Titulo "1/7 Conferindo o Node.js"
$v = (& node --version) -replace "v", ""
if ([int]($v.Split(".")[0]) -lt 20) { throw "Instale o Node.js 24 (https://nodejs.org) e rode de novo." }
Write-Host "Node $v ok."

Titulo "2/7 Conta Cloudflare"
$quem = & npx --yes wrangler@4 whoami 2>&1 | Out-String
if ($quem -notmatch "associated with the email|Account ID") {
  Write-Host "O navegador vai abrir. Entre na Cloudflare (ou clique em Sign up para criar a conta gratuita) e autorize o Wrangler."
  Wr login
  $quem = & npx --yes wrangler@4 whoami 2>&1 | Out-String
  if ($quem -notmatch "associated with the email|Account ID") { throw "Login na Cloudflare não concluído. Rode o script de novo." }
} else { Write-Host "Já conectado à Cloudflare." }

Titulo "3/7 Banco de dados D1"
$lista = WrSaida d1 list --json
$id = $null
try { $id = (($lista | Select-String -Pattern "\[[\s\S]*\]").Matches[0].Value | ConvertFrom-Json | Where-Object { $_.name -eq "ptf-loja" } | Select-Object -First 1).uuid } catch {}
if (-not $id) {
  $o = WrSaida d1 create ptf-loja
  $id = ([regex]::Match($o, "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")).Value
  if (-not $id) { Write-Host $o; throw "Não consegui ler o database_id." }
  Write-Host "Banco criado."
} else { Write-Host "Banco já existia." }
TrocarNoToml "database_id" $id
Write-Host "Criando tabelas e catálogo (produtos entram FORA de venda)..."
Wr d1 migrations apply ptf-loja --remote

Titulo "4/7 Primeira publicação da API"
$o = WrSaida deploy
$url = ([regex]::Match($o, "https://ptf-loja\.[a-z0-9-]+\.workers\.dev")).Value
if (-not $url) {
  Write-Host $o
  Write-Host "Se for a primeira vez, a Cloudflare pede para escolher um subdomínio workers.dev em https://dash.cloudflare.com -> Workers e Pages. Escolha e rode o script de novo."
  throw "Não achei a URL do Worker."
}
TrocarNoToml "API_URL" $url
Write-Host "API no ar em $url"

Titulo "5/7 Chaves (a digitação não aparece na tela)"
$seg = @{ SESSION_SECRET = (Aleatorio 48) }

$senha = LerOculto "Escolha a senha do painel /gestao (mínimo 12 caracteres)"
while ($senha.Length -lt 12) { $senha = LerOculto "Muito curta. Senha do painel (mínimo 12 caracteres)" }
$seg.ADMIN_PASSWORD = $senha

Write-Host ""
Write-Host "MERCADO PAGO (modo TESTE). Vou abrir o painel de desenvolvedor."
Write-Host "  Suas integrações -> crie (ou abra) a aplicação 'Por Trás do Focinho' -> Credenciais de TESTE -> copie o Access Token."
Start-Process "https://www.mercadopago.com.br/developers/panel/app"
$tk = LerOculto "Cole o Access Token de TESTE do Mercado Pago (Enter para pular)"
if ($tk) {
  if ($tk -notmatch "^(TEST-|APP_USR-)") { Write-Host "Aviso: o token não começa com TEST- nem APP_USR-. Confira se copiou o Access Token." -ForegroundColor Yellow }
  $seg.MP_ACCESS_TOKEN = $tk
  Write-Host ""
  Write-Host "WEBHOOK: na mesma aplicação -> Webhooks -> Configurar notificações -> Modo de teste:"
  Write-Host "  URL:     $url/api/webhooks/mercadopago" -ForegroundColor Green
  Write-Host "  Eventos: Pagamentos   -> Salvar. Depois clique para revelar a 'Assinatura secreta' e copie."
  $wh = LerOculto "Cole a assinatura secreta do webhook (Enter para pular)"
  if ($wh) { $seg.MP_WEBHOOK_SECRET = $wh }
}

Write-Host ""
Write-Host "E-MAIL (Brevo). Vou abrir a página de chaves de API. Crie uma chave v3 e copie."
Write-Host "  O remetente precisa estar verificado em Brevo -> Remetentes, domínios e IPs."
Start-Process "https://app.brevo.com/settings/keys/api"
$bv = LerOculto "Cole a chave de API do Brevo (Enter para pular)"
if ($bv) {
  $seg.BREVO_API_KEY = $bv
  $rem = Read-Host "E-mail remetente verificado no Brevo (ex. loja@portrasdofocinho.com)"
  if ($rem) { TrocarNoToml "EMAIL_REMETENTE" $rem.Trim() }
}

$tmp = Join-Path $env:TEMP ("ptf-seg-" + [guid]::NewGuid() + ".json")
try {
  [IO.File]::WriteAllText($tmp, ($seg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
  Wr secret bulk $tmp
} finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue }
$senha = $tk = $wh = $bv = $null; $seg.Clear()

Titulo "6/7 Publicação final"
Wr deploy

Titulo "7/7 Conferindo"
Start-Sleep -Seconds 3
$s = Invoke-RestMethod "$url/api/saude" -ErrorAction Stop
$s.integracoes.PSObject.Properties | ForEach-Object { Write-Host ("  {0,-20} {1}" -f $_.Name, $(if ($_.Value) { "ok" } else { "FALTA" })) }

$c = [IO.File]::ReadAllText($cfgSite)
$c = [regex]::Replace($c, "(?m)^(\s*api_url:\s*)""[^""]*""", "`${1}""$url""")
[IO.File]::WriteAllText($cfgSite, $c, (New-Object Text.UTF8Encoding $false))

Write-Host ""
Write-Host "Pronto. API: $url   Painel: $url/gestao" -ForegroundColor Green
Write-Host "O site ainda não foi republicado. Avise o Claude ('terminei') para ele conferir, publicar e fazer o pedido de teste no sandbox."
