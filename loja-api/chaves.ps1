# Cadastra as chaves secretas da API da loja (Cloudflare Worker "ptf-loja").
#   powershell -ExecutionPolicy Bypass -File .\chaves.ps1             (credenciais de TESTE)
#   powershell -ExecutionPolicy Bypass -File .\chaves.ps1 -Producao   (troca pelo token de PRODUCAO)
#   powershell -ExecutionPolicy Bypass -File .\chaves.ps1 -Brevo      (so a chave de API do Brevo)
# Pede só o que é seu: senha do painel, chaves do Mercado Pago e do Brevo. Nada aparece na tela
# e nada é gravado em arquivo do projeto. Enter em branco = manter como está.
param([switch]$Producao, [switch]$Brevo)
$ErrorActionPreference = "Continue"
$env:NODE_OPTIONS = "--use-system-ca"
Set-Location $PSScriptRoot
$api = "https://ptf-loja.ptf-loja-api.workers.dev"
function LerOculto($pergunta) {
  $s = Read-Host -AsSecureString $pergunta
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
$seg = @{}
$log = Join-Path $env:TEMP "ptf-chaves-log.txt"
function Log($m) { Add-Content -Path $log -Value ("{0:HH:mm:ss} {1}" -f (Get-Date), $m) -Encoding UTF8 }
Set-Content -Path $log -Value "inicio" -Encoding UTF8

if ($Producao) {
  Write-Host ""
  Write-Host "MERCADO PAGO - PRODUCAO (pagamentos REAIS). Abrindo o painel no navegador." -ForegroundColor Yellow
  Write-Host "   Suas integracoes -> aplicacao da loja -> Credenciais de producao -> copie o Access Token (APP_USR-...)."
  Start-Process "https://www.mercadopago.com.br/developers/panel/app"
  $tk = LerOculto "Cole o Access Token de PRODUCAO"
  Log ("token de producao recebido: " + [bool]$tk)
  if ($tk -and $tk -notmatch "^APP_USR-") { Write-Host "   Isso nao parece um token de producao (APP_USR-...). Nada foi salvo." -ForegroundColor Red; Log "token de producao recusado (formato)"; exit 1 }
  if ($tk) { $seg.MP_ACCESS_TOKEN = $tk }
  $wh = LerOculto "Assinatura secreta do webhook de PRODUCAO (Enter = manter a atual)"
  if ($wh) { $seg.MP_WEBHOOK_SECRET = $wh }
} elseif ($Brevo) {
  Write-Host ""
  Write-Host "BREVO - copie a chave de API (xkeysib-...) que aparece no navegador." -ForegroundColor Cyan
  $bv = LerOculto "Cole a chave de API do Brevo"
  if ($bv -and $bv -notmatch "^xkeysib-") { Write-Host "   Isso nao parece uma chave de API do Brevo (xkeysib-...). Nada foi salvo." -ForegroundColor Red; Log "chave brevo recusada (formato)"; exit 1 }
  if ($bv) { $seg.BREVO_API_KEY = $bv }
} else {
Write-Host ""
Write-Host "1) SENHA DO PAINEL $api/gestao" -ForegroundColor Cyan
$senha = LerOculto "Escolha a senha (minimo 12 caracteres)"
while ($senha -and $senha.Length -lt 12) { $senha = LerOculto "Muito curta. Senha (minimo 12 caracteres)" }
if ($senha) { $seg.ADMIN_PASSWORD = $senha }

Write-Host ""
Write-Host "2) MERCADO PAGO - modo TESTE (abrindo o painel no navegador)" -ForegroundColor Cyan
Write-Host "   Suas integracoes -> Criar aplicacao (ou abrir a existente) -> Credenciais de teste -> copie o Access Token."
Start-Process "https://www.mercadopago.com.br/developers/panel/app"
$tk = LerOculto "Cole o Access Token de TESTE"
if ($tk) {
  if ($tk -notmatch "^(TEST-|APP_USR-)") { Write-Host "   Aviso: nao parece um Access Token (TEST-... ou APP_USR-...)." -ForegroundColor Yellow }
  $seg.MP_ACCESS_TOKEN = $tk
}

Write-Host ""
Write-Host "3) WEBHOOK - na mesma aplicacao: Webhooks -> Configurar notificacoes -> Modo de teste" -ForegroundColor Cyan
Write-Host "   URL:     $api/api/webhooks/mercadopago" -ForegroundColor Green
Write-Host "   Evento:  Pagamentos  -> Salvar -> revele e copie a 'Assinatura secreta'."
$wh = LerOculto "Cole a assinatura secreta"
if ($wh) { $seg.MP_WEBHOOK_SECRET = $wh }

Write-Host ""
Write-Host "4) E-MAIL BREVO (opcional - Enter para pular)" -ForegroundColor Cyan
$bv = LerOculto "Chave de API v3 do Brevo"
if ($bv) { $seg.BREVO_API_KEY = $bv }
}

Log ("chaves informadas: " + (($seg.Keys | Sort-Object) -join ", "))
if ($seg.Count -eq 0) { Write-Host "Nada para cadastrar." -ForegroundColor Yellow; Log "nada informado"; exit }
Write-Host ""
Write-Host "Enviando para a Cloudflare..." -ForegroundColor Cyan
$tmp = Join-Path $env:TEMP ("ptf-" + [guid]::NewGuid() + ".json")
try {
  [IO.File]::WriteAllText($tmp, ($seg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
  $saida = & npx --yes wrangler@4 secret bulk $tmp 2>&1 | Out-String
  $codigo = $LASTEXITCODE
  Write-Host $saida
  Log ("wrangler secret bulk saiu com codigo " + $codigo)
  Log $saida
} finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue }
$senha = $tk = $wh = $bv = $null; $seg.Clear()
Start-Sleep -Seconds 3
try { $st = Invoke-RestMethod "$api/api/saude"; $txt = ($st.integracoes.PSObject.Properties | ForEach-Object { "$($_.Name)=$(if ($_.Value) {'ok'} else {'falta'})" }) -join "  " } catch { $txt = "erro ao consultar: $_" }
Log ("saude: " + $txt)
Write-Host ""
Write-Host "Resultado: $txt"
if ($codigo -eq 0) { Write-Host "Pronto. Pode fechar esta janela e avisar o Claude." -ForegroundColor Green }
else { Write-Host "Deu erro ao salvar. Avise o Claude (ele le o registro)." -ForegroundColor Red }
