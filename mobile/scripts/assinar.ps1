<#
  Assinatura definitiva do Norbi no Android.
  Rode no seu terminal: a senha é digitada por você e nunca passa pelo projeto, pelo GitHub nem pelo Claude.
  1ª vez: cria a chave em Norbi-privado, na sua pasta de usuário. Depois: só assina o app.
#>
param([Parameter(Mandatory)][string]$App)
$ErrorActionPreference = 'Stop'
$privada = Join-Path $env:USERPROFILE 'Norbi-privado'
$chave = Join-Path $privada 'norbi-assinatura.p12'
$java = Get-ChildItem "$env:USERPROFILE\.jdks\*\bin\keytool.exe" | Select-Object -Last 1
$sdk = Get-ChildItem "$env:LOCALAPPDATA\Android\Sdk\build-tools\*\lib\apksigner.jar" | Select-Object -Last 1
if (-not $java -or -not $sdk) { throw 'Não achei o Java ou o Android SDK neste computador.' }
if (-not (Test-Path $App)) { throw "Não achei o app em $App" }
$jdk = $java.Directory.FullName
New-Item -ItemType Directory -Force $privada | Out-Null

if (-not (Test-Path $chave)) {
  Write-Host ''
  Write-Host 'Vou criar a chave. Escolha uma senha com pelo menos 12 letras ou números e guarde no seu gerenciador de senhas.' -ForegroundColor Yellow
  Write-Host 'Enquanto você digita, nada aparece na tela. É normal.' -ForegroundColor Yellow
  & "$jdk\keytool.exe" -genkeypair -keystore $chave -storetype PKCS12 -alias norbi -keyalg RSA -keysize 4096 -validity 18250 -dname 'CN=Norbi'
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $chave)) { throw 'A chave não foi criada. Rode de novo.' }
}

$saida = $App -replace '(-sem-assinatura)?\.apk$', '-assinado.apk'
Write-Host ''
Write-Host 'Agora digite a senha da chave para assinar o app.' -ForegroundColor Yellow
& "$jdk\java.exe" -jar $sdk.FullName sign --ks $chave --ks-type PKCS12 --ks-key-alias norbi --out $saida $App
if ($LASTEXITCODE -ne 0) { throw 'O app não foi assinado. Confira a senha e rode de novo.' }
& "$jdk\java.exe" -jar $sdk.FullName verify --print-certs $saida | Select-String 'certificate (DN|SHA-256)'
if ($LASTEXITCODE -ne 0) { throw 'A assinatura não passou na conferência.' }
Write-Host ''
Write-Host "Pronto! App assinado: $saida" -ForegroundColor Green
Write-Host "Copie a chave para mais dois lugares só seus (pendrive e nuvem privada): $chave" -ForegroundColor Green
Write-Host 'Sem a chave e a senha, não dá para atualizar o app de quem já instalou.' -ForegroundColor Green
