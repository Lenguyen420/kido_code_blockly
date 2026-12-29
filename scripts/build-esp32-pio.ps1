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

$destination = Join-Path $project "src/kido_program.$Target.cpp"
$newProgram = -not (Test-Path -LiteralPath $destination)
if ($newProgram -or
    (Get-FileHash -LiteralPath $program.FullName).Hash -ne (Get-FileHash -LiteralPath $destination).Hash) {
    [IO.File]::WriteAllBytes($destination, [IO.File]::ReadAllBytes($program.FullName))
}
# PIO only refreshes its CMake source list when configuration inputs change.
$sdkConfig = Join-Path $project "sdkconfig.$environment"
. (Join-Path $PSScriptRoot 'esp32-ota-config.ps1')
$partitions = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../firmware/esp32/kido-ota.csv'))
Update-KidoBuildFile (Join-Path $project 'kido-ota.csv') $partitions
Set-KidoOtaConfig $sdkConfig
$usesIchi = Select-String -LiteralPath $destination -SimpleMatch 'kido_ichi_iot.hpp' -Quiet
if ($usesIchi) {
    # ESP-IDF 6 ships MQTT and cJSON as managed components.
    $manifest = Join-Path $project 'src/idf_component.yml'
    if (-not (Test-Path -LiteralPath $manifest)) {
        Update-KidoBuildFile $manifest "dependencies:`n  espressif/mqtt: '^1.0.0'`n  espressif/cjson: '^1.7.19'`n"
    }
    if (Test-Path -LiteralPath $sdkConfig) {
        $config = [IO.File]::ReadAllText($sdkConfig)
        if ($config -notmatch '(?m)^CONFIG_MQTT_PROTOCOL_5=y\r?$') {
            $config = $config -replace '(?m)^(?:# CONFIG_MQTT_PROTOCOL_5 is not set|CONFIG_MQTT_PROTOCOL_5=.*)\r?\n', ''
            Update-KidoBuildFile $sdkConfig ($config.TrimEnd() + "`nCONFIG_MQTT_PROTOCOL_5=y`n")
        }
    }
}
# The companion PlatformIO project builds the same firmware through its src component.
$component = Join-Path $project 'src/CMakeLists.txt'
$componentBuild = [IO.File]::ReadAllText($component)
$dependencyBlock = @'
# Kido OTA dependencies
target_link_libraries(${COMPONENT_LIB} PRIVATE idf::app_update idf::mbedtls)
'@
if (-not $componentBuild.Contains($dependencyBlock)) {
    $componentBuild = $componentBuild.TrimEnd() + "`n`n" + $dependencyBlock + "`n"
}
$liveDependency = 'target_link_libraries(${COMPONENT_LIB} PRIVATE idf::esp_driver_ledc)'
if (-not $componentBuild.Contains($liveDependency)) {
    $componentBuild = $componentBuild.TrimEnd() + "`n" + $liveDependency + "`n"
}
$matrixDependency = 'target_link_libraries(${COMPONENT_LIB} PRIVATE idf::esp_driver_rmt)'
if (-not $componentBuild.Contains($matrixDependency)) {
    $componentBuild = $componentBuild.TrimEnd() + "`n" + $matrixDependency + "`n"
}
$homebitDependency = 'target_link_libraries(${COMPONENT_LIB} PRIVATE idf::esp_driver_i2c)'
if (-not $componentBuild.Contains($homebitDependency)) {
    $componentBuild = $componentBuild.TrimEnd() + "`n" + $homebitDependency + "`n"
}
$ichiSources = 'if(CONFIG_MQTT_PROTOCOL_5)
    target_sources(${COMPONENT_LIB} PRIVATE "${KIDO_FIRMWARE}/kido_ichi_iot.cpp")
    target_link_libraries(${COMPONENT_LIB} PRIVATE idf::esp_wifi idf::esp_event idf::esp_netif)
endif()'
if ($usesIchi -and -not $componentBuild.Contains('kido_ichi_iot.cpp')) {
    $componentBuild = $componentBuild.TrimEnd() + "`n" + $ichiSources + "`n"
}
Update-KidoBuildFile $component $componentBuild
if ($newProgram -and (Test-Path -LiteralPath $sdkConfig -PathType Leaf)) {
    (Get-Item -LiteralPath $sdkConfig).LastWriteTimeUtc = [DateTime]::UtcNow
}
$env:PLATFORMIO_BUILD_DIR = Join-Path $project '.pio/build'
$configDirectory = Join-Path $project '.pio'
New-Item -ItemType Directory -Path $configDirectory -Force | Out-Null
$otaProjectConfig = Join-Path $configDirectory 'kido-ota.ini'
$otaProjectLines = @('[platformio]', "extra_configs = $(Join-Path $project 'platformio.ini')")
# Keep one project configuration across boards so switching targets keeps their build directories.
foreach ($configuredEnvironment in $environments.PSObject.Properties.Value) {
    $otaProjectLines += '', "[env:$configuredEnvironment]", 'board_build.partitions = kido-ota.csv'
}
Update-KidoBuildFile $otaProjectConfig ($otaProjectLines -join "`n")
if (-not $env:PLATFORMIO_BUILD_CACHE_DIR) {
    $env:PLATFORMIO_BUILD_CACHE_DIR = Join-Path $project '.pio/kido-object-cache'
}
$env:PLATFORMIO_FORCE_COLOR = '0'
$env:PYTHONUNBUFFERED = '1'
$env:PYTHONIOENCODING = 'utf-8'
$previousSconsFlags = $env:SCONSFLAGS
try {
    # Reuse recent file signatures when timestamps match; rehash changed inputs.
    if (-not $previousSconsFlags) { $env:SCONSFLAGS = '--max-drift=1' }
    Invoke-Pio run --disable-auto-clean --project-dir $project --project-conf $otaProjectConfig --environment $environment
} finally {
    $env:SCONSFLAGS = $previousSconsFlags
}
Write-Host "Firmware build: $(Join-Path $env:PLATFORMIO_BUILD_DIR $environment)"
