/**
 * Round-2 fix 4: worker production environment check.
 * Run: node --test scripts/worker-env.test.ts
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'

const tsx = path.resolve('node_modules/.bin/tsx')
const worker = path.resolve('worker/index.ts')

function runWorker(env: NodeJS.ProcessEnv): Promise<{ code: number | null; stderr: string }> {
  return new Promise(resolve => {
    const child = spawn(tsx, [worker], {
      cwd: process.cwd(),
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    child.stderr.on('data', chunk => {
      stderr += String(chunk)
    })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
    }, 10_000)
    child.on('exit', code => {
      clearTimeout(timer)
      resolve({ code, stderr })
    })
  })
}

test('worker exits 1 and names APP_URL when production env is missing it', async () => {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://nobody:nobody@127.0.0.1:1/none',
    AUTH_SECRET: 'x'.repeat(32),
    AUTH_TRUST_HOST: 'true',
    R2_ENDPOINT: 'http://127.0.0.1:9',
    R2_ACCESS_KEY_ID: 'test',
    R2_SECRET_ACCESS_KEY: 'test',
    R2_PRIVATE_BUCKET: 'private',
    R2_PUBLIC_BUCKET: 'public',
    RESEND_API_KEY: 're_test',
    EMAIL_FROM: 'PROD4ME <no-reply@test.dev>',
    CRON_SECRET: 'x'.repeat(32),
    ADMIN_EMAILS: 'admin@test.dev',
  }
  const result = await runWorker(env)
  assert.equal(result.code, 1, 'worker exits with status 1')
  assert.match(result.stderr, /APP_URL/, 'error names missing APP_URL')
  assert.doesNotMatch(
    result.stderr,
    /Railway web service/,
    'error text is not web-service-only',
  )
})
