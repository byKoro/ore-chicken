const VERSION = 1

const parse = (saved: string): unknown => {
    try {
        return JSON.parse(saved)
    } catch {
        return undefined
    }
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null

export const encodeJournal = (known: ReadonlySet<string>): string => JSON.stringify({ v: VERSION, s: [...known] })

export const decodeJournal = <Id extends string>(saved: unknown, ids: readonly Id[]): ReadonlySet<Id> => {
    const data = typeof saved === 'string' ? parse(saved) : undefined
    const list: readonly unknown[] = isRecord(data) && data['v'] === VERSION && Array.isArray(data['s']) ? data['s'] : []
    return new Set(ids.filter((id) => list.includes(id)))
}
