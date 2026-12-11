import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

test('Vale reports only changed prose on Workspace Recovery', (context) => {
  const cwd = mkdtempSync(join(tmpdir(), 'recovery-prose-'))
  context.after(() => rmSync(cwd, { recursive: true, force: true }))

  const recovery = 'src/pages/workspaces/recovery.mdx'
  const other = 'src/pages/workspaces/index.mdx'
  for (const file of ['.vale.ini', '.vale-version', '.vale', 'scripts/lint-prose.mjs']) {
    cpSync(new URL(`../${file}`, import.meta.url), join(cwd, file), { recursive: true })
  }
  mkdirSync(join(cwd, dirname(recovery)), { recursive: true })

  const bad = 'The signer may have failed to perform a verification of the request.'
  const good = 'The signer may have failed to verify the request.'
  const base = ['# Recovery', '', bad, '', '```text', 'Example.', '```', ''].join('\n')
  const write = (file, text) => writeFileSync(join(cwd, file), text)
  write(recovery, base)
  write(other, '# Workspaces\n')

  const git = (...args) => execFileSync('git', args, { cwd })
  const commit = (message) => {
    git('add', '.')
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'commit.gpgsign=false',
      '-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '-m', message)
  }
  git('init', '--quiet')
  commit('Fixture base')
  const baseRef = git('rev-parse', 'HEAD').toString().trim()

  const lint = (blocking = false, githubActions = false) => {
    const result = spawnSync(process.execPath, [
      'scripts/lint-prose.mjs', '--changed', '--base', baseRef, ...(blocking ? ['--blocking'] : []),
    ], { cwd, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: String(githubActions) } })
    assert.equal(result.stderr, '')
    return { status: result.status, text: result.stdout.trim() }
  }

  const changed = (sentence) => base.replace('Example.', bad) + [
    '', sentence, '',
    'Example: `perform a verification of`.',
    'Select *Perform a verification of*.',
    '',
  ].join('\n')
  write(recovery, changed(bad))
  write(other, `# Workspaces\n\n${bad}\n`)
  commit('Fixture PR head')

  const message = "Use 'verify' instead of 'perform a verification of'."
  assert.deepEqual(lint(), {
    status: 0,
    text: `${recovery}:9:31: warning: ${message} (Recovery.DirectVerb)`,
  })
  assert.deepEqual(lint(true), {
    status: 1,
    text: `${recovery}:9:31: error: ${message} (Recovery.DirectVerb)`,
  })
  assert.deepEqual(lint(false, true), {
    status: 0,
    text: `::warning file=${recovery},line=9,col=31,title=Recovery.DirectVerb::${message}`,
  })

  write(recovery, changed(good))
  assert.deepEqual(lint(true), { status: 0, text: '' })
  write(recovery, base)
  assert.deepEqual(lint(true), { status: 0, text: '' })

  write(recovery, `${base}\n${'Word '.repeat(24)}word.\n\n${'Word '.repeat(25)}word.\n\n1. Open settings and then select Recovery.\n`)
  const advisory = lint(true)
  assert.equal(advisory.status, 0)
  assert.deepEqual(advisory.text.split('\n'), [
    `${recovery}:11:1: warning: This sentence exceeds 25 words. Consider splitting it. (Recovery.LongSentence)`,
    `${recovery}:13:22: warning: Consider putting the next action in a separate step. (Recovery.ChainedActions)`,
  ])
})
