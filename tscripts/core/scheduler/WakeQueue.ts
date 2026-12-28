import { system } from '@minecraft/server'

export interface Wakeable {
    due: number
}

export class WakeQueue<Entry extends Wakeable> {
    private readonly entries = new Map<string, Entry>()
    private readonly buckets = new Map<number, string[]>()

    get size(): number {
        return this.entries.size
    }

    values(): IterableIterator<Entry> {
        return this.entries.values()
    }

    get(key: string): Entry | undefined {
        return this.entries.get(key)
    }

    add(key: string, entry: Entry, delay: number): Entry {
        this.entries.set(key, entry)
        this.schedule(key, delay)
        return entry
    }

    schedule(key: string, delay: number, now = system.currentTick): void {
        const entry = this.entries.get(key)
        const due = now + Math.max(1, delay)
        if (!entry || entry.due === due) return
        entry.due = due
        const bucket = this.buckets.get(due)
        if (bucket) bucket.push(key)
        else this.buckets.set(due, [key])
    }

    delete(key: string): void {
        this.entries.delete(key)
    }

    takeDue(now: number): readonly (readonly [string, Entry])[] {
        const due = this.buckets.get(now)
        if (!due) return []
        this.buckets.delete(now)
        return [...new Set(due)].flatMap((key) => {
            const entry = this.entries.get(key)
            return entry?.due === now ? [[key, entry] as const] : []
        })
    }
}
