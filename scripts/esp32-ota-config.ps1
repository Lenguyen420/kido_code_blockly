function Update-KidoBuildFile([string]$Path, [string]$Content) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf) -or [IO.File]::ReadAllText($Path) -cne $Content) {
        [IO.File]::WriteAllText($Path, $Content)
    }
}

function Set-KidoOtaConfig([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return }
    $settings = [ordered]@{
        CONFIG_PARTITION_TABLE_SINGLE_APP = $null
        CONFIG_PARTITION_TABLE_SINGLE_APP_LARGE = $null
        CONFIG_PARTITION_TABLE_TWO_OTA = $null
        CONFIG_PARTITION_TABLE_TWO_OTA_LARGE = $null
        CONFIG_PARTITION_TABLE_CUSTOM = 'y'
        CONFIG_PARTITION_TABLE_CUSTOM_FILENAME = '"kido-ota.csv"'
        CONFIG_PARTITION_TABLE_FILENAME = '"kido-ota.csv"'
        CONFIG_BT_NIMBLE_NVS_PERSIST = 'y'
        CONFIG_BT_NIMBLE_ATT_PREFERRED_MTU = '247'
        CONFIG_BT_NIMBLE_HOST_TASK_STACK_SIZE = '8192'
        CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE = 'y'
    }
    $content = [IO.File]::ReadAllText($Path)
    $newline = if ($content.Contains("`r`n")) { "`r`n" } else { "`n" }
    foreach ($key in $settings.Keys) {
        $line = if ($null -eq $settings[$key]) { "# $key is not set" } else { "$key=$($settings[$key])" }
        $pattern = "(?m)^(?:$key=[^\r\n]*|# $key is not set)(?=\r?$)"
        if ($content -match $pattern) { $content = $content -replace $pattern, $line }
        elseif ($null -ne $settings[$key]) { $content = $content.TrimEnd("`r", "`n") + "$newline$line$newline" }
    }
    Update-KidoBuildFile $Path $content
}
