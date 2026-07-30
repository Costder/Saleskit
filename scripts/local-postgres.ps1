[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("setup", "start", "status", "stop")]
  [string]$Action
)

$ErrorActionPreference = "Stop"

$distro = if ($env:JOBPILOT_LOCAL_POSTGRES_WSL_DISTRO) {
  $env:JOBPILOT_LOCAL_POSTGRES_WSL_DISTRO
} else {
  "Ubuntu-22.04"
}

function Invoke-WslBash {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Script,
    [switch]$Root
  )

  $arguments = @("-d", $distro)
  if ($Root) {
    $arguments += @("-u", "root")
  }
  $encodedScript = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script))
  $arguments += @("--", "bash", "-lc", "echo $encodedScript | base64 --decode | bash")
  & wsl.exe @arguments
  if ($LASTEXITCODE -ne 0) {
    throw "WSL PostgreSQL command failed with exit code $LASTEXITCODE."
  }
}

function Get-WslPath {
  param([Parameter(Mandatory = $true)][string]$WindowsPath)

  $wslInput = $WindowsPath.Replace("\", "/")
  $value = & wsl.exe -d $distro -- wslpath -a $wslInput
  if ($LASTEXITCODE -ne 0 -or -not $value) {
    throw "Could not map $WindowsPath into the $distro filesystem."
  }
  return $value.Trim()
}

function Invoke-ClusterAction {
  param([Parameter(Mandatory = $true)][string]$ClusterAction)

  Invoke-WslBash -Root -Script @"
set -euo pipefail
service postgresql $ClusterAction >/dev/null
pg_isready --host=127.0.0.1 --port=5432 --quiet
"@
}

switch ($Action) {
  "setup" {
    $projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
    $envFile = Join-Path $projectRoot ".env.local"
    $wslEnvFile = Get-WslPath -WindowsPath $envFile
    $setupScript = @'
set -euo pipefail

if ! command -v psql >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql
fi

read -r version cluster < <(pg_lsclusters --no-header | awk 'NR == 1 { print $1, $2 }')
config_file="/etc/postgresql/${version}/${cluster}/postgresql.conf"

set_config() {
  key="$1"
  value="$2"
  if grep -Eq "^[[:space:]#]*${key}[[:space:]]*=" "$config_file"; then
    sed -i -E "s|^[[:space:]#]*${key}[[:space:]]*=.*|${key} = ${value}|" "$config_file"
  else
    printf '\n%s = %s\n' "$key" "$value" >> "$config_file"
  fi
}

set_config listen_addresses "'localhost'"
set_config max_connections 10
set_config shared_buffers "'64MB'"
set_config work_mem "'4MB'"
set_config maintenance_work_mem "'32MB'"
set_config effective_cache_size "'512MB'"
set_config max_wal_size "'256MB'"
set_config min_wal_size "'80MB'"

service postgresql restart >/dev/null
pg_isready --host=127.0.0.1 --port=5432 --quiet

password="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
if runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'jobpilot'" | grep -q 1; then
  runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "ALTER ROLE jobpilot WITH LOGIN PASSWORD '${password}'" >/dev/null
else
  runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "CREATE ROLE jobpilot WITH LOGIN PASSWORD '${password}'" >/dev/null
fi

if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'jobpilot'" | grep -q 1; then
  runuser -u postgres -- createdb --owner=jobpilot jobpilot
fi

env_file='__JOBPILOT_ENV_FILE__'
touch "$env_file"
temporary_env_file="${env_file}.jobpilot-local.tmp"
grep -v -E '^[[:space:]]*(DATABASE_URL|LOCAL_AUTH_BYPASS)=' "$env_file" > "$temporary_env_file" || true
printf '\nDATABASE_URL=postgresql://jobpilot:%s@127.0.0.1:5432/jobpilot\n' "$password" >> "$temporary_env_file"
printf 'LOCAL_AUTH_BYPASS=true\n' >> "$temporary_env_file"
mv "$temporary_env_file" "$env_file"

PGPASSWORD="$password" psql "postgresql://jobpilot:${password}@127.0.0.1:5432/jobpilot" -v ON_ERROR_STOP=1 -c 'SELECT 1' >/dev/null
printf 'Local PostgreSQL is ready at 127.0.0.1:5432/jobpilot.\n'
'@
    Invoke-WslBash -Root -Script $setupScript.Replace("__JOBPILOT_ENV_FILE__", $wslEnvFile)
  }
  "start" {
    Invoke-ClusterAction -ClusterAction "start"
    Write-Output "Local PostgreSQL is ready."
  }
  "stop" {
    Invoke-WslBash -Root -Script "set -euo pipefail; service postgresql stop >/dev/null"
    Write-Output "Local PostgreSQL stopped."
  }
  "status" {
    Invoke-WslBash -Root -Script "set -euo pipefail; pg_isready --host=127.0.0.1 --port=5432"
  }
}
