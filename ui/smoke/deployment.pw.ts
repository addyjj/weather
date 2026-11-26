import { test, expect } from "playwright/test";

const api = process.env.WEATHER_API_URL!;
const mcp = process.env.WEATHER_MCP_URL!;

test("deployed dashboard reads the live API and connects to SignalR", async ({
  page,
  request,
}) => {
  await expect
    .poll(async () => (await request.get(`${api}/health`)).status(), {
      timeout: 90000,
      intervals: [2000, 5000, 10000],
    })
    .toBe(200);
  const devices = await request.get(`${api}/devices`);
  expect(devices.ok()).toBeTruthy();
  const stations = await devices.json();
  expect(stations.length).toBeGreaterThan(0);
  const response = page.waitForResponse(
    (r) => r.url().startsWith(`${api}/devices`) && r.ok(),
  );
  await page.goto("/");
  await response;
  await expect(
    page.getByRole("heading", { name: stations[0].name, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Live updates connected", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("deployed MCP discovers tools and reads current conditions and SQL history", async ({
  request,
}) => {
  await expect
    .poll(
      async () => (await request.get(new URL("/health", mcp).href)).status(),
      {
        timeout: 90000,
        intervals: [2000, 5000, 10000],
      },
    )
    .toBe(200);
  let session: string | undefined;
  let id = 0;
  async function rpc(method: string, params: object) {
    const response = await request.post(mcp, {
      headers: {
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
        ...(session ? { "Mcp-Session-Id": session } : {}),
      },
      data: { jsonrpc: "2.0", id: ++id, method, params },
      timeout: 90000,
    });
    expect(response.ok()).toBeTruthy();
    session = response.headers()["mcp-session-id"] ?? session;
    const text = await response.text();
    const payload = text.startsWith("{")
      ? text
      : text
          .split(/\r?\n/)
          .find((line) => line.startsWith("data: "))
          ?.slice(6);
    expect(payload).toBeTruthy();
    const message = JSON.parse(payload!);
    expect(message.error).toBeUndefined();
    return message.result;
  }
  await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "deployment-smoke", version: "1" },
  });
  const tools = await rpc("tools/list", {});
  expect(tools.tools.map((tool: { name: string }) => tool.name)).toEqual(
    expect.arrayContaining(["get_current_conditions", "query_weather_history"]),
  );
  for (const [name, args] of [
    ["get_current_conditions", {}],
    ["query_weather_history", { options: { top: 1 } }],
  ] as const) {
    const result = await rpc("tools/call", { name, arguments: args });
    expect(result.isError).not.toBe(true);
    expect(result.content.length).toBeGreaterThan(0);
  }
  if (session)
    await request.delete(mcp, {
      headers: {
        "Mcp-Session-Id": session,
        "MCP-Protocol-Version": "2025-06-18",
      },
    });
});
