import type { ChickenKind } from '../chickens'

export interface NestDefinition {
    readonly kind: ChickenKind
    readonly ingredient: string
    readonly blockSound: string
    readonly dimension?: 'nether' | 'the_end'
}

export interface NestState {
    readonly residentId: string | undefined
    readonly dueAt: number | undefined
}
