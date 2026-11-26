import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
function invoke(apply = false, failValidation = false) {
  const directory = mkdtempSync(join(tmpdir(), "weather-stack-test-"));
  const command = join(directory, process.platform === "win32" ? "az.cmd" : "az");
  const log = join(directory, "calls.txt");
  const mock = process.platform === "win32"
    ? `@echo off\r\necho %*>>"${log}"\r\n${failValidation ? 'if "%~3"=="validate" exit /b 17\r\n' : ""}echo {}\r\nexit /b 0\r\n`
    : `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n${failValidation ? 'if [ "$3" = "validate" ]; then exit 17; fi\n' : ""}printf '{}\\n'\n`;
  try {
    writeFileSync(command, mock, { mode: 0o700 });
    const args = ["-NoLogo", "-NoProfile", "-File", join(repoRoot, "infra", "Deploy-Stack.ps1")];
    if (apply) args.push("-Apply");
    const result = spawnSync("pwsh", args, {
      cwd: repoRoot, env: { ...process.env, PATH: directory + delimiter + process.env.PATH },
      encoding: "utf8", timeout: 30000
    });
    if (result.error) throw result.error;
    const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split(/\r?\n/) : [];
    return { ...result, calls };
  } finally {
    if (existsSync(log)) unlinkSync(log);
    unlinkSync(command);
    rmdirSync(directory);
  }
}

test("stack validation is read-only by default and preserves resources on unmanage", () => {
  const result = invoke();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.calls.length, 1);
  assert.match(result.calls[0], /^stack sub validate /);
  assert.match(result.calls[0], /--action-on-unmanage detachAll/);
  assert.match(result.calls[0], /--deny-settings-mode none/);
});

test("applying a stack validates first and never enables deletion or deny locks", () => {
  const result = invoke(true);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.calls.length, 3);
  assert.match(result.calls[0], /^stack sub validate /);
  assert.match(result.calls[1], /^stack sub create /);
  assert.match(result.calls[2], /^stack sub show /);
  for (const call of result.calls.slice(0, 2)) {
    assert.match(call, /--action-on-unmanage detachAll/);
    assert.match(call, /--deny-settings-mode none/);
    assert.doesNotMatch(call, /deleteAll|deleteResources|denyDelete|denyWriteAndDelete|--bypass-stack-out-of-sync-error/);
  }
});

test("failed stack validation prevents creating or updating the stack", () => {
  const result = invoke(true, true);
  assert.notEqual(result.status, 0);
  assert.equal(result.calls.length, 1);
  assert.match(result.calls[0], /^stack sub validate /);
});
