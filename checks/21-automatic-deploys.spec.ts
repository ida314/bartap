import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// GitHub does the deploying, so this reads the file that tells it what to do.
const file = new URL('../.github/workflows/deploy.yml', import.meta.url)

test('a push to main runs every check, and the site is only updated if they all pass', () => {
  const workflow = readFileSync(file, 'utf8')
  const [start, check, deploy] = workflow.split(/^ {2}(?:check|deploy):\n/m)
  expect(start).toContain('on:\n  push:\n    branches: [main]\n')

  // The site that goes out is the one `npm run check` has just built and checked.
  expect(check).toMatch(/- run: npm run check\n[^]*uses: actions\/upload-pages-artifact@[^]*path: dist\n/)

  // GitHub skips a job if the one it needs has failed, as long as nothing tells it to carry on.
  expect(deploy).toMatch(/^ {4}needs: check\n/)
  expect(deploy).toContain('uses: actions/deploy-pages@')
  expect(workflow).not.toMatch(/\bif:|continue-on-error/)
})
