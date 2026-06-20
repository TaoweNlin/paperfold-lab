$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

if (-not (Test-Path -LiteralPath "node_modules")) {
  Write-Host "Installing dependencies..."
  npm install
}

Write-Host "Starting Origami Playground..."
Write-Host "Open http://127.0.0.1:5173"
npm run dev -- --host 127.0.0.1 --port 5173
