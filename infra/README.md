# Azure-only deployment using free tiers

The apps were deployed on November 15, 2026. Their existing infrastructure was adopted into the subscription-scoped `weather-free` Azure Deployment Stack on November 26, 2026. See the [deployment status](../docs/azure-status.md) for endpoints and verification. Creating templates, compiling them, and running Azure `what-if` does not deploy an app. Review the resource inventory before future creation or publishing.

## Resource inventory before publishing

Default resource group: `weather`. App Service and SQL use **West US 3**. Static Web Apps and the resource-group
metadata remain in **West US 2**; the static site is globally served. Names use `weather-<suffix>`, where `<suffix>` is stable
for the selected subscription and resource group. In the current subscription the
suffix is `yqwclkoqjorko`.

| Resource | Default name | Configuration / purpose |
| --- | --- | --- |
| Resource group | `weather` | Contains the complete stack |
| App Service plan | `weather-free-plan` | Linux **F1 / Free**; shared by both backend hosts |
| REST/SignalR web app | `weather-yqwclkoqjorko-api` | .NET 11; existing REST endpoints and `/weatherHub` |
| MCP web app | `weather-yqwclkoqjorko-mcp` | .NET 11; `/mcp`, including SQL history |
| Static Web App | `weather-yqwclkoqjorko-ui` | **Free**; hosts the built React dashboard |
| SQL logical server | `weather-yqwclkoqjorko-sql-westus3` | Entra-only authentication; existing human administrator |
| SQL database | `weather-db` | **Free offer**, `GP_S_Gen5`, 2 vCores, maximum 32 GiB; pauses at the free limit |

These configuration/child resources are also part of the template:

| Child resource | Quantity | Purpose |
| --- | --- | --- |
| API `config/web` | 1 | Enables the Linux WebJobs runtime while retaining the free hosting settings |
| Web-app `sourcecontrols/web` | 2 | Links the existing main-branch GitHub Actions workflow in the portal with workflow generation disabled |
| Web-app `config/appsettings` | 2 | Ambient secrets, managed-identity SQL connection, hostnames, and UI CORS origin |
| Web-app `basicPublishingCredentialsPolicies/scm` and `/ftp` | 4 | Enable API SCM authentication for portal WebJobs; disable FTP and MCP basic publishing |
| SQL `firewallRules/AllowAzureServices` | 1 | Allows Azure-hosted clients through the SQL network firewall; Entra authentication is still required |
| SQL `backupShortTermRetentionPolicies/default` | 1 | Seven-day retention, daily differential backups, locally redundant storage |
| SQL `firewallRules/OperatorIp` | 0 by default; 1 if requested | A single explicitly supplied public IPv4 address for migrations and imports |

Azure also creates two **system-assigned managed identities**, one per web app,
and the SQL server's system `master` database. They have no separate hosting SKU.
SQL authorization is an explicit post-provisioning step: an API user with CONNECT
plus SELECT/INSERT on `dbo.DeviceData` for the API's on-demand import WebJob, and
an MCP user with CONNECT plus SELECT on that table.
The existing administrator account is reused; no human Entra user, user-assigned
identity or app registration is created by the main application stack.
The subscription-scoped `weather-free` Deployment Stack manages the resource
group and the explicitly declared resources. Its policy is `detachAll`, so removing
resources from the template or deleting the stack detaches rather than deletes
them. Deny settings are `none`; the stack does not add resource locks.
The `weather-free-resources` nested deployment is an implementation detail of
the Bicep module, not the Deployment Stack itself. The SQL `master` database,
SQL users/readings, app files/WebJobs, and manually added resources are not
implicitly brought under stack management.

The migration preserved all resource IDs and 509,150 readings. The old subscription
`weather-free` and resource-group `weather-free-stack` deployment-history records
were removed after verification. New backing deployment records are expected:
Azure uses deployments to execute stack operations. Do not delete the active
stack's backing deployment as routine history cleanup.

No Azure SignalR service is needed: the existing API hosts SignalR itself. There
is no Azure Functions app, storage account, Container Registry, Key Vault, Log
Analytics workspace, Application Insights, Front Door, private endpoint, paid
certificate, custom domain purchase, or scheduled import job in this plan.
An on-demand `weather-import` WebJob is packaged with the API on the existing plan.

### GitHub deployment identity

`github-deploy.bicep` separately provisions one user-assigned managed identity,
`github-actions`, and one GitHub federated identity credential. With separately
authorized `grantDeploymentAccess=true`, it also adds four scoped role assignments.
These are identity/access resources with no paid hosting SKU.
When authorized, the identity receives Website Contributor on the existing API and MCP apps,
Contributor on the existing Static Web App (to read its deployment token), and
Reader on the existing F1 plan (for preflight SKU checks). It has no SQL access,
subscription/resource-group Contributor grant, or role-assignment permissions.
The immutable OIDC subject permits only `addyjj/weather` runs on `main`.
These bootstrap resources are managed separately from the `weather-free` stack.

Bootstrap once as an authorized Azure administrator:

```powershell
az deployment group what-if -g weather --template-file infra/github-deploy.bicep
az deployment group create -g weather -n weather-github-deploy --template-file infra/github-deploy.bicep
# Only after approval of the four roles described above:
az deployment group create -g weather -n weather-github-deploy --template-file infra/github-deploy.bicep --parameters grantDeploymentAccess=true
```

Set repository Actions variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and
`AZURE_SUBSCRIPTION_ID` from the deployment outputs. They are public identifiers,
not credentials. No client secret or publish profile is stored in GitHub.
If moving or recreating the repository, check its OIDC customization API and
update `githubSubject` to match the immutable owner/repository IDs exactly.

## What free means here

The template fixes the hosting SKUs and SQL overage behavior rather than accepting
SKU overrides. If Azure refuses a free deployment, stop; do not substitute Basic,
Standard, paid serverless overages, or a trial credit as a fallback.

- App Service F1 has 60 CPU minutes per day, a 3-minute CPU allowance per 5-minute
  interval, 1 GiB storage, constrained memory/bandwidth, no Always On, and at most
  five WebSocket connections per instance. Expect cold starts, sleeping, and quota
  interruptions. The template creates one plan and no scale-out rules.
- Static Web Apps Free includes 100 GB monthly bandwidth per subscription and
  250 MB per deployment. It stops serving when free limits are exceeded rather
  than adding paid bandwidth overages.
- Azure SQL's recurring free offer includes 100,000 vCore-seconds, 32 GB data,
  and 32 GB backup storage monthly. `useFreeLimit: true` and
  `freeLimitExhaustionBehavior: 'AutoPause'` are required. The database pauses after
  15 idle minutes and can become inaccessible until the next month at its free
  limit. The template caps data at 32 GiB, uses local backups, seven-day retention,
  and creates no long-term retention or paid replica configuration.
- SQL and App Service share a region. The UI calls the API directly over HTTPS;
  it does not use Static Web Apps' paid linked-backend feature. The template uses
  the actual generated Azure hostnames, not guessed `.azurewebsites.net` names.
- Runtime SQL pooling is disabled to release idle sessions and allow serverless
  pause. Frequent history queries, health polling, or manual imports still consume
  the SQL free allowance. Do not keep database administration tools connected.
- These resource settings target zero Azure service charges; they are not a
  subscription-wide spending cap. Before creating resources, review any inherited
  policies that enable paid services. Do not enable Defender trials, diagnostics
  destinations, paid support, or extra resources as part of this deployment.

On November 15, 2026, West US 2 passed what-if but actual SQL server creation
failed with `ProvisioningDisabled`. The SQL capabilities endpoint reports that
region as `Visible`, not `Available`; what-if alone was insufficient. West US 3
reports SQL as available and passes the free F1 check, so it is the backend default.
Central US and East US 2 rejected F1 because the subscription's free quota was zero.
Run `Test-Region.ps1` and what-if before creation; neither guarantees eventual
provisioning when capacity changes.
This is not a promise of always-on service or a production SLA.

Official references:

- [App Service limits](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#app-service-limits)
- [Linux free-plan WebSockets](https://learn.microsoft.com/en-us/troubleshoot/azure/app-service/faqs-app-service-linux-new#are-websockets-supported)
- [Static Web Apps quotas](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas)
- [Static Web Apps Free stops at quota](https://azure.microsoft.com/en-us/pricing/details/app-service/static/)
- [Azure SQL free tier](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-tier)
- [SQL free-tier restrictions](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-tier-faq)

## Files and local validation

- `main.bicep`: subscription-scope entry point; creates the group and stack module.
- `resources.bicep`: all hosting, database, and configuration resources.
- `main.bicepparam`: reads credentials and administrator details from environment variables.
- `free-tier.test.mjs`: checks the compiled resource inventory and cost guards.
- `Test-Region.ps1`: read-only SQL provisioning availability check before creation.
- `authorize-apps.sql`: explicit least-privilege database authorization after migrations.
- `Write-DatabaseAuthorization.ps1`: reads stack outputs, resolves managed identity client IDs, and renders SQL.
- `Deploy-Stack.ps1`: validates by default; `-Apply` creates/updates a subscription Deployment Stack with detach-only behavior.
- `deployment-stack.test.mjs`: verifies the stack lifecycle policy and prevents writes after failed validation.

From the repository root, with Azure CLI, Bicep, and Node installed:

```powershell
az bicep install
az bicep build --file infra/main.bicep --outfile artifacts/infra/main.json
node --test infra/*.test.mjs
```

CI runs these checks without Azure sign-in. It also compiles parameter bindings
with dummy nonsecret values. Successful `main` pushes deploy the verified artifacts
to the existing Azure apps through OIDC, update the App Service runtimes to .NET 11,
and verify the live services. Pull requests and `master` do not deploy. Manual
dispatch on `main` can retry deployment. Hosting resource creation, schema
migrations, and imports remain explicit operations.

Both .NET hosts expose dependency-free `/health` liveness endpoints. Deployment
sets App Service's `healthCheckPath` to `/health`. The source-control resources in
`resources.bicep` link the portal to the existing workflow during administrative
infrastructure setup. Routine CI deployment leaves these bindings untouched:
Azure's GitHub source-link operation requires a user-level source-control record,
which the passwordless deployment identity does not have. A portal **Set up** label means the health
path is unset, even when the application endpoint itself is healthy. Health checks
on F1 provide health metrics but cannot replace unhealthy instances. The
`/health/details` API endpoint intentionally remains an explicit dependency check
rather than a platform probe, to avoid repeatedly waking SQL or calling Ambient.

## Preview only

Sign in to the intended tenant/subscription first. For an interactive user login:

```powershell
az account show --query '{subscription:name,id:id,tenant:tenantId}'
$admin = az ad signed-in-user show --query '{id:id,login:userPrincipalName}' -o json | ConvertFrom-Json
$env:WEATHER_SQL_ADMIN_OBJECT_ID = $admin.id
$env:WEATHER_SQL_ADMIN_LOGIN = $admin.login
$env:WEATHER_AMBIENT_API_KEY = Read-Host 'Ambient API key' -MaskInput
$env:WEATHER_AMBIENT_APPLICATION_KEY = Read-Host 'Ambient application key' -MaskInput
$env:WEATHER_AMBIENT_MAC_ADDRESS = Read-Host 'Station MAC address'
# Optional: set to your known public IPv4 address if you will run migrations locally.
# $env:WEATHER_OPERATOR_IP = '203.0.113.10'
./infra/Test-Region.ps1 -Location westus3
az deployment sub what-if --name weather-free-preview --location westus2 --parameters infra/main.bicepparam --validation-level ProviderNoRbac
./infra/Deploy-Stack.ps1
```

The template what-if previews infrastructure changes; it does not create a
regular deployment or a stack. `Deploy-Stack.ps1` without `-Apply` validates the
actual stack request, including its detach-only and deny settings.

Use dummy Ambient values for a planning-only preview if real credentials are not
available. Secure parameters keep the keys out of deployment outputs. Do not save
expanded parameter JSON with real keys in Git, logs, or build artifacts.
Confirm that the preview lists only the inventory above, F1/Free hosting, and the
SQL free-limit/AutoPause settings. Optional operator access must be a single IP,
not an unrestricted range. `AllowAzureServices` admits traffic from Azure outside
this subscription as well; it is not a substitute for database authorization.
F1 cannot use VNet integration/private endpoints, which this plan does not create.

## Creation and publishing, after approval only

The commands in this section create resources or publish code and require review
before execution. An authenticated Azure CLI user can deploy
without creating a new service principal or copying old GitHub secrets.

```powershell
./infra/Deploy-Stack.ps1 -Apply
$stack = az stack sub show --name weather-free -o json | ConvertFrom-Json
$outputs = if ($null -ne $stack.outputs) { $stack.outputs } else { $stack.properties.outputs }
$resources = $outputs.resources.value
$urls = $outputs.urls.value
$db = $outputs.database.value
```

Check the deployed SKUs and SQL settings before uploading any app:

```powershell
az appservice plan show -g weather -n $resources.plan --query sku
az staticwebapp show -g weather -n $resources.ui --query sku
az sql db show -g weather -s $resources.sqlServer -n $resources.database --query '{free:useFreeLimit,exhaustion:freeLimitExhaustionBehavior,maxSize:maxSizeBytes,backups:requestedBackupStorageRedundancy}'
```

Expect `F1`, Static Web Apps `Free`, SQL `free: true`, `AutoPause`, 34359738368
bytes, and `Local` backup redundancy. Stop if any differs.

### Initialize the empty database explicitly

The new database has no old readings. Infrastructure creation and host startup
never apply schema migrations or import weather history. The administrator needs
SQL network access (use the optional operator IP rule when connecting locally).

```powershell
$env:ConnectionStrings__sql = $db.adminConnectionString
dotnet tool restore
dotnet ef database update --project src/Weather.Infrastructure --configuration Release
./infra/Write-DatabaseAuthorization.ps1
```

Run the generated `artifacts/authorize-apps.sql` **in weather-db** using an Azure
SQL client authenticated as the Entra administrator. This grants CONNECT and
SELECT/INSERT on `dbo.DeviceData` to the API identity for its on-demand WebJob,
and CONNECT/SELECT to the MCP identity. It creates external users from managed identity **client-ID** SIDs without granting
the SQL server Microsoft Graph directory-reader permissions. ARM principal IDs are object IDs; the helper resolves their appId/client IDs before rendering SQL. Reruns refuse mismatched identities.

Use the on-demand `weather-import` WebJob to fetch new history after the schema
and grants are ready. It inherits the API app settings and uses the API's managed
identity. Its writes and pagination consume SQL, Ambient, and F1 allowances. See
[WebJob operations](../docs/deployment.md#import-webjob). Close database clients
and remove temporary operator firewall rules after maintenance.

### Publish the two .NET hosts

```powershell
./infra/Publish-WebApi.ps1
dotnet publish src/Weather.Mcp -c Release -o artifacts/mcp
Compress-Archive -Path artifacts/mcp/* -DestinationPath artifacts/mcp.zip -Force
az webapp deploy -g weather -n $resources.api --src-path artifacts/webapi.zip --type zip
az webapp deploy -g weather -n $resources.mcp --src-path artifacts/mcp.zip --type zip
```

Azure CLI uses the signed-in Entra user's access. API SCM basic authentication is
also enabled for portal WebJobs management; FTP and MCP basic publishing remain
disabled. Ambient secrets come from Bicep app settings, not browser files.
Azure terminates HTTPS; backend redirection is disabled to avoid redirect loops.
The existing API/MCP contracts remain unauthenticated and internet-accessible;
review the desired access policy before making the endpoints public.

### Publish the dashboard to Azure

The UI must be built with the API URL from the deployment; `/api` is only the
local Vite/reverse-proxy default. Its existing SignalR client supports direct
cross-origin HTTPS. The Bicep template has already allowed the exact SWA origin.

```powershell
$env:VITE_API_BASE_URL = $urls.api
npm --prefix ui ci
npm --prefix ui run build
$env:SWA_CLI_DEPLOYMENT_TOKEN = az staticwebapp secrets list -g weather -n $resources.ui --query properties.apiKey -o tsv
npx --yes --package @azure/static-web-apps-cli swa deploy ui/dist --env production
Remove-Item Env:SWA_CLI_DEPLOYMENT_TOKEN
```

Treat the SWA deployment token as a secret. Do not echo it or commit it. The
`staticwebapp.config.json` in `ui/public/` is copied to `ui/dist/` for SPA fallback.
The dashboard calls the REST/SignalR host directly over HTTPS.

### Verify the deployed flow

Verify the dashboard at `$urls.ui`, REST `/Devices`, SignalR `/weatherHub/negotiate`
and actual `weatherData` updates, plus MCP discovery/current-conditions/history at
`$urls.mcp`. Verify both healthy and unavailable dependency responses. Database
history comes from an explicit import or local-data copy; never fabricate readings.
The low-cost liveness URL is `$urls.api/health`. Detailed health contacts SQL and
Ambient and should not be used as an always-on keepalive or frequent quota consumer.
The current deployment passed this flow on November 15, 2026; rerun live verification after subsequent deployments.

Update dashboard bookmarks to the Azure URL listed in the deployment status.
