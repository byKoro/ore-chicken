const QUICK_WAIT = 10
const SLEEP_WAIT = 100

export const nextWake = (quick: boolean, ...events: readonly (number | undefined)[]): number => {
    const wait = quick ? QUICK_WAIT : SLEEP_WAIT
    return Math.min(wait, ...events.map((ticks) => ticks ?? wait))
}
