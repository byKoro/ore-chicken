import { upgradeId } from '../../shared/identifiers'
import type { Upgrade, UpgradeEffect } from './types'

const levelled = (family: UpgradeEffect, values: readonly number[]): readonly Upgrade[] =>
    values.map((value, index) => ({ id: upgradeId(family, index + 1), family, level: index + 1, value }))

const single = (family: UpgradeEffect, value: number): Upgrade => ({ id: upgradeId(family), family, value })

export const UPGRADE_STACK = 16

export const UPGRADES: readonly Upgrade[] = [
    ...levelled('speed', [1, 2, 3]),
    ...levelled('production', [15, 30, 50]),
    single('simulator', 1),
]

export const UPGRADES_BY_ID: ReadonlyMap<string, Upgrade> = new Map(UPGRADES.map((upgrade) => [upgrade.id, upgrade]))
