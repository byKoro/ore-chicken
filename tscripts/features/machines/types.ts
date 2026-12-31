import type { Gauge, WorkState, WorkTiming } from '../../core/machines'
import type { GuaranteedDraw, Odds } from '../../shared/GuaranteedDraw'
import type { UpgradeEffect } from '../upgrades'

export interface IncubatorSlots {
    readonly input: number
    readonly baskets: number
    readonly outputs: readonly number[]
    readonly upgrade: number
    readonly grown: number
    readonly retired: readonly number[]
}

export interface HatcherSlots {
    readonly input: number
    readonly outputs: readonly number[]
    readonly upgrades: readonly number[]
}

export interface ChamberSlots {
    readonly parents: readonly [number, number]
    readonly feed: number
    readonly baskets: number
    readonly outputs: readonly number[]
    readonly upgrade: number
    readonly offspring: number
    readonly retired: readonly number[]
}

export interface WorkSound {
    readonly ids: readonly string[]
    readonly pitch: readonly [number, number]
    readonly everyTicks: readonly [number, number]
}

export interface MachineDefinition<Slots> extends WorkTiming {
    readonly blockId: string
    readonly titleKey: string
    readonly slotCount: number
    readonly gauges: readonly Gauge[]
    readonly slots: Slots
    readonly upgrades: readonly UpgradeEffect[]
}

export interface HatcherDefinition extends MachineDefinition<HatcherSlots> {
    readonly shellChance: number
    readonly itemOdds: Odds
}

export interface IncubatorDefinition extends MachineDefinition<IncubatorSlots> {
    readonly visualId: string
    readonly sound: WorkSound
}

export interface ChamberDefinition extends MachineDefinition<ChamberSlots> {
    readonly feedId: string
    readonly feedPerChick: number
    readonly sound: WorkSound
}

export interface HatchRoll {
    readonly shell: boolean
    readonly extra: number
}

export interface MachineState extends WorkState {
    readonly roll?: HatchRoll
    readonly key?: string
    readonly fate?: number
}

export interface Stack {
    readonly typeId: string
    readonly amount: number
    readonly maxAmount: number
}

export interface HatchSupply {
    readonly eggs: number
    readonly product: Stack
    readonly outputs: readonly (Stack | undefined)[]
    readonly upgrade: number
    readonly bonus?: number
    readonly production: number
    readonly draw: GuaranteedDraw
}

export interface HatchResult {
    readonly state: MachineState
    readonly eggsUsed: number
    readonly draw: GuaranteedDraw
    readonly outputs: readonly (Stack | undefined)[]
    readonly ticksToNext: number | undefined
}
