[CmdletBinding()]
param(
    [string] $StackName = 'weather-free',
    [string] $OutputPath = 'artifacts/authorize-apps.sql'
)
$ErrorActionPreference = 'Stop'
$azureCli = (Get-Command az -ErrorAction Stop).Source
$outputJson = & $azureCli stack sub show --name $StackName --output json
if ($LASTEXITCODE -ne 0) { throw 'Could not read the infrastructure deployment stack.' }
$stack = ($outputJson -join "`n") | ConvertFrom-Json
$outputs = if ($null -ne $stack.outputs) { $stack.outputs } else { $stack.properties.outputs }
if ($null -eq $outputs.identities.value) { throw 'The deployment stack has no managed identity outputs.' }
$apiPrincipalId = ([guid]::Parse($outputs.identities.value.apiPrincipalId)).ToString()
$mcpPrincipalId = ([guid]::Parse($outputs.identities.value.mcpPrincipalId)).ToString()
$apiClientId = & $azureCli ad sp show --id $apiPrincipalId --query appId --output tsv
if ($LASTEXITCODE -ne 0) { throw 'Could not resolve API managed identity client ID.' }
$mcpClientId = & $azureCli ad sp show --id $mcpPrincipalId --query appId --output tsv
if ($LASTEXITCODE -ne 0) { throw 'Could not resolve MCP managed identity client ID.' }
$apiClientId = ([guid]::Parse($apiClientId.Trim())).ToString()
$mcpClientId = ([guid]::Parse($mcpClientId.Trim())).ToString()
$sql = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'authorize-apps.sql'))
$sql = $sql.Replace('$(ApiClientId)', $apiClientId).Replace('$(McpClientId)', $mcpClientId)
$targetPath = [IO.Path]::GetFullPath($OutputPath, (Join-Path $PSScriptRoot '..'))
New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($targetPath)) -Force | Out-Null
[IO.File]::WriteAllText($targetPath, $sql)
Write-Output "Prepared SQL authorization using managed identity client IDs: $targetPath"
