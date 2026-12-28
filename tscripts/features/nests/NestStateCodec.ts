import type { NestState } from './types'

const VERSION = 1

interface SavedNestState {
    readonly v?: unknown
    readonly r?: unknown
    readonly d?: unknown
}

const isObject = (value: unknown): value is SavedNestState => typeof value === 'object' && value !== null

const parse = (saved: unknown): SavedNestState => {
    if (typeof saved !== 'string') return {}
    try {
        const value: unknown = JSON.parse(saved)
        return isObject(value) && value.v === VERSION ? value : {}
    } catch {
        return {}
    }
}

export const decodeNestState = (saved: unknown): NestState => {
    const { r, d } = parse(saved)
    return {
        residentId: typeof r === 'string' && r !== '' ? r : undefined,
        dueAt: typeof d === 'number' && Number.isInteger(d) ? d : undefined,
    }
}

export const encodeNestState = ({ residentId, dueAt }: NestState): string => JSON.stringify({ v: VERSION, r: residentId, d: dueAt })
