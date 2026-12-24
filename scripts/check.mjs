import { spawn } from 'node:child_process'

/** Runs the independent fast checks at the same time and prints each one's output in one piece. */
const checks = ['typecheck', 'lint', 'test']

const run = (name) =>
  new Promise((resolve) => {
    const child = spawn('pnpm', ['--silent', name], { stdio: ['ignore', 'pipe', 'pipe'] })
    const chunks = []
    child.stdout.on('data', (chunk) => chunks.push(chunk))
    child.stderr.on('data', (chunk) => chunks.push(chunk))
    child.on('close', (code) => {
      process.stdout.write(`\n── ${name}: ${code === 0 ? 'ok' : `FAILED (${code})`}\n`)
      process.stdout.write(Buffer.concat(chunks))
      resolve(code === 0)
    })
  })

const results = await Promise.all(checks.map(run))
process.exit(results.every(Boolean) ? 0 : 1)
