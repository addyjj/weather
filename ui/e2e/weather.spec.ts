import { test, expect } from "playwright/test";

test("loads weather through the real API and receives live SignalR updates", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const rest = page.waitForResponse(
    (r) => /\/(?:api\/)?devices$/.test(new URL(r.url()).pathname) && r.ok(),
  );
  let resolveOldFrame!: () => void;
  const oldFrame = new Promise<void>((resolve) => {
    resolveOldFrame = resolve;
  });
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      if (String(payload).includes('"tempOut":20')) resolveOldFrame();
    }),
  );
  await page.goto("/");
  const restResponse = await rest;
  if (new URL(restResponse.url()).origin !== new URL(page.url()).origin) {
    expect(await restResponse.headerValue("access-control-allow-origin")).toBe(
      new URL(page.url()).origin,
    );
  }
  await expect(
    page.getByRole("heading", { name: "Backyard station" }),
  ).toBeVisible();
  await expect(page.getByText("Chicago, IL")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "68°", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Humidity\s*55%/)).toBeVisible();
  await expect(
    page.getByText(/Precipitation \(24h\)\s*0\.2 inches/),
  ).toBeVisible();
  await expect(
    page.getByText("Live updates connected", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        (await (await request.get("http://127.0.0.1:5129/state")).json())
          .subscribers,
    )
    .toBeGreaterThan(0);
  await request.post("http://127.0.0.1:5129/push", {
    data: {
      date: "2026-11-14T12:05:00Z",
      tempf: 74,
      humidity: 61,
      windspeedmph: 6,
    },
  });
  await expect(
    page.getByRole("heading", { name: "74°", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Humidity\s*61%/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "6", exact: true }),
  ).toBeVisible();
  // Older upstream events must not replace newer readings.
  await request.post("http://127.0.0.1:5129/push", {
    data: { date: "2026-11-14T11:00:00Z", tempf: 20 },
  });
  await oldFrame;
  await expect(
    page.getByRole("heading", { name: "74°", exact: true }),
  ).toBeVisible();
  const previous = (
    await (await request.get("http://127.0.0.1:5129/state")).json()
  ).subscribers;
  await request.post("http://127.0.0.1:5129/disconnect");
  await expect
    .poll(
      async () =>
        (await (await request.get("http://127.0.0.1:5129/state")).json())
          .subscribers,
      { timeout: 20000 },
    )
    .toBeGreaterThan(previous);
  await request.post("http://127.0.0.1:5129/push", {
    data: { date: "2026-11-14T12:10:00Z", tempf: 76 },
  });
  await expect(
    page.getByRole("heading", { name: "76°", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
  await page.screenshot({
    path: "test-results/weather-dashboard.png",
    fullPage: true,
  });
});

test("shows loading and an empty state without fabricated readings", async ({
  page,
}) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/(?:api\/)?devices(?:\?|$)/, async (route) => {
    await ready;
    await route.fulfill({
      json: [],
      headers: { "access-control-allow-origin": "http://127.0.0.1:5179" },
    });
  });
  await page.goto("/");
  await expect(
    page.getByText("Loading weather data...", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Awaiting weather data")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "0°", exact: true }),
  ).toHaveCount(0);
  release();
  await expect(page.getByText("No weather stations found.")).toBeVisible();
});

test("shows an API error instead of zero weather measurements", async ({
  page,
}) => {
  await page.route(/\/(?:api\/)?devices(?:\?|$)/, (route) =>
    route.fulfill({
      status: 502,
      headers: { "access-control-allow-origin": "http://127.0.0.1:5179" },
      json: { title: "Weather service unavailable" },
    }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Current conditions" }).getByRole("alert"),
  ).toContainText("Failed to fetch devices", { timeout: 15000 });
  await expect(
    page.getByRole("heading", { name: "0°", exact: true }),
  ).toHaveCount(0);
});

test("explores stored history below current conditions with no day selection", async ({
  page,
}) => {
  const initialHistory = Promise.withResolvers<void>();
  const longerHistory = Promise.withResolvers<void>();
  await page.route(/\/weather-history\/daily\?/, async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const days = Number(params.get("days"));
    const endDate = params.get("end") ?? "2026-11-15";
    const start = new Date(`${endDate}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - days + 1);
    if (days === 7) await initialHistory.promise;
    if (days === 30) await longerHistory.promise;
    await route.fulfill({
      headers: { "access-control-allow-origin": "http://127.0.0.1:5179" },
      json: {
        startDate: start.toISOString().slice(0, 10),
        endDate,
        timeZone: "America/Chicago",
        firstAvailableDate: "2026-10-01",
        lastAvailableDate: "2026-11-15",
        readings:
          endDate === "2026-11-15"
            ? [
                {
                  date: "2026-11-14",
                  temperatureLow: 49,
                  temperatureHigh: 63,
                  rainfall: 0,
                  averageWindSpeed: 6,
                  peakWindGust: 15,
                  averageHumidity: 72,
                  averageDewPoint: 44,
                  averagePressure: 30.15,
                  peakUvIndex: 4,
                  peakSolarRadiation: 620,
                },
              ]
            : [],
      },
    });
  });
  await page.goto("/");
  const current = page.getByRole("region", { name: "Current conditions" });
  const history = page.getByRole("region", { name: "Weather history" });
  await expect(
    current.getByRole("heading", { name: "68°", exact: true }),
  ).toBeVisible();
  await expect(history.getByText("Loading weather history…")).toBeVisible();
  const initialHeight = (await history.boundingBox())!.height;
  initialHistory.resolve();
  expect((await history.boundingBox())!.y).toBeGreaterThan(
    (await current.boundingBox())!.y,
  );
  await expect(
    history.getByRole("img", { name: "Nov 14, Low 49°F, high 63°F" }),
  ).toBeVisible();
  expect((await history.boundingBox())!.height).toBe(initialHeight);
  await expect(
    history.getByRole("img", { name: "Nov 13, No readings" }),
  ).toBeVisible();
  await expect(
    history.getByRole("button", { name: /Nov 14|selected day/i }),
  ).toHaveCount(0);
  await expect(
    history.getByText(/Lowest in range|Highest in range/),
  ).toHaveCount(0);
  await history
    .getByRole("combobox", { name: "Reading" })
    .selectOption({ label: "Rainfall" });
  await expect(
    history.getByRole("img", { name: "Nov 14, 0 in" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  const mobileHeight = (await history.boundingBox())!.height;
  const earlier = history.getByRole("button", { name: "Earlier range" });
  expect((await earlier.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  expect((await earlier.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await history.getByRole("button", { name: "30 days" }).click();
  await expect(history.getByRole("status")).toHaveText("Updating…");
  await expect(history.getByRole("img")).toHaveCount(7);
  expect((await history.boundingBox())!.height).toBe(mobileHeight);
  longerHistory.resolve();
  await expect(history.getByRole("img")).toHaveCount(30);
  expect((await history.boundingBox())!.height).toBe(mobileHeight);
  await expect(history.getByRole("status")).toHaveCount(0);
  await history.getByLabel("Ending").fill("2026-11-10");
  await expect(
    history.getByText("No weather readings for this date range."),
  ).toBeVisible();
  expect((await history.boundingBox())!.height).toBe(mobileHeight);
  await history.getByRole("button", { name: "Later range" }).click();
  await expect(history.getByLabel("Ending")).toHaveValue("2026-11-15");
  await expect(history.getByRole("img")).toHaveCount(30);
  await expect(
    history.getByRole("combobox", { name: "Reading" }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  const ending = history.getByLabel("Ending", { exact: true });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(ending).toHaveCSS("color-scheme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(ending).toHaveCSS("color-scheme", "light");
  await earlier.click();
  await expect(ending).toHaveValue("2026-10-16");
  await expect(
    history.getByText("No weather readings for this date range."),
  ).toBeVisible();
  await expect(earlier).toBeDisabled();
});

test("reports unavailable history from the real API without affecting current conditions", async ({
  page,
  request,
}) => {
  const response = page.waitForResponse((r) =>
    new URL(r.url()).pathname.endsWith("/weather-history/daily"),
  );
  await page.goto("/");
  const unavailable = await response;
  expect(unavailable.status()).toBe(503);
  if (new URL(unavailable.url()).origin !== new URL(page.url()).origin) {
    expect(await unavailable.headerValue("access-control-allow-origin")).toBe(
      new URL(page.url()).origin,
    );
  }
  await expect(
    page.getByRole("region", { name: "Weather history" }).getByRole("alert"),
  ).toHaveText("Weather history is unavailable.");
  await expect(
    page.getByRole("heading", { name: "68°", exact: true }),
  ).toBeVisible();

  const problem = await request.get(unavailable.url());
  expect(problem.status()).toBe(503);
  expect(await problem.json()).toMatchObject({
    title: "Weather history unavailable",
  });
});
