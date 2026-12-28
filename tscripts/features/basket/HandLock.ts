import { system } from '@minecraft/server'

export const HAND_LOCK_TICKS = 8

const lockedUntil = new Map<string, number>()

export const claimHand = (playerId: string): boolean => {
    const free = system.currentTick >= (lockedUntil.get(playerId) ?? 0)
    lockedUntil.set(playerId, system.currentTick + HAND_LOCK_TICKS)
    return free
}
