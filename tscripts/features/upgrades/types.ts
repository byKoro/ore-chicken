export type UpgradeEffect = 'speed' | 'production' | 'simulator'

export interface Upgrade {
    readonly id: string
    readonly family: UpgradeEffect
    readonly level?: number
    readonly value: number
}

export type UpgradeEffects = Readonly<Record<UpgradeEffect, number>>
