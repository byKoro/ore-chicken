import type { Machine } from '../../core/machines'
import { UPGRADES_BY_ID } from './catalog'
import type { UpgradeEffect, UpgradeEffects } from './types'

const NO_EFFECTS: UpgradeEffects = { speed: 0, production: 0, simulator: 0 }

const TIME_LEFT: readonly number[] = [1, 5 / 6, 2 / 3, 0.5, 5 / 12, 1 / 3, 0.25, 0.2, 0.15, 0.1]

export const speedPercent = (levels: number): number => Math.round(100 / TIME_LEFT[Math.min(levels, TIME_LEFT.length - 1)] - 100)

export const effectsOf = (itemIds: readonly string[]): UpgradeEffects => {
    const sums = itemIds.reduce((effects, itemId) => {
        const upgrade = UPGRADES_BY_ID.get(itemId)
        return upgrade ? { ...effects, [upgrade.family]: effects[upgrade.family] + upgrade.value } : effects
    }, NO_EFFECTS)
    return { ...sums, speed: speedPercent(sums.speed) }
}

export const readUpgrades = (machine: Machine, slots: readonly number[], accepted: readonly UpgradeEffect[]): UpgradeEffects => {
    slots.forEach((slot) => {
        machine.returnStray(slot, (typeId) => {
            const upgrade = UPGRADES_BY_ID.get(typeId)
            return upgrade !== undefined && accepted.includes(upgrade.family)
        })
        machine.keepOne(slot)
    })
    return effectsOf(slots.flatMap((slot) => machine.typeAt(slot) ?? []))
}
