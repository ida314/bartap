import { readdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { styleText } from 'node:util'
import type { FullConfig, Reporter, Suite, TestCase, TestError, TestResult } from '@playwright/test/reporter'

const folder = new URL('.', import.meta.url)
const featureOf = (file: string) => Number(basename(file).slice(0, 2))
const COLORS = { PASS: 'green', FAIL: 'red', 'by hand': 'dim', 'not built': 'dim' } as const

/** Prints the list in FEATURES.md with the status of each feature. */
export default class FeatureReport implements Reporter {
  private built = new Set(readdirSync(folder).filter((file) => file.endsWith('.spec.ts')).map(featureOf))
  private running = new Set<number>()
  private passed = new Set<number>()
  private problems = new Map<number, string[]>()

  onBegin(_: FullConfig, suite: Suite) {
    this.running = new Set(suite.allTests().map((test) => featureOf(test.location.file)))
    this.passed = new Set(this.running)
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (test.outcome() === 'expected') return
    const feature = featureOf(test.location.file)
    const reason = result.error?.message ?? result.status
    this.passed.delete(feature)
    this.problems.set(feature, [...(this.problems.get(feature) ?? []), `${test.title}\n${reason}`])
  }

  onError(error: TestError) {
    console.error(error.message ?? error.value)
  }

  onEnd() {
    const everything = this.running.size === this.built.size
    let listed = 0
    let notBuilt = 0
    for (const line of readFileSync(new URL('../FEATURES.md', folder), 'utf8').split('\n')) {
      if (line.startsWith('## ') && everything) console.log(`\n${line.slice(3)}`)
      const row = line.match(/^\| (\d+) \| (.+?) \| (.+) \|$/)
      if (!row) continue
      const feature = Number(row[1])
      const status = this.statusOf(feature, row[3])
      listed += 1
      if (status === 'not built') notBuilt += 1
      if (!everything && !this.running.has(feature)) continue
      console.log(`  ${styleText(COLORS[status], status.padEnd(9))}  ${row[1].padStart(2)}  ${row[2]}`)
      for (const problem of this.problems.get(feature) ?? []) console.log(problem.replace(/^/gm, ' '.repeat(17)))
    }
    const total = everything ? listed : this.running.size
    console.log(`\n${this.passed.size} of ${total} features pass.${everything ? ` ${notBuilt} are not built yet.` : ''}`)
  }

  private statusOf(feature: number, passesWhen: string): keyof typeof COLORS {
    if (this.passed.has(feature)) return 'PASS'
    if (this.built.has(feature)) return 'FAIL'
    return passesWhen.startsWith('Checked by hand') ? 'by hand' : 'not built'
  }

  printsToStdio() {
    return true
  }
}
