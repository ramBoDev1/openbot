import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url='http://127.0.0.1:3031';
const dir=process.env.AGENT_LAB_E2E_DIR ||= mkdtempSync(join(tmpdir(),'agent-lab-e2e-'));
const password=process.env.AGENT_LAB_E2E_PASSWORD ||= randomBytes(24).toString('base64url');
export default defineConfig({
  testDir:'./e2e',workers:1,
  globalTeardown:'./e2e/cleanup.js',
  use:{baseURL:url,launchOptions:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {}},
  webServer:{command:'node e2e/seed.js && npm run build && PORT=3031 npm start',url,timeout:120000,
    env:{AGENT_LAB_DB_PATH:join(dir,'state.sqlite'),AGENT_LAB_ORIGIN:url,AGENT_LAB_E2E_PASSWORD:password}},
});
