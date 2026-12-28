import type { CheckResult, CheckStatus, SelfTestRecorder } from './types'

const LOG_PREFIX = '[OC:SelfTest]' as const
const CHAT_COLORS: Readonly<Record<CheckStatus, string>> = { PASS: '§a', FAIL: '§c', INFO: '§7', OBSERVE: '§d' }

export class SelfTestReport implements SelfTestRecorder {
    private readonly results: CheckResult[] = []

    constructor(private readonly sendMessage: (message: string) => void) {}

    check(name: string, passed: boolean, detail: string): boolean {
        this.add({ status: passed ? 'PASS' : 'FAIL', name, detail })
        return passed
    }

    info(name: string, detail: string): void {
        this.add({ status: 'INFO', name, detail })
    }

    observe(name: string, detail: string): void {
        this.add({ status: 'OBSERVE', name, detail })
    }

    publish(): void {
        const checks = this.results.filter(({ status }) => status === 'PASS' || status === 'FAIL')
        const passed = checks.filter(({ status }) => status === 'PASS').length
        const summary = `${passed}/${checks.length} checks passed`
        this.results.forEach(({ status, name, detail }) => console.warn(`${LOG_PREFIX} ${status} ${name}: ${detail}`))
        console.warn(`${LOG_PREFIX} ${summary}`)
        this.sendMessage(summary)
    }

    private add(result: CheckResult): void {
        this.results.push(result)
        this.sendMessage(`${CHAT_COLORS[result.status]}${result.status}§r ${result.name}: §7${result.detail}`)
    }
}
