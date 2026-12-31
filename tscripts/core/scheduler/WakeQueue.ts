import { system } from '@minecraft/server'
import { describeError } from '../../shared/errors'

const BUDGET_MS = 3
const LEAST_SHARE = 1 / 10
const RETRY_TICKS = 100

export interface Wakeable {
    due: number
}

type Wake<Entry> = (key: string, entry: Entry) => void

export class WakeQueue<Entry extends Wakeable> {
    private readonly entries = new Map<string, Entry>()
    private readonly buckets = new Map<number, string[]>()
    private readonly waiting = new Set<string>()
    private readonly failing = new Set<string>()

    constructor(private readonly label: string) {}

    get size(): number {
        return this.entries.size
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
        if (!entry || this.waiting.has(key)) return
        const due = now + Math.max(1, delay)
        if (entry.due === due) return
        entry.due = due
        const bucket = this.buckets.get(due)
        if (bucket) bucket.push(key)
        else this.buckets.set(due, [key])
    }

    delete(key: string): void {
        this.entries.delete(key)
        this.waiting.delete(key)
        this.failing.delete(key)
    }

    run(now: number, wake: Wake<Entry>): void {
        this.collectDue(now)
        if (this.waiting.size === 0) return
        const least = Math.ceil(this.waiting.size * LEAST_SHARE)
        const end = Date.now() + BUDGET_MS
        let done = 0
        for (const key of this.waiting) {
            this.waiting.delete(key)
            this.attempt(key, now, wake)
            done += 1
            if (done >= least && Date.now() >= end) return
        }
    }

    private collectDue(now: number): void {
        const due = this.buckets.get(now)
        if (!due) return
        this.buckets.delete(now)
        due.filter((key) => this.entries.get(key)?.due === now).forEach((key) => this.waiting.add(key))
    }

    private attempt(key: string, now: number, wake: Wake<Entry>): void {
        const entry = this.entries.get(key)
        if (!entry) return
        try {
            wake(key, entry)
            this.failing.delete(key)
        } catch (error) {
            this.schedule(key, RETRY_TICKS, now)
            if (this.failing.has(key)) return
            this.failing.add(key)
            console.warn(`[OC:${this.label}] ${key} failed, next try in ${RETRY_TICKS} ticks: ${describeError(error)}`)
        }
    }
}
