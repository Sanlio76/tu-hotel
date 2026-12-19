<#
.SYNOPSIS
  Respaldo diario automatico: respaldar -> verificar SHA-256 -> cifrar con age
  -> copiar cifrado a Google Drive -> rotar (7 diarios + 4 semanales) -> log.

  Etapa 1 (esta version): sin tarea programada todavia y sin clave privada en
  la PC. La clave publica (age1...) vive en config.json (fuera del repo); la
  privada nunca esta en esta PC ni la usa este script (solo cifra).
  La URL de la base nunca aparece en este script ni en la tarea: la lee
  `npm run db:backup` desde .env.local, como siempre.

  Uso normal:   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup-diario.ps1
  Pruebas:      -SkipBackup usa el ultimo par ya presente en BackupDir;
                los overrides permiten correr todo en carpetas temporales.
#>
param(
  [string]$ConfigPath = "D:\Respaldos\automatico\config.json",
  [string]$BackupDirOverride = "",
  [string]$DriveRootOverride = "",
  [string]$AgeExeOverride = "",
  [string]$AlertPathOverride = "",
  [string]$RepoDir = "",
  [switch]$SkipBackup,
  [switch]$Force
)

$ErrorActionPreference = "Stop"

function Fail-Console([string]$Message) {
  Write-Host "[backup-diario] ERROR: $Message" -ForegroundColor Red
  exit 1
}

# --- Validacion inicial (sin escribir nada si falta la clave o Drive) ---
if (-not (Test-Path $ConfigPath)) {
  Fail-Console "No existe la configuracion en $ConfigPath. Crear D:\Respaldos\automatico\config.json (ver docs/RESPALDOS.md) y reintentar."
}
try {
  $cfg = Get-Content $ConfigPath -Raw | ConvertFrom-Json
} catch {
  Fail-Console "config.json no es JSON valido: $($_.Exception.Message)"
}
$recipient = [string]$cfg.ageRecipient
if ($recipient -notmatch '^age1[0-9a-z]+$') {
  Fail-Console "Falta la clave publica age en config.json (campo ageRecipient, formato age1...). Sin destinatario no se respalda ni se cifra nada."
}
$ageExe = if ($AgeExeOverride) { $AgeExeOverride } elseif ($cfg.ageExe) { [string]$cfg.ageExe } else { "D:\Respaldos\automatico\tools\age\age.exe" }
if (-not (Test-Path $ageExe)) {
  Fail-Console "No se encontro age.exe en $ageExe. Instalarlo portable en D:\Respaldos\automatico\tools\age\ (ver docs/RESPALDOS.md)."
}
$driveRoot = if ($DriveRootOverride) { $DriveRootOverride } elseif ($cfg.drivePath) { [string]$cfg.drivePath } else { "" }
if (-not $driveRoot -or -not (Test-Path $driveRoot)) {
  Fail-Console "La carpeta de Drive no existe: '$driveRoot'. Crear tuhotel-respaldo-cifrado en Mi unidad y ajustar drivePath en config.json."
}
$backupDir = if ($BackupDirOverride) { $BackupDirOverride } elseif ($cfg.backupDir) { [string]$cfg.backupDir } else { "D:\Respaldos\tuhotel" }
if (-not (Test-Path $backupDir)) {
  Fail-Console "La carpeta de respaldos locales no existe: $backupDir"
}
function CfgInt($Name, $Default) {
  $v = $cfg.$Name
  if ($null -eq $v) { return $Default }
  return [int]$v
}
$retentionDaily = CfgInt "retentionDaily" 7
$retentionWeekly = CfgInt "retentionWeekly" 4
$localRetentionDaily = CfgInt "localRetentionDaily" 7
$dedupeHours = CfgInt "dedupeHours" 20
$staleHours = CfgInt "staleHours" 36

$autoDir = Split-Path $ConfigPath -Parent
$logFile = Join-Path $autoDir "backup-diario.log"
$markerFile = Join-Path $autoDir "ultimo-ok.txt"
# La tarea programada corre una COPIA de este script en D:\Respaldos\automatico\
# (fuera del repo): por eso el repo se pasa por -RepoDir y no se deriva de $PSScriptRoot.
$repoRoot = if ($RepoDir) { $RepoDir } else { Split-Path $PSScriptRoot -Parent }

function Write-Log([string]$Message) {
  $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
  Write-Host $line
  Add-Content -Path $logFile -Value $line -Encoding UTF8
}
function Fail([string]$Message) {
  Write-Log "ERROR: $Message"
  exit 1
}
function Get-StampDate([string]$Stamp) {
  return [datetime]::ParseExact($Stamp, "yyyyMMdd-HHmmss", $null)
}

New-Item -ItemType Directory -Force -Path $autoDir | Out-Null
Write-Log "inicio (config=$ConfigPath drive=$driveRoot backupDir=$backupDir skipBackup=$SkipBackup force=$Force)"

# --- Dedupe (<20 h desde el ultimo OK) y alerta por respaldo viejo (>36 h) ---
$lastOk = $null
if (Test-Path $markerFile) {
  try { $lastOk = [datetime]::Parse((Get-Content $markerFile -Raw).Trim()) } catch { $lastOk = $null }
}
if ($lastOk) {
  $ageHours = ((Get-Date) - $lastOk).TotalHours
  $ageTxt = "{0:N1}" -f $ageHours
  if ($ageHours -gt $staleHours) {
    $alertPath = if ($AlertPathOverride) { $AlertPathOverride } else { Join-Path ([Environment]::GetFolderPath('Desktop')) "ALERTA-respaldo-vencido.txt" }
    $alertText = "El ultimo respaldo exitoso fue hace {0:N1} horas ({1}). Revisar D:\Respaldos\automatico\backup-diario.log y el Programador de tareas." -f $ageHours, $lastOk.ToString("yyyy-MM-dd HH:mm:ss")
    Set-Content -Path $alertPath -Value $alertText -Encoding UTF8
    Write-Log "WARN respaldo vencido: ultimo OK hace $ageTxt h; alerta escrita en $alertPath"
  }
  if (-not $Force -and $ageHours -lt $dedupeHours) {
    Write-Log "omitido: ya hay un respaldo OK de hace $ageTxt h (dedupe de $dedupeHours h; usar -Force para forzar)"
    exit 0
  }
}

# --- 1) Respaldar (el script existente lee .env.local; aca no se toca eso) ---
if (-not $SkipBackup) {
  $prevBackupDir = $env:BACKUP_DIR
  try {
    if ($BackupDirOverride) { $env:BACKUP_DIR = $BackupDirOverride }
    Push-Location $repoRoot
    $out = & npm run db:backup 2>&1
    $code = $LASTEXITCODE
    $out | Where-Object { $_ -match 'Respaldo listo|Auth listo|SHA-256|fallo|Error|error' } | ForEach-Object { Write-Log ("npm: " + ($_ -replace '\s+', ' ').Trim()) }
    Pop-Location
  } finally {
    if ($null -eq $prevBackupDir) { Remove-Item Env:BACKUP_DIR -ErrorAction SilentlyContinue } else { $env:BACKUP_DIR = $prevBackupDir }
  }
  if ($code -ne 0) { Fail "db:backup termino con codigo $code; no se cifra ni se copia nada." }
} else {
  Write-Log "skip-backup: se usa el ultimo par ya presente en $backupDir"
}

# --- 2) Ultimo par + verificacion SHA-256 contra manifiestos ---
$pubFile = Get-ChildItem $backupDir -Filter "tuhotel-*.dump" |
  Where-Object { $_.Name -notlike "tuhotel-auth-*" -and $_.Name -match '^tuhotel-\d{8}-\d{6}\.dump$' } |
  Sort-Object Name -Descending | Select-Object -First 1
if (-not $pubFile) { Fail "No hay ningun respaldo tuhotel-*.dump en $backupDir" }
$stamp = $pubFile.BaseName -replace '^tuhotel-', ''
$authFile = Get-Item (Join-Path $backupDir ("tuhotel-auth-{0}.dump" -f $stamp)) -ErrorAction SilentlyContinue
if (-not $authFile) { Fail "Falta el par auth tuhotel-auth-$stamp.dump en $backupDir" }
foreach ($f in @($pubFile, $authFile)) {
  $manPath = "$($f.FullName).json"
  if (-not (Test-Path $manPath)) { Fail "Falta el manifiesto $manPath" }
  $man = Get-Content $manPath -Raw | ConvertFrom-Json
  $hash = (Get-FileHash $f.FullName -Algorithm SHA256).Hash.ToLower()
  if ($hash -ne ([string]$man.sha256).ToLower() -or $f.Length -ne [long]$man.tamanoBytes) {
    Fail "SHA-256/tamano no coincide con el manifiesto para $($f.Name); se aborta sin cifrar."
  }
}
Write-Log "verificado SHA-256 del par $stamp"

# --- 3) Cifrar con age (solo clave publica) en staging local ---
$staging = Join-Path $autoDir ("cifrados\" + $stamp)
New-Item -ItemType Directory -Force -Path $staging | Out-Null
$encrypted = @()
foreach ($f in @($pubFile, $authFile)) {
  $dest = Join-Path $staging ($f.Name + ".age")
  & $ageExe -r $recipient -o $dest $f.FullName
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $dest) -or (Get-Item $dest).Length -eq 0) {
    Fail "age no pudo cifrar $($f.Name) (codigo $LASTEXITCODE)."
  }
  Copy-Item "$($f.FullName).json" (Join-Path $staging ($f.Name + ".json"))
  $encrypted += $dest
  Write-Log "cifrado $($f.Name) -> $($f.Name).age ($((Get-Item $dest).Length) bytes, sha256 $((Get-FileHash $dest -Algorithm SHA256).Hash.ToLower()))"
}

# --- 4) Copiar cifrado a Drive (temporal + renombrar) y promover semanal ---
function Copy-ToDrive([string]$Kind) {
  $finalDir = Join-Path $driveRoot $Kind
  $destDir = Join-Path $finalDir $stamp
  New-Item -ItemType Directory -Force -Path $finalDir | Out-Null
  if (Test-Path $destDir) {
    Write-Log "drive $Kind/$stamp ya existe; se omite la copia"
    return
  }
  $tmpDir = Join-Path $finalDir (".uploading-" + $stamp)
  if (Test-Path $tmpDir) { Remove-Item $tmpDir -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
  foreach ($src in $encrypted) { Copy-Item $src (Join-Path $tmpDir (Split-Path $src -Leaf)) }
  Copy-Item (Join-Path $staging ($pubFile.Name + ".json")) (Join-Path $tmpDir ($pubFile.Name + ".json"))
  Copy-Item (Join-Path $staging ($authFile.Name + ".json")) (Join-Path $tmpDir ($authFile.Name + ".json"))
  Rename-Item $tmpDir (Split-Path $destDir -Leaf)
  Write-Log "drive $Kind/$stamp copiado y renombrado"
}
Copy-ToDrive "diarios"
$stampDate = Get-StampDate $stamp
$semanalesDir = Join-Path $driveRoot "semanales"
$hasRecentWeekly = $false
if (Test-Path $semanalesDir) {
  foreach ($d in (Get-ChildItem $semanalesDir -Directory)) {
    if ($d.Name -match '^\d{8}-\d{6}$' -and ((Get-StampDate $d.Name) -ge $stampDate.AddDays(-6))) { $hasRecentWeekly = $true }
  }
}
if ($stampDate.DayOfWeek -eq [DayOfWeek]::Sunday -or -not $hasRecentWeekly) {
  Copy-ToDrive "semanales"
} else {
  Write-Log "sin promocion semanal (ya hay una de esta semana)"
}

# --- 5) Rotacion: Drive (7 diarios + 4 semanales) y locales en D: (7 pares) ---
function Rotate-StampedDirs([string]$Root, [int]$Keep) {
  if (-not (Test-Path $Root)) { return }
  $dirs = @(Get-ChildItem $Root -Directory | Where-Object { $_.Name -match '^\d{8}-\d{6}$' } | Sort-Object Name -Descending)
  foreach ($d in ($dirs | Select-Object -Skip $Keep)) {
    if (-not $d.FullName.StartsWith($Root)) { Fail "Ruta fuera de Drive al rotar: $($d.FullName)" }
    Remove-Item $d.FullName -Recurse -Force
    Write-Log "rotado drive: borrado $($d.Name)"
  }
}
Rotate-StampedDirs (Join-Path $driveRoot "diarios") $retentionDaily
Rotate-StampedDirs (Join-Path $driveRoot "semanales") $retentionWeekly

$pairStamps = @(Get-ChildItem $backupDir -Filter "tuhotel-*.dump" |
  Where-Object { $_.Name -notlike "tuhotel-auth-*" -and $_.Name -match '^tuhotel-\d{8}-\d{6}\.dump$' } |
  ForEach-Object { $_.BaseName -replace '^tuhotel-', '' } | Sort-Object -Unique -Descending)
foreach ($s in ($pairStamps | Select-Object -Skip $localRetentionDaily)) {
  foreach ($name in @("tuhotel-$s.dump", "tuhotel-$s.dump.json", "tuhotel-auth-$s.dump", "tuhotel-auth-$s.dump.json")) {
    $p = Join-Path $backupDir $name
    if (Test-Path $p) { Remove-Item $p -Force }
  }
  Write-Log "rotado local: borrado el par $s"
}

# --- 6) Marcador de ultimo OK + limpieza del staging ---
$diarioDest = Join-Path $driveRoot ("diarios\" + $stamp)
if (-not (Test-Path $diarioDest)) { Fail "La copia en Drive no quedo en $diarioDest; no se marca OK." }
Set-Content -Path $markerFile -Value (Get-Date -Format "o") -Encoding UTF8
Remove-Item $staging -Recurse -Force
Write-Log "OK respaldo $stamp cifrado y copiado a Drive; staging local eliminado"
Write-Host "[backup-diario] OK $stamp"
exit 0
