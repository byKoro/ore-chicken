import type { Player } from '@minecraft/server'
import type { SelfTestArena } from './SelfTestArena'

export type CheckStatus = 'PASS' | 'FAIL' | 'INFO' | 'OBSERVE'

export interface CheckResult {
    readonly status: CheckStatus
    readonly name: string
    readonly detail: string
}

export interface SelfTestRecorder {
    check(name: string, passed: boolean, detail: string): boolean
    info(name: string, detail: string): void
    observe(name: string, detail: string): void
}

export interface SelfTestContext {
    readonly player: Player
    readonly report: SelfTestRecorder
    readonly arena: SelfTestArena
}

export interface SelfTestSuite {
    readonly name: string
    readonly run: (context: SelfTestContext) => Promise<void>
}
