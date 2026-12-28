import { GameMode, ItemStack, system, world, type Block, type Entity, type Player } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { HOME_NEST_PROPERTY_ID, NEST_STATE_IDS, NEST_STATE_PROPERTY_ID, nestId, oreChickenId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { decodeNestState, encodeNestState, Nest, nests, type NestState } from '../nests'
import type { SelfTestArena } from './SelfTestArena'
import { waitFor } from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'
import { withTestHand } from './SelfTestHand'

export const ROOM_SIZE = 9
const AIR = 'minecraft:air'
const GLASS = 'minecraft:glass'

export interface NestRoom {
    block(x: number, z: number, y?: number): Block
    open(): void
    close(): void
}

export const nestRoom = (arena: SelfTestArena): NestRoom => {
    const block = (x: number, z: number, y = 0): Block => {
        const origin = arena.cell(0).location
        const found = arena.dimension.getBlock({ x: origin.x + x, y: origin.y + y, z: origin.z + z })
        if (!found) throw new Error('The test arena was unloaded')
        return found
    }
    const fill = (typeId: string): void => {
        for (let x = 0; x < ROOM_SIZE; x++)
            for (let z = 0; z < ROOM_SIZE; z++) {
                for (const y of [0, 1]) block(x, z, y).setType(typeId)
                block(x, z, -1).setType(GLASS)
            }
    }
    const clearEntities = (): void =>
        arena.dimension
            .getEntities({ location: block(4, 4).location, maxDistance: 12, excludeTypes: ['minecraft:player'] })
            .forEach((entity) => entity.remove())
    return {
        block,
        open: (): void => {
            fill(AIR)
            clearEntities()
        },
        close: (): void => {
            fill(GLASS)
            clearEntities()
            arena.clear()
        },
    }
}

export const stateOf = (block: Block): NestState => decodeNestState(block.getComponent('minecraft:dynamic_properties')?.get(NEST_STATE_PROPERTY_ID))

export const setState = (block: Block, state: Partial<NestState>): void =>
    block.getComponent('minecraft:dynamic_properties')?.set(NEST_STATE_PROPERTY_ID, encodeNestState({ ...stateOf(block), ...state }))

export const expire = (block: Block, ago = 1): void => setState(block, { dueAt: machineTime() - ago })

export const eggsOf = (block: Block): number => Number(block.permutation.getAllStates()[NEST_STATE_IDS.eggs] ?? -1)

export const setEggs = (block: Block, eggs: number): void => {
    const nest = Nest.at(block)
    if (nest) nest.eggs = eggs
}

export const placeNest = (block: Block, kind: string): Block => {
    block.setType(nestId(kind))
    return block
}

export const residentOf = (block: Block): Entity | undefined => {
    const id = stateOf(block).residentId
    return id === undefined ? undefined : world.getEntity(id)
}

export const occupy = (block: Block, kind: string): Entity => {
    placeNest(block, kind)
    nests.attract(block)
    const chicken = residentOf(block)
    if (!chicken) throw new Error(`No ${kind} chicken moved into the nest`)
    return chicken
}

export const settle = async (block: Block): Promise<void> => {
    await waitFor(() => stateOf(block).dueAt !== undefined, 60)
}

export const getUp = async (block: Block): Promise<Entity | undefined> => {
    await settle(block)
    const chicken = residentOf(block)
    if (!chicken) return undefined
    if (housedOf(chicken) === 'sitting') expire(block)
    await waitFor(() => housedOf(chicken) === 'free', 100)
    return chicken
}

export const housedOf = (chicken: Entity): string => (chicken.isValid ? String(chicken.getProperty('oc:housed')) : 'gone')

export const homeOf = (chicken: Entity): unknown => (chicken.isValid ? chicken.getDynamicProperty(HOME_NEST_PROPERTY_ID) : undefined)

export const isLoose = (chicken: Entity): boolean => chicken.isValid && homeOf(chicken) === undefined && housedOf(chicken) === 'free'

export const seatDistance = (chicken: Entity, block: Block): number => {
    const seat = Nest.at(block)?.seat
    if (!seat || !chicken.isValid) return Number.POSITIVE_INFINITY
    const { x, y, z } = chicken.location
    return Math.hypot(x - seat.x, y - seat.y, z - seat.z)
}

export const chickensOf = (arena: SelfTestArena, block: Block, kind: string): Entity[] =>
    arena.dimension.getEntities({ type: oreChickenId(kind), location: block.location, maxDistance: 24 })

export const favouriteOf = (kind: string): string => ORE_CHICKENS_BY_ID.get(oreChickenId(kind))?.favouriteBlocks[0] ?? AIR

export const itemsOf = (arena: SelfTestArena, block: Block, typeId: string): number =>
    arena.dimension
        .getEntities({ type: 'minecraft:item', location: block.center(), maxDistance: 20 })
        .reduce((total, entity) => {
            const item = entity.getComponent('minecraft:item')?.itemStack
            return total + (item?.typeId === typeId ? item.amount : 0)
        }, 0)

export const carried = (player: Player, typeId: string): number => {
    const container = player.getComponent('minecraft:inventory')?.container
    if (!container) return 0
    return Array.from({ length: container.size }, (_, slot) => container.getItem(slot)).reduce(
        (total, item) => total + (item?.typeId === typeId ? item.amount : 0),
        0,
    )
}

export const useOn = async (player: Player, block: Block, item?: ItemStack, keep?: (held: ItemStack | undefined) => void): Promise<void> => {
    await withTestHand(player, GameMode.Survival, async (hand) => {
        hand.hold(item)
        const real = await askHelper(player, item ? 'use' : 'open', item ? { slot: player.selectedSlotIndex, block: block.location } : { location: block.location })
        if (!real) nests.use(block, player)
        await system.waitTicks(3)
        keep?.(hand.held())
    })
}
