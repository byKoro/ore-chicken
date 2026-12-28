import { GameMode, ItemStack, system, world, type Block, type Container, type Player } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { COOP_ID, filledBasketId, ITEM_IDS, mineralEggId, nestChickenId, upgradeId } from '../../shared/identifiers'
import { COOP } from '../coop'
import { fill, reset, type CoopContext } from './SelfTestCoopContext'
import {
    amountAt,
    basketIdentity,
    basketOf,
    blockStatus,
    chickensNear,
    containerOf,
    coopStateOf,
    eggsOf,
    house,
    isLoose,
    layNow,
    nameIn,
    placeCoop,
    setCoopState,
    setSlot,
    settle,
    slotsOf,
    slotType,
    spawnLoose,
    visualsAt,
} from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'
import { withTestHand } from './SelfTestHand'

const AIR = 'minecraft:air'
const STONE = 'minecraft:stone'
const DIRT = 'minecraft:dirt'
const SWORD = 'minecraft:diamond_sword'
const { outputs: OUTPUTS, upgrades: UPGRADES } = COOP.slots

const inventoryOf = (player: Player): Container => {
    const container = player.getComponent('minecraft:inventory')?.container
    if (!container) throw new Error('The player has no inventory')
    return container
}

const countIn = (container: Container, typeId: string): number =>
    Array.from({ length: container.size }, (_, slot) => container.getItem(slot)).reduce(
        (total, item) => total + (item?.typeId === typeId ? item.amount : 0),
        0,
    )

const standBy = async ({ player }: CoopContext, block: Block): Promise<void> => {
    const { x, y, z } = block.bottomCenter()
    player.teleport({ x: x - 2, y, z }, { facingLocation: block.center() })
    await system.waitTicks(5)
}

export const checkPlayerPath = async (context: CoopContext): Promise<void> => {
    const { report, player, room, arena } = context
    if (!(await askHelper(player, 'ping'))) {
        report.info('coop: real path', 'no test server helper: craft a coop, place it, open it, put a filled basket in, break it by hand')
        return
    }
    await reset(context)
    const floor = room.block(4, 4, -1)
    const block = room.block(4, 4)
    await standBy(context, block)
    let opened = 0
    const listener = world.afterEvents.blockContainerOpened.subscribe(({ block: seen }) => {
        if (seen.typeId === COOP_ID) opened++
    })
    try {
        await withTestHand(player, GameMode.Survival, async (hand) => {
            hand.hold(new ItemStack(COOP_ID))
            await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: floor.location })
            await system.waitTicks(30)
            report.check(
                'coop: the player places it and it gets one visual',
                block.typeId === COOP_ID && visualsAt(arena.dimension, block.bottomCenter()).length === 1,
                `${block.typeId}, ${visualsAt(arena.dimension, block.bottomCenter()).length} visual, faces ${String(block.permutation.getAllStates()['minecraft:cardinal_direction'])}, ${String(blockStatus(block))}`,
            )
            hand.hold(undefined)
            await askHelper(player, 'open', { location: block.location })
            await system.waitTicks(10)
            report.check('coop: the player opens its container', opened === 1 && containerOf(block).size === COOP.slotCount, `${opened} opened, ${containerOf(block).size} slots`)
        })
        room.block(5, 4, -1).setType(STONE)
        house(block, 0, { kind: 'stone', name: 'Pip' })
        await settle(block)
        fill(block, OUTPUTS[0], new ItemStack(mineralEggId('stone'), 3))
        await system.waitTicks(30)
        report.check('coop: a housed adult shows through the door', blockStatus(block) === 'working', String(blockStatus(block)))
        await standBy(context, block)
        const inventory = inventoryOf(player)
        const held = (typeId: string): number =>
            countIn(inventory, typeId) +
            arena.dimension
                .getEntities({ type: 'minecraft:item', location: block.center(), maxDistance: 20 })
                .reduce((total, entity) => {
                    const item = entity.getComponent('minecraft:item')?.itemStack
                    return total + (item?.typeId === typeId ? item.amount : 0)
                }, 0)
        const wanted = [filledBasketId('stone'), mineralEggId('stone'), COOP_ID, nestChickenId('stone')]
        const before = wanted.map(held)
        let found: number[] = []
        await withTestHand(player, GameMode.Survival, async () => {
            await askHelper(player, 'break', { location: block.location })
            await system.waitTicks(15)
            found = wanted.map((typeId, index) => held(typeId) - before[index])
        })
        const loose = chickensNear(arena.dimension, block.location, 8)
        report.check(
            'coop: broken by hand it drops itself and the eggs, its chicken comes out alive and loose, and its visual leaves',
            block.typeId === AIR && found.join() === '0,3,1,0' && loose.length === 1 && isLoose(loose[0]) && loose[0].nameTag === 'Pip' && visualsAt(arena.dimension, block.bottomCenter()).length === 0,
            `${block.typeId}, basket/eggs/coop/picture ${found.join('/')}, ${loose.length} loose`,
        )
        Array.from({ length: inventory.size }, (_, slot) => slot).forEach((slot) => {
            if (wanted.includes(inventory.getItem(slot)?.typeId ?? '')) inventory.setItem(slot)
        })
    } finally {
        world.afterEvents.blockContainerOpened.unsubscribe(listener)
    }
}

export const checkStrays = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    await reset(context)
    const inventory = inventoryOf(player)
    const saved = Array.from({ length: inventory.size }, (_, slot) => inventory.getItem(slot))
    const block = placeCoop(room.block(2, 4))
    try {
        saved.forEach((_, slot) => inventory.setItem(slot))
        room.block(3, 4, -1).setType(STONE)
        fill(block, 0, new ItemStack(DIRT, 5))
        fill(block, 1, new ItemStack('minecraft:egg', 2))
        fill(block, UPGRADES[0], new ItemStack(SWORD))
        fill(block, UPGRADES[1], new ItemStack(STONE, 4))
        fill(block, OUTPUTS[0], new ItemStack(DIRT, 3))
        await system.waitTicks(40)
        const got = [DIRT, 'minecraft:egg', SWORD, STONE].map((typeId) => countIn(inventory, typeId))
        const emptied = [0, 1, ...UPGRADES].every((slot) => slotType(block, slot) === 'empty')
        report.check(
            'coop: foreign items go back to the player, outputs stay',
            emptied && got.join() === '5,2,1,4' && amountAt(block, OUTPUTS[0]) === 3,
            `player got ${got.join('/')} dirt/egg/sword/stone, output ${amountAt(block, OUTPUTS[0])}`,
        )
        const pictures = COOP.slots.nests.map((slot) => slotType(block, slot)).join()
        fill(block, 0, new ItemStack(ITEM_IDS.basket, 3))
        fill(block, COOP.slots.nests[1], new ItemStack(DIRT, 2))
        await system.waitTicks(30)
        const returned = [countIn(inventory, ITEM_IDS.basket), countIn(inventory, DIRT)].join()
        report.check('coop: empty baskets and what is left on a nest go back too', returned === '3,7' && slotType(block, 0) === 'empty' && pictures === 'empty,empty', `${returned} baskets/dirt, nests ${pictures}`)
        fill(block, 0, basketOf({ kind: 'stone', name: 'Old' }))
        await settle(block)
        await system.waitTicks(25)
        const shown = COOP.slots.nests.map((slot) => slotType(block, slot)).join()
        report.check(
            'coop: a full basket already in the coop stays as a chicken, its picture lies in the nest and the empty basket goes back',
            basketIdentity(containerOf(block).getItem(0))?.startsWith('Old|') === true && shown === `${nestChickenId('stone')},empty` && countIn(inventory, ITEM_IDS.basket) === 4 && countIn(inventory, nestChickenId('stone')) === 0,
            `${String(basketIdentity(containerOf(block).getItem(0)))}, nests ${shown}, ${countIn(inventory, ITEM_IDS.basket)} baskets`,
        )
    } finally {
        saved.forEach((item, slot) => inventory.setItem(slot, item))
    }
}

export const checkBaskets = async (context: CoopContext): Promise<void> => {
    const { report, player, room, arena } = context
    if (!(await askHelper(player, 'ping'))) {
        report.info('coop: baskets', 'no test server helper: use a full basket on the coop, then an empty one')
        return
    }
    await reset(context)
    const block = placeCoop(room.block(4, 4), 'west')
    room.block(5, 4, -1).setType(STONE)
    await standBy(context, block)
    let opened = 0
    const listener = world.afterEvents.blockContainerOpened.subscribe(() => opened++)
    await withTestHand(player, GameMode.Survival, async (hand) => {
        hand.hold(basketOf({ kind: 'stone', name: 'Walker' }))
        await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: block.location })
        await system.waitTicks(3)
        const [walker] = chickensNear(arena.dimension, block.location, 8)
        const front = walker ? `${Math.floor(walker.location.x) - block.x},${Math.floor(walker.location.z) - block.z}` : 'none'
        const after = hand.held()?.typeId
        const ticks = await waitFor(() => slotsOf(block)[0].kind === 'stone', 300)
        report.check(
            'coop: a full basket used on it lets the chicken out in front, she walks in and the empty basket stays in the hand',
            front === '-1,0' && after === ITEM_IDS.basket && ticks < 300 && opened === 0 && !walker?.isValid,
            `front ${front}, hand ${String(after)}, in after ${ticks} ticks, ${opened} opened`,
        )
        house(block, 1, { kind: 'stone', name: 'Last' })
        await settle(block, 0, 1)
        await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: block.location })
        await system.waitTicks(25)
        const taken = basketIdentity(hand.held())
        report.check(
            'coop: an empty basket used on it takes the last one out',
            taken?.startsWith('Last|') === true && slotType(block, 1) === 'empty' && slotType(block, COOP.slots.nests[1]) === 'empty' && slotType(block, 0) === filledBasketId('stone') && opened === 0,
            `${String(taken)}, slots ${slotType(block, 0)} ${slotType(block, 1)}`,
        )
        hand.hold(undefined)
    })
    world.afterEvents.blockContainerOpened.unsubscribe(listener)
}

export const checkSeek = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    await reset(context)
    const full = placeCoop(room.block(2, 2))
    const free = placeCoop(room.block(7, 7))
    for (const [x, z] of [[3, 2], [8, 7]]) room.block(x, z, -1).setType(STONE)
    house(full, 0, { kind: 'stone', name: 'A' })
    house(full, 1, { kind: 'stone', name: 'B' })
    await settle(full, 0, 1)
    await system.waitTicks(30)
    spawnLoose(room.block(3, 4), { kind: 'stone', name: 'Grown' })
    spawnLoose(room.block(4, 2), { kind: 'stone', name: 'Chick', baby: true })
    const ticks = await waitFor(() => slotsOf(free).every(({ kind }) => kind !== undefined), 600)
    const names = [0, 1].map((slot) => basketIdentity(containerOf(free).getItem(slot))?.split('|')[0]).sort().join()
    report.check('coop: a loose chicken and a chick walk by themselves to the coop with room, not to the full one', names === 'Chick,Grown' && ticks < 600, `${names} after ${ticks} ticks`)

    const leashed = spawnLoose(room.block(6, 6), { kind: 'stone', name: 'Leashed' })
    const statue = spawnLoose(room.block(6, 7), { kind: 'copper', name: 'Statue', oxidation: 3 })
    leashed.getComponent('minecraft:leashable')?.leashTo(player)
    for (const slot of [0, 1]) containerOf(free).setItem(slot)
    await system.waitTicks(200)
    report.check('coop: a chicken on a lead and a frozen copper one stay out', leashed.isValid && statue.isValid && [0, 1].every((slot) => slotType(free, slot) === 'empty'), `lead ${leashed.isValid}, statue ${statue.isValid}`)
}

const fillOutputs = (block: Block, except: readonly number[] = []): void =>
    OUTPUTS.filter((slot) => !except.includes(slot)).forEach((slot) => fill(block, slot, new ItemStack(DIRT, 64)))

export const checkFull = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    room.block(3, 3, -1).setType(STONE)
    fillOutputs(block)
    house(block, 0, { kind: 'stone', name: 'Full' })
    await settle(block)
    layNow(block)
    await system.waitTicks(100)
    const full = String(blockStatus(block))
    containerOf(block).setItem(OUTPUTS[1])
    await system.waitTicks(40)
    report.check('coop: full, the egg waits and comes with room again', full === 'full' && eggsOf(block, 'stone') === 1 && blockStatus(block) === 'working', `${full}, then ${eggsOf(block, 'stone')} egg and ${String(blockStatus(block))}`)
}

export const checkCatchUp = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const [plain, simulated, limited] = [1, 4, 7].map((x) => {
        const block = placeCoop(room.block(x, 3))
        room.block(x + 1, 3, -1).setType(STONE)
        house(block, 0, { kind: 'stone', name: 'Away' })
        return block
    })
    fill(simulated, UPGRADES[0], new ItemStack(upgradeId('simulator')))
    fillOutputs(limited, [OUTPUTS[0]])
    fill(limited, OUTPUTS[0], new ItemStack(mineralEggId('stone'), 60))
    const blocks = [plain, simulated, limited]
    await Promise.all(blocks.map((block) => settle(block)))
    await system.waitTicks(30)
    blocks.forEach((block) => {
        setSlot(block, 0, { eggIn: 1000 })
        setCoopState(block, { ...coopStateOf(block), at: machineTime() - 20000 })
    })
    await system.waitTicks(40)
    const inside = blocks.filter((block) => nameIn(block, 0) === 'Away').length
    const [some, all] = [plain, simulated].map((block) => eggsOf(block, 'stone'))
    report.check('coop: 20000 ticks away lay the eggs at once, fewer without the simulator, and nobody goes out', some >= 6 && some <= 10 && all >= 16 && all <= 25 && inside === 3, `${some} eggs, ${all} with the simulator, ${inside} of 3 inside`)
    report.check('coop: catch-up stops at the room there is', amountAt(limited, OUTPUTS[0]) === 64, `${amountAt(limited, OUTPUTS[0])} eggs in the last slot`)
}
