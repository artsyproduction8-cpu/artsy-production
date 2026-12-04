$ErrorActionPreference = 'SilentlyContinue'

$dockerExe = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
$composeFile = Join-Path $PSScriptRoot 'docker-compose.yml'

# 1. Start Docker Desktop in background if not running
if (-not (Get-Process -Name 'Docker Desktop' -ErrorAction SilentlyContinue)) {
  if (Test-Path $dockerExe) {
    Start-Process -FilePath $dockerExe -WindowStyle Hidden
  }
}

# 2. Wait up to 120s for Docker engine readiness
$ready = $false
for ($i = 0; $i -lt 40; $i++) {
  docker info *> $null
  if ($LASTEXITCODE -eq 0) {
    $ready = $true
    break
  }
  Start-Sleep -Seconds 3
}

if (-not $ready) {
  exit 1
}

# 3. Ensure all Artsy local ops containers are running
docker compose -f $composeFile up -d *> $null
exit $LASTEXITCODE
