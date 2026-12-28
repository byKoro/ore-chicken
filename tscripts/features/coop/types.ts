import type { ChickenKind } from '../chickens'
import type { UpgradeEffect } from '../upgrades'

export interface CoopDefinition {
    readonly blockId: string
    readonly visualId: string
    readonly componentId: string
    readonly titleKey: string
    readonly slotCount: number
    readonly slots: {
        readonly chickens: readonly number[]
        readonly outputs: readonly number[]
        readonly upgrades: readonly number[]
        readonly nests: readonly number[]
    }
    readonly upgrades: readonly UpgradeEffect[]
    readonly animations: { readonly enter: string; readonly leave: string }
    readonly catchUpTicks: number
}

export interface CoopSlot {
    readonly kind?: ChickenKind
    readonly eggIn?: number
    readonly leaveAt?: number
    readonly grownAt?: number
}

export interface CoopState {
    readonly slots: readonly CoopSlot[]
    readonly at?: number
    readonly rate: number
}

export type Sky = 'fair' | 'foul'
