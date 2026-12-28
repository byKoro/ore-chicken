import type { MachineStatus } from '../../core/machines'
import type { HatchRoll, MachineState } from './types'

const VERSION = 1
const RETIRED = 0
const STATUSES: readonly MachineStatus[] = ['idle', 'working', 'full']

interface SavedMachineState {
    readonly v?: unknown
    readonly s?: unknown
    readonly p?: unknown
    readonly t?: unknown
    readonly r?: unknown
    readonly k?: unknown
    readonly u?: unknown
    readonly f?: unknown
}

const isObject = (value: unknown): value is SavedMachineState => typeof value === 'object' && value !== null

const parse = (saved: unknown): SavedMachineState => {
    if (typeof saved !== 'string') return {}
    try {
        const value: unknown = JSON.parse(saved)
        return isObject(value) && value.v === VERSION ? value : {}
    } catch {
        return {}
    }
}

const count = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback)

const amount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0)

const decodeRoll = (value: unknown): HatchRoll | undefined =>
    Array.isArray(value) && value.length >= 2 ? { shell: value[1] === 1, extra: count(value[2], 0) } : undefined

const decodeFate = (value: unknown): number | undefined => (typeof value === 'number' && value >= 0 && value < 1 ? value : undefined)

export const decodeMachineState = (saved: unknown, now: number): MachineState => {
    const { s, p, t, r, k, u, f } = parse(saved)
    return {
        status: STATUSES.find((status) => status === s) ?? 'idle',
        progress: amount(p),
        updatedAt: typeof t === 'number' && Number.isInteger(t) ? t : now,
        roll: decodeRoll(r),
        key: typeof k === 'string' ? k : undefined,
        upgrade: u === undefined ? undefined : count(u, 0),
        fate: decodeFate(f),
    }
}

export const encodeMachineState = ({ status, progress, updatedAt, roll, key, upgrade, fate }: MachineState): string =>
    JSON.stringify({
        v: VERSION,
        s: status,
        p: progress,
        t: updatedAt,
        r: roll && [RETIRED, Number(roll.shell), ...(roll.extra > 0 ? [roll.extra] : [])],
        k: key,
        u: upgrade || undefined,
        f: fate,
    })
