import { ItemStack, system, type Block, type Container } from '@minecraft/server'
import { isStore } from '../../shared/blocks'
import { SURE_DRAW } from '../../shared/GuaranteedDraw'
import {
    BREEDING_CHAMBER_ID,
    COOP_ID,
    EGGSHELL_ID,
    filledBasketId,
    HATCHER_ID,
    INCUBATOR_ID,
    ITEM_IDS,
    MACHINE_STATE_IDS,
    mineralEggId,
} from '../../shared/identifiers'
import { COOP } from '../coop'
import { BREEDING_CHAMBER, HATCHER, INCUBATOR, machineTime, machines } from '../machines'
import { reset, type CoopContext } from './SelfTestCoopContext'
import { amountAt, containerOf, setHatchDraw, setState, stateOf, typeAt, withScreens } from './SelfTestHatcherRig'
import { basketWith, census, censusText, clearDrops, describe, itemAt, placeFacing, put, roomSuite, set, stack, until } from './SelfTestFlowRig'
import { eggsOf, house, layNow, setSlot, settle, slotsOf } from './SelfTestCoopRig'

const CHEST = 'minecraft:chest'
const BARREL = 'minecraft:barrel'
const DIRT = 'minecraft:dirt'
const STONE = 'minecraft:stone'
const COAL = 'minecraft:coal'
const COBBLE = 'minecraft:cobblestone'
const SWORD = 'minecraft:diamond_sword'
const EGG = mineralEggId('stone')
const OUT = HATCHER.slots.outputs
const MOVES = 200
const PERF_MACHINES = 50
const PERF_TICKS = 600
const PERF_LIMIT_MS = 1

const hatcher = (block: Block): Block => placeFacing(block, HATCHER_ID)

const countIn = (block: Block, typeId: string): number => {
    const container = containerOf(block)
    return Array.from({ length: container.size }, (_, slot) => container.getItem(slot)).reduce(
        (total, item) => total + (item?.typeId === typeId ? item.amount : 0),
        0,
    )
}

const fillAll = (container: Container, typeId: string, keep = 0): void => {
    for (let slot = keep; slot < container.size; slot++) container.setItem(slot, new ItemStack(typeId, 64))
}

const checkVocabulary = ({ report }: CoopContext): void => {
    const stores = ['minecraft:chest', 'minecraft:trapped_chest', 'minecraft:barrel', 'minecraft:undyed_shulker_box', 'minecraft:lime_shulker_box', 'foo:oak_chest', 'foo:iron_barrel']
    const others = ['minecraft:hopper', 'minecraft:furnace', 'minecraft:dispenser', 'minecraft:dropper', 'foo:chestnut_log', COOP_ID, HATCHER_ID]
    const wrong = [...stores.filter((id) => !isStore(id)), ...others.filter(isStore)]
    report.check('delivery: stores are told apart by their id name', wrong.length === 0, wrong.join() || `${stores.length} stores, ${others.length} others`)
}

const checkChain = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const coop = placeFacing(room.block(2, 4), COOP_ID)
    const middle = hatcher(room.block(3, 4))
    const chest = set(room.block(4, 4), CHEST)
    room.block(1, 4, -1).setType(STONE)
    house(coop, 0, { kind: 'stone', name: 'Flow' })
    await settle(coop)
    const start = system.currentTick
    setHatchDraw('stone', SURE_DRAW)
    layNow(coop)
    const arrived = await until(() => countIn(chest, COBBLE) === 2, 1600)
    const slot = slotsOf(coop)[0]
    report.check(
        'delivery: coop to hatcher to chest with real cycles',
        arrived && eggsOf(coop, 'stone') === 0 && typeAt(middle, HATCHER.slots.input) === 'empty' && slot.kind === 'stone',
        `${countIn(chest, COBBLE)} cobblestone in the chest after ${system.currentTick - start} ticks, ${eggsOf(coop, 'stone')} eggs left in the coop`,
    )
}

const checkStores = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const stores = [CHEST, 'minecraft:trapped_chest', BARREL, 'minecraft:undyed_shulker_box', 'minecraft:red_shulker_box']
    const others = ['minecraft:hopper', 'minecraft:furnace', 'minecraft:dropper']
    const pairs = [...stores, ...others].map((typeId, index) => {
        const x = 1 + 2 * (index % 4)
        const z = 2 + 3 * Math.floor(index / 4)
        const source = hatcher(room.block(x, z))
        const target = set(room.block(x, z + 1), typeId)
        put(source, OUT[0], stack(COAL, 7))
        return { typeId, source, target }
    })
    await system.waitTicks(40)
    const got = pairs.map(({ target }) => countIn(target, COAL))
    report.check(
        'delivery: chest, trapped chest, barrel and shulker boxes receive',
        stores.every((_, index) => got[index] === 7 && typeAt(pairs[index].source, OUT[0]) === 'empty'),
        stores.map((id, index) => `${id.replace('minecraft:', '')} ${got[index]}`).join(', '),
    )
    report.check(
        'delivery: hopper, furnace and dropper receive nothing',
        others.every((_, index) => got[stores.length + index] === 0 && amountAt(pairs[stores.length + index].source, OUT[0]) === 7),
        others.map((id, index) => `${id.replace('minecraft:', '')} ${got[stores.length + index]}`).join(', '),
    )
}

const checkFullChest = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const source = hatcher(room.block(2, 4))
    const chest = set(room.block(3, 4), CHEST)
    const container = containerOf(chest)
    fillAll(container, DIRT)
    put(source, OUT[0], stack(COAL, 10))
    await system.waitTicks(150)
    report.check(
        'delivery: a full chest is no error and the item stays in the output',
        amountAt(source, OUT[0]) === 10 && countIn(chest, COAL) === 0 && countIn(chest, DIRT) === 64 * container.size,
        `output ${amountAt(source, OUT[0])}, chest ${countIn(chest, COAL)} coal`,
    )
    container.setItem(5, stack(COAL, 60))
    const start = system.currentTick
    const partly = await until(() => countIn(chest, COAL) === 64, 140)
    report.check(
        'delivery: a half-full stack takes what fits, the rest stays, after the longer wait',
        partly && amountAt(source, OUT[0]) === 6,
        `chest ${countIn(chest, COAL)}, output ${amountAt(source, OUT[0])}, after ${system.currentTick - start} ticks`,
    )
}

const checkDoubleChest = async (context: CoopContext): Promise<void> => {
    const { report, room, arena, player } = context
    const source = hatcher(room.block(2, 4))
    const near = room.block(3, 4)
    const far = room.block(4, 4)
    for (const { x, y, z } of [near, far]) arena.dimension.runCommand(`setblock ${x} ${y} ${z} chest ["minecraft:cardinal_direction"="north"]`)
    await system.waitTicks(10)
    const size = containerOf(near).size
    if (size !== 54) {
        report.info('delivery: double chest', `blocks set by command stay single (${size} slots): check it by hand`)
        return
    }
    const container = containerOf(near)
    for (let slot = 0; slot < 27; slot++) container.setItem(slot, stack(DIRT, 64))
    await withScreens(player, [source], () => put(source, OUT[0], stack(COAL, 9)))
    await system.waitTicks(30)
    report.check(
        'delivery: a double chest is one store of 54 slots',
        amountAt(source, OUT[0]) === 0 && countIn(near, COAL) === 9 && countIn(far, COAL) === 9,
        `${size} slots, ${countIn(near, COAL)} coal seen from the near half and ${countIn(far, COAL)} from the far one`,
    )
}

const checkOrder = async (context: CoopContext): Promise<void> => {
    const { report, room, player } = context
    const source = hatcher(room.block(2, 4))
    const north = set(room.block(2, 3), CHEST)
    const east = set(room.block(3, 4), BARREL)
    put(source, OUT[0], stack(COAL, 3))
    await system.waitTicks(30)
    report.check('delivery: the order of faces is stable, north before east', countIn(north, COAL) === 3 && countIn(east, COAL) === 0, `north ${countIn(north, COAL)}, east ${countIn(east, COAL)}`)
    const behind = hatcher(room.block(2, 5))
    await withScreens(player, [source], () => put(source, OUT[1], stack(EGG, 2)))
    await system.waitTicks(20)
    report.check(
        'delivery: a machine that takes the item comes before a chest',
        countIn(north, EGG) === 0 && typeAt(behind, HATCHER.slots.input) === EGG,
        `chest ${countIn(north, EGG)} eggs, hatcher input ${describe(itemAt(behind, HATCHER.slots.input))}`,
    )
}

const checkIntake = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const source = hatcher(room.block(3, 4))
    const coop = placeFacing(room.block(3, 3), COOP_ID)
    const chamber = placeFacing(room.block(4, 4), BREEDING_CHAMBER_ID)
    const incubator = placeFacing(room.block(2, 4), INCUBATOR_ID)
    const chest = set(room.block(3, 5), CHEST)
    const adult = basketWith('stone', { nameTag: 'Adult' })
    const chick = basketWith('coal', { nameTag: 'Chick', baby: true })
    const sword = new ItemStack(SWORD)
    sword.nameTag = 'Keeper'
    sword.setLore(['one line'])
    const items = [adult, chick, stack(ITEM_IDS.basket, 3), stack(EGGSHELL_ID, 4), sword]
    const expected = items.map(describe)
    items.forEach((item, index) => put(source, OUT[index], item))
    await system.waitTicks(30)
    const coopSlots = COOP.slots.chickens.map((slot) => describe(itemAt(coop, slot)))
    report.check(
        'delivery: a coop takes no basket, a chick basket goes to the incubator',
        coopSlots.every((slot) => slot === describe(undefined)) && countIn(chest, filledBasketId('stone')) === 1 && describe(itemAt(incubator, INCUBATOR.slots.input)).startsWith(filledBasketId('coal')) && countIn(chest, filledBasketId('coal')) === 0,
        `coop ${coopSlots.join(' | ')}; incubator ${describe(itemAt(incubator, INCUBATOR.slots.input))}`,
    )
    report.check(
        'delivery: empty baskets to the chamber basket slot',
        amountAt(chamber, BREEDING_CHAMBER.slots.baskets) === 3 && countIn(chest, ITEM_IDS.basket) === 0,
        `chamber baskets ${amountAt(chamber, BREEDING_CHAMBER.slots.baskets)}`,
    )
    report.check(
        'delivery: what no machine takes goes to the chest with name and lore',
        countIn(chest, EGGSHELL_ID) === 4 && Array.from({ length: 6 }, (_, slot) => describe(itemAt(chest, slot))).includes(expected[4]),
        Array.from({ length: 3 }, (_, slot) => describe(itemAt(chest, slot))).join(' | '),
    )
    report.check(
        'delivery: nothing enters an output, a parent or an input that does not take it',
        BREEDING_CHAMBER.slots.outputs.every((slot) => typeAt(chamber, slot) === 'empty') &&
            BREEDING_CHAMBER.slots.parents.every((slot) => typeAt(chamber, slot) === 'empty') &&
            INCUBATOR.slots.outputs.every((slot) => typeAt(incubator, slot) === 'empty') &&
            COOP.slots.outputs.every((slot) => typeAt(coop, slot) === 'empty'),
        'outputs and parents empty',
    )
}

const checkFacing = async (context: CoopContext): Promise<void> => {
    const { report, room, player } = context
    const left = hatcher(room.block(2, 4))
    const right = hatcher(room.block(3, 4))
    for (const block of [left, right]) OUT.forEach((slot, index) => put(block, slot, stack(index === 0 ? COAL : DIRT, 5)))
    await system.waitTicks(150)
    const held = censusText(census([left, right], player, left))
    report.check(
        'delivery: two hatchers facing each other pass nothing between outputs',
        held === 'minecraft:coal=10, minecraft:dirt=50' && typeAt(left, OUT[0]) === COAL && typeAt(right, OUT[0]) === COAL,
        held,
    )
    OUT.forEach((slot) => [left, right].forEach((block) => put(block, slot)))
    setHatchDraw('stone', SURE_DRAW)
    put(left, OUT[0], stack(EGG, 2))
    await until(() => countIn(right, EGG) === 2, 60)
    const hatched = await until(() => countIn(right, EGG) === 0 && countIn(right, COBBLE) >= 2, 600)
    await system.waitTicks(60)
    report.check(
        'delivery: eggs move once, into the input, and never come back',
        hatched && countIn(left, EGG) + countIn(left, COBBLE) === 0 && OUT.every((slot) => [left, right].every((block) => typeAt(block, slot) !== EGG)),
        `left ${censusText(census([left], player, left))}; right ${censusText(census([right], player, right))}`,
    )
}

const checkFromSlots = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const coop = placeFacing(room.block(2, 4), COOP_ID)
    const chamber = placeFacing(room.block(3, 4), BREEDING_CHAMBER_ID)
    const chest = set(room.block(2, 5), CHEST)
    set(room.block(3, 5), CHEST)
    house(coop, 0, { kind: 'stone', name: 'Chick', baby: true })
    put(chamber, BREEDING_CHAMBER.slots.parents[0], basketWith('stone'))
    put(chamber, BREEDING_CHAMBER.slots.feed, stack(BREEDING_CHAMBER.feedId, 5))
    put(chamber, BREEDING_CHAMBER.slots.baskets, stack(ITEM_IDS.basket, 2))
    await system.waitTicks(40)
    const moved = containerOf(chest).emptySlotsCount
    report.check(
        'delivery: nothing leaves a chicken, parent, food or basket slot',
        moved === containerOf(chest).size && amountAt(chamber, BREEDING_CHAMBER.slots.baskets) === 2 && typeAt(coop, 0) === filledBasketId('stone'),
        `chest has ${containerOf(chest).size - moved} stacks, baskets ${amountAt(chamber, BREEDING_CHAMBER.slots.baskets)}`,
    )
}

const checkCoopResumes = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const coop = placeFacing(room.block(2, 4), COOP_ID)
    room.block(1, 4, -1).setType(STONE)
    COOP.slots.outputs.forEach((slot) => put(coop, slot, stack(DIRT, 64)))
    house(coop, 0, { kind: 'stone', name: 'Wait' })
    await settle(coop)
    layNow(coop)
    await system.waitTicks(40)
    const status = coop.permutation.getAllStates()[MACHINE_STATE_IDS.status]
    const chest = set(room.block(3, 4), CHEST)
    const resumed = await until(() => countIn(chest, EGG) > 0, 900)
    report.check(
        'delivery: a full coop goes on once delivery frees room',
        status === 'full' && resumed && countIn(chest, DIRT) === 64 * COOP.slots.outputs.length,
        `status ${String(status)}, chest ${countIn(chest, DIRT)} dirt and ${countIn(chest, EGG)} eggs`,
    )
}

const checkLine = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const chamber = placeFacing(room.block(2, 4), BREEDING_CHAMBER_ID)
    const incubator = placeFacing(room.block(3, 4), INCUBATOR_ID)
    const grown = INCUBATOR.slots.outputs[0]
    put(incubator, INCUBATOR.slots.baskets, stack(ITEM_IDS.basket))
    const { parents, feed, baskets, outputs } = BREEDING_CHAMBER.slots
    parents.forEach((slot) => put(chamber, slot, basketWith('stone')))
    put(chamber, feed, stack(BREEDING_CHAMBER.feedId, BREEDING_CHAMBER.feedPerChick))
    put(chamber, baskets, stack(ITEM_IDS.basket, 1))
    await until(() => stateOf(chamber).status === 'working', 60)
    setState(chamber, { progress: BREEDING_CHAMBER.cycleTicks - 20, updatedAt: machineTime() })
    const born = await until(() => typeAt(incubator, INCUBATOR.slots.input) === filledBasketId('stone'), 120)
    const chick = describe(itemAt(incubator, INCUBATOR.slots.input))
    await until(() => stateOf(incubator).status === 'working', 60)
    setState(incubator, { progress: INCUBATOR.cycleTicks - 20, updatedAt: machineTime() })
    const housed = await until(() => typeAt(incubator, grown) === filledBasketId('stone'), 120)
    const adult = describe(itemAt(incubator, grown))
    report.check(
        'delivery: chamber to incubator raises the chick to an adult',
        born && housed && chick.includes(' chick ') && adult.includes(' adult '),
        `chick ${chick}; adult ${adult}`,
    )
    await withScreens(context.player, [incubator, chamber], () => {
        put(incubator, grown)
        put(chamber, outputs[0], basketWith('copper', { baby: true, nameTag: 'Penny', oxidation: 2, waxed: true }))
    })
    await until(() => typeAt(incubator, INCUBATOR.slots.input) === filledBasketId('copper'), 60)
    await until(() => stateOf(incubator).status === 'working', 60)
    setState(incubator, { progress: INCUBATOR.cycleTicks - 20, updatedAt: machineTime() })
    await until(() => typeAt(incubator, grown) === filledBasketId('copper'), 120)
    const named = describe(itemAt(incubator, grown))
    report.check('delivery: and the name, oxidation and wax', named === `${filledBasketId('copper')} Penny adult ox2 waxed lore1`, named)
}

const checkCounting = async (context: CoopContext): Promise<void> => {
    const { report, room, player } = context
    const sources = [1, 3, 5].map((x) => hatcher(room.block(x, 3)))
    const chests = [1, 3, 5].flatMap((x) => [set(room.block(x, 4), x === 3 ? BARREL : CHEST), set(room.block(x, 2), CHEST), set(room.block(x, 3, 1), CHEST)])
    const blocks = [...sources, ...chests]
    const added = new Map<string, number>()
    const makers: readonly ((index: number) => ItemStack)[] = [
        (index) => stack(COBBLE, 1 + (index % 7)),
        (index) => stack(COAL, 64 - (index % 3)),
        (index) => basketWith('gold', { nameTag: `N${index}`, baby: true }),
        (index) => stack(EGGSHELL_ID, 1 + (index % 5)),
    ]
    let moves = 0
    let stuck = 0
    for (let index = 0; moves < MOVES && stuck < 60; index++) {
        const source = sources[index % sources.length]
        const slot = OUT[index % OUT.length]
        if (itemAt(source, slot)) {
            stuck++
            await system.waitTicks(5)
            continue
        }
        stuck = 0
        const item = makers[index % makers.length](index)
        const key = describe(item).replace(/ x\d+/, '')
        added.set(key, (added.get(key) ?? 0) + item.amount)
        put(source, slot, item)
        moves++
        if (moves % 12 === 0) await system.waitTicks(11)
    }
    await system.waitTicks(150)
    const found = census(blocks, player, sources[0])
    const expected = censusText(added)
    report.check(
        `delivery: all items are the same before and after ${MOVES} stacks`,
        moves === MOVES && censusText(found) === expected,
        `${moves} stacks, ${[...found.values()].reduce((sum, value) => sum + value, 0)} of ${[...added.values()].reduce((sum, value) => sum + value, 0)} items, ${sources.reduce((left, source) => left + OUT.filter((slot) => itemAt(source, slot)).length, 0)} stacks still in outputs`,
    )
}

const checkCost = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const spots = Array.from({ length: 45 }, (_, index) => ({ x: index % 9, z: 2 * Math.floor(index / 9), y: 0 })).concat(
        Array.from({ length: PERF_MACHINES - 45 }, (_, index) => ({ x: 2 * index, z: 4, y: 1 })),
    )
    const kinds = [HATCHER_ID, COOP_ID, INCUBATOR_ID, BREEDING_CHAMBER_ID]
    for (let x = 0; x < 9; x++) for (const z of [1, 3, 5, 7]) set(room.block(x, z), CHEST)
    const besideCoops = spots.filter((_, index) => kinds[index % kinds.length] === COOP_ID)
    besideCoops.forEach(({ x, z, y }) => y === 0 && set(room.block(x, z + 1, -1), STONE))
    const blocks = spots.map(({ x, z, y }, index) => ({ kind: kinds[index % kinds.length], block: placeFacing(room.block(x, z, y), kinds[index % kinds.length]) }))
    blocks.forEach(({ kind, block }) => {
        if (kind === HATCHER_ID) put(block, HATCHER.slots.input, stack(EGG, 64))
        if (kind === COOP_ID) COOP.slots.chickens.forEach((slot) => house(block, slot, { kind: 'stone', name: 'Cost' }))
        if (kind === INCUBATOR_ID) {
            put(block, INCUBATOR.slots.input, basketWith('stone', { baby: true }))
            put(block, INCUBATOR.slots.baskets, stack(ITEM_IDS.basket))
        }
        if (kind !== BREEDING_CHAMBER_ID) return
        BREEDING_CHAMBER.slots.parents.forEach((slot) => put(block, slot, basketWith('stone')))
        put(block, BREEDING_CHAMBER.slots.feed, stack(BREEDING_CHAMBER.feedId, 64))
        put(block, BREEDING_CHAMBER.slots.baskets, stack(ITEM_IDS.basket, 16))
    })
    await system.waitTicks(100)
    const soon = (): number => Math.floor(Math.random() * (PERF_TICKS / 2))
    blocks.forEach(({ kind, block }) => {
        if (kind === COOP_ID) COOP.slots.chickens.forEach((slot) => setSlot(block, slot, { eggIn: soon() }))
        if (kind === INCUBATOR_ID) setState(block, { progress: INCUBATOR.cycleTicks - soon(), updatedAt: machineTime() })
        if (kind === BREEDING_CHAMBER_ID) setState(block, { progress: BREEDING_CHAMBER.cycleTicks - soon(), updatedAt: machineTime() })
    })
    const tick = machines.tick.bind(machines)
    const learn = machines.learn.bind(machines)
    const spent = new Map<number, number>()
    const timed = <Args extends unknown[]>(run: (...args: Args) => void) => (...args: Args): void => {
        const start = Date.now()
        run(...args)
        spent.set(system.currentTick, (spent.get(system.currentTick) ?? 0) + Date.now() - start)
    }
    machines.tick = timed(tick)
    machines.learn = timed(learn)
    try {
        await system.waitTicks(PERF_TICKS)
    } finally {
        machines.tick = tick
        machines.learn = learn
    }
    const mean = [...spent.values()].reduce((sum, value) => sum + value, 0) / PERF_TICKS
    const chests = Array.from({ length: 36 }, (_, index) => room.block(index % 9, 1 + 2 * Math.floor(index / 9))).filter(({ typeId }) => typeId === CHEST)
    const delivered = chests.reduce((sum, chest) => sum + countIn(chest, COBBLE), 0)
    report.check(
        `delivery: ${PERF_MACHINES} machines of mixed kinds cost under ${PERF_LIMIT_MS} ms per tick`,
        mean < PERF_LIMIT_MS && delivered > 0,
        `${mean.toFixed(3)} ms per tick over ${PERF_TICKS} ticks, worst tick ${Math.max(0, ...spent.values())} ms, ${blocks.length} machines beside ${chests.length} chests, ${delivered} cobblestone delivered`,
    )
    for (const { block } of blocks) block.setType('minecraft:air')
    await reset(context)
    clearDrops(room.block(4, 4))
}

export const deliverySuite = roomSuite('delivery', [
    checkVocabulary,
    checkChain,
    checkStores,
    checkFullChest,
    checkDoubleChest,
    checkOrder,
    checkIntake,
    checkFacing,
    checkFromSlots,
    checkCoopResumes,
    checkLine,
    checkCounting,
    checkCost,
])
