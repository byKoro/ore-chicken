const NEAR_WAIT = 10
const FAR_WAIT = 100

export const nextWake = (playerNear: boolean, ticksToNext: number | undefined): number => {
    const wait = playerNear ? NEAR_WAIT : FAR_WAIT
    return Math.min(wait, ticksToNext ?? wait)
}
