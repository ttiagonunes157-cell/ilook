# Liga tudo para testar o Mercado Pago de TESTE (nada é cobrado de verdade):
# túnel da Cloudflare, servidor do Ilook, conferência e um teste de pagamento.
#   testar-mercadopago.bat   -> Pix de teste (cliente "Apro Teste")
#   testar-assinatura.bat    -> mensalidade recorrente no cartão de teste (loja de teste + conta compradora de teste)
param([ValidateSet('pix', 'assinatura')][string]$Modo = 'pix')
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'   # downloads bem mais rápidos no PowerShell 5.1
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
$api = Join-Path $raiz 'apps\api'
$pasta = Join-Path $api '.teste-mp'
New-Item -ItemType Directory -Force -Path $pasta | Out-Null
$arquivoEnv = Join-Path $api '.env'

function Passo($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function Erro($t) { Write-Host "`nERRO: $t" -ForegroundColor Red; Read-Host 'Aperte Enter para fechar'; exit 1 }
function TemComando($nome) { [bool](Get-Command $nome -ErrorAction SilentlyContinue) }
# Só usa programa baixado se tiver a assinatura digital válida de quem fez (Cloudflare, OpenJS).
function ConferirAssinatura($arquivo, $quem) {
  $a = Get-AuthenticodeSignature $arquivo
  if ($a.Status -ne 'Valid' -or $a.SignerCertificate.Subject -notmatch $quem) {
    Remove-Item $arquivo -Force -ErrorAction SilentlyContinue
    Erro "O arquivo baixado não tem a assinatura digital de $quem. Por segurança, foi apagado."
  }
}
function EmailCompradorTeste {
  if (-not (Test-Path $arquivoEnv)) { return $null }
  Get-Content $arquivoEnv | Where-Object { $_ -match '^MP_TESTE_EMAIL_COMPRADOR=\S+@\S+' } | Select-Object -First 1
}
function Segredo {
  if (-not (Test-Path $arquivoEnv)) { return $null }
  Get-Content $arquivoEnv | Where-Object { $_ -match '^MERCADOPAGO_WEBHOOK_SECRET=\S+' } | Select-Object -First 1
}

# Desliga o túnel e o servidor de uma vez anterior, se ficaram ligados.
foreach ($f in 'tunel.pid', 'servidor.pid') {
  $arq = Join-Path $pasta $f
  if (Test-Path $arq) { taskkill /PID (Get-Content $arq) /T /F 2>$null | Out-Null; Remove-Item $arq }
}

Passo 'Node.js'
if (-not (TemComando node)) {
  # Sem Node instalado: baixa a versão portátil (só para este teste, fica em apps\api\.teste-mp\node).
  $pastaNode = Join-Path $pasta 'node'
  $nodeExe = Get-ChildItem $pastaNode -Recurse -Filter node.exe -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $nodeExe) {
    Write-Host 'O Node.js não está instalado. Baixando o Node.js 22 portátil de nodejs.org...'
    try {
      $versao = ((Invoke-RestMethod https://nodejs.org/dist/index.json) | Where-Object { $_.version -like 'v22.*' } | Select-Object -First 1).version
      $zip = Join-Path $pasta "node-$versao-win-x64.zip"
      Invoke-WebRequest "https://nodejs.org/dist/$versao/node-$versao-win-x64.zip" -OutFile $zip -UseBasicParsing
      Expand-Archive $zip -DestinationPath $pastaNode -Force
      Remove-Item $zip
    } catch { Erro "Não foi possível baixar o Node.js: $($_.Exception.Message)" }
    $nodeExe = Get-ChildItem $pastaNode -Recurse -Filter node.exe | Select-Object -First 1
    ConferirAssinatura $nodeExe.FullName 'OpenJS'
  }
  $env:Path = "$($nodeExe.DirectoryName);$env:Path"
}
Write-Host "Node $(node --version)"
if (-not (Test-Path $arquivoEnv)) { Erro 'Falta o arquivo apps\api\.env com o MERCADOPAGO_ACCESS_TOKEN.' }

if ($Modo -eq 'assinatura' -and -not (EmailCompradorTeste)) {
  Passo 'Conta compradora de teste'
  Write-Host 'Falta o e-mail da conta COMPRADORA de teste do Mercado Pago no arquivo apps\api\.env.' -ForegroundColor Yellow
  Write-Host 'Crie a conta em: painel do Mercado Pago > sua aplicação > Contas de teste > Comprador (Brasil).'
  Write-Host 'Depois, no .env, complete a linha  MP_TESTE_EMAIL_COMPRADOR=  com o e-mail dessa conta de teste (crie a linha se não existir) e salve.'
  Write-Host 'Esperando...'
  while (-not (EmailCompradorTeste)) { Start-Sleep 3 }
  Write-Host 'E-mail da conta compradora de teste encontrado.'
}

Passo 'Bibliotecas do servidor'
Set-Location $api
if (-not (Test-Path (Join-Path $api 'node_modules'))) { npm install } else { Write-Host 'Já instaladas.' }

Passo 'Túnel da Cloudflare'
$cfExe = $null
if (TemComando cloudflared) { $cfExe = (Get-Command cloudflared).Source }
foreach ($c in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe", (Join-Path $pasta 'cloudflared.exe'))) {
  if (-not $cfExe -and (Test-Path $c)) { $cfExe = $c }
}
if (-not $cfExe) {
  # Sem winget: baixa direto da página oficial da Cloudflare no GitHub (não precisa instalar).
  $cfExe = Join-Path $pasta 'cloudflared.exe'
  Write-Host 'Baixando o cloudflared (página oficial da Cloudflare no GitHub)...'
  try {
    Invoke-WebRequest 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $cfExe -UseBasicParsing
  } catch { Erro "Não foi possível baixar o cloudflared: $($_.Exception.Message)" }
  ConferirAssinatura $cfExe 'Cloudflare'
}
Write-Host "cloudflared: $cfExe"

try { Invoke-RestMethod http://localhost:3333/saude -TimeoutSec 2 | Out-Null; Erro 'Já tem um servidor ligado na porta 3333. Feche a janela dele (Ctrl+C) e abra este arquivo de novo.' } catch { }

$logTunel = Join-Path $pasta 'tunel.log'
Remove-Item $logTunel -ErrorAction SilentlyContinue
$tunel = Start-Process -FilePath $cfExe -ArgumentList 'tunnel', '--no-autoupdate', '--url', 'http://localhost:3333' `
  -RedirectStandardError $logTunel -RedirectStandardOutput (Join-Path $pasta 'tunel-saida.log') -WindowStyle Hidden -PassThru
$tunel.Id | Set-Content (Join-Path $pasta 'tunel.pid')
$url = $null
for ($i = 0; $i -lt 90 -and -not $url; $i++) {
  Start-Sleep 1
  try { $txt = Get-Content $logTunel -Raw -ErrorAction Stop } catch { $txt = '' }
  if ($txt -match 'https://[a-z0-9-]+\.trycloudflare\.com') { $url = $Matches[0] }
}
if (-not $url) { Erro "O túnel não mostrou o endereço. Veja o arquivo $logTunel" }
$url | Set-Content (Join-Path $pasta 'endereco.txt')
Write-Host "Endereço público: $url" -ForegroundColor Green
Write-Host "URL do webhook:   $url/webhooks/mercadopago" -ForegroundColor Green

Passo 'Webhook no painel do Mercado Pago'
if (Segredo) {
  Write-Host 'O endereço do túnel muda toda vez. Cole a URL do webhook acima no painel do Mercado Pago'
  Write-Host '(sua aplicação > Webhooks > Configurar notificações > modo de teste) e salve.'
  if ($Modo -eq 'assinatura') {
    Write-Host 'Em "Configuração de webhooks" (modo de teste), confira que estão MARCADOS os eventos de assinaturas' -ForegroundColor Yellow
    Write-Host '(subscription_preapproval e subscription_authorized_payment, no grupo de planos e assinaturas) e "Pagamentos".' -ForegroundColor Yellow
    Write-Host 'Evento desmarcado não chega e não é reenviado depois.' -ForegroundColor Yellow
  }
  Read-Host 'Depois aperte Enter'
} else {
  Write-Host 'Esperando a assinatura secreta do webhook no arquivo apps\api\.env ...' -ForegroundColor Yellow
  Write-Host '(configure o webhook com a URL acima, eventos "Order (Mercado Pago)", "Pagamentos" e os de assinaturas, e cole a assinatura no .env)'
  while (-not (Segredo)) { Start-Sleep 3 }
  Write-Host 'Assinatura secreta encontrada.'
}

Passo 'Servidor do Ilook'
npm run --silent semear
if ($Modo -eq 'assinatura') {
  npm run --silent mp:preparar-loja-assinatura
  if ($LASTEXITCODE -ne 0) { Erro 'Não foi possível preparar a loja de teste. Veja a mensagem acima.' }
}
$logServidor = Join-Path $pasta 'servidor.log'
$servidor = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'npm start > .teste-mp\servidor.log 2>&1' -WorkingDirectory $api -WindowStyle Hidden -PassThru
$servidor.Id | Set-Content (Join-Path $pasta 'servidor.pid')
$saude = $null
$erroSaude = $null
for ($i = 0; $i -lt 60 -and -not $saude; $i++) {
  Start-Sleep 1
  try { $saude = Invoke-RestMethod http://127.0.0.1:3333/saude -TimeoutSec 2 } catch { $erroSaude = $_.Exception.Message }
}
if (-not $saude) { Get-Content $logServidor -Tail 30; Erro "O servidor não respondeu em http://127.0.0.1:3333/saude. Último erro: $erroSaude" }
Write-Host "Servidor ligado. Mercado Pago: $($saude.mercadoPago)"

Passo 'Conferência (token, assinatura e túnel)'
Start-Sleep 3
npm run --silent mp:conferir -- $url | Tee-Object -FilePath (Join-Path $pasta 'conferir.log')

if ($Modo -eq 'pix') {
  Passo 'Pix de teste (cliente "Apro Teste")'
  npm run --silent mp:teste-pix | Tee-Object -FilePath (Join-Path $pasta 'teste-pix.log')
} else {
  Passo 'Mensalidade recorrente (loja de teste)'
  npm run --silent mp:teste-assinatura -- iniciar | Tee-Object -FilePath (Join-Path $pasta 'teste-assinatura.log')
  $iniciou = ($LASTEXITCODE -eq 0)
  $arqCheckout = Join-Path $pasta 'checkout-assinatura.txt'
  if ($iniciou -and (Test-Path $arqCheckout)) {
    $checkout = (Get-Content $arqCheckout -Raw).Trim()
    Write-Host ''
    Write-Host 'Abrindo o checkout numa janela InPrivate do Edge (sem a sua conta real do Mercado Pago).' -ForegroundColor Cyan
    Write-Host 'Na janela que abrir:' -ForegroundColor Cyan
    Write-Host '  1. Entre com a conta COMPRADORA de teste (usuário e senha da tela "Contas de teste").'
    Write-Host '  2. Pague com um CARTÃO DE TESTE de crédito; nome do titular: APRO; CPF de teste.'
    Write-Host '  3. Confirme a assinatura. Nunca use cartão ou conta real.'
    try { Start-Process msedge -ArgumentList '--inprivate', $checkout } catch { Write-Host "Abra este link numa janela anônima: $checkout" }
  }
  # Sempre acompanha (também quando a assinatura já estava autorizada e só falta o Ilook conferir).
  if ($iniciou) {
    npm run --silent mp:teste-assinatura -- acompanhar | Tee-Object -FilePath (Join-Path $pasta 'teste-assinatura.log') -Append
  }
  Write-Host "`nAvisos de assinatura recebidos pelo servidor:" -ForegroundColor Cyan
  Select-String -Path $logServidor -Pattern 'subscription_preapproval|subscription_authorized_payment|mensalidade' |
    Select-Object -Last 12 | ForEach-Object { $_.Line.Substring(0, [Math]::Min(220, $_.Line.Length)) }
}

Write-Host "`nO túnel e o servidor continuam ligados para você testar no app." -ForegroundColor Cyan
Write-Host "Registro do servidor: $logServidor"
Read-Host 'Aperte Enter para DESLIGAR o túnel e o servidor'
taskkill /PID $servidor.Id /T /F 2>$null | Out-Null
taskkill /PID $tunel.Id /T /F 2>$null | Out-Null
Remove-Item (Join-Path $pasta '*.pid') -ErrorAction SilentlyContinue
