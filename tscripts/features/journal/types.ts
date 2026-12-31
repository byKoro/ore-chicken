import type { RawMessage } from '@minecraft/server'
import type { Odds } from '../../shared/GuaranteedDraw'
import type { BreedingRecipe } from '../breeding'
import type { ChickenKind, OreChicken } from '../chickens'
import type { NestDefinition } from '../nests'
import type { Upgrade } from '../upgrades'

export interface BookFacts {
    readonly chickens: readonly OreChicken[]
    readonly favouriteReach: number
    readonly recipes: readonly BreedingRecipe[]
    readonly nests: readonly NestDefinition[]
    readonly nestRules: { readonly arriveSeconds: readonly [number, number]; readonly seedSeconds: number; readonly wildSpeed: number; readonly maxEggs: number }
    readonly hatcher: { readonly cycleTicks: number; readonly shellChance: number; readonly itemOdds: Odds }
    readonly incubator: { readonly cycleTicks: number }
    readonly chamber: { readonly cycleTicks: number; readonly feedPerChick: number }
    readonly coopTimes: { readonly eggSeconds: readonly [number, number] }
    readonly coop: { readonly slots: { readonly chickens: readonly number[]; readonly upgrades: readonly number[] } }
    readonly expandedCoop: { readonly slots: { readonly chickens: readonly number[]; readonly upgrades: readonly number[] } }
    readonly upgrades: readonly Upgrade[]
    readonly nameOf: (itemId: string) => RawMessage
}

export type StepId =
    | ChickenKind
    | 'guide'
    | 'nest'
    | 'basket'
    | 'hatcher'
    | 'coop'
    | 'coop_expansion'
    | 'incubator'
    | 'breeding_chamber'
    | `speed_${1 | 2 | 3}`
    | `production_${1 | 2 | 3}`
    | 'simulator'

export interface BookStep {
    readonly id: StepId
    readonly kind: 'chicken' | 'item' | 'machine'
    readonly stage: number
    readonly after: readonly StepId[]
    readonly needs: readonly StepId[]
}

export type StepState = 'locked' | 'unlocked' | 'opened'

export type PageSize = 'small' | 'medium' | 'large'

export interface StepProgress {
    readonly reached: ReadonlySet<StepId>
    readonly opened: ReadonlySet<StepId>
    readonly pageSize: PageSize
}

export interface Craft {
    readonly grid: readonly (string | undefined)[]
    readonly amount: number
}

export interface PageRow {
    readonly icon: string
    readonly label: RawMessage
    readonly value: RawMessage
}

export interface PageProduct {
    readonly label: RawMessage
    readonly egg: string
    readonly item: string
    readonly amount: number
    readonly text: RawMessage
}

export interface StepPage {
    readonly name: RawMessage
    readonly text: RawMessage
    readonly rows: readonly PageRow[]
    readonly craft?: Craft
    readonly product?: PageProduct
}

export type Target =
    | { readonly screen: 'map' }
    | { readonly screen: 'step'; readonly id: StepId }

export interface BookButton {
    readonly text: RawMessage
    readonly icon?: string
    readonly target: Target
}

export interface BookScreen {
    readonly title: RawMessage
    readonly body?: RawMessage
    readonly buttons: readonly BookButton[]
}

export type Choice = number | 'busy' | 'closed'
