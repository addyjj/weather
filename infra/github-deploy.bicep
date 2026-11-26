targetScope = 'resourceGroup'

@description('One-time passwordless deployment identity; no application or SQL resources are created.')
param identityName string = 'github-actions'
@description('Enable only after explicit authorization of the four resource-scoped deployment roles.')
param grantDeploymentAccess bool = false
param location string = 'westus3'
param apiName string = 'weather-yqwclkoqjorko-api'
param mcpName string = 'weather-yqwclkoqjorko-mcp'
param uiName string = 'weather-yqwclkoqjorko-ui'
@description('Must match the repository OIDC settings, including immutable owner/repository IDs.')
param githubSubject string = 'repo:addyjj@8934916/weather@1458989969:ref:refs/heads/main'

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: identityName
  location: location
  tags: {
    application: 'weather'
    purpose: 'github-deployment'
  }
}
resource federation 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials@2024-11-30' = {
  parent: identity
  name: 'github-main'
  properties: {
    issuer: 'https://token.actions.githubusercontent.com'
    subject: githubSubject
    audiences: ['api://AzureADTokenExchange']
  }
}
resource api 'Microsoft.Web/sites@2024-04-01' existing = { name: apiName }
resource mcp 'Microsoft.Web/sites@2024-04-01' existing = { name: mcpName }
resource ui 'Microsoft.Web/staticSites@2024-04-01' existing = { name: uiName }
resource plan 'Microsoft.Web/serverfarms@2024-04-01' existing = { name: 'weather-free-plan' }
var websiteContributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'de139f84-1756-47ae-9be6-808fbbe84772')
var contributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'b24988ac-6180-42a0-ab88-20f7382dd24c')
resource apiDeployment 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (grantDeploymentAccess) {
  name: guid(api.id, identity.id, websiteContributor)
  scope: api
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: websiteContributor
  }
}
resource mcpDeployment 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (grantDeploymentAccess) {
  name: guid(mcp.id, identity.id, websiteContributor)
  scope: mcp
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: websiteContributor
  }
}
resource uiDeployment 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (grantDeploymentAccess) {
  name: guid(ui.id, identity.id, contributor)
  scope: ui
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: contributor
  }
}
var reader = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'acdd72a7-3385-48ef-bd42-f606fba81ae7')
resource planRead 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (grantDeploymentAccess) {
  name: guid(plan.id, identity.id, reader)
  scope: plan
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: reader
  }
}
output clientId string = identity.properties.clientId
output tenantId string = tenant().tenantId
output subscriptionId string = subscription().subscriptionId
