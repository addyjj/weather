[CmdletBinding()]
param(
    [string] $StackName = 'weather-free',
    [string] $Location = 'westus2',
    [switch] $Apply
)
$ErrorActionPreference = 'Stop'
$azureCli = (Get-Command az -ErrorAction Stop).Source
$parameterPath = Join-Path $PSScriptRoot 'main.bicepparam'
# Never delete removed resources or impose deny assignments during adoption.
$stackArguments = @(
    '--name', $StackName,
    '--location', $Location,
    '--parameters', $parameterPath,
    '--action-on-unmanage', 'detachAll',
    '--deny-settings-mode', 'none'
)
& $azureCli stack sub validate @stackArguments --output none
if ($LASTEXITCODE -ne 0) { throw 'Deployment stack validation failed; nothing was applied.' }
if (-not $Apply) {
    Write-Output 'Deployment stack validated. Review the template what-if before using -Apply.'
    return
}
& $azureCli stack sub create @stackArguments --yes --output none
if ($LASTEXITCODE -ne 0) { throw 'Deployment stack creation/update failed. Inspect its provisioning state before retrying.' }
& $azureCli stack sub show --name $StackName --query '{name:name,state:provisioningState,actionOnUnmanage:actionOnUnmanage,denySettings:denySettings}' --output json
if ($LASTEXITCODE -ne 0) { throw 'The stack was applied but its verification query failed.' }
