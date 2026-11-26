[CmdletBinding()]
param(
    [string] $ResourceGroup = 'weather',
    [string] $ApiName = 'weather-yqwclkoqjorko-api',
    [string] $McpName = 'weather-yqwclkoqjorko-mcp',
    [string] $UiName = 'weather-yqwclkoqjorko-ui',
    [string] $ArtifactPath = 'artifacts/deploy'
)
$ErrorActionPreference = 'Stop'
$azureCli = (Get-Command az -ErrorAction Stop).Source
function Read-Azure([string[]] $Arguments) {
    $json = & $azureCli @Arguments --output json
    if ($LASTEXITCODE -ne 0) { throw 'Azure deployment preflight query failed.' }
    return ($json -join "`n") | ConvertFrom-Json
}

# Validate every target before changing any live configuration or uploading code.
foreach ($appName in @($ApiName, $McpName)) {
    $app = Read-Azure -Arguments @('webapp', 'show', '-g', $ResourceGroup, '-n', $appName)
    $planId = $app.appServicePlanId ?? $app.serverFarmId
    if ([string]::IsNullOrWhiteSpace($planId)) { throw 'The application has no hosting plan ID.' }
    $plan = Read-Azure -Arguments @('appservice', 'plan', 'show', '--ids', $planId)
    if ($plan.sku.name -ne 'F1' -or $plan.sku.tier -ne 'Free') { throw 'Expected the existing Free F1 plan.' }
}
$ui = Read-Azure -Arguments @('staticwebapp', 'show', '-g', $ResourceGroup, '-n', $UiName)
if ($ui.sku.name -ne 'Free') { throw 'Expected the existing Free static site.' }
foreach ($hostName in @('webapi', 'mcp')) {
    $hostPath = Join-Path $ArtifactPath $hostName
    $assembly = if ($hostName -eq 'webapi') { 'Weather.WebApi.dll' } else { 'Weather.Mcp.dll' }
    if (-not (Test-Path -LiteralPath (Join-Path $hostPath $assembly))) { throw "Missing deployment artifact: $hostName" }
}
$jobPath = Join-Path $ArtifactPath 'webapi/App_Data/jobs/triggered/weather-import'
if (-not (Test-Path -LiteralPath (Join-Path $jobPath 'Weather.Import'))) { throw 'Missing self-contained import WebJob.' }
$runtimeConfig = Join-Path $ArtifactPath 'runtime-config.json'
# A JSON file also avoids Windows az.cmd interpreting the runtime's pipe as a shell operator.
@{ linuxFxVersion = 'dotnet|11'; healthCheckPath = '/health' } |
    ConvertTo-Json | Set-Content -LiteralPath $runtimeConfig

foreach ($target in @(@{ Name = $ApiName; Folder = 'webapi' }, @{ Name = $McpName; Folder = 'mcp' })) {
    $archive = Join-Path $ArtifactPath ($target.Folder + '.zip')
    Compress-Archive -Path (Join-Path $ArtifactPath ($target.Folder + '/*')) -DestinationPath $archive -Force
    & $azureCli webapp config set -g $ResourceGroup -n $target.Name --generic-configurations "@$runtimeConfig" --output none
    if ($LASTEXITCODE -ne 0) { throw "Runtime update failed: $($target.Name)" }
    # Kudu verifies the upload; live smoke tests verify startup. CLI worker tracking
    # can retain a failure from the runtime switch even after the new app is healthy.
    & $azureCli webapp deploy -g $ResourceGroup -n $target.Name --src-path $archive --type zip --clean true --restart true --track-status false --timeout 600000 --output none
    if ($LASTEXITCODE -ne 0) { throw "Application deployment failed: $($target.Name)" }
}
