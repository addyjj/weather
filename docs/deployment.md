# Database migrations, containers, and deployment

## .NET 11 upgrade

All projects target `net11.0`. `global.json` selects stable SDK 11.0.100 or a
newer .NET 11 feature band; it does not roll forward to .NET 12 or previews.
CI and container builds use .NET 11, and EF Core and `dotnet-ef` use 11.0.0.

The upgrade adopts the following features after reviewing Microsoft's
[.NET 11 overview](https://learn.microsoft.com/dotnet/core/whats-new/dotnet-11/overview),
[runtime notes](https://learn.microsoft.com/dotnet/core/whats-new/dotnet-11/runtime),
[ASP.NET Core notes](https://learn.microsoft.com/aspnet/core/release-notes/aspnetcore-11?view=aspnetcore-11.0),
and [EF Core notes](https://learn.microsoft.com/ef/core/what-is-new/ef-core-11.0/whatsnew):

- Runtime Async is enabled through `runtime-async=on` in `Directory.Build.props`.
  The HTTP, SQL, import, and streaming workflows use runtime-managed async
  suspension and resumption. This enables the runtime's async optimizations and
  clearer live stack traces; application-specific performance gains have not
  been benchmarked. No preview features are enabled.
- The .NET 11 JIT and library improvements apply through the runtime upgrade.
- EF Core 11 supplies updated SQL translation and grouping behavior for history
  queries. Existing SQL integration tests cover OData projections, grouping,
  pagination, transactions, and timezone handling. No schema change is required;
  historical migrations and their version annotations remain intact.
- Following the [EF Core 11 breaking changes](https://learn.microsoft.com/ef/core/what-is-new/ef-core-11.0/breaking-changes),
  `Microsoft.Data.SqlClient.Extensions.Azure` is explicitly referenced to preserve
  managed-identity and developer Entra authentication with SqlClient 7.
  Provider-resolution tests cover both modes without contacting Azure.

Union types, complex-type schema changes, Blazor features, SignalR token refresh,
and asynchronous request validation do not currently address a need in this
React dashboard and its read-only REST/MCP interfaces, so they are not introduced.
The existing REST payloads, weather units, and SignalR events are preserved.

Azure App Service's current `webAppStacks` catalog identifies the .NET 11 Linux
stack as `dotnet|11`; the Bicep templates use that exact identifier for both hosts
and the API WebJobs configuration. Apply the infrastructure runtime update when
deploying the upgraded framework-dependent applications. The import WebJob
continues to publish a self-contained Linux runtime.

.NET 11 requires x86-64-v2 instruction support on x64 machines. Check the
[hardware requirements](https://learn.microsoft.com/dotnet/core/whats-new/dotnet-11/runtime#updated-minimum-hardware-requirements)
before deploying to older self-hosted machines.

## EF Core migrations

Migrations are in `src/Weather.Infrastructure/WeatherHistory/Migrations`. The
repository pins `dotnet-ef` 11.0.0 to match its EF Core packages. Restore the tool:

```powershell
dotnet tool restore
dotnet ef migrations list --project src/Weather.Infrastructure --no-connect
dotnet ef migrations has-pending-model-changes --project src/Weather.Infrastructure
dotnet ef migrations script --idempotent --project src/Weather.Infrastructure -o artifacts/migrate.sql
```

The design-time factory reads `ConnectionStrings__sql` from the process environment.
It does not load ignored host settings. With no environment setting, it uses a
localhost `weather` database connection string; script generation and model checks
do not connect. Always set the intended connection explicitly before database updates.

The migration chain preserves the original `20260213032620_InitialCreate`. A
second migration aligns `Loc` with `varchar(100)`, `Date` with `datetime`, and the
table with the explicit `dbo` schema used by the current application. It refuses
changes that would lose location characters or timestamp range/precision. Such
records require an explicit data/schema decision before the migration can proceed.

The existing local database was inspected read-only: it already has those column
types and records the original initial migration. The upgrade path for that exact
combination is covered by a disposable LocalDB integration test. No migrations have
been applied to that database by this work.

Review the generated SQL and back up the target database before running an update:

```powershell
$env:ConnectionStrings__sql = 'your intended SQL Server connection string'
dotnet ef database update --project src/Weather.Infrastructure
```

An empty database is created with the complete migration chain. An existing
database with the original EF history keeps its initial migration marked as
applied. If an existing table has no `__EFMigrationsHistory`, do not run the initial
create migration against it: first compare its full schema and establish an
appropriate migration baseline. Application hosts never auto-create or migrate
databases at startup. Deployment also leaves database changes as an explicit step.

For a migration executable that needs no SDK on the destination:

```powershell
dotnet ef migrations bundle --project src/Weather.Infrastructure --self-contained --target-runtime linux-x64 -o artifacts/efbundle
```

Run the Linux bundle on the target with `ConnectionStrings__sql` set (or pass its
standard `--connection` option). After downloading it from GitHub artifacts, run
`chmod +x efbundle` before `./efbundle`, since artifact downloads do not preserve
Unix executable permissions. The bundle is Linux x64; build another runtime ID for
other destinations. SQL migration scripts are platform independent.

## Docker Compose

Install Docker Engine/Desktop with Linux containers and Docker Compose. From the
repository root, copy `.env.example` to `.env` and fill in the SQL connection and
Ambient API/application keys and station MAC. `.env` is ignored by Git and excluded
from image build contexts. Do not put credentials in Compose files or build args.

```powershell
Copy-Item .env.example .env
docker compose --profile tools config --quiet
docker compose up --build -d
```

The default services are:

| Service | Host endpoint |
| --- | --- |
| `weather.webapi` | `http://localhost:5001` (REST, `/weatherHub`, `/health`) |
| `weather.mcp` | `http://localhost:5000/mcp` |

Images run as the .NET image's non-root application user on container port 8080.
Published host ports bind to loopback. Override `WEATHER_API_PORT` and
`WEATHER_MCP_PORT` if those ports are occupied by local `dotnet run` instances.
`WEATHER_ALLOWED_HOSTS` and `WEATHER_MCP_ALLOWED_HOSTS` can set permitted request
hostnames for proxies. The defaults allow localhost, loopback, and the Compose
service name. HTTPS and public access control belong at the deployment boundary.

Use a reachable SQL Server or Azure SQL database. Windows LocalDB cannot be reached
from Linux containers. `host.docker.internal` works for a SQL Server on a Docker
Desktop host; enable the SQL Server TCP listener/firewall deliberately. On a plain
Linux Docker host, supply a reachable hostname/IP instead. SQL Server is external
to this Compose stack, matching the original API's setup; no database volume is
created or removed by Compose.

The tools profile adds explicit one-shot commands:

```powershell
# Review/apply migrations against the connection in .env:
docker compose --profile tools run --build --rm weather.migrate
# Import station history after the schema is ready:
docker compose --profile tools run --build --rm weather.import
docker compose logs -f weather.webapi weather.mcp
docker compose down
```

The single Dockerfile provides `webapi`, `mcp`, `import`, and `migrate` targets.
Normal `compose up` does not import data or apply migrations. The migration image
is Linux x64. All targets use .NET 11. Local settings files and development
credentials are excluded from both image contexts and published app artifacts.

The UI's Vite proxy continues to use `http://localhost:5001`; set
`WEATHER_API_URL` in the UI process if the mapped API port changes. Production UI
hosting can use a reverse proxy forwarding `/api` (including WebSockets) to the API
with the prefix stripped. To call the API directly from a different origin, set
`VITE_API_BASE_URL` on the UI to the API's HTTPS address and configure
`Cors__AllowedOrigins__0` on the REST host to the UI origin (additional origins use
indices 1, 2, etc.). Compose exposes the first origin through `WEATHER_UI_ORIGIN`.
Only listed origins receive CORS headers; credentialed cookies are not enabled.
The existing UI's SignalR client uses `withCredentials: false`.

The REST host enables HTTPS redirection by default, with an optional `Https__Port`.
The HTTP-only container image and Compose stack explicitly disable backend
redirection. `WEATHER_HTTPS_REDIRECT_ENABLED` can override that Compose setting
when providing a real HTTPS listener/certificate. With TLS terminated at a reverse
proxy, enforce HTTPS there and leave backend redirection disabled. User Secrets
are available to all three hosts in Development, share the same local secret
store, and are never copied into containers or deployment artifacts. Production
uses environment/App Service settings instead. See the README for secret commands
and configuration precedence.

## Azure-only free-tier infrastructure and hosting

The current hosting configuration is declared in `infra/main.bicep` and managed
through a subscription-scoped Azure Deployment Stack named `weather-free`. Use
`infra/Deploy-Stack.ps1` to validate, then `-Apply` to create or update the stack.
The stack uses `detachAll` and deny mode `none`; removing a resource from its
template does not delete it. Deployment and publication remain explicit steps.
See the
[complete resource inventory, free limits, and review-first deployment steps](../infra/README.md).
It uses Static Web Apps Free for the dashboard, a shared F1 Linux App Service plan
for REST/SignalR and MCP, and the Azure SQL free offer with monthly-limit AutoPause.
The UI calls the API directly over HTTPS; its production build receives the actual
API URL via `VITE_API_BASE_URL`. The Bicep template sets the matching CORS origin.

App Service and SQL target West US 3; Static Web Apps remains in West US 2.
West US 2 SQL provisioning failed despite a successful what-if. Run the SQL regional
capability check and full `what-if` before every deployment. Never substitute a
paid SKU or enable SQL paid overages to bypass a quota failure.

Deployment uses the authenticated human Azure CLI session. Runtime SQL access uses
the web apps' system-assigned managed
identities and explicit least-privilege database grants; no SQL password is stored.

## Import WebJob

The on-demand `weather-import` WebJob is packaged under the API site's
`App_Data/jobs/triggered/weather-import` directory. It uses the API's managed
identity and app settings. The API identity needs CONNECT and SELECT/INSERT on
`dbo.DeviceData`; rerun `infra/Write-DatabaseAuthorization.ps1` and execute the
generated SQL as the Entra administrator when upgrading an existing deployment.
MCP keeps SELECT-only access. No identity gets UPDATE, DELETE, or schema permissions.

Build the API and its self-contained Linux x64 WebJob together:

```powershell
./infra/Publish-WebApi.ps1
az webapp deploy -g weather -n $resources.api --src-path artifacts/webapi.zip --type zip
```

The publisher also creates `artifacts/weather-import.zip` for a standalone
WebJob upload. To update just the job without replacing the API's files:

```powershell
az webapp deploy -g weather -n $resources.api --src-path artifacts/weather-import.zip --type zip --target-path /home/site/wwwroot/App_Data/jobs/triggered/weather-import --clean true --restart false
```

Linux WebJobs require the API app setting `WEBSITE_SKIP_RUNNING_KUDUAGENT=false`,
declared in Bicep together with `config/web.webJobsEnabled=true`. Both switches
are required on the deployed App Service. HTTP 409 from the WebJobs API means
the runtime is disabled. The API uses `WeatherHttp__AllowedHosts` instead of a
global `AllowedHosts` setting: KuduAgent inherits global .NET settings and would
reject its own internal management requests. Remove the old API `AllowedHosts`
app setting when upgrading; MCP's setting remains unchanged. The API's SCM basic
publishing authentication is enabled for portal WebJobs management. FTP publishing
and MCP basic publishing authentication remain disabled.

In Azure Portal, open the API App Service, select **WebJobs**, select
**weather-import**, and select **Run**. Select **Logs** to view its run history.
SCM basic publishing authentication must be enabled for this portal feature;
it also permits password-based publishing to the API's SCM endpoint. The Bicep
template enables only that policy, without enabling FTP or MCP basic publishing.

Alternatively, use the signed-in Azure CLI. First wake the free API app and SQL
database, then run the on-demand job. In Azure Cloud Shell with Bash selected:

```bash
curl --fail --silent --show-error --max-time 120 https://weather-yqwclkoqjorko-api.azurewebsites.net/health/details
az webapp webjob triggered run --resource-group weather --name weather-yqwclkoqjorko-api --webjob-name weather-import
az webapp webjob triggered log --resource-group weather --name weather-yqwclkoqjorko-api --webjob-name weather-import
```

If the first attempt reports that the container cannot be reached, allow the
free app to finish starting and retry. The API app explicitly sets
`WEBSITES_ENABLE_APP_SERVICE_STORAGE=true` so the portal recognizes its included
shared storage; this does not create an Azure Storage account.
Never expose the import as an unauthenticated REST route.
A successful rerun skips readings already stored.

The job has no schedule. It exits after one import. It inherits
`ConnectionStrings__sql` and `Ambient__ApiKey/ApplicationKey/DeviceMacAddress`
from the API app; no local settings or credentials are bundled. Shutdown via
SIGTERM/Ctrl+C or Kudu's `WEBJOBS_SHUTDOWN_FILE` cancels pending work and rolls back
an incomplete import. Logs omit connection strings, keys, and upstream errors.

[WebJobs run on the existing App Service plan](https://learn.microsoft.com/en-us/azure/app-service/webjobs-create)
and share its CPU, memory, storage, and lifetime. Free F1 cannot enable Always On:
a sleeping app or exhausted quota can interrupt a run. For a future schedule,
review that limitation before adding a schedule to `settings.job`; reliable
scheduled operation requires a hosting decision. No paid tier is enabled here.

## GitHub Actions verification and deployment

`.github/workflows/build-and-deploy.yml` runs on PRs, pushes to `main`/`master`,
and manual dispatch. It builds/tests .NET with disposable LocalDB, builds/tests the
UI and Storybook, runs browser workflows in proxy and cross-origin modes, validates
the free-only Bicep resource inventory, and validates/smoke-tests the Docker images.
After all verification jobs pass, it publishes downloadable webapi (including its WebJob), MCP, import-webjob ZIP,
UI, and database migration artifacts. On `main`, a serialized deployment job then
signs in with GitHub OIDC, checks the existing Free hosting tiers, selects the
.NET 11 runtimes, deploys the API with its WebJob and the MCP service, and uploads
the prebuilt UI to Static Web Apps production. The UI build embeds the live API
origin; `/api` remains the local-development proxy default.

Post-deployment Playwright checks verify the real dashboard's REST data and
SignalR connection, MCP tool discovery, current conditions, and a one-row SQL
history query. Failures fail the deployment job and upload browser traces.
PRs and `master` still run verification without deploying. Manual dispatch on
`main` repeats the complete verified deployment. Deployment jobs never overlap;
a newer push does not cancel an in-progress deployment.

The pipeline does not apply database migrations, trigger imports, or provision
hosting resources. It uses a separate narrowly scoped managed identity described
in `infra/README.md`; the static-site deployment token is retrieved and masked
only during the deployment job, rather than stored in the repository.

Follow the approved manual Bicep and application deployment commands in
`infra/README.md` for infrastructure or administrative maintenance. GitHub
deployment identity bootstrap and permissions are included in that inventory.
