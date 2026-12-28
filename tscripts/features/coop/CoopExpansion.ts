import { BlockPermutation, system, type Block, type BlockCustomComponent, type Player, type PlayerInteractWithBlockBeforeEvent } from '@minecraft/server'
import { Machine, removeDroppedGauges } from '../../core/machines'
import { consumeHeldItem } from '../../shared/heldItem'
import { COOP_EXPANSION_ID, COOP_ID, COOP_STATE_PROPERTY_ID, EXPANDED_COOP_ID, EXPANDED_COOP_TOP_ID, isGaugeId, MACHINE_STATE_IDS } from '../../shared/identifiers'
import { COOP, EXPANDED_COOP } from './catalog'
import { bottomOf, topOf } from './CoopHalves'
import { freeDroppedResidents, freeResident } from './CoopNests'
import type { CoopDefinition } from './types'

const REACH = 3
const HALF = 0.5
const AXES = ['x', 'y', 'z'] as const
const ROLES = ['chickens', 'outputs', 'upgrades'] as const

const facingLike = ({ permutation }: Block, typeId: string): BlockPermutation =>
    BlockPermutation.resolve<string>(typeId, { [MACHINE_STATE_IDS.direction]: permutation.getAllStates()[MACHINE_STATE_IDS.direction] })

const rebuild = (coop: Block, from: CoopDefinition, to: CoopDefinition): void => {
    const before = Machine.at(coop)
    const saved = coop.getComponent('minecraft:dynamic_properties')?.get(COOP_STATE_PROPERTY_ID)
    const kept = ROLES.flatMap((role) =>
        from.slots[role].flatMap((slot, index) => {
            const item = before?.item(slot)
            before?.setItem(slot)
            return item ? [{ item, slot: to.slots[role].at(index) }] : []
        }),
    )
    from.slots.nests.forEach((slot) => {
        before?.returnStray(slot, isGaugeId)
        before?.setItem(slot)
    })
    coop.setPermutation(BlockPermutation.resolve<string>(to.blockId, coop.permutation.getAllStates()))
    if (saved !== undefined) coop.getComponent('minecraft:dynamic_properties')?.set(COOP_STATE_PROPERTY_ID, saved)
    const after = Machine.at(coop)
    const door = coop.above()?.bottomCenter() ?? coop.bottomCenter()
    kept.forEach(({ item, slot }) => {
        if (slot !== undefined) after?.setItem(slot, item)
        else if (!freeResident(item, coop.dimension, door)) after?.giveBack(item)
    })
}

const join = (coop: Block, expansion: Block): void => {
    expansion.setPermutation(facingLike(coop, EXPANDED_COOP_TOP_ID))
    rebuild(coop, COOP, EXPANDED_COOP)
}

const joinAbove = (coop: Block): void => {
    const above = coop.above()
    if (above?.typeId === COOP_EXPANSION_ID) join(coop, above)
}

const spillTop = (top: Block): void => {
    const container = top.getComponent('minecraft:inventory')?.container
    if (!container) return
    Array.from({ length: container.size }, (_, slot) => container.getItem(slot)).forEach((item) => {
        if (item && !isGaugeId(item.typeId)) top.dimension.spawnItem(item, top.center())
    })
    container.clearAll()
}

const releaseTop = (top: Block): void => {
    spillTop(top)
    top.setPermutation(facingLike(top, COOP_EXPANSION_ID))
}

export const freeTop = (coop: Block): void => {
    const top = topOf(coop)
    if (top) releaseTop(top)
}

const isLoneTop = (block: Block): boolean => block.typeId === EXPANDED_COOP_TOP_ID && !bottomOf(block)

const isLoneCoop = (block: Block): boolean => block.typeId === EXPANDED_COOP_ID && !topOf(block)

const separate = (block: Block): void => {
    if (!block.isValid) return
    if (isLoneTop(block)) releaseTop(block)
    else if (isLoneCoop(block)) rebuild(block, EXPANDED_COOP, COOP)
}

export const settleCoop = (coop: Block): void => {
    joinAbove(coop)
    if (isLoneCoop(coop)) system.run(() => separate(coop))
}

export const separateLoneHalf = (event: PlayerInteractWithBlockBeforeEvent): void => {
    const { block, isFirstEvent } = event
    if (!isLoneTop(block) && !isLoneCoop(block)) return
    event.cancel = true
    if (isFirstEvent) system.run(() => separate(block))
}

const isOccupied = (cell: Block): boolean => {
    const middle = cell.center()
    return cell.dimension.getEntities({ location: middle, maxDistance: REACH, excludeTypes: ['minecraft:item'] }).some((entity) => {
        const { center, extent } = entity.getAABB()
        return AXES.every((axis) => Math.abs(center[axis] - middle[axis]) < extent[axis] + HALF)
    })
}

const place = (cell: Block, player: Player): void => {
    if (!cell.isAir || isOccupied(cell)) return
    cell.setType(COOP_EXPANSION_ID)
    consumeHeldItem(player)
    cell.dimension.playSound('dig.wood', cell.center())
}

export const placeCoopExpansion = (event: PlayerInteractWithBlockBeforeEvent): void => {
    const { block, itemStack, player, isFirstEvent } = event
    if (itemStack?.typeId !== COOP_EXPANSION_ID || block.typeId !== COOP_ID) return
    const cell = block.above()
    if (!cell?.isAir) return
    event.cancel = true
    if (isFirstEvent) system.run(() => place(cell, player))
}

export const coopExpansion: BlockCustomComponent = {
    onPlace: ({ block }) => {
        const below = block.below()
        if (below?.typeId === COOP_ID) join(below, block)
    },
}

export const expandedCoopTop: BlockCustomComponent = {
    onPlace: ({ block }) => {
        system.run(() => separate(block))
    },
    onBreak: ({ block }) => {
        removeDroppedGauges(block)
        freeDroppedResidents(block)
        const coop = bottomOf(block)
        if (coop) rebuild(coop, EXPANDED_COOP, COOP)
    },
}
