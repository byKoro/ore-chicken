import { BlockPermutation, ItemStack, system, world, type Block, type Container, type Dimension, type Entity, type Vector3 } from '@minecraft/server'
import { machines } from '../../core/machines'
import { machineTime } from '../../core/scheduler/MachineClock'
import {
    COOP_ID,
    COOP_MARKER_ID,
    COOP_STATE_PROPERTY_ID,
    COOP_VISUAL_ID,
    ENTITY_EVENT_IDS,
    ENTITY_PROPERTY_IDS,
    EXPANDED_COOP_ID,
    filledBasketId,
    HOME_COOP_PROPERTY_ID,
    MACHINE_STATE_IDS,
    mineralEggId,
    oreChickenId,
    RESIDENT_PROPERTY_ID,
} from '../../shared/identifiers'
import { CHICKEN_BY_BASKET, fillBasket, readBasket } from '../basket'
import { ORE_CHICKENS_BY_ID, readChickenState, spawnOreChicken, type ChickenState } from '../chickens'
import { COOP, decodeCoopState, EXPANDED_COOP, encodeCoopState, type CoopDefinition, type CoopSlot, type CoopState } from '../coop'
import { freshState } from './SelfTestChecks'
import type { CoopContext } from './SelfTestCoopContext'
import { waitFor } from './SelfTestHatcherRig'

export const OUTING_LIMIT = 2400
const NEAR = 40
const PARKED_TICKS = 100000
const AIR = 'minecraft:air'

export interface Housed {
    readonly kind: string
    readonly name: string
    readonly baby?: boolean
    readonly oxidation?: number
}

export const containerOf = (block: Block): Container => {
    const container = block.getComponent('minecraft:inventory')?.container
    if (!container) throw new Error(`No container in ${block.typeId}`)
    return container
}

export const onGround = async (context: CoopContext, offset: number, check: (block: Block, spot: Block) => Promise<void>): Promise<void> => {
    const { x, z } = context.player.location
    const ground = context.arena.dimension.getTopmostBlock({ x: x + offset, z })
    const block = ground?.above()
    const spot = ground?.east()
    if (!block || !spot) throw new Error('No ground beside the arena')
    const before = spot.permutation
    try {
        await check(placeCoop(block), spot)
    } finally {
        block.setType(AIR)
        spot.setPermutation(before)
        await system.waitTicks(3)
        chickensNear(context.arena.dimension, block.location, 24).forEach((chicken) => chicken.remove())
    }
}

export const placeCoop = (block: Block, direction = 'south'): Block => {
    block.setPermutation(BlockPermutation.resolve<string>(COOP_ID, { [MACHINE_STATE_IDS.direction]: direction }))
    return block
}

export const basketOf = ({ kind, name, baby = false, oxidation = 0 }: Housed): ItemStack =>
    fillBasket(filledBasketId(kind), freshState({ nameTag: name, baby, oxidation }))

export const resident = (basket: ItemStack): ItemStack => {
    basket.setDynamicProperty(RESIDENT_PROPERTY_ID, true)
    return basket
}

export const swapItem = (block: Block, slot: number, item?: ItemStack): void => {
    containerOf(block).setItem(slot, item)
    machines.touch(block)
}

export const house = (block: Block, index: number, chicken: Housed): void => swapItem(block, index, resident(basketOf(chicken)))

const definitionOf = ({ typeId }: Block): CoopDefinition => (typeId === EXPANDED_COOP_ID ? EXPANDED_COOP : COOP)

export const coopStateOf = (block: Block): CoopState =>
    decodeCoopState(block.getComponent('minecraft:dynamic_properties')?.get(COOP_STATE_PROPERTY_ID), definitionOf(block).slots.chickens.length)

export const setCoopState = (block: Block, state: CoopState): void => {
    block.getComponent('minecraft:dynamic_properties')?.set(COOP_STATE_PROPERTY_ID, encodeCoopState(state))
    machines.touch(block)
}

export const slotsOf = (block: Block): readonly CoopSlot[] => coopStateOf(block).slots

export const setSlot = (block: Block, index: number, change: Partial<CoopSlot>): void => {
    const state = coopStateOf(block)
    setCoopState(block, { ...state, at: machineTime(), slots: state.slots.map((slot, at) => (at === index ? { ...slot, ...change } : slot)) })
}

export const layNow = (block: Block, index = 0): void => {
    if (slotsOf(block)[index].eggIn !== undefined) setSlot(block, index, { eggIn: 0 })
}

export const keepIn = (block: Block, index = 0): void => setSlot(block, index, { leaveAt: machineTime() + PARKED_TICKS })

export const park = (block: Block, index = 0): void => {
    const { kind, eggIn } = slotsOf(block)[index]
    if (kind !== undefined) setSlot(block, index, { eggIn: eggIn === undefined ? undefined : PARKED_TICKS, leaveAt: machineTime() + PARKED_TICKS })
}

export const settle = async (block: Block, ...indexes: number[]): Promise<void> => {
    const slots = indexes.length > 0 ? indexes : [0]
    await waitFor(() => slots.every((index) => slotsOf(block)[index].kind !== undefined), 100)
    slots.forEach((index) => park(block, index))
}

export const slotType = (block: Block, index: number): string => containerOf(block).getItem(index)?.typeId ?? 'empty'

export const amountAt = (block: Block, slot: number): number => containerOf(block).getItem(slot)?.amount ?? 0

export const eggsOf = (block: Block, kind: string): number =>
    definitionOf(block).slots.outputs.reduce((total, slot) => total + (slotType(block, slot) === mineralEggId(kind) ? amountAt(block, slot) : 0), 0)

export const blockStatus = (block: Block): unknown => block.permutation.getAllStates()[MACHINE_STATE_IDS.status]

export const visualsAt = (dimension: Dimension, location: Vector3): Entity[] =>
    dimension.getEntities({ type: COOP_VISUAL_ID, location, maxDistance: 0.5 })

export const favouriteOf = (kind: string): string => ORE_CHICKENS_BY_ID.get(oreChickenId(kind))?.favouriteBlocks[0] ?? AIR

export const identity = (typeId: string, { nameTag }: ChickenState): string => `${nameTag}|${typeId}`

export const basketIdentity = (item: ItemStack | undefined): string | undefined => {
    const chickenId = item && CHICKEN_BY_BASKET.get(item.typeId)
    return item && chickenId ? identity(chickenId, readBasket(item)) : undefined
}

export const entityIdentity = (chicken: Entity): string => identity(chicken.typeId, readChickenState(chicken))

export const chickensNear = (dimension: Dimension, location: Vector3, maxDistance = 40): Entity[] =>
    dimension
        .getEntities({ families: ['chicken'], location, maxDistance })
        .filter((chicken) => (chicken.getComponent('minecraft:health')?.currentValue ?? 0) > 0)

export const homeOf = (chicken: Entity): unknown => (chicken.isValid ? chicken.getDynamicProperty(HOME_COOP_PROPERTY_ID) : undefined)

export const isLoose = (chicken: Entity): boolean =>
    chicken.isValid && homeOf(chicken) === undefined && chicken.getProperty('oc:housed') === 'free'

export const spawnLoose = (cell: Block, { kind, name, baby = false, oxidation = 0 }: Housed): Entity =>
    spawnOreChicken(oreChickenId(kind), cell.dimension, cell.bottomCenter(), freshState({ nameTag: name, baby, oxidation }), true)

export const nameIn = (block: Block, index: number): string | undefined => {
    const item = containerOf(block).getItem(index)
    return item && CHICKEN_BY_BASKET.has(item.typeId) ? readBasket(item).nameTag : undefined
}

export const chickenNamed = ({ dimension, location }: Block, name: string, reach = NEAR): Entity | undefined =>
    chickensNear(dimension, location, reach).find(({ nameTag }) => nameTag === name)

export interface Place {
    readonly block: Block
    readonly index: number
}

export const placesOf = (blocks: readonly Block[], name: string): readonly Place[] =>
    blocks.flatMap((block) => definitionOf(block).slots.chickens.filter((index) => nameIn(block, index) === name).map((index) => ({ block, index })))

export const timesFound = (blocks: readonly Block[], name: string): number =>
    placesOf(blocks, name).length + chickensNear(blocks[0].dimension, blocks[0].location).filter(({ nameTag }) => nameTag === name).length

export const isEmpty = (block: Block, index: number): boolean => slotType(block, index) === 'empty' && Object.values(slotsOf(block)[index]).every((value) => value === undefined)

export const leave = async (block: Block, index = 0): Promise<Entity> => {
    const name = nameIn(block, index)
    if (name === undefined) throw new Error(`No chicken in slot ${index}`)
    setSlot(block, index, { leaveAt: 0 })
    await waitFor(() => slotType(block, index) === 'empty', 100)
    const chicken = chickenNamed(block, name)
    if (!chicken) throw new Error(`${name} did not leave slot ${index}`)
    return chicken
}

export const seekNow = (chicken: Entity): void => {
    if (chicken.isValid && chicken.getProperty(ENTITY_PROPERTY_IDS.housed) !== 'free') chicken.triggerEvent(ENTITY_EVENT_IDS.moveOut)
}

export const enter = async (blocks: readonly Block[], name: string, limit = OUTING_LIMIT): Promise<{ readonly ticks: number; readonly place?: Place }> => {
    const ticks = await waitFor(() => placesOf(blocks, name).length > 0, limit)
    const [place] = placesOf(blocks, name)
    if (place) {
        await waitFor(() => slotsOf(place.block)[place.index].kind !== undefined, 40)
        park(place.block, place.index)
    }
    return { ticks, place }
}

export interface Outing {
    readonly ticks: number
    readonly wentOut: boolean
    readonly broken: number
    readonly pecked: boolean
    readonly events: readonly string[]
    readonly place?: Place
}

export const outing = async (block: Block, index = 0, coops: readonly Block[] = [block], during?: (chicken: Entity) => void): Promise<Outing> => {
    const name = nameIn(block, index) ?? ''
    const events: string[] = []
    let chicken: Entity | undefined
    let broken = 0
    const listener = world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
        if (entity.id === chicken?.id && events.at(-1) !== eventId) events.push(eventId)
    })
    try {
        const start = system.currentTick
        setSlot(block, index, { leaveAt: 0 })
        while (system.currentTick - start < OUTING_LIMIT) {
            await system.waitTicks(1)
            if (timesFound(coops, name) !== 1) broken++
            const inside = placesOf(coops, name).length > 0
            if (chicken && inside) break
            if (!chicken && !inside) {
                chicken = chickenNamed(block, name)
                if (chicken && during) during(chicken)
            }
            if (chicken && events.includes(ENTITY_EVENT_IDS.reachedFavourite)) seekNow(chicken)
        }
        const [place] = placesOf(coops, name)
        if (place) park(place.block, place.index)
        return { ticks: system.currentTick - start, wentOut: chicken !== undefined, broken, pecked: events.includes(ENTITY_EVENT_IDS.reachedFavourite), events, place }
    } finally {
        world.afterEvents.dataDrivenEntityTrigger.unsubscribe(listener)
    }
}

export const markLookOf = (marker: Entity): number => Number(marker.getProperty(ENTITY_PROPERTY_IDS.markerLook))

export const marksAround = ({ dimension, x, y, z }: Block): readonly Entity[] =>
    dimension
        .getEntities({ type: COOP_MARKER_ID, location: { x: x + 0.5, y, z: z + 0.5 }, maxDistance: 2 })
        .filter((marker) => markLookOf(marker) >= 0)

export const isVacant = (block: Block): boolean => visualsAt(block.dimension, block.bottomCenter())[0]?.getProperty(ENTITY_PROPERTY_IDS.vacant) === true

export const distanceTo = (block: Block, { location: { x, z } }: Entity): number => Math.hypot(x - block.x - 0.5, z - block.z - 0.5)
