import type { Block, Entity, ItemStack } from '@minecraft/server'
import type { Machine } from './Machine'
import type { Gauge } from './types'

export interface MachineContext {
    readonly key: string
    readonly tick: number
    readonly now: number
    readonly bonus: number
    readonly playerNear: boolean
    readonly watched: boolean
}

export interface MachineRun {
    readonly wakeIn: number
    readonly progress: number
    readonly waitsForRoom?: boolean
}

export interface MachineKind {
    readonly blockId: string
    readonly visualId?: string
    readonly componentId: string
    readonly outputs: readonly number[]
    readonly gauges: readonly Gauge[]
    intake(item: ItemStack): readonly number[]
    holder?(block: Block): Block
    run(machine: Machine, context: MachineContext, visual: Entity | undefined): MachineRun
    forgotten?(key: string): void
    placed?(block: Block): void
    broken?(block: Block): void
}
