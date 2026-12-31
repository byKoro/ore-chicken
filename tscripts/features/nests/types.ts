import type { ChickenKind } from '../chickens'

type NestIngredient = { readonly item: string } | { readonly tag: string }

export interface NestDefinition {
    readonly kind: ChickenKind
    readonly ingredient: NestIngredient
    readonly blockSound: string
    readonly dimension?: 'nether' | 'the_end'
}

export interface NestState {
    readonly residentId: string | undefined
    readonly dueAt: number | undefined
}
