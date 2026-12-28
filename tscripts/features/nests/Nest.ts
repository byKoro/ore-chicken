import { BlockPermutation, type Block, type Vector3 } from '@minecraft/server'
import { nestId, NEST_STATE_IDS, NEST_STATE_PROPERTY_ID, oreChickenId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID, type CommuteRoute } from '../chickens'
import { NEST_RULES, NESTS } from './catalog'
import { decodeNestState, encodeNestState } from './NestStateCodec'
import type { NestDefinition, NestState } from './types'

const PIXELS = 16

export const NESTS_BY_BLOCK: ReadonlyMap<string, NestDefinition> = new Map(NESTS.map((nest) => [nestId(nest.kind), nest]))

export class Nest {
    private constructor(
        readonly block: Block,
        readonly definition: NestDefinition,
    ) {}

    static at(block: Block): Nest | undefined {
        const definition = NESTS_BY_BLOCK.get(block.typeId)
        return definition && new Nest(block, definition)
    }

    get chickenId(): string {
        return oreChickenId(this.definition.kind)
    }

    get seat(): Vector3 {
        const { x, y, z } = this.block.bottomCenter()
        return { x, y: y + NEST_RULES.seatPixels / PIXELS, z }
    }

    get route(): CommuteRoute {
        return { seat: this.seat, favourites: ORE_CHICKENS_BY_ID.get(this.chickenId)?.favouriteBlocks ?? [] }
    }

    get eggs(): number {
        return Number(this.block.permutation.getAllStates()[NEST_STATE_IDS.eggs])
    }

    set eggs(eggs: number) {
        const { permutation } = this.block
        if (this.eggs === eggs) return
        const states = { ...permutation.getAllStates(), [NEST_STATE_IDS.eggs]: eggs }
        this.block.setPermutation(BlockPermutation.resolve<string>(permutation.type.id, states))
    }

    get isBlocked(): boolean {
        return this.block.above()?.isAir !== true
    }

    loadState(): NestState {
        return decodeNestState(this.block.getComponent('minecraft:dynamic_properties')?.get(NEST_STATE_PROPERTY_ID))
    }

    saveState(state: NestState): void {
        const properties = this.block.getComponent('minecraft:dynamic_properties')
        if (!properties) return
        const next = encodeNestState(state)
        if (next !== properties.get(NEST_STATE_PROPERTY_ID)) properties.set(NEST_STATE_PROPERTY_ID, next)
    }
}
