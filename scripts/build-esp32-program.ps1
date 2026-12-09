[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Source,
    [ValidateSet('esp32', 'esp32s3', 'esp32c3')][string]$Target = 'esp32',
    [ValidatePattern('^COM[1-9][0-9]*$')][string]$Port,
    [switch]$ManualBoot,
    [switch]$ReuseBuild,
    [string]$EspressifRoot = $(if ($env:IDF_TOOLS_PATH) { $env:IDF_TOOLS_PATH } else { Join-Path $env:SystemDrive 'Espressif' }),
    [ValidatePattern('^\d+\.\d+\.\d+$')][string]$IdfVersion
)

$ErrorActionPreference = 'Stop'
$program = Get-Item -LiteralPath $Source
if ($program.PSIsContainer -or $program.Extension -ne '.cpp') {
    throw 'Select the .cpp file exported by the ESP-IDF button in Kido.'
}
if ($ManualBoot -and -not $Port) {
    throw '-ManualBoot requires -Port.'
}

if (-not $env:IDF_PATH -or -not $env:IDF_PYTHON_ENV_PATH) {
    $frameworkPattern = if ($IdfVersion) { '^esp-idf-v' + [regex]::Escape($IdfVersion) + '$' } else { '^esp-idf-v5\.5(\.\d+)?$' }
    $framework = Get-ChildItem -LiteralPath (Join-Path $EspressifRoot 'frameworks') -Directory -ErrorAction SilentlyContinue |
        Where-Object Name -Match $frameworkPattern |
        Sort-Object { [version]($_.Name -replace '^esp-idf-v', '') } -Descending |
        Select-Object -First 1
    $pythonEnvironment = Get-ChildItem -LiteralPath (Join-Path $EspressifRoot 'python_env') -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like 'idf5.5_*_env' -and (Test-Path (Join-Path $_.FullName 'Scripts/python.exe')) } |
        Select-Object -First 1
    if (-not $framework -or -not $pythonEnvironment) {
        $expected = if ($IdfVersion) { $IdfVersion } else { '5.5' }
        throw "ESP-IDF $expected tools were not found. Open an activated ESP-IDF PowerShell terminal or configure the Espressif root."
    }
    $env:IDF_TOOLS_PATH = $EspressifRoot
    $env:IDF_PYTHON_ENV_PATH = $pythonEnvironment.FullName
    $env:Path = (Join-Path $pythonEnvironment.FullName 'Scripts') + ';' + $env:Path
    & {
        $ErrorActionPreference = 'Continue'
        . (Join-Path $framework.FullName 'export.ps1')
    }
}

$idfPython = Join-Path $env:IDF_PYTHON_ENV_PATH 'Scripts/python.exe'
$idfCli = Join-Path $env:IDF_PATH 'tools/idf.py'
if (-not (Test-Path -LiteralPath $idfPython) -or -not (Test-Path -LiteralPath $idfCli)) {
    throw 'ESP-IDF activation failed. Check the installed ESP-IDF PowerShell environment.'
}

function Invoke-IdfPython {
    $ErrorActionPreference = 'Continue'
    & $idfPython @args
    if ($LASTEXITCODE -ne 0) { throw "ESP-IDF command failed ($LASTEXITCODE)." }
}

if ($IdfVersion) {
    $actualVersion = Invoke-IdfPython $idfCli --version
    $requiredPattern = '\bESP-IDF\s+v?' + [regex]::Escape($IdfVersion) + '(?:-dirty)?(?:\s|$)'
    if (-not ($actualVersion -match $requiredPattern)) {
        throw "Expected ESP-IDF $IdfVersion. Found: $actualVersion"
    }
    Write-Host $actualVersion
}

$projectDirectory = (Resolve-Path (Join-Path $PSScriptRoot '../firmware/esp32')).Path
$buildName = if ($ReuseBuild) { "studio-$Target" } else { 'blockly-' + $Target + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8) }
$buildDirectory = Join-Path $projectDirectory "build/$buildName"
New-Item -ItemType Directory -Path $buildDirectory -Force | Out-Null
$programSource = Join-Path $buildDirectory 'kido_program.cpp'
if (-not (Test-Path -LiteralPath $programSource) -or
    (Get-FileHash -LiteralPath $program.FullName).Hash -ne (Get-FileHash -LiteralPath $programSource).Hash) {
    Copy-Item -LiteralPath $program.FullName -Destination $programSource
}
$sdkConfig = Join-Path $buildDirectory 'sdkconfig'

Push-Location $projectDirectory
try {
    Invoke-IdfPython $idfCli -B $buildDirectory -D "IDF_TARGET=$Target" -D "SDKCONFIG=$sdkConfig" -D "KIDO_PROGRAM_SOURCE=$programSource" build
    Write-Host "Firmware build: $buildDirectory"
    if ($Port) {
        Write-Host "Flashing $Port"
        if ($ManualBoot) {
            Push-Location $buildDirectory
            try {
                Invoke-IdfPython -m esptool --chip $Target --port $Port --before no_reset --after hard_reset write_flash '@flash_args'
            } finally {
                Pop-Location
            }
        } else {
            Invoke-IdfPython $idfCli -B $buildDirectory -p $Port flash
        }
    }
} finally {
    Pop-Location
}
