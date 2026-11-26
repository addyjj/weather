import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const repo = fileURLToPath(new URL("../", import.meta.url));
function invoke({ paid = false, failUpload = false, missingJob = false, linked = false } = {}) {
  const prefix = join(tmpdir(), "weather-deploy-test-");
  const directory = mkdtempSync(prefix);
  const log = join(directory, "calls.txt");
  const command = join(directory, process.platform === "win32" ? "az.cmd" : "az");
  const artifacts = join(directory, "artifacts");
  const job = join(artifacts, "webapi/App_Data/jobs/triggered/weather-import");
  const plan = paid ? { name: "B1", tier: "Basic" } : { name: "F1", tier: "Free" };
  const planJson = JSON.stringify({ sku: plan });
  const appJson = JSON.stringify({ id: "/subscriptions/test/resourceGroups/weather/providers/Microsoft.Web/sites/app", appServicePlanId: "/subscriptions/test/resourceGroups/weather/providers/Microsoft.Web/serverfarms/plan" });
  const sourceJson = JSON.stringify(linked ? { repoUrl: "https://github.com/addyjj/weather", branch: "main", isGitHubAction: true } : {});
  try {
    mkdirSync(job, { recursive: true });
    mkdirSync(join(artifacts, "mcp"));
    writeFileSync(join(artifacts, "webapi/Weather.WebApi.dll"), "test fixture");
    writeFileSync(join(artifacts, "mcp/Weather.Mcp.dll"), "test fixture");
    if (!missingJob) writeFileSync(join(job, "Weather.Import"), "test fixture");
    const mock = process.platform === "win32"
      ? `@echo off\r\necho %*>>"${log}"\r\nif "%~1 %~2 %~3"=="webapp deployment source" (echo ${sourceJson}&exit /b 0)\r\nif "%~1 %~2"=="webapp show" (echo ${appJson}&exit /b 0)\r\nif "%~1 %~2"=="appservice plan" (echo ${planJson}&exit /b 0)\r\nif "%~1 %~2"=="staticwebapp show" (echo {"sku":{"name":"Free"}}&exit /b 0)\r\n${failUpload ? 'if "%~1 %~2"=="webapp deploy" exit /b 7\r\n' : ""}exit /b 0\r\n`
      : `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\ncase "$1 $2" in\n'webapp deployment') echo '${sourceJson}';;\n'webapp show') echo '${appJson}';;\n'appservice plan') echo '${planJson}';;\n'staticwebapp show') echo '{"sku":{"name":"Free"}}';;\n'webapp deploy') exit ${failUpload ? 7 : 0};;\nesac\n`;
    writeFileSync(command, mock, { mode: 0o700 });
    const result = spawnSync("pwsh", ["-NoLogo", "-NoProfile", "-File", join(repo, "infra/Deploy-Apps.ps1"), "-ArtifactPath", artifacts], {
      cwd: repo, env: { ...process.env, PATH: directory + delimiter + process.env.PATH }, encoding: "utf8", timeout: 30000,
    });
    if (result.error) throw result.error;
    const runtimeFile = join(artifacts, "runtime-config.json");
    const sourceFile = join(artifacts, "source-control.json");
    return { ...result,
      calls: existsSync(log) ? readFileSync(log, "utf8").trim().split(/\r?\n/) : [],
      runtime: existsSync(runtimeFile) ? JSON.parse(readFileSync(runtimeFile, "utf8").replace(/^\uFEFF/, "")) : null,
      source: existsSync(sourceFile) ? JSON.parse(readFileSync(sourceFile, "utf8").replace(/^\uFEFF/, "")) : null,
    };
  } finally {
    if (!directory.startsWith(prefix)) throw new Error("Unexpected fixture path");
    rmSync(directory, { recursive: true, force: true });
  }
}

test("application deployment rejects paid plans before changing any live settings", () => {
  const result = invoke({ paid: true });
  assert.notEqual(result.status, 0);
  assert.ok(result.calls.every(call => !/config set|webapp deploy\b/.test(call)));
});
test("missing WebJob artifacts prevent all live changes", () => {
  const result = invoke({ missingJob: true });
  assert.notEqual(result.status, 0);
  assert.ok(result.calls.every(call => !/config set|webapp deploy\b/.test(call)));
});
test("application deployment updates both runtimes and uploads the verified host packages", () => {
  const result = invoke();
  assert.equal(result.status, 0, result.stderr);
  const mutations = result.calls.filter(call => /config set|webapp deploy\b/.test(call));
  assert.equal(mutations.length, 6);
  assert.match(mutations[0], /config set.*-api.*--generic-configurations.*runtime-config.json/);
  assert.match(mutations[1], /webapp deploy.*-api.*webapi.zip/);
  assert.match(mutations[2], /config set.*-mcp.*--generic-configurations.*runtime-config.json/);
  assert.match(mutations[3], /webapp deploy.*-mcp.*mcp.zip/);
  for (const upload of [mutations[1], mutations[3]]) assert.match(upload, /--track-status false/);
  assert.deepEqual(result.runtime, { linuxFxVersion: "dotnet|11", healthCheckPath: "/health" });
  assert.equal(result.calls.filter(call => /rest --method put/.test(call)).length, 2);
  assert.equal(result.source.properties.repoUrl, "https://github.com/addyjj/weather");
  assert.equal(result.source.properties.branch, "main");
  assert.equal(result.source.properties.isGitHubAction, true);
  assert.equal(result.source.properties.isManualIntegration, false);
  assert.equal(result.source.properties.gitHubActionConfiguration.generateWorkflowFile, false);
  assert.ok(result.calls.every(call => !/sql |migration|triggered run|stack .*create/.test(call)));
});
test("a failed API upload stops deployment before touching MCP", () => {
  const result = invoke({ failUpload: true });
  assert.notEqual(result.status, 0);
  assert.equal(result.calls.filter(call => /webapp deploy\b/.test(call)).length, 1);
  assert.equal(result.calls.filter(call => /config set/.test(call)).length, 1);
  assert.equal(result.calls.filter(call => /rest --method put/.test(call)).length, 0);
});

test("subsequent deployments retain the existing GitHub source binding", () => {
  const result = invoke({ linked: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.calls.filter(call => /config set/.test(call)).length, 2);
  assert.equal(result.calls.filter(call => /rest --method put/.test(call)).length, 0);
});
