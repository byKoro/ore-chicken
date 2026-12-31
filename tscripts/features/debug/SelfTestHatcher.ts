import { GameMode, ItemStack, system, world, type Block, type Container, type Player, type Vector3 } from '@minecraft/server'
import { SURE_DRAW } from '../../shared/GuaranteedDraw'
import { EGGSHELL_ID, HATCHER_ID, MACHINE_STATE_PROPERTY_ID, mineralEggId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { hatch, HATCHER, machines, machineTime, type MachineState, type Stack } from '../machines'
import { rigged } from './SelfTestBoostRig'
import { checkAll } from './SelfTestChecks'
import {
    ago,
    amountAt,
    blockState,
    containerOf,
    fill,
    SECOND_UPGRADE,
    INPUT,
    outputAmount,
    outputKinds,
    OUTPUTS,
    place,
    propertiesOf,
    setHatchDraw,
    stateOf,
    typeAt,
    UPGRADE,
    entitiesIn,
    waitFor,
    withScreens,
} from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'
import { CELL_COUNT, type SelfTestArena } from './SelfTestArena'
import type { SelfTestContext, SelfTestSuite } from './types'

const PLAYER_CELL = 12
const ROOF = 3
const AIR = 'minecraft:air'
const COAL = 'minecraft:coal'
const DIRT = 'minecraft:dirt'
const STONE = 'minecraft:stone'
const SWORD = 'minecraft:diamond_sword'
const SWORD_NAME = 'Self-test sword'
const EXTRAS: ReadonlySet<string> = new Set([EGGSHELL_ID])
const COAL_EGG = mineralEggId('coal')
const EGG_TICKS = 200
const PERF_COUNT = 50
const PERF_TICKS = 600
const PERF_LIMIT_MS = 0.6
const ARROW_TICKS = 90
const FAR_OFFSET = 1200
const ROLL_SAMPLES = 500
const ITEM_SAMPLES = 4000
const { guarantee: GUARANTEE } = HATCHER.itemOdds
const NEVER = 0.99

const chickens = [...ORE_CHICKENS_BY_ID.values()]

const reset = async (arena: SelfTestArena): Promise<void> => {
    arena.clear()
    await system.waitTicks(3)
    arena.clear()
}

const above = (block: Block, by: number): Block => {
    const found = block.above(by)
    if (!found) throw new Error('The test arena was unloaded')
    return found
}

const goNear = async ({ player, arena }: SelfTestContext): Promise<void> => {
    player.teleport(above(arena.cell(PLAYER_CELL), ROOF).bottomCenter())
    await system.waitTicks(10)
}

const inventoryOf = (player: Player): Container => {
    const container = player.getComponent('minecraft:inventory')?.container
    if (!container) throw new Error('The player has no inventory')
    return container
}

const slotsOf = (container: Container): number[] => Array.from({ length: container.size }, (_, slot) => slot)

const countIn = (container: Container, typeId: string): number =>
    slotsOf(container).reduce((total, slot) => {
        const item = container.getItem(slot)
        return total + (item?.typeId === typeId ? item.amount : 0)
    }, 0)

const itemsNear = (arena: SelfTestArena, location: Vector3, typeId: string): number =>
    arena.dimension
        .getEntities({ type: 'minecraft:item', location, maxDistance: 24 })
        .reduce((total, entity) => {
            const item = entity.getComponent('minecraft:item')?.itemStack
            return total + (item?.typeId === typeId ? item.amount : 0)
        }, 0)

const clearItems = (arena: SelfTestArena, location: Vector3): void =>
    arena.dimension.getEntities({ type: 'minecraft:item', location, maxDistance: 24 }).forEach((entity) => entity.remove())

const timeOneEgg = async (context: SelfTestContext): Promise<number> => {
    await reset(context.arena)
    const block = place(context.arena.cell(0))
    await system.waitTicks(30)
    await withScreens(context.player, [block], () => fill(block, INPUT, COAL_EGG))
    return waitFor(() => outputAmount(block, COAL) > 0, 400)
}

const checkTiming = async (context: SelfTestContext): Promise<void> => {
    const plain = await timeOneEgg(context)
    context.report.check('hatcher: an egg takes 10 s', plain >= EGG_TICKS && plain <= EGG_TICKS + 24, `${plain} ticks after the egg was put in`)
}

const checkProducts = async (context: SelfTestContext): Promise<void> => {
    const { report, arena } = context
    await reset(arena)
    const blocks = chickens.map(({ kind }, index) => place(arena.cell(index), { kind, amount: 1 }))
    await system.waitTicks(EGG_TICKS + 40)
    const problems = chickens.flatMap(({ kind, product }, index) => {
        const block = blocks[index]
        const amount = outputAmount(block, product.item)
        const others = outputKinds(block).filter((typeId) => typeId !== product.item && !EXTRAS.has(typeId))
        return amount === product.amount && others.length === 0 && typeAt(block, INPUT) === 'empty'
            ? []
            : [`${kind}: ${amount} ${product.item}, also ${others.join(',') || 'nothing'}`]
    })
    checkAll(report, 'hatcher: every egg opens to its product and amount', chickens.length, problems)
}

const PLAIN = { upgrade: 0, production: 0, draw: SURE_DRAW }
const WORKING: MachineState = { status: 'working', progress: 0, updatedAt: 0, roll: undefined }
const PRODUCT: Stack = { typeId: STONE, amount: 2, maxAmount: 64 }
const slots = (count: number): (Stack | undefined)[] => Array.from({ length: count }, () => undefined)
const total = (outputs: readonly (Stack | undefined)[], typeId: string): number =>
    outputs.reduce((sum, stack) => sum + (stack?.typeId === typeId ? stack.amount : 0), 0)

const checkRule = ({ report }: SelfTestContext): void => {
    const results = Array.from({ length: ROLL_SAMPLES }, () => hatch(WORKING, { eggs: 1, product: PRODUCT, outputs: slots(6), ...PLAIN }, EGG_TICKS))
    const shells = results.reduce((sum, { outputs }) => sum + total(outputs, EGGSHELL_ID), 0)
    report.check('hatcher: eggshell 30 % over 500 eggs', shells >= 109 && shells <= 191, `${shells} of ${ROLL_SAMPLES}, band 109-191 (4 sigma)`)

    const crowded: readonly (Stack | undefined)[] = [{ ...PRODUCT, amount: 60 }, ...Array.from({ length: 5 }, () => ({ typeId: DIRT, amount: 64, maxAmount: 64 }))]
    const lost = hatch(WORKING, { eggs: 3, product: PRODUCT, outputs: crowded, ...PLAIN }, 3 * EGG_TICKS, () => 0)
    report.check(
        'hatcher: a shell without room is lost and the eggs go on until the product has no room',
        lost.eggsUsed === 2 && lost.state.status === 'full' && total(lost.outputs, STONE) === 64 && total(lost.outputs, EGGSHELL_ID) === 0,
        `${lost.eggsUsed} eggs, ${lost.state.status}, ${total(lost.outputs, STONE)} stone, ${total(lost.outputs, EGGSHELL_ID)} shell`,
    )

    const run = (eggs: number, elapsed: number): ReturnType<typeof hatch> =>
        hatch(WORKING, { eggs, product: PRODUCT, outputs: slots(2000), ...PLAIN }, elapsed)
    const hour = run(10000, 72000).eggsUsed
    const capped = run(10000, 1000000).eggsUsed
    report.check('hatcher: 1 h of catch-up is 360 eggs, more than 2 h counts as 2 h', hour === 360 && capped === 720, `${hour} and ${capped} eggs`)
}

const checkItemOdds = ({ report }: SelfTestContext): void => {
    let draw = SURE_DRAW
    let misses = 0
    let longest = 0
    let hits = 0
    let shellsAlone = 0
    let wrong = 0
    for (let egg = 0; egg < ITEM_SAMPLES; egg++) {
        const result = hatch(WORKING, { eggs: 1, product: PRODUCT, outputs: slots(6), ...PLAIN, draw }, EGG_TICKS)
        const items = total(result.outputs, STONE)
        if (result.eggsUsed !== 1 || (items !== 0 && items !== PRODUCT.amount)) wrong++
        if (items > 0) hits++
        else shellsAlone += total(result.outputs, EGGSHELL_ID)
        misses = items > 0 ? 0 : misses + 1
        longest = Math.max(longest, misses)
        draw = result.draw
    }
    const share = hits / ITEM_SAMPLES
    report.check(
        `hatcher: about 6 in 10 eggs give the item, never ${GUARANTEE} failures in a row, and a shell can come alone`,
        wrong === 0 && share > 0.58 && share < 0.65 && longest === GUARANTEE - 1 && shellsAlone > 0,
        `${(share * 100).toFixed(1)} %, longest run without item ${longest}, ${shellsAlone} shells alone`,
    )
}

const isFairShare = (items: number): boolean => items % 2 === 0 && items >= 46 && items <= 110

const checkMisses = async (context: SelfTestContext): Promise<void> => {
    const { report, arena } = context
    await reset(arena)
    const cell = arena.cell(0)
    const open = async (eggs: number): Promise<number> => {
        ago(cell, eggs * EGG_TICKS)
        await waitFor(() => typeAt(cell, INPUT) === 'empty', 120)
        return outputAmount(cell, COAL)
    }
    await rigged(NEVER, async () => {
        place(cell, { kind: 'coal', amount: 2 })
        setHatchDraw('coal', { misses: 0, fate: NEVER })
        const first = await open(2)
        arena.dimension.runCommand(`setblock ${cell.x} ${cell.y} ${cell.z} air destroy`)
        await system.waitTicks(5)
        clearItems(arena, cell.center())
        cell.setType(HATCHER_ID)
        fill(cell, INPUT, COAL_EGG, 1)
        const third = await open(1)
        fill(cell, INPUT, COAL_EGG, 1)
        const fourth = await open(1)
        report.check(
            'hatcher: three eggs without item, then the fourth gives it, also after breaking and placing it again',
            first === 0 && third === 0 && fourth === 2,
            `coal after 2, 3 and 4 eggs: ${first}, ${third}, ${fourth}`,
        )
    })
}

const checkCatchUp = async (context: SelfTestContext): Promise<void> => {
    const { report, arena } = context
    await reset(arena)
    const long = place(arena.cell(0), { kind: 'coal', amount: 64 })
    ago(long, 72000)
    const short = place(arena.cell(1), { kind: 'coal', amount: 2 })
    ago(short, 300)
    const beyond = place(arena.cell(2), { kind: 'stone', amount: 64 })
    ago(beyond, 500000)
    await system.waitTicks(15)
    report.check(
        'hatcher: 1 h unloaded, limited by the eggs',
        amountAt(long, INPUT) === 0 && isFairShare(outputAmount(long, COAL)),
        `${outputAmount(long, COAL)} coal`,
    )
    const { progress } = stateOf(short)
    report.check('hatcher: a short absence keeps the progress of the next egg', amountAt(short, INPUT) === 1 && progress >= 100 && progress < EGG_TICKS, `${amountAt(short, INPUT)} egg left, progress ${progress}`)
    report.check(
        'hatcher: a real run of 64 eggs gives about 6 in 10 of 128 cobblestone with some shell',
        isFairShare(outputAmount(beyond, 'minecraft:cobblestone')) && outputAmount(beyond, EGGSHELL_ID) > 0,
        `${outputAmount(beyond, 'minecraft:cobblestone')} cobblestone, ${outputAmount(beyond, EGGSHELL_ID)} shell`,
    )
}

const checkFull = async (context: SelfTestContext): Promise<void> => {
    const { report, arena } = context
    await reset(arena)
    const block = place(arena.cell(0), { kind: 'coal', amount: 2 })
    OUTPUTS.forEach((slot) => fill(block, slot, STONE, 64))
    ago(block, 400)
    await system.waitTicks(15)
    const waiting = stateOf(block)
    report.check(
        'hatcher: full output waits and loses nothing',
        waiting.status === 'full' && blockState(block, 'status') === 'full' && amountAt(block, INPUT) === 2 && waiting.roll !== undefined,
        `status ${waiting.status}, ${amountAt(block, INPUT)} eggs, roll ${JSON.stringify(waiting.roll)}`,
    )
    await system.waitTicks(120)
    const later = stateOf(block)
    report.check(
        'hatcher: waiting keeps the same result and the items of the player',
        JSON.stringify(later.roll) === JSON.stringify(waiting.roll) && amountAt(block, INPUT) === 2 && outputAmount(block, STONE) === 64 * OUTPUTS.length,
        `roll ${JSON.stringify(later.roll)}, ${outputAmount(block, STONE)} stone`,
    )
    OUTPUTS.forEach((slot) => containerOf(block).setItem(slot, undefined))
    await waitFor(() => outputAmount(block, COAL) > 0, 120)
    const roll = waiting.roll
    report.check(
        'hatcher: with room again it gives the saved result and goes on',
        amountAt(block, INPUT) === 1 && outputAmount(block, COAL) === 2 && outputAmount(block, EGGSHELL_ID) === Number(roll?.shell),
        `${outputAmount(block, COAL)} coal, ${outputAmount(block, EGGSHELL_ID)} shell`,
    )
}

const checkForeign = async (context: SelfTestContext): Promise<void> => {
    const { player, report, arena } = context
    await reset(arena)
    const inventory = inventoryOf(player)
    const saved = slotsOf(inventory).map((slot) => inventory.getItem(slot))
    const block = place(arena.cell(0))
    try {
        slotsOf(inventory).forEach((slot) => inventory.setItem(slot, undefined))
        const sword = new ItemStack(SWORD)
        sword.nameTag = SWORD_NAME
        fill(block, INPUT, DIRT, 5)
        fill(block, SECOND_UPGRADE, 'minecraft:stick', 4)
        containerOf(block).setItem(UPGRADE, sword)
        fill(block, OUTPUTS[0], DIRT, 3)
        await system.waitTicks(25)
        const named = slotsOf(inventory).some((slot) => inventory.getItem(slot)?.nameTag === SWORD_NAME)
        report.check(
            'hatcher: foreign items go back to the nearest player, outputs are left alone',
            [INPUT, SECOND_UPGRADE, UPGRADE].every((slot) => typeAt(block, slot) === 'empty') &&
                countIn(inventory, DIRT) === 5 && countIn(inventory, 'minecraft:stick') === 4 && named && outputAmount(block, DIRT) === 3,
            `inventory ${countIn(inventory, DIRT)} dirt, ${countIn(inventory, 'minecraft:stick')} sticks, named sword ${named}, output ${outputAmount(block, DIRT)} dirt`,
        )
        slotsOf(inventory).forEach((slot) => inventory.setItem(slot, new ItemStack(STONE, 64)))
        clearItems(arena, block.center())
        await withScreens(player, [block], () => fill(block, INPUT, DIRT, 2))
        await system.waitTicks(30)
        const dropped = itemsNear(arena, block.center(), DIRT)
        report.check('hatcher: with no room in the inventory the item drops above', typeAt(block, INPUT) === 'empty' && dropped === 2, `${dropped} dirt on the ground`)
        clearItems(arena, block.center())
    } finally {
        saved.forEach((item, slot) => inventory.setItem(slot, item))
    }
}

const checkSaved = async (context: SelfTestContext): Promise<void> => {
    const { report, arena } = context
    await reset(arena)
    const resumed = place(arena.cell(0), { kind: 'coal', amount: 1 })
    propertiesOf(resumed).set(MACHINE_STATE_PROPERTY_ID, JSON.stringify({ v: 1, s: 'working', p: 150, b: 0, t: machineTime() }))
    const resumeTicks = await waitFor(() => outputAmount(resumed, COAL) > 0, 300)
    report.check('hatcher: a saved progress goes on from its JSON', resumeTicks <= 75, `${resumeTicks} ticks for the last 50`)

    const broken = ['garbage', '{"v":2,"p":150}', '{"v":1,"s":"nope","p":-5,"b":"x","r":7}', 'null']
    const blocks = broken.map((text, index) => {
        const block = place(arena.cell(1 + index), { kind: 'coal', amount: 1 })
        propertiesOf(block).set(MACHINE_STATE_PROPERTY_ID, text)
        return block
    })
    await system.waitTicks(EGG_TICKS + 40)
    const problems = blocks.flatMap((block, index) => (typeAt(block, INPUT) === 'empty' && stateOf(block).progress === 0 ? [] : [broken[index]]))
    checkAll(report, 'hatcher: invalid saved state falls back to the defaults', broken.length, problems)
    const bytes = Math.max(...blocks.map((block) => propertiesOf(block).totalByteCount()))
    report.check('hatcher: saved state is under 1024 bytes', bytes < 1024, `${bytes} bytes`)
}

const checkLook = async ({ report, arena }: SelfTestContext): Promise<void> => {
    await reset(arena)
    const block = place(arena.cell(0), { kind: 'coal', amount: 1 })
    await system.waitTicks(30)
    const working = blockState(block, 'status')
    await system.waitTicks(EGG_TICKS)
    const idle = blockState(block, 'status')
    report.check(
        'hatcher: eggs show only while it works, and it needs no entity',
        working === 'working' && idle === 'idle' && blockState(block, 'visual') === undefined && entitiesIn(block) === 0,
        `${String(working)}, then ${String(idle)}, ${entitiesIn(block)} entities`,
    )
}

const loadedCounts = [COAL_EGG, EGGSHELL_ID, COAL] as const

const countAll = (context: SelfTestContext, block: Block): number[] =>
    loadedCounts.map((typeId) => {
        const container = block.typeId === HATCHER_ID ? countIn(containerOf(block), typeId) : 0
        return container + itemsNear(context.arena, block.center(), typeId) + countIn(inventoryOf(context.player), typeId)
    })

const prepareBreak = async (context: SelfTestContext): Promise<Block> => {
    await reset(context.arena)
    const block = place(context.arena.cell(0), { kind: 'coal', amount: 10 })
    fill(block, OUTPUTS[0], COAL, 5)
    fill(block, OUTPUTS[1], EGGSHELL_ID, 2)
    await system.waitTicks(30)
    clearItems(context.arena, block.center())
    return block
}

const checkKept = (context: SelfTestContext, name: string, block: Block, before: number[], after: number[]): void => {
    context.report.check(
        `hatcher: ${name} loses and doubles nothing`,
        after.join() === before.join(),
        `eggs, shell, coal before ${before.join('/')} after ${after.join('/')}, block ${block.typeId}`,
    )
}

const checkExplosion = async (context: SelfTestContext): Promise<void> => {
    const { player, arena } = context
    const block = await prepareBreak(context)
    const before = countAll(context, block)
    player.teleport({ ...above(block, ROOF).bottomCenter(), x: block.x + 20 })
    player.setGameMode(GameMode.Creative)
    arena.dimension.createExplosion(above(block, 1).center(), 3, { breaksBlocks: true })
    await system.waitTicks(10)
    player.teleport(above(arena.cell(PLAYER_CELL), ROOF).bottomCenter())
    checkKept(context, 'an explosion', block, before, countAll(context, block))
    clearItems(arena, block.center())
    arena.build()
}

const checkPiston = async (context: SelfTestContext): Promise<void> => {
    const { arena, report } = context
    await reset(arena)
    const base = arena.cell(0)
    arena.dimension.runCommand(`setblock ${base.x} ${base.y} ${base.z} piston ["facing_direction"=1]`)
    const block = place(above(base, 1), { kind: 'coal', amount: 10 })
    fill(block, OUTPUTS[0], COAL, 5)
    await system.waitTicks(30)
    clearItems(arena, block.center())
    const before = countAll(context, block)
    const power = arena.dimension.getBlock({ x: base.x + 1, y: base.y, z: base.z })
    if (!power) throw new Error('The test arena was unloaded')
    power.setType('minecraft:redstone_block')
    await system.waitTicks(20)
    checkKept(context, 'a piston', block, before, countAll(context, block))
    report.check('hatcher: a piston does not move it', block.typeId === HATCHER_ID && above(block, 1).typeId !== HATCHER_ID, `cell ${block.typeId}, above ${above(block, 1).typeId}`)
    power.setType('minecraft:glass')
    base.setType(AIR)
}

const breakByHand = async (context: SelfTestContext, tool: string | undefined): Promise<number> => {
    const { player, arena } = context
    const block = await prepareBreak(context)
    const beside = arena.cell(1)
    const gap = arena.dimension.getBlock({ x: block.x + 1, y: block.y, z: block.z })
    if (!gap) throw new Error('The test arena was unloaded')
    gap.setType(AIR)
    gap.above()?.setType(AIR)
    player.teleport(beside.bottomCenter())
    await system.waitTicks(5)
    const inventory = inventoryOf(player)
    const selected = player.selectedSlotIndex
    const held = inventory.getItem(0)
    player.selectedSlotIndex = 0
    inventory.setItem(0, tool === undefined ? undefined : new ItemStack(tool))
    const before = countAll(context, block)
    const hatchersBefore = itemsNear(arena, block.center(), HATCHER_ID) + countIn(inventory, HATCHER_ID)
    const start = system.currentTick
    await askHelper(player, 'break', { location: block.location })
    const ticks = system.currentTick - start
    await system.waitTicks(10)
    checkKept(context, `breaking by hand${tool ? ' with a pickaxe' : ''}`, block, before, countAll(context, block))
    const hatchers = itemsNear(arena, block.center(), HATCHER_ID) + countIn(inventory, HATCHER_ID) - hatchersBefore
    context.report.check('hatcher: it drops itself', block.typeId === AIR && hatchers === 1, `${hatchers} hatcher item`)
    clearItems(arena, block.center())
    inventory.setItem(0, held)
    player.selectedSlotIndex = selected
    await goNear(context)
    return ticks
}

const arrowSteps = async (block: Block): Promise<{ readonly changes: number; readonly biggest: number }> => {
    const [{ slot }] = HATCHER.gauges
    const step = (): number => Number(typeAt(block, slot).split('_').pop())
    let [last, changes, biggest] = [step(), 0, 0]
    for (let tick = 0; tick < ARROW_TICKS; tick++) {
        await system.waitTicks(1)
        const next = step()
        if (next === last) continue
        if (next > last) biggest = Math.max(biggest, next - last)
        changes++
        last = next
    }
    return { changes, biggest }
}

const checkRealPath = async (context: SelfTestContext): Promise<void> => {
    const { player, report, arena } = context
    if (!(await askHelper(player, 'ping'))) {
        report.info('hatcher: real path', 'no test server helper: craft a hatcher, place it, open it, put a mineral egg in, then break it by hand')
        return
    }
    await reset(arena)
    const inventory = inventoryOf(player)
    const selected = player.selectedSlotIndex
    const held = inventory.getItem(0)
    player.selectedSlotIndex = 0
    inventory.setItem(0, new ItemStack(HATCHER_ID))
    const floor = arena.floor(0)
    let opened = 0
    const listener = world.afterEvents.blockContainerOpened.subscribe(({ block }) => {
        if (block.typeId === HATCHER_ID) opened += 1
    })
    try {
        await askHelper(player, 'use', { slot: 0, block: floor.location })
        await system.waitTicks(30)
        const block = arena.cell(0)
        report.check(
            'hatcher: the player places it',
            block.typeId === HATCHER_ID,
            `${block.typeId}, facing ${String(blockState(block, 'direction'))}`,
        )
        await askHelper(player, 'open', { location: block.location })
        await system.waitTicks(10)
        report.check('hatcher: the player opens its screen', opened > 0, `${opened} opened events`)
        fill(block, INPUT, COAL_EGG, 3)
        await system.waitTicks(15)
        const open = await arrowSteps(block)
        machines.closed(block, player)
        await system.waitTicks(15)
        const shut = await arrowSteps(block)
        report.check(
            'hatcher: with its screen open the arrow grows a quarter of a pixel at a time, closed it saves the work',
            open.changes >= 35 && open.biggest === 1 && shut.changes > 0 && shut.changes <= 10,
            `open ${open.changes} changes, biggest ${open.biggest}; closed ${shut.changes} changes in ${ARROW_TICKS} ticks`,
        )
    } finally {
        world.afterEvents.blockContainerOpened.unsubscribe(listener)
        inventory.setItem(0, held)
        player.selectedSlotIndex = selected
    }
    const hand = await breakByHand(context, undefined)
    const pickaxe = await breakByHand(context, 'minecraft:stone_pickaxe')
    report.check('hatcher: a pickaxe breaks it faster than a hand', pickaxe < hand, `${hand} ticks by hand, ${pickaxe} with a stone pickaxe`)
}

const checkUnload = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const { dimension } = arena
    const home = arena.cell(0).location
    const far = { x: home.x + FAR_OFFSET, y: home.y, z: home.z }
    const areaName = 'oc_hatcher_far'
    const add = (): void => void dimension.runCommand(`tickingarea add circle ${far.x} ${far.y} ${far.z} 1 ${areaName}`)
    add()
    try {
        await waitFor(() => dimension.getBlock(far) !== undefined, 400)
        const block = dimension.getBlock(far)
        if (!block) {
            report.check('hatcher: reload', false, 'the far chunk never loaded')
            return
        }
        place(block, { kind: 'coal', amount: 3 })
        await system.waitTicks(30)
        dimension.runCommand(`tickingarea remove ${areaName}`)
        const unloadTicks = await waitFor(() => dimension.getBlock(far) === undefined, 600)
        const unloaded = dimension.getBlock(far) === undefined
        await system.waitTicks(3 * EGG_TICKS + 100)
        add()
        await waitFor(() => dimension.getBlock(far) !== undefined, 400)
        const found = await waitFor(() => {
            const again = dimension.getBlock(far)
            return again !== undefined && typeAt(again, INPUT) === 'empty'
        }, 200)
        const again = dimension.getBlock(far)
        report.check(
            'hatcher: after unload and load it is found and caught up',
            unloaded && again !== undefined && typeAt(again, INPUT) === 'empty' && outputAmount(again, COAL) >= 2,
            `unloaded=${unloaded} after ${unloadTicks} ticks; caught up ${found} ticks after load; ${again ? outputAmount(again, COAL) : 0} coal`,
        )
        again?.setType(AIR)
        await system.waitTicks(10)
        dimension.getEntities({ type: 'minecraft:item', location: far, maxDistance: 8 }).forEach((entity) => entity.remove())
    } finally {
        dimension.runCommand(`tickingarea remove ${areaName}`)
    }
}

const checkCost = async (context: SelfTestContext): Promise<void> => {
    const { report, arena } = context
    await reset(arena)
    const cells = Array.from({ length: CELL_COUNT }, (_, index) => arena.cell(index))
    const blocks = [...cells, ...cells.map((cell) => above(cell, 1))].slice(0, PERF_COUNT).map((block) => place(block, { kind: 'coal', amount: 64 }))
    await system.waitTicks(60)
    const tick = machines.tick.bind(machines)
    const learn = machines.learn.bind(machines)
    const spent: number[] = []
    let heartbeats = 0
    let heartbeatMs = 0
    machines.tick = (): void => {
        const start = Date.now()
        tick()
        spent.push(Date.now() - start)
    }
    machines.learn = (block: Block): void => {
        const start = Date.now()
        learn(block)
        heartbeatMs += Date.now() - start
        heartbeats += 1
    }
    try {
        await system.waitTicks(PERF_TICKS)
    } finally {
        machines.tick = tick
        machines.learn = learn
    }
    const sum = spent.reduce((all, value) => all + value, 0)
    const mean = (sum + heartbeatMs) / spent.length
    report.check(
        `hatcher: ${PERF_COUNT} working hatchers cost under ${PERF_LIMIT_MS} ms per tick`,
        mean < PERF_LIMIT_MS && blocks.every((block) => stateOf(block).status === 'working' && amountAt(block, INPUT) < 64),
        `${mean.toFixed(3)} ms/tick over ${spent.length} ticks, worst tick ${Math.max(...spent)} ms; heartbeat ${heartbeats} calls, ${heartbeatMs} ms in all`,
    )
}

const run = async (context: SelfTestContext): Promise<void> => {
    const { player, arena } = context
    const start = player.location
    const mode = player.getGameMode()
    try {
        await goNear(context)
        checkRule(context)
        checkItemOdds(context)
        await checkTiming(context)
        await checkProducts(context)
        await checkMisses(context)
        await checkCatchUp(context)
        await checkFull(context)
        await checkForeign(context)
        await checkSaved(context)
        await checkLook(context)
        await checkRealPath(context)
        await checkExplosion(context)
        player.setGameMode(mode)
        await goNear(context)
        await checkPiston(context)
        await checkCost(context)
        await reset(arena)
        await checkUnload(context)
    } finally {
        player.setGameMode(mode)
        await reset(arena)
        player.teleport(start)
    }
}

export const hatcherSuite: SelfTestSuite = { name: 'hatcher', run }
