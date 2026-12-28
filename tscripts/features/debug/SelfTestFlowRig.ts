import { BlockPermutation, ItemStack, system, type Block, type Entity, type Player } from '@minecraft/server'
import { CHICKEN_STATE_PROPERTY_ID, filledBasketId, isGaugeId, MACHINE_STATE_IDS } from '../../shared/identifiers'
import { fillBasket, readBasket } from '../basket'
import type { ChickenState } from '../chickens'
import { freshState } from './SelfTestChecks'
import { reset, type CoopContext } from './SelfTestCoopContext'
import { containerOf, waitFor } from './SelfTestHatcherRig'
import { nestRoom } from './SelfTestNestRig'
import type { SelfTestContext, SelfTestSuite } from './types'

export const put = (block: Block, slot: number, item?: ItemStack): void => containerOf(block).setItem(slot, item)

export const stack = (typeId: string, amount = 1): ItemStack => new ItemStack(typeId, amount)

export const itemAt = (block: Block, slot: number): ItemStack | undefined => containerOf(block).getItem(slot)

export const placeFacing = (block: Block, typeId: string, direction = 'south'): Block => {
    block.setPermutation(BlockPermutation.resolve<string>(typeId, { [MACHINE_STATE_IDS.direction]: direction }))
    return block
}

export const set = (block: Block, typeId: string): Block => {
    block.setType(typeId)
    return block
}

export const basketWith = (kind: string, traits: Partial<ChickenState> = {}): ItemStack => fillBasket(filledBasketId(kind), freshState(traits))

export const basketWithGenes = (kind: string, { baby, nameTag, oxidation, waxed }: ChickenState): ItemStack => {
    const basket = new ItemStack(filledBasketId(kind))
    basket.setDynamicProperty(CHICKEN_STATE_PROPERTY_ID, JSON.stringify({ version: 1, baby, nameTag, yieldGene: 3, paceGene: 4, oxidation, waxed }))
    basket.setLore([{ translate: baby ? 'oc.basket.chick' : 'oc.basket.adult' }, { translate: 'oc.basket.genes', with: ['3', '4'] }])
    basket.nameTag = nameTag
    return basket
}

export const describe = (item: ItemStack | undefined): string => {
    if (!item) return 'empty'
    const { typeId, amount, nameTag = '' } = item
    if (item.getDynamicProperty(CHICKEN_STATE_PROPERTY_ID) === undefined) return `${typeId} x${amount} ${nameTag}`.trim()
    const { baby, oxidation, waxed } = readBasket(item)
    return `${typeId} ${nameTag} ${baby ? 'chick' : 'adult'} ox${oxidation}${waxed ? ' waxed' : ''} lore${item.getLore().length + item.getRawLore().length > 0 ? 1 : 0}`
}

const slotItems = (block: Block): ItemStack[] => {
    const container = block.getComponent('minecraft:inventory')?.container
    if (!container) return []
    return Array.from({ length: container.size }, (_, slot) => container.getItem(slot)).filter((item): item is ItemStack => item !== undefined && !isGaugeId(item.typeId))
}

const itemEntities = ({ dimension }: Block, centre: Block): Entity[] =>
    dimension.getEntities({ type: 'minecraft:item', location: centre.center(), maxDistance: 20 })

export const clearDrops = (centre: Block): void => itemEntities(centre, centre).forEach((entity) => entity.remove())

export const census = (blocks: readonly Block[], player: Player, centre: Block): Map<string, number> => {
    const inventory = player.getComponent('minecraft:inventory')?.container
    const carried = inventory
        ? Array.from({ length: inventory.size }, (_, slot) => inventory.getItem(slot)).filter((item): item is ItemStack => item !== undefined)
        : []
    const dropped = itemEntities(centre, centre).flatMap((entity) => entity.getComponent('minecraft:item')?.itemStack ?? [])
    return [...blocks.flatMap(slotItems), ...carried, ...dropped].reduce((found, item) => {
        const key = describe(item).replace(/ x\d+/, '')
        return found.set(key, (found.get(key) ?? 0) + item.amount)
    }, new Map<string, number>())
}

export const censusText = (found: ReadonlyMap<string, number>): string =>
    [...found]
        .map(([key, amount]) => `${key}=${amount}`)
        .sort()
        .join(', ')

export const until = async (done: () => boolean, limit: number): Promise<boolean> => {
    await waitFor(done, limit)
    return done()
}

export const roomSuite = (name: string, checks: readonly ((context: CoopContext) => void | Promise<void>)[]): SelfTestSuite => ({
    name,
    run: async (context: SelfTestContext): Promise<void> => {
        const roomContext: CoopContext = { ...context, room: nestRoom(context.arena) }
        const inventory = context.player.getComponent('minecraft:inventory')?.container
        const saved = inventory ? Array.from({ length: inventory.size }, (_, slot) => inventory.getItem(slot)) : []
        const start = context.player.location
        try {
            saved.forEach((_, slot) => inventory?.setItem(slot))
            for (const check of checks) {
                await reset(roomContext)
                await check(roomContext)
                await system.waitTicks(1)
            }
        } finally {
            roomContext.room.close()
            saved.forEach((item, slot) => inventory?.setItem(slot, item))
            context.player.teleport(start)
        }
    },
})
