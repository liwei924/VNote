param([switch]$PrepareOnly)
$ErrorActionPreference = 'Stop'
# Generate independent random secrets only for a new installation.
function New-VNoteSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}

Push-Location $PSScriptRoot
try {
    if (-not (Test-Path -LiteralPath '.env')) {
        $lines = @(
            "VNOTE_ROOT_PASSWORD=$(New-VNoteSecret)"
            "VNOTE_DB_PASSWORD=$(New-VNoteSecret)"
            "VNOTE_REDIS_PASSWORD=$(New-VNoteSecret)"
            "VNOTE_MINIO_ROOT_PASSWORD=$(New-VNoteSecret)"
            "VNOTE_OBJECT_PASSWORD=$(New-VNoteSecret)"
            "VNOTE_PORT=8160"
            "VNOTE_SECURE=false"
            "VNOTE_SMTP_HOST="
            "VNOTE_SMTP_PORT=587"
            "VNOTE_SMTP_USER="
            "VNOTE_SMTP_FROM="
            "VNOTE_SMTP_PASSWORD="
        )
        $file = [IO.File]::Open((Join-Path $PSScriptRoot '.env'), 'CreateNew', 'Write', 'None')
        try {
            $bytes = [Text.Encoding]::UTF8.GetBytes(($lines -join "`n") + "`n")
            $file.Write($bytes, 0, $bytes.Length)
        } finally { $file.Dispose() }
        Write-Host 'Created deploy/.env. Keep this file private and back it up.'
    }
    if (-not (Select-String -Path .env -Pattern '^VNOTE_SMTP_HOST=.+' -Quiet)) {
        Write-Warning 'Email registration needs SMTP. Fill deploy/.env and rerun start.ps1.'
    }
    if ($PrepareOnly) { return }
    docker compose --env-file .env config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Check Docker Compose configuration and version.' }
    docker compose --env-file .env up --build -d --wait --wait-timeout 240
    if ($LASTEXITCODE -ne 0) { throw 'Startup failed. Run docker compose logs --tail 80 in deploy.' }
    Write-Host 'VNote ready. Open the following address in your browser:'
    docker compose port app 8160
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read VNote port.' }
} finally { Pop-Location }
