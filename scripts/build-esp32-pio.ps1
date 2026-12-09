[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Source,
    [ValidateSet('esp32', 'esp32s3', 'esp32c3')][string]$Target = 'esp32s3',
    [string]$PlatformIoExecutable = $env:KIDO_PIO_EXE
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$program = Get-Item -LiteralPath $Source
if ($program.PSIsContainer -or $program.Extension -ne '.cpp') {
    throw 'Select the .platformio.cpp file exported by Kido.'
}

$pio = $PlatformIoExecutable
if (-not $pio) {
    $command = Get-Command pio.exe, platformio.exe -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    $pio = if ($command) { $command.Source } else { Join-Path $env:USERPROFILE '.platformio/penv/Scripts/pio.exe' }
}
if (-not (Test-Path -LiteralPath $pio -PathType Leaf)) {
    throw 'PlatformIO Core CLI was not found. Install it through PIO Home or set KIDO_PIO_EXE to pio.exe.'
}
$projectPath = Join-Path $PSScriptRoot '../../esp32_Devkit_M1'
if (-not (Test-Path -LiteralPath (Join-Path $projectPath 'platformio.ini') -PathType Leaf)) {
    throw 'The esp32_Devkit_M1 project must be next to kido_code_blockly.'
}
$project = (Resolve-Path -LiteralPath $projectPath).Path
$environments = Get-Content -LiteralPath (Join-Path $PSScriptRoot '../src/configs/compiler-targets.json') -Raw | ConvertFrom-Json
$environment = $environments.$Target
if (-not $environment) { throw "No PlatformIO environment configured for $Target." }

function Invoke-Pio {
    $ErrorActionPreference = 'Continue'
    & $pio @args
    if ($LASTEXITCODE -ne 0) { throw "PlatformIO command failed ($LASTEXITCODE)." }
}

Invoke-Pio --version
$destination = Join-Path $project "src/kido_program.$Target.cpp"
$newProgram = -not (Test-Path -LiteralPath $destination)
if ($newProgram -or
    (Get-FileHash -LiteralPath $program.FullName).Hash -ne (Get-FileHash -LiteralPath $destination).Hash) {
    Copy-Item -LiteralPath $program.FullName -Destination $destination
}
# PIO only refreshes its CMake source list when configuration inputs change.
$sdkConfig = Join-Path $project "sdkconfig.$environment"
if ($newProgram -and (Test-Path -LiteralPath $sdkConfig -PathType Leaf)) {
    (Get-Item -LiteralPath $sdkConfig).LastWriteTimeUtc = [DateTime]::UtcNow
}
$env:PLATFORMIO_BUILD_DIR = Join-Path $project '.pio/build'
$env:PLATFORMIO_FORCE_COLOR = '0'
$env:PYTHONUNBUFFERED = '1'
$env:PYTHONIOENCODING = 'utf-8'
Invoke-Pio run --project-dir $project --environment $environment
Write-Host "Firmware build: $(Join-Path $env:PLATFORMIO_BUILD_DIR $environment)"
