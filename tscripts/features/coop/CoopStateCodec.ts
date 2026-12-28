import { ORE_CHICKENS_BY_ID, type ChickenKind } from '../chickens'
import type { CoopSlot, CoopState } from './types'

const VERSION = 2
const KINDS = new Map([...ORE_CHICKENS_BY_ID.values()].map(({ kind }): [string, ChickenKind] => [kind, kind]))

interface SavedCoop {
    readonly v?: unknown
    readonly s?: unknown
    readonly t?: unknown
    readonly r?: unknown
}

interface SavedSlot {
    readonly k?: unknown
    readonly e?: unknown
    readonly l?: unknown
    readonly g?: unknown
    readonly o?: unknown
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

const parse = (saved: unknown): SavedCoop => {
    if (typeof saved !== 'string') return {}
    try {
        const value: unknown = JSON.parse(saved)
        return isObject(value) && (value as SavedCoop).v === VERSION ? value : {}
    } catch {
        return {}
    }
}

const time = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)

const decodeSlot = (value: unknown): CoopSlot => {
    if (!isObject(value)) return {}
    const { k, e, l, g, o } = value as SavedSlot
    if (o !== undefined) return {}
    return { kind: typeof k === 'string' ? KINDS.get(k) : undefined, eggIn: time(e), leaveAt: time(l), grownAt: time(g) }
}

export const decodeCoopState = (saved: unknown, chickens: number): CoopState => {
    const { s, t, r } = parse(saved)
    const slots: readonly unknown[] = Array.isArray(s) ? s : []
    return { slots: Array.from({ length: chickens }, (_, index) => decodeSlot(slots[index])), at: time(t), rate: time(r) ?? 1 }
}

export const encodeCoopState = ({ slots, at, rate }: CoopState): string =>
    JSON.stringify({
        v: VERSION,
        s: slots.map(({ kind, eggIn, leaveAt, grownAt }) => ({
            k: kind,
            e: eggIn === undefined ? undefined : Math.round(eggIn),
            l: leaveAt,
            g: grownAt,
        })),
        t: at,
        r: rate === 1 ? undefined : rate,
    })
