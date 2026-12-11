param(
    [string]$ActivationRoot,
    [string]$ActivationVersion,
    [switch]$ExportEnvironment
)

function Initialize-KidoIdfEnvironment {
    param([string]$ToolsRoot, [string]$Version)

    if ($env:IDF_PATH -and $env:IDF_PYTHON_ENV_PATH) { return }
    $frameworkPattern = if ($Version) { '^esp-idf-v' + [regex]::Escape($Version) + '$' } else { '^esp-idf-v5\.5(\.\d+)?$' }
    $framework = Get-ChildItem -LiteralPath (Join-Path $ToolsRoot 'frameworks') -Directory -ErrorAction SilentlyContinue |
        Where-Object Name -Match $frameworkPattern |
        Sort-Object { [version]($_.Name -replace '^esp-idf-v', '') } -Descending |
        Select-Object -First 1
    $pythonEnvironment = Get-ChildItem -LiteralPath (Join-Path $ToolsRoot 'python_env') -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like 'idf5.5_*_env' -and (Test-Path (Join-Path $_.FullName 'Scripts/python.exe')) } |
        Select-Object -First 1
    if (-not $framework -or -not $pythonEnvironment) {
        $expected = if ($Version) { $Version } else { '5.5' }
        throw "ESP-IDF $expected tools were not found. Open an activated ESP-IDF PowerShell terminal or configure the Espressif root."
    }
    $env:IDF_TOOLS_PATH = $ToolsRoot
    $env:IDF_PYTHON_ENV_PATH = $pythonEnvironment.FullName
    $env:Path = (Join-Path $pythonEnvironment.FullName 'Scripts') + ';' + $env:Path
    & {
        $ErrorActionPreference = 'Continue'
        . (Join-Path $framework.FullName 'export.ps1')
    }
}

if ($ExportEnvironment) {
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    Initialize-KidoIdfEnvironment -ToolsRoot $ActivationRoot -Version $ActivationVersion
    if (-not $env:IDF_PATH -or -not $env:IDF_PYTHON_ENV_PATH) { throw 'ESP-IDF activation failed.' }
    $tools = @{}
    foreach ($key in 'PATH','IDF_PATH','IDF_TOOLS_PATH','IDF_PYTHON_ENV_PATH','IDF_VERSION','ESP_ROM_ELF_DIR','OPENOCD_SCRIPTS') {
        $value = [Environment]::GetEnvironmentVariable($key)
        if ($value) { $tools[$key] = $value }
    }
    'KIDO_IDF_ENV:' + ($tools | ConvertTo-Json -Compress)
}
