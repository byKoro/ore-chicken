import { system, type Block } from '@minecraft/server'
import { GAUGE_STEPS } from '../../core/machines/catalog'
import type { Gauge } from '../../core/machines'
import { BREEDING_CHAMBER_ID, COOP_ID, EXPANDED_COOP_ID, gaugeId, HATCHER_ID, INCUBATOR_ID, isGaugeId, ITEM_IDS, mineralEggId } from '../../shared/identifiers'
import { COOP, EXPANDED_COOP } from '../coop'
import { BREEDING_CHAMBER, HATCHER, INCUBATOR, machineTime } from '../machines'
import type { CoopContext } from './SelfTestCoopContext'
import { clearDrops, itemAt, placeFacing, put, roomSuite, set, stack } from './SelfTestFlowRig'
import { containerOf, setState, stateOf, typeAt, withScreens } from './SelfTestHatcherRig'

interface GaugedMachine {
    readonly id: string
    readonly slotCount: number
    readonly gauges: readonly Gauge[]
}

const MACHINES: readonly GaugedMachine[] = [
    { id: HATCHER_ID, ...HATCHER },
    { id: INCUBATOR_ID, ...INCUBATOR },
    { id: BREEDING_CHAMBER_ID, ...BREEDING_CHAMBER },
    { id: COOP_ID, ...COOP, gauges: [] },
    { id: EXPANDED_COOP_ID, ...EXPANDED_COOP, gauges: [] },
]
const DIRT = 'minecraft:dirt'
const AIR = 'minecraft:air'
const [ARROW] = HATCHER.gauges
const TOP_UPGRADE_SLOT = 10
const BREAKS = ['setblock', 'explosion', 'setType'] as const

const near = async ({ player, room }: CoopContext, block: Block): Promise<void> => {
    const { x, y } = block.bottomCenter()
    player.teleport({ x, y, z: room.block(4, 1).z + 0.5 }, { facingLocation: block.center() })
    await system.waitTicks(5)
}

const gaugesNear = (block: Block): number =>
    block.dimension
        .getEntities({ type: 'minecraft:item', location: block.center(), maxDistance: 20 })
        .filter((entity) => isGaugeId(entity.getComponent('minecraft:item')?.itemStack.typeId ?? '')).length

const gaugesHeld = ({ player }: CoopContext): number => {
    const inventory = player.getComponent('minecraft:inventory')?.container
    return Array.from({ length: inventory?.size ?? 0 }, (_, slot) => inventory?.getItem(slot)).filter((item) => item && isGaugeId(item.typeId)).length
}

const checkEmpty = async (context: CoopContext): Promise<void> => {
    const block = context.room.block(4, 4)
    await near(context, block)
    for (const { id, slotCount, gauges } of MACHINES) {
        placeFacing(block, id)
        await system.waitTicks(30)
        const seen = gauges.map(({ slot }) => typeAt(block, slot))
        const wanted = gauges.map(({ picture }) => gaugeId(picture, 0))
        const { size, emptySlotsCount } = containerOf(block)
        context.report.check(
            `gauges: an empty ${id} shows its gauges at zero in the last slots`,
            seen.join() === wanted.join() && size === slotCount && emptySlotsCount === size - gauges.length,
            `${seen.join(' ')}, ${size} slots`,
        )
        block.setType(AIR)
        await system.waitTicks(5)
        clearDrops(block)
    }
}

const checkLevels = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = placeFacing(room.block(4, 4), HATCHER_ID)
    await near(context, block)
    await withScreens(context.player, [block], async () => {
        put(block, HATCHER.slots.input, stack(mineralEggId('coal'), 64))
        await system.waitTicks(30)
        setState(block, { status: 'working', progress: HATCHER.cycleTicks * 0.6, updatedAt: machineTime() })
        await system.waitTicks(12)
        const middle = typeAt(block, ARROW.slot)
        const { progress } = stateOf(block)
        const arrow = gaugeId('arrow', Math.floor((progress / HATCHER.cycleTicks) * (GAUGE_STEPS.arrow - 1)))
        report.check('gauges: the arrow follows the work', middle === arrow, `${middle}, wanted ${arrow}`)

        put(block, TOP_UPGRADE_SLOT, stack(gaugeId('heart', 0)))
        await system.waitTicks(30)
        report.check(
            'gauges: a gauge left in an upgrade slot vanishes',
            typeAt(block, TOP_UPGRADE_SLOT) === 'empty' && gaugesHeld(context) === 0 && gaugesNear(block) === 0,
            `${typeAt(block, TOP_UPGRADE_SLOT)}, ${gaugesHeld(context)} held, ${gaugesNear(block)} dropped`,
        )

        put(block, ARROW.slot, stack(DIRT, 7))
        await system.waitTicks(30)
        const inventory = context.player.getComponent('minecraft:inventory')?.container
        const returned = Array.from({ length: inventory?.size ?? 0 }, (_, slot) => inventory?.getItem(slot)).reduce((total, item) => total + (item?.typeId === DIRT ? item.amount : 0), 0)
        report.check('gauges: an item left on a gauge goes back to the player', returned === 7 && isGaugeId(typeAt(block, ARROW.slot)) && gaugesHeld(context) === 0, `${returned} dirt, ${typeAt(block, ARROW.slot)}`)
    })
}

const checkNeighbours = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = placeFacing(room.block(4, 4), HATCHER_ID)
    const chest = set(room.block(5, 4), 'minecraft:chest')
    const second = placeFacing(room.block(3, 4), HATCHER_ID)
    await near(context, block)
    put(block, HATCHER.slots.outputs[0], stack(ITEM_IDS.basket, 3))
    await system.waitTicks(150)
    const inChest = Array.from({ length: containerOf(chest).size }, (_, slot) => itemAt(chest, slot)).filter((item) => item !== undefined)
    const own = [block, second].every((machine) => isGaugeId(typeAt(machine, ARROW.slot)))
    report.check(
        'gauges: the output goes to the chest and the gauges stay',
        own && inChest.length === 1 && inChest[0].typeId === ITEM_IDS.basket && inChest[0].amount === 3,
        inChest.map(({ typeId, amount }) => `${typeId} x${amount}`).join(', '),
    )
}

const checkBreaks = async (context: CoopContext): Promise<void> => {
    const { report, room, arena } = context
    const block = room.block(4, 4)
    await near(context, block)
    for (const { id, gauges } of MACHINES) {
        const problems: string[] = []
        for (const way of BREAKS) {
            placeFacing(block, id)
            await system.waitTicks(25)
            if (!gauges.every(({ slot }) => isGaugeId(typeAt(block, slot)))) problems.push(`${way}: no gauges before`)
            const { x, y, z } = block
            if (way === 'setblock') arena.dimension.runCommand(`setblock ${x} ${y} ${z} air destroy`)
            else if (way === 'setType') block.setType(AIR)
            else {
                arena.dimension.createExplosion(block.center(), 1, { breaksBlocks: true })
                await system.waitTicks(2)
                if (block.typeId !== AIR) arena.dimension.runCommand(`setblock ${x} ${y} ${z} air destroy`)
            }
            await system.waitTicks(20)
            const left = gaugesNear(block) + gaugesHeld(context)
            if (block.typeId !== AIR || left > 0) problems.push(`${way}: ${block.typeId}, ${left} gauges`)
            clearDrops(block)
        }
        report.check(`gauges: a destroyed ${id} leaves no gauge behind`, problems.length === 0, problems.join('; ') || BREAKS.join(', '))
    }
}

export const gaugesSuite = roomSuite('gauges', [checkEmpty, checkLevels, checkNeighbours, checkBreaks])
