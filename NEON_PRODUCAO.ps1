param([ValidateSet('Verificar','Aplicar','ValidarCredencial')][string]$Acao = 'Verificar')
$ErrorActionPreference = 'Stop'
$site = $PSScriptRoot
$portable = Join-Path (Split-Path $site -Parent) '.runtime\node.exe'
$node24 = if (Test-Path -LiteralPath $portable) { $portable } else { (Get-Command node.exe -ErrorAction Stop).Source }
$version = & $node24 --version
if ($version -notmatch '^v24\.') { throw 'Instale Node.js 24 LTS ou use o runtime portatil preparado.' }
if (-not (Test-Path -LiteralPath (Join-Path $site 'node_modules\pg\package.json'))) { throw 'Instale as dependencias do ECOPOINT_SITE com Node.js 24 e npm ci.' }

function Read-Hidden([string]$Label) {
 $secret = Read-Host $Label -AsSecureString
 $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
 try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) } finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secret.Dispose()
 }
}

$payload = @{}
$mode = switch ($Acao) {
 'Verificar' {
  $payload.password = Read-Hidden 'Senha nova da role neondb_owner (somente a senha)'
  'verificar'
 }
 'Aplicar' {
  $receipt = Join-Path $site '.local\neon-production\preflight.json'
  if (-not (Test-Path -LiteralPath $receipt)) { throw 'Execute a previa antes de aplicar.' }
  $proof = Get-Content -LiteralPath $receipt -Raw | ConvertFrom-Json
  $phrase = 'APLICAR ' + $proof.fingerprint.Substring(0,12)
  Write-Host ('Destino: ' + $proof.destination.project + ' / ' + $proof.destination.branch + ' / ' + $proof.destination.database)
  $payload.confirmation = Read-Host ('Depois de autorizar a migracao, confirme digitando ' + $phrase)
  if ($payload.confirmation -cne $phrase) { throw 'Operacao cancelada.' }
  $payload.password = Read-Hidden 'Senha nova da role neondb_owner'
  $payload.appPassword = Read-Hidden 'Senha TEMPORARIA de ecopoint_app, gerada e salva no gerenciador de senhas (32 a 128 caracteres A-Z, a-z, 0-9, - e _)'
  if ($payload.appPassword -cnotmatch '^[A-Za-z0-9_-]{32,128}$' -or $payload.appPassword -ceq $payload.password) { throw 'A senha do site precisa ser forte e independente.' }
  if ((Read-Hidden 'Repita a senha de ecopoint_app') -cne $payload.appPassword) { throw 'As senhas de ecopoint_app divergem.' }
  'aplicar'
 }
 'ValidarCredencial' {
  $payload.appPassword = Read-Hidden 'Senha de ecopoint_app'
  'validar-credencial'
 }
}

$start = [Diagnostics.ProcessStartInfo]::new()
$start.FileName = $node24
$start.Arguments = '"'+ (Join-Path $site 'scripts\neon-production.mjs') +'" ' + $mode
$start.WorkingDirectory = $site
$start.UseShellExecute = $false
$start.RedirectStandardInput = $true
foreach ($key in 'NODE_OPTIONS','NODE_DEBUG','NODE_EXTRA_CA_CERTS','NODE_TLS_REJECT_UNAUTHORIZED','PGSSLMODE','PGOPTIONS','PGPASSWORD','PGPASSFILE','PGSERVICE','PGSERVICEFILE') { $start.EnvironmentVariables.Remove($key) }
$proc = [Diagnostics.Process]::Start($start)
try {
 $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress))
 $proc.StandardInput.Close()
 $payload.Clear()
 $proc.WaitForExit()
 $exitValue = $proc.ExitCode
} finally {
 $proc.Dispose()
}
exit $exitValue
