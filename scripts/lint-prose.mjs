import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const cwd = fileURLToPath(new URL('..', import.meta.url))
const recovery = 'src/pages/workspaces/recovery.mdx'

function run(command, args) {
  return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
}

/** Compare the working tree with the PR merge base, using only new-side hunk ranges. */
function changedRanges(base) {
  const mergeBase = run('git', ['merge-base', '--', base, 'HEAD']).trim()
  const diff = run('git', [
    'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--unified=0',
    '--inter-hunk-context=0', mergeBase, '--', recovery,
  ])
  return Array.from(diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm),
    ([, start, count = '1']) => [Number(start), Number(start) + Number(count)])
    .filter(([start, end]) => start < end)
}

function printFinding(finding, level) {
  const { Check, Line, Span: [column], Message } = finding
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = Message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.log(`::${level} file=${recovery},line=${Line},col=${column},title=${Check}::${message}`)
  } else {
    console.log(`${recovery}:${Line}:${column}: ${level}: ${Message} (${Check})`)
  }
}

function lintChanged(base, blocking) {
  const ranges = changedRanges(base)
  if (!ranges.length) return 0

  const expectedVersion = readFileSync(new URL('../.vale-version', import.meta.url), 'utf8').trim()
  if (spawnSync('vale', ['--version'], { cwd, encoding: 'utf8' }).stdout?.trim() !== `vale version ${expectedVersion}`) {
    throw new Error(`Install Vale ${expectedVersion} and put it on PATH (see README.md).`)
  }

  const output = run('vale', ['--no-global', '--config=.vale.ini', '--no-exit', '--output=JSON', recovery])
  const findings = JSON.parse(output)[recovery] ?? []
  let failed = false
  for (const finding of findings) {
    if (!ranges.some(([start, end]) => start <= finding.Line && finding.Line < end)) continue
    const isError = blocking && finding.Severity === 'error'
    printFinding(finding, isError ? 'error' : 'warning')
    failed ||= isError
  }
  return failed ? 1 : 0
}

function lintSolutions() {
  for (const args of [['--selftest'], ['--strict', 'src/pages/solutions']]) {
    const result = spawnSync(process.execPath, ['scripts/check-prose.mjs', ...args], { cwd, stdio: 'inherit' })
    if (result.status !== 0) return result.status ?? 1
  }
  return 0
}

try {
  const { values } = parseArgs({ options: {
    changed: { type: 'boolean' },
    base: { type: 'string' },
    blocking: { type: 'boolean' },
  } })
  if (!values.changed && (values.base !== undefined || values.blocking)) {
    throw new Error('--base and --blocking require --changed.')
  }
  process.exitCode = values.changed ? lintChanged(values.base ?? 'origin/main', values.blocking) : lintSolutions()
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
