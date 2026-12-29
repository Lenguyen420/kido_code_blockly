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

. (Join-Path $PSScriptRoot 'esp-idf-environment.ps1')
Initialize-KidoIdfEnvironment -ToolsRoot $EspressifRoot -Version $IdfVersion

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
    $versionSource = Get-Content -LiteralPath (Join-Path $env:IDF_PATH 'tools/cmake/version.cmake') -Raw
    $parts = foreach ($part in 'MAJOR','MINOR','PATCH') {
        [regex]::Match($versionSource, "set\(IDF_VERSION_$part\s+(\d+)\)").Groups[1].Value
    }
    $actualVersion = $parts -join '.'
    if ($actualVersion -ne $IdfVersion) {
        throw "Expected ESP-IDF $IdfVersion. Found ESP-IDF $actualVersion."
    }
    Write-Host "ESP-IDF $actualVersion"
}

$projectDirectory = (Resolve-Path (Join-Path $PSScriptRoot '../firmware/esp32')).Path
$buildName = if ($ReuseBuild) { "studio-$Target" } else { 'blockly-' + $Target + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8) }
$buildDirectory = Join-Path $projectDirectory "build/$buildName"
New-Item -ItemType Directory -Path $buildDirectory -Force | Out-Null
$programSource = Join-Path $buildDirectory 'kido_program.cpp'
if (-not (Test-Path -LiteralPath $programSource) -or
    (Get-FileHash -LiteralPath $program.FullName).Hash -ne (Get-FileHash -LiteralPath $programSource).Hash) {
    # Copy-Item preserves the export timestamp. Ninja must see changed content
    # even when switching back to an older saved program.
    [IO.File]::WriteAllBytes($programSource, [IO.File]::ReadAllBytes($program.FullName))
}
$sdkConfig = Join-Path $buildDirectory 'sdkconfig'
$defaults = Join-Path $projectDirectory 'sdkconfig.defaults'
$upgradeFlashConfig = $ReuseBuild -and (Test-Path -LiteralPath $sdkConfig -PathType Leaf) -and
    (Select-String -LiteralPath $defaults -Pattern '^CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y$' -Quiet) -and
    (Select-String -LiteralPath $sdkConfig -Pattern '^CONFIG_ESPTOOLPY_FLASHSIZE="2MB"$' -Quiet)
if ($upgradeFlashConfig) {
    # A generated 2 MB config overrides the shared defaults, including the IoT options.
    $backup = "$sdkConfig.pre-4mb.$([guid]::NewGuid().ToString('N').Substring(0, 8))"
    Move-Item -LiteralPath $sdkConfig -Destination $backup
    Write-Host "Regenerating ESP-IDF sdkconfig for the 4 MB partition table. Backup: $backup"
}
. (Join-Path $PSScriptRoot 'esp32-ota-config.ps1')
Set-KidoOtaConfig $sdkConfig
$cacheArgs = @()
if ($env:IDF_CCACHE_ENABLE -ne '0' -and (Get-Command ccache.exe -CommandType Application -ErrorAction SilentlyContinue)) {
    $cacheArgs += '--ccache'
    Write-Host 'ESP-IDF ccache enabled.'
}
$stampPath = Join-Path $buildDirectory 'kido-build-environment.txt'
$cmakeCache = Join-Path $buildDirectory 'CMakeCache.txt'
$stampInputs = @($env:IDF_PATH, $env:IDF_PYTHON_ENV_PATH, $env:Path, $Target, ($cacheArgs -join ' '))
foreach ($relative in 'CMakeLists.txt','main/CMakeLists.txt','sdkconfig.defaults',"sdkconfig.defaults.$Target",'dependencies.lock','kido-ota.csv') {
    $inputFile = Join-Path $projectDirectory $relative
    if (Test-Path -LiteralPath $inputFile -PathType Leaf) {
        $stampInputs += (Get-FileHash -LiteralPath $inputFile).Hash
    }
}
$stamp = $stampInputs -join '|'
$ninja = $null
if ($ReuseBuild -and -not $Port -and -not $upgradeFlashConfig -and (Test-Path -LiteralPath $stampPath) -and
    (Get-Content -LiteralPath $stampPath -Raw) -eq $stamp -and (Test-Path -LiteralPath $cmakeCache)) {
    $ninjaEntry = Select-String -LiteralPath $cmakeCache -Pattern '^CMAKE_MAKE_PROGRAM:FILEPATH=(.+[/\\]ninja\.exe)$'
    if ($ninjaEntry) { $ninja = $ninjaEntry.Matches[0].Groups[1].Value }
}

Push-Location $projectDirectory
try {
    if ($ninja -and (Test-Path -LiteralPath $ninja -PathType Leaf) -and (Test-Path -LiteralPath (Join-Path $buildDirectory 'build.ninja'))) {
        Write-Host 'Incremental ESP-IDF: Ninja'
        & $ninja -C $buildDirectory
        if ($LASTEXITCODE -ne 0) { throw "Ninja build failed ($LASTEXITCODE)." }
    } else {
        Invoke-IdfPython $idfCli @cacheArgs -B $buildDirectory -D "IDF_TARGET=$Target" -D "SDKCONFIG=$sdkConfig" -D "KIDO_PROGRAM_SOURCE=$programSource" build
        if ($ReuseBuild) { [IO.File]::WriteAllText($stampPath, $stamp) }
    }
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
