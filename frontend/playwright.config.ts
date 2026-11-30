import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { defineConfig } from '@playwright/test'

const backend = resolve(import.meta.dirname, '../backend')
const python = join(backend, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')
const apiUrl = 'http://127.0.0.1:8011'

export default defineConfig({
  testDir: './tests',
  use: { baseURL: 'http://127.0.0.1:4173', channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' },
  webServer: [{
    // Backend riêng cho test: không dùng dữ liệu demo và không gọi API AI thật.
    command: `"${python}" -m uvicorn --factory src.main:create_app --host 127.0.0.1 --port 8011`,
    cwd: backend,
    env: { PAY_AGENT_DB: join(tmpdir(), 'pay-agent-playwright.db'), AGENT_PROVIDER: 'rules' },
    url: apiUrl + '/api/v1/health',
  }, {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    env: { PAY_AGENT_API: apiUrl },
    url: 'http://127.0.0.1:4173',
  }],
})
