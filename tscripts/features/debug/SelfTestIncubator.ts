import { GameMode, ItemStack, system, world, type Block, type Entity } from '@minecraft/server'
import { filledBasketId, ENTITY_PROPERTY_IDS, gaugeId, INCUBATOR_ID, INCUBATOR_VISUAL_ID, ITEM_IDS, MACHINE_STATE_IDS, nestChickenId, nestChickId } from '../../shared/identifiers'
import { INCUBATOR, machineTime } from '../machines'
import type { CoopContext } from './SelfTestCoopContext'
import { containerOf, propertiesOf, setState, stateOf, typeAt, withScreens } from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'
import { withTestHand } from './SelfTestHand'
import { basketWith, census, censusText, clearDrops, describe, itemAt, placeFacing, put, roomSuite, stack, until } from './SelfTestFlowRig'

const { input: INPUT, baskets: BASKETS, outputs: OUTPUTS, upgrade: UPGRADE, grown: PICTURE, retired: RETIRED } = INCUBATOR.slots
const [OUTPUT] = OUTPUTS
const [ARROW] = INCUBATOR.gauges
const DIRT = 'minecraft:dirt'

const place = (block: Block): Block => placeFacing(block, INCUBATOR_ID)

const load = (block: Block, chick: ItemStack, baskets = 1): Block => {
    put(block, BASKETS, stack(ITEM_IDS.basket, baskets))
    put(block, INPUT, chick)
    return block
}

const amountOf = (block: Block, slot: number): number => itemAt(block, slot)?.amount ?? 0

const working = (block: Block): Promise<boolean> => until(() => stateOf(block).status === 'working', 60)

const advance = (block: Block, left: number): void => setState(block, { progress: INCUBATOR.cycleTicks - left, updatedAt: machineTime() })

const adultsIn = (block: Block): string[] => OUTPUTS.map((slot) => describe(itemAt(block, slot))).filter((text) => text !== 'empty')

const visualsOf = (block: Block): Entity[] => block.dimension.getEntities({ type: INCUBATOR_VISUAL_ID, location: block.bottomCenter(), maxDistance: 0.5 })

const chickShown = (block: Block): string => visualsOf(block).map((visual) => String(visual.getProperty(ENTITY_PROPERTY_IDS.working))).join()

const near = async ({ player, room }: CoopContext, block: Block): Promise<void> => {
    const { x, y } = block.bottomCenter()
    player.teleport({ x, y, z: room.block(4, 1).z + 0.5 }, { facingLocation: block.center() })
    await system.waitTicks(5)
}

const checkGrowth = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = place(room.block(2, 3))
    await near(context, block)
    const traits = { nameTag: 'Verdi', oxidation: 2, waxed: true }
    load(block, basketWith('copper', { ...traits, baby: true }), 3)
    await working(block)
    const fresh = stateOf(block)
    const shown = await until(() => chickShown(block) === 'true', 40)
    const pictured = typeAt(block, PICTURE)
    advance(block, 100)
    await system.waitTicks(60)
    const early = `${typeAt(block, INPUT)} ${adultsIn(block).length}`
    const done = await until(() => adultsIn(block).length === 1, 100)
    report.check(
        'incubator: a chick takes 1200 ticks and moves only when done',
        INCUBATOR.cycleTicks === 1200 && fresh.progress < 60 && early === `${filledBasketId('copper')} 0` && done && typeAt(block, INPUT) === 'empty',
        `progress ${fresh.progress} at the start, at 1200 - 40 ${early}, then ${adultsIn(block).length} adult`,
    )
    await system.waitTicks(15)
    report.check(
        'incubator: the round slot shows the adult while the chick grows and is empty afterwards, the arrow is back at zero',
        pictured === nestChickenId('copper') && typeAt(block, PICTURE) === 'empty' && typeAt(block, ARROW.slot) === gaugeId('arrow', 0),
        `${pictured}, then ${typeAt(block, PICTURE)}, ${typeAt(block, ARROW.slot)}`,
    )
    report.check('incubator: the empty baskets are not used up', amountOf(block, BASKETS) === 3, `${amountOf(block, BASKETS)} of 3`)
    const hidden = await until(() => chickShown(block) === 'false', 40)
    const adult = adultsIn(block)[0]
    report.check('incubator: the adult keeps species, name, oxidation and wax', adult === `${filledBasketId('copper')} Verdi adult ox2 waxed lore1`, adult ?? 'none')
    report.check(
        'incubator: one visual shows the chick only while it works, status idle again, saved state under 1024 bytes',
        block.permutation.getAllStates()[MACHINE_STATE_IDS.status] === 'idle' &&
            block.permutation.getAllStates()[MACHINE_STATE_IDS.visual] === true &&
            shown &&
            hidden &&
            propertiesOf(block).totalByteCount() < 1024,
        `shown ${String(shown)}, then ${chickShown(block)}, ${propertiesOf(block).totalByteCount()} bytes`,
    )
}

const checkCatchUp = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = place(room.block(2, 3))
    load(block, basketWith('stone', { baby: true }))
    await working(block)
    setState(block, { progress: 0, updatedAt: machineTime() - 1000000 })
    await system.waitTicks(20)
    report.check('incubator: a long absence grows the one chick and nothing more', adultsIn(block).length === 1 && typeAt(block, INPUT) === 'empty' && stateOf(block).status === 'idle', adultsIn(block).join())
}

const checkStrays = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    const block = place(room.block(2, 3))
    const inventory = player.getComponent('minecraft:inventory')?.container
    const held = (): string => censusText(census([], player, block))
    put(block, INPUT, basketWith('stone', { nameTag: 'Grown' }))
    put(block, BASKETS, stack(DIRT, 2))
    put(block, UPGRADE, stack(DIRT, 3))
    await system.waitTicks(30)
    report.check(
        'incubator: an adult basket and foreign items go back to the player',
        [INPUT, BASKETS, UPGRADE, ...OUTPUTS].every((slot) => typeAt(block, slot) === 'empty') && held().includes('Grown adult') && held().includes(`${DIRT}=5`),
        held(),
    )
    inventory?.clearAll()
}

const checkNoBasket = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = place(room.block(2, 3))
    await near(context, block)
    await withScreens(context.player, [block], async () => {
        put(block, INPUT, basketWith('stone', { baby: true }))
        await system.waitTicks(40)
        const waiting = stateOf(block)
        const pictured = typeAt(block, PICTURE)
        put(block, BASKETS, stack(ITEM_IDS.basket))
        const started = await working(block)
        report.check(
            'incubator: without an empty basket the chick waits and the adult is already shown, with one it starts',
            waiting.status === 'idle' && waiting.progress === 0 && pictured === nestChickenId('stone') && started,
            `${waiting.status} ${waiting.progress}, ${pictured}, started ${String(started)}`,
        )
    })
}

const checkOlder = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    const block = place(room.block(2, 3))
    await near(context, block)
    RETIRED.forEach((slot, index) => put(block, slot, basketWith('coal', { nameTag: `Old${index}` })))
    put(block, PICTURE, stack(nestChickId('coal')))
    await system.waitTicks(30)
    const found = censusText(census([], player, block))
    report.check(
        'incubator: adults an older incubator held in the outputs that are gone go to the player, a stray picture vanishes',
        [...RETIRED, PICTURE].every((slot) => typeAt(block, slot) === 'empty') && RETIRED.every((_, index) => found.includes(`Old${index} adult`)) && !found.includes('nest_chick'),
        found,
    )
    player.getComponent('minecraft:inventory')?.container.clearAll()
}

const checkOwnProgress = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = place(room.block(2, 3))
    const chick = (): ReturnType<typeof basketWith> => basketWith('stone', { baby: true })
    await withScreens(context.player, [block], async () => {
        load(block, chick())
        await working(block)
        advance(block, 600)
        await system.waitTicks(30)
        const kept = stateOf(block).progress
        put(block, INPUT, chick())
        await system.waitTicks(30)
        const swapped = stateOf(block).progress
        advance(block, 600)
        await system.waitTicks(30)
        const basket = itemAt(block, INPUT)
        put(block, INPUT)
        await system.waitTicks(30)
        const empty = stateOf(block)
        put(block, INPUT, basket)
        await system.waitTicks(30)
        const back = stateOf(block).progress
        report.check(
            'incubator: the progress belongs to the chick, swapping or taking it out restarts',
            kept >= 600 && swapped < 100 && empty.status === 'idle' && empty.progress === 0 && back < 100,
            `kept ${kept}, after a swap ${swapped}, empty ${empty.progress}, put back ${back}`,
        )
    })
}

const checkFull = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = place(room.block(2, 3))
    put(block, OUTPUT, stack(DIRT, 64))
    load(block, basketWith('stone', { baby: true, nameTag: 'Queue' }))
    await withScreens(context.player, [block], async () => {
        await working(block)
        advance(block, 20)
        await system.waitTicks(80)
        const status = stateOf(block).status
        const waiting = describe(itemAt(block, INPUT))
        put(block, OUTPUT)
        await until(() => typeAt(block, OUTPUT) === filledBasketId('stone'), 40)
        report.check(
            'incubator: with the output taken the chick waits, and moves as soon as there is room',
            status === 'full' && waiting.includes('Queue chick') && describe(itemAt(block, OUTPUT)).includes('Queue adult') && typeAt(block, INPUT) === 'empty',
            `status ${status}, waiting ${waiting}, then ${describe(itemAt(block, OUTPUT))}`,
        )
    })
}

const checkPlayerPath = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    if (!(await askHelper(player, 'ping'))) {
        report.info('incubator: real path', 'no test server helper: craft an incubator, place it, open it, put a chick basket in, break it')
        return
    }
    const floor = room.block(4, 4, -1)
    const block = room.block(4, 4)
    await near(context, block)
    clearDrops(block)
    let opened = 0
    const listener = world.afterEvents.blockContainerOpened.subscribe(({ block: seen }) => {
        if (seen.typeId === INCUBATOR_ID) opened++
    })
    try {
        await withTestHand(player, GameMode.Survival, async (hand) => {
            hand.hold(stack(INCUBATOR_ID))
            await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: floor.location })
            await system.waitTicks(20)
            hand.hold(undefined)
            await askHelper(player, 'open', { location: block.location })
            await system.waitTicks(10)
        })
        report.check('incubator: the player places it and opens it', block.typeId === INCUBATOR_ID && opened === 1 && containerOf(block).size === INCUBATOR.slotCount, `${block.typeId}, ${opened} opened`)
        load(block, basketWith('stone', { baby: true, nameTag: 'Egg' }), 2)
        put(block, OUTPUT, stack(DIRT, 2))
        await working(block)
        await system.waitTicks(20)
        const total = (): string => censusText(census(block.typeId === INCUBATOR_ID ? [block] : [], player, block))
        const expected = total()
        let found = ''
        await withTestHand(player, GameMode.Survival, async () => {
            await askHelper(player, 'break', { location: block.location })
            await system.waitTicks(30)
            found = total()
        })
        report.check(
            'incubator: broken half way it drops itself and everything in its slots, and its visual leaves',
            block.typeId === 'minecraft:air' && visualsOf(block).length === 0 && found === [...expected.split(', '), `${INCUBATOR_ID}=1`].sort().join(', '),
            `before ${expected}; after ${found}`,
        )
    } finally {
        world.afterEvents.blockContainerOpened.unsubscribe(listener)
        player.getComponent('minecraft:inventory')?.container.clearAll()
        clearDrops(block)
    }
}

export const incubatorSuite = roomSuite('incubator', [checkGrowth, checkCatchUp, checkStrays, checkNoBasket, checkOlder, checkOwnProgress, checkFull, checkPlayerPath])
