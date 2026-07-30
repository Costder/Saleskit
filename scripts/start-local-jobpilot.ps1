[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("dev", "start")]
  [string]$Mode
)

$ErrorActionPreference = "Stop"
$port = if ($env:JOBPILOT_LOCAL_PORT) {
  [int]$env:JOBPILOT_LOCAL_PORT
} else {
  3001
}

if ($port -lt 1 -or $port -gt 65535) {
  throw "JOBPILOT_LOCAL_PORT must be between 1 and 65535."
}

& npm.cmd run db:local:start
if ($LASTEXITCODE -ne 0) {
  throw "Local PostgreSQL did not start."
}

if ($Mode -eq "dev") {
  & npm.cmd run dev -- --hostname 127.0.0.1 --port $port
} else {
  & npm.cmd run start -- --hostname 127.0.0.1 --port $port
}

exit $LASTEXITCODE
