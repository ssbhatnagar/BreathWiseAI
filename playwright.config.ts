import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : 2,
  reporter: [["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
    launchOptions: {
      args: ["--disable-logging", "--log-level=3"],
      env: {
        ...process.env,
        CHROME_LOG_FILE: "NUL",
      },
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Isolate E2E builds in `.next/e2e` on port 3100 to avoid `.next` lock and port-3000 collisions
  // with local dev servers. On sandboxed Windows shells where Playwright's `taskkill /T /F` webServer
  // teardown can hang, start the built server externally on 127.0.0.1:3100 (`reuseExistingServer: !CI`).
  webServer: {
    command:
      "node -e \"const{execFileSync,spawn}=require('child_process');const http=require('http');const n='node_modules/next/dist/bin/next';execFileSync(process.execPath,[n,'build'],{stdio:'inherit'});const c=spawn(process.execPath,[n,'start','-p','3100'],{stdio:'inherit'});const hit=p=>new Promise(r=>http.get('http://127.0.0.1:3100'+p,res=>{res.resume();r(res.statusCode);}).on('error',()=>r(0)));(async()=>{while(await hit('/')!==200)await new Promise(r=>setTimeout(r,250));await Promise.all(['/onboarding/welcome','/onboarding/location','/onboarding/review','/daily-plan'].map(hit));})();c.on('exit',k=>process.exit(k??0));\"",
    url: "http://127.0.0.1:3100",
    env: {
      NEXT_DIST_DIR: ".next/e2e",
      NEXT_TSCONFIG_PATH: "tsconfig.e2e.json",
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
