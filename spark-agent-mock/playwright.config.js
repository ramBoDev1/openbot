import { defineConfig } from '@playwright/test';

const url = 'http://127.0.0.1:3031';
export default defineConfig({
  testDir:'./e2e',
  workers:1,
  use:{baseURL:url, launchOptions:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {}},
  webServer:{command:'npm run build && PORT=3031 npm start',url,timeout:120000},
});
