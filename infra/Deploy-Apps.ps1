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

# Link the portal to the existing workflow without generating a second pipeline.
$sourceConfig = Join-Path $ArtifactPath 'source-control.json'
@{ properties = @{
    repoUrl = 'https://github.com/addyjj/weather'
    branch = 'main'
    isGitHubAction = $true
    isManualIntegration = $false
    gitHubActionConfiguration = @{ generateWorkflowFile = $false; isLinux = $true }
} } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $sourceConfig
foreach ($appName in @($ApiName, $McpName)) {
    $source = Read-Azure -Arguments @('webapp', 'deployment', 'source', 'show', '-g', $ResourceGroup, '-n', $appName)
    if ($source.repoUrl -eq 'https://github.com/addyjj/weather' -and $source.branch -eq 'main' -and $source.isGitHubAction) {
        continue
    }
    if ($source.repoUrl -and $source.repoUrl -ne 'https://github.com/addyjj/weather') {
        throw "Refusing to replace another deployment source: $appName"
    }
    # Azure refuses an initial source binding if only scmType was set previously.
    $providerConfig = Join-Path $ArtifactPath 'source-provider.json'
    @{ scmType = 'None' } | ConvertTo-Json | Set-Content -LiteralPath $providerConfig
    & $azureCli webapp config set -g $ResourceGroup -n $appName --generic-configurations "@$providerConfig" --output none
    if ($LASTEXITCODE -ne 0) { throw "Deployment source preparation failed: $appName" }
    $app = Read-Azure -Arguments @('webapp', 'show', '-g', $ResourceGroup, '-n', $appName)
    $sourceUrl = 'https://management.azure.com' + $app.id + '/sourcecontrols/web?api-version=2024-04-01'
    & $azureCli rest --method put --url $sourceUrl --body "@$sourceConfig" --output none
    if ($LASTEXITCODE -ne 0) { throw "Deployment source metadata update failed: $appName" }
}
