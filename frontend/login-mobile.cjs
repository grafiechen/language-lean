// 覆盖未登录入口，强制使用 Ionic iOS 模式并检查实际控件边界。
const { chromium, webkit, devices } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const server = await (
    await import("vite")
  ).preview({
    root: ".",
    configFile: false,
    preview: { host: "127.0.0.1", port: 4596, strictPort: true },
  });
  try {
    for (const engine of [chromium, webkit]) {
      const browser = await engine.launch();
      try {
        for (const width of [320, 390, 430]) {
          const p = await browser.newPage({
            ...devices["iPhone 13"],
            deviceScaleFactor: 1,
            viewport: { width, height: width === 320 ? 568 : 760 },
            colorScheme: width === 320 ? "dark" : "light",
            serviceWorkers: "block",
          });
          p.setDefaultTimeout(4000);
          await p.route("**/api/**", (r) =>
            r.fulfill({
              status: r.request().url().endsWith("/auth/me") ? 401 : 200,
              json: { configured: true },
            }),
          );
          await p.goto("http://127.0.0.1:4596/study");
          await p.locator("input[type=password]").waitFor();
          const bounds = await p
            .locator("main")
            .evaluate((e) => [
              e.clientWidth,
              e.scrollWidth,
              ...Array.from(
                e.querySelectorAll("input,ion-button,button"),
                (x) => Math.round(x.getBoundingClientRect().right),
              ),
            ]);
          console.log(engine.name(), width, bounds);
          if (process.env.CAPTURE)
            await p.screenshot({
              path: "../.cache/" + engine.name() + width + ".png",
            });
          assert.equal(bounds[0], bounds[1]);
          assert(
            bounds.slice(2).every((right) => right > 0 && right <= width - 12),
          );
          assert(new URL(p.url()).searchParams.get("next") === "study");
          for (const input of await p.locator("main input").all()) {
            await input.focus();
            assert(
              await input.evaluate(
                (e) =>
                  parseFloat(getComputedStyle(e).fontSize) >= 16 &&
                  parseFloat(getComputedStyle(e).borderLeftWidth) > 0,
              ),
            );
          }
          await p.locator("input[type=text]").fill("test@example.test");
          await p.locator("input[type=password]").fill("sample");
          assert(await p.locator("form button").isEnabled());
          for (const path of [
            "/forgot-password",
            "/reset-password#token=test",
            "/offline",
          ]) {
            await p.goto("http://127.0.0.1:4596" + path);
            await p.locator("main").first().waitFor();
            assert(
              await p
                .locator("main")
                .first()
                .evaluate((e) => e.scrollWidth <= e.clientWidth),
              path,
            );
          }
          const bar = p.locator("header.account-bar");
          await bar.getByText("登录后同步").waitFor();
          const id = "00000000-0000-4000-8000-000000000001";
          let online = true;
          await p.route("**/api/**", r => {
            const path = new URL(r.request().url()).pathname;
            const me = path.endsWith("/auth/me");
            return r.fulfill({
              headers: {"Access-Control-Allow-Origin":"http://127.0.0.1:4596","Access-Control-Allow-Credentials":"true"},
              status: me && !online ? 401 : 200,
              json: me ? {id,username:"test",roles:[]} : path.endsWith("/mobile") ? {owner:id,revision:null,payload:null} : [],
            });
          });
          for (const authenticated of [true, false]) {
            online = authenticated;
            await p.goto("http://127.0.0.1:4596/offline");
            await bar.getByText("去学习").waitFor();
            assert.equal(await bar.locator('a[href*="login"]').count(),0);
            await bar.getByText("去学习").click();
            await p.waitForURL(url => url.pathname === "/study");
            await p.getByText(/今日已评/).waitFor();
            if (online) {
              // 有本地学习数据才允许在会话过期后选择缓存账号。
              await p.getByText("设置", { exact: true }).click();
              await p.getByText("保存设置", { exact: true }).click();
              await p.getByText("已保存", { exact: true }).waitFor();
            }
          }
          await p.close();
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    await server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
