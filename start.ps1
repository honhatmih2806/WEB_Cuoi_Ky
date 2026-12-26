$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location $scriptDir
$env:DISABLE_SQLALCHEMY_CEXT = "1"

$python = if (Test-Path "$scriptDir\.venv\Scripts\python.exe") {
    "$scriptDir\.venv\Scripts\python.exe"
} else {
    "python"
}

& $python "$scriptDir\scripts\start_servers.py" *> $null
