# Cadastra as chaves secretas da API da loja (Cloudflare Worker "ptf-loja").
#   powershell -ExecutionPolicy Bypass -File .\chaves.ps1
# Pede só o que é seu: senha do painel, chaves do Mercado Pago e do Brevo. Nada aparece na tela
# e nada é gravado em arquivo do projeto. Enter em branco = manter como está.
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

if ($seg.Count -eq 0) { Write-Host "Nada para cadastrar."; exit }
$tmp = Join-Path $env:TEMP ("ptf-" + [guid]::NewGuid() + ".json")
try {
  [IO.File]::WriteAllText($tmp, ($seg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
  & npx --yes wrangler@4 secret bulk $tmp
} finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue }
$senha = $tk = $wh = $bv = $null; $seg.Clear()
Write-Host ""
Write-Host "Pronto. Pode fechar esta aba e avisar o Claude." -ForegroundColor Green
