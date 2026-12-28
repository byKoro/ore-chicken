import { Direction, GameMode, ItemStack, system, type Block, type Container, type Entity, type Player, type Vector3 } from '@minecraft/server'
import { COPPER_CHICKEN_ID, ENTITY_PROPERTY_IDS, filledBasketId, ITEM_IDS, oreChickenId } from '../../shared/identifiers'
import { BASKET_BY_CHICKEN, catchChicken, CHICKEN_BY_BASKET, HAND_LOCK_TICKS, readBasket, releaseChicken } from '../basket'
import { encodeChickenState, ORE_CHICKENS_BY_ID, readChickenState, revealChicken, spawnOreChicken, type ChickenState } from '../chickens'
import { ageOf, checkAll, freshState, movementOf } from './SelfTestChecks'
import { basketWithGenes } from './SelfTestFlowRig'
import { withTestHand, type TestHand } from './SelfTestHand'
import { askHelper } from './SelfTestHelper'
import type { SelfTestArena } from './SelfTestArena'
import type { SelfTestContext, SelfTestSuite } from './types'

const NAME = 'Self-test basket chicken'
const FILLER = 'minecraft:stick'
const VANILLA_CHICKEN = 'minecraft:chicken'
const [SOURCE, TARGET] = [0, 1] as const
const COAL_CHICKEN_ID = oreChickenId('coal')
const GOLD_CHICKEN_ID = oreChickenId('gold')
const COAL_BASKET_ID = filledBasketId('coal')
const NAMED: ChickenState = freshState({ nameTag: NAME })
const UNLOCKED_TICKS = HAND_LOCK_TICKS + 1
const CYCLES = 50
const HELPER_CLICK_TAG = 'bds_click'
const SECOND_PLAYER = 'Second'
const MANUAL_STEP =
    'in survival, click an ore chicken with an empty basket, keep holding use (it must stay in the basket), then use it on the ground'

const catchWith = (player: Player, target: Entity, itemStack?: ItemStack): boolean => {
    const event = { cancel: false, player, target, itemStack }
    catchChicken(event)
    return event.cancel
}

const release = (player: Player, block: Block, itemStack: ItemStack, blockFace = Direction.Up): void =>
    releaseChicken({
        source: player,
        block,
        blockFace,
        faceLocation: { x: 0.5, y: 1, z: 0.5 },
        itemStack,
        usedOnBlockPermutation: block.permutation,
    })

const slotsOf = (container: Container): number[] => Array.from({ length: container.size }, (_, slot) => slot)

const takeBaskets = (container: Container): ItemStack[] =>
    slotsOf(container).flatMap((slot) => {
        const item = container.getItem(slot)
        if (!item || !CHICKEN_BY_BASKET.has(item.typeId)) return []
        container.setItem(slot, undefined)
        return [item]
    })

const nearbyIds = (player: Player): string[] => player.dimension.getEntities({ location: player.location, maxDistance: 24 }).map(({ id }) => id)

const isSameState = (chicken: Entity, state: ChickenState): boolean =>
    encodeChickenState({ ...readChickenState(chicken), baby: state.baby }) === encodeChickenState(state) &&
    ageOf(chicken) === (state.baby ? 'baby' : 'adult')

const spawnInSource = async (arena: SelfTestArena, id: string, state: ChickenState): Promise<Entity> => {
    arena.clear()
    const chicken = spawnOreChicken(id, arena.dimension, arena.cell(SOURCE).bottomCenter(), state)
    await system.waitTicks(3)
    return chicken
}

const catchOne = async (player: Player, hand: TestHand, chicken: Entity): Promise<ItemStack[]> => {
    catchWith(player, chicken, hand.held())
    await system.waitTicks(2)
    return takeBaskets(hand.container)
}

const releaseOne = async ({ player, arena }: SelfTestContext, hand: TestHand, basket: ItemStack, id: string): Promise<Entity | undefined> => {
    arena.clear()
    hand.hold(basket)
    await system.waitTicks(UNLOCKED_TICKS)
    release(player, arena.floor(TARGET), basket)
    await system.waitTicks(3)
    return arena.entitiesIn(TARGET, id)[0]
}

const roundTrip = async (context: SelfTestContext, hand: TestHand, chicken: Entity, state: ChickenState): Promise<Entity | string> => {
    const { typeId } = chicken
    hand.hold(new ItemStack(ITEM_IDS.basket))
    await system.waitTicks(UNLOCKED_TICKS)
    const baskets = await catchOne(context.player, hand, chicken)
    const [basket] = baskets
    if (baskets.length !== 1 || chicken.isValid || basket.typeId !== BASKET_BY_CHICKEN.get(typeId)) return `${baskets.length} filled baskets`
    if (encodeChickenState(readBasket(basket)) !== encodeChickenState(state)) return 'the basket holds another state'
    const released = await releaseOne(context, hand, basket, typeId)
    if (!released) return 'not released'
    if (!isSameState(released, state)) return `state changed to ${encodeChickenState(readChickenState(released))} ${ageOf(released)}`
    return hand.held()?.typeId === ITEM_IDS.basket ? released : 'no empty basket back'
}

const checkEveryKind = async (context: SelfTestContext, hand: TestHand): Promise<void> => {
    const problems: string[] = []
    let total = 0
    for (const id of ORE_CHICKENS_BY_ID.keys()) {
        for (const baby of [false, true]) {
            const state = freshState({
                baby,
                nameTag: NAME,
                ...(id === COPPER_CHICKEN_ID ? { oxidation: baby ? 2 : 3, waxed: true } : {}),
            })
            const result = await roundTrip(context, hand, await spawnInSource(context.arena, id, state), state)
            total += 1
            if (typeof result === 'string') problems.push(`${id} ${baby ? 'chick' : 'adult'}: ${result}`)
            else if (state.oxidation === 3 && movementOf(result) !== 0) problems.push(`${id}: statue stage not frozen`)
        }
    }
    checkAll(context.report, 'basket: every kind keeps age, name, oxidation and wax', total, problems)
}

const checkCycles = async (context: SelfTestContext, hand: TestHand): Promise<void> => {
    const state = { ...NAMED, baby: true }
    let chick = await spawnInSource(context.arena, GOLD_CHICKEN_ID, state)
    let cycles = 0
    let problem = ''
    while (cycles < CYCLES && !problem) {
        const result = await roundTrip(context, hand, chick, state)
        if (typeof result === 'string') problem = result
        else {
            chick = result
            cycles += 1
        }
    }
    context.report.check(`basket: ${CYCLES} cycles of a chick change nothing`, cycles === CYCLES, problem || `${cycles} of ${CYCLES}`)
}

const checkStack = async ({ player, report, arena }: SelfTestContext, hand: TestHand): Promise<void> => {
    const chicken = await spawnInSource(arena, COAL_CHICKEN_ID, NAMED)
    hand.hold(new ItemStack(ITEM_IDS.basket, 16))
    await system.waitTicks(UNLOCKED_TICKS)
    catchWith(player, chicken, hand.held())
    catchWith(player, chicken, hand.held())
    await system.waitTicks(2)
    const baskets = takeBaskets(hand.container)
    report.check(
        'basket: two catches in one tick spend one of 16 and give one basket',
        baskets.length === 1 && hand.held()?.amount === 15 && !chicken.isValid,
        `${baskets.length} filled, ${String(hand.held()?.amount)} empty left`,
    )
    const [lore] = baskets.map((basket) => basket.getRawLore().map(({ translate }) => translate))
    report.check(
        'basket: the lore is localized',
        lore?.join(' ') === 'oc.basket.adult',
        lore?.join(' ') ?? 'no basket',
    )
}

const checkFullInventory = async ({ player, report, arena }: SelfTestContext, hand: TestHand): Promise<void> => {
    const chicken = await spawnInSource(arena, COAL_CHICKEN_ID, NAMED)
    const { container } = hand
    hand.hold(new ItemStack(ITEM_IDS.basket, 16))
    const fillers = slotsOf(container).filter((slot) => !container.getItem(slot))
    try {
        fillers.forEach((slot) => container.setItem(slot, new ItemStack(FILLER, 64)))
        await system.waitTicks(UNLOCKED_TICKS)
        catchWith(player, chicken, hand.held())
        await system.waitTicks(2)
        const dropped = player.dimension
            .getEntities({ type: 'minecraft:item', location: player.location, maxDistance: 8 })
            .filter((entity) => entity.getComponent('minecraft:item')?.itemStack.typeId === COAL_BASKET_ID)
        dropped.forEach((entity) => entity.remove())
        report.check(
            'basket: a full inventory drops the filled basket',
            dropped.length === 1 && !chicken.isValid && hand.held()?.amount === 15,
            `${dropped.length} dropped at the player`,
        )
    } finally {
        fillers.forEach((slot) => container.setItem(slot, undefined))
        takeBaskets(container)
    }
}

const checkRefusals = async ({ player, report, arena }: SelfTestContext, hand: TestHand): Promise<void> => {
    arena.clear()
    const basket = new ItemStack(COAL_BASKET_ID)
    hand.hold(basket)
    await system.waitTicks(UNLOCKED_TICKS)
    arena.cell(TARGET).setType('minecraft:stone')
    release(player, arena.floor(TARGET), basket)
    const filledKept = hand.held()?.typeId === COAL_BASKET_ID
    await system.waitTicks(UNLOCKED_TICKS)
    release(player, arena.cell(TARGET), basket, Direction.East)
    await system.waitTicks(2)
    report.check(
        'basket: a filled cell and a wall keep the basket',
        filledKept && hand.held()?.typeId === COAL_BASKET_ID && arena.entitiesIn(TARGET).length === 0,
        `${String(hand.held()?.typeId)} in hand`,
    )

    arena.clear()
    hand.hold(new ItemStack(ITEM_IDS.basket))
    const vanilla = arena.dimension.spawnEntity(VANILLA_CHICKEN, arena.cell(SOURCE).bottomCenter())
    const cancelled = catchWith(player, vanilla, hand.held())
    await system.waitTicks(2)
    report.check(
        'basket: the vanilla chicken is left alone',
        !cancelled && vanilla.isValid && hand.held()?.typeId === ITEM_IDS.basket && takeBaskets(hand.container).length === 0,
        `cancelled ${String(cancelled)}`,
    )

    const leashed = spawnOreChicken(COAL_CHICKEN_ID, player.dimension, player.location, NAMED)
    try {
        await system.waitTicks(2)
        leashed.getComponent('minecraft:leashable')?.leashTo(player)
        const caught = catchWith(player, leashed, hand.held())
        report.check('basket: a leashed chicken is left to the lead', !caught, `cancelled ${String(caught)}`)
    } finally {
        leashed.remove()
    }
}

const checkWithoutData = async (context: SelfTestContext, hand: TestHand): Promise<void> => {
    const { player, report } = context
    const released = await releaseOne(context, hand, new ItemStack(COAL_BASKET_ID), COAL_CHICKEN_ID)
    report.check(
        'basket: a basket without data frees a plain adult',
        released !== undefined && isSameState(released, freshState()),
        released ? encodeChickenState(readChickenState(released)) : 'not released',
    )
    hand.hold()
    const { successCount } = player.runCommand(`give @s ${COAL_BASKET_ID}`)
    const given = takeBaskets(hand.container)
    report.check('basket: /give gives a filled basket', successCount === 1 && given.length === 1, `${successCount} players, ${given.length} basket`)
}

const checkWithGenes = async (context: SelfTestContext, hand: TestHand): Promise<void> => {
    const problems: string[] = []
    for (const baby of [false, true]) {
        const state = freshState({ baby, nameTag: NAME, oxidation: 2, waxed: true })
        const age = baby ? 'chick' : 'adult'
        const released = await releaseOne(context, hand, basketWithGenes('copper', state), COPPER_CHICKEN_ID)
        if (!released || !isSameState(released, state)) {
            problems.push(`${age}: ${released ? encodeChickenState(readChickenState(released)) : 'not released'}`)
            continue
        }
        hand.hold(new ItemStack(ITEM_IDS.basket))
        await system.waitTicks(UNLOCKED_TICKS)
        const [basket] = await catchOne(context.player, hand, released)
        const lore = basket?.getRawLore().map(({ translate }) => translate).join(' ')
        if (lore !== `oc.basket.${age} oc.basket.oxidation oc.basket.waxed`) problems.push(`${age}: caught again with ${String(lore)}`)
    }
    checkAll(context.report, 'basket: one saved with genes keeps age, name, oxidation and wax, and loses the genes line when caught again', 2, problems)
}

const checkPlaces = async (context: SelfTestContext, hand: TestHand): Promise<void> => {
    const { player, report, arena } = context
    const chicken = await spawnInSource(arena, GOLD_CHICKEN_ID, NAMED)
    const before = nearbyIds(player).filter((id) => id !== chicken.id)
    hand.hold(new ItemStack(ITEM_IDS.basket))
    await system.waitTicks(UNLOCKED_TICKS)
    catchWith(player, chicken, hand.held())
    await system.waitTicks(2)
    const caught = hand.held()
    report.check('basket: the last empty basket turns into the filled one in the same slot', caught?.typeId === filledBasketId('gold'), String(caught?.typeId))
    const extra = nearbyIds(player).filter((id) => !before.includes(id))
    report.check('basket: a catch leaves nothing on the ground', extra.length === 0, `${extra.length} new entities`)
    const [basket] = takeBaskets(hand.container)
    const released = basket && (await releaseOne(context, hand, basket, GOLD_CHICKEN_ID))
    const added = nearbyIds(player).filter((id) => !before.includes(id) && id !== released?.id)
    report.check('basket: a release puts only the chicken on the ground', released !== undefined && added.length === 0, `${added.length} other entities`)
}

const isEmerging = (chicken: Entity): boolean => chicken.getProperty(ENTITY_PROPERTY_IDS.emerging) === true

const checkEmerging = async (context: SelfTestContext, hand: TestHand): Promise<void> => {
    const problems: string[] = []
    for (const baby of [false, true]) {
        const age = baby ? 'chick' : 'adult'
        const chicken = await spawnInSource(context.arena, COAL_CHICKEN_ID, { ...NAMED, baby })
        hand.hold(new ItemStack(ITEM_IDS.basket))
        await system.waitTicks(UNLOCKED_TICKS)
        const [basket] = await catchOne(context.player, hand, chicken)
        const released = basket && (await releaseOne(context, hand, basket, COAL_CHICKEN_ID))
        if (!released) {
            problems.push(`${age}: not released`)
            continue
        }
        if (!isEmerging(released)) problems.push(`${age}: does not pop out`)
        await system.waitTicks(100)
        if (!released.isValid || isEmerging(released)) problems.push(`${age}: still popping out 5 seconds later`)
        else if (ageOf(released) !== (baby ? 'baby' : 'adult')) problems.push(`${age}: came out as ${ageOf(released)}`)
    }
    checkAll(context.report, 'basket: a released chicken pops out once', 2, problems)

    const saved = await spawnInSource(context.arena, COAL_CHICKEN_ID, NAMED)
    saved.setProperty(ENTITY_PROPERTY_IDS.emerging, true)
    await system.waitTicks(1)
    revealChicken(saved)
    await system.waitTicks(1)
    context.report.check('basket: a chicken saved while popping out settles on load', !isEmerging(saved), 'settled by the load handler')
}

const spawnOnGround = async (player: Player, spot: Vector3): Promise<Entity> => {
    const chicken = spawnOreChicken(COAL_CHICKEN_ID, player.dimension, spot, NAMED)
    await system.waitTicks(10)
    return chicken
}

const checkRealClick = async (player: Player, report: SelfTestContext['report'], hand: TestHand, chicken: Entity): Promise<void> => {
    hand.hold(new ItemStack(ITEM_IDS.basket))
    await system.waitTicks(UNLOCKED_TICKS)
    player.removeTag(HELPER_CLICK_TAG)
    await askHelper(player, 'click', { entityId: chicken.id })
    await system.waitTicks(2)
    if (!player.removeTag(HELPER_CLICK_TAG)) {
        report.info('basket: real click', `the simulated player's click raised no interact event: ${MANUAL_STEP}`)
        return
    }
    const baskets = takeBaskets(hand.container)
    report.check('basket: a real click catches', baskets.length === 1 && !chicken.isValid, `${baskets.length} filled basket`)
}

const checkRealUse = async (player: Player, report: SelfTestContext['report'], hand: TestHand, spot: Vector3): Promise<void> => {
    const nearby = (): Entity[] => player.dimension.getEntities({ type: COAL_CHICKEN_ID, location: spot, maxDistance: 4 })
    nearby().forEach((entity) => entity.remove())
    const chicken = await spawnOnGround(player, spot)
    hand.hold(new ItemStack(ITEM_IDS.basket))
    await system.waitTicks(UNLOCKED_TICKS)
    const [basket] = await catchOne(player, hand, chicken)
    if (!basket) {
        report.check('basket: a real use on the ground releases', false, 'no filled basket to use')
        return
    }
    const use = { slot: player.selectedSlotIndex, block: { x: Math.floor(spot.x), y: spot.y - 1, z: Math.floor(spot.z) } }
    hand.hold(basket)
    await askHelper(player, 'use', use)
    await system.waitTicks(2)
    report.check('basket: use right after a catch does not release', nearby().length === 0, `${nearby().length} chickens`)
    await system.waitTicks(UNLOCKED_TICKS)
    await askHelper(player, 'use', use)
    await system.waitTicks(3)
    const [released] = nearby()
    report.check(
        'basket: a real use on the ground releases',
        released !== undefined && isSameState(released, NAMED) && hand.held()?.typeId === ITEM_IDS.basket,
        released ? encodeChickenState(readChickenState(released)) : 'not released',
    )
    nearby().forEach((entity) => entity.remove())
}

const checkTwoPlayers = async (player: Player, report: SelfTestContext['report'], hand: TestHand, spot: Vector3): Promise<void> => {
    await askHelper(player, 'join', { location: player.location })
    const [second] = player.dimension.getPlayers({ name: SECOND_PLAYER })
    const container = second?.getComponent('minecraft:inventory')?.container
    if (!second || !container) {
        report.check('basket: two players clicking in one tick get one basket', false, 'the second player did not join')
        return
    }
    container.setItem(second.selectedSlotIndex, new ItemStack(ITEM_IDS.basket))
    const chicken = await spawnOnGround(player, spot)
    hand.hold(new ItemStack(ITEM_IDS.basket))
    await system.waitTicks(UNLOCKED_TICKS)
    catchWith(player, chicken, hand.held())
    catchWith(second, chicken, container.getItem(second.selectedSlotIndex))
    await system.waitTicks(3)
    const filled = [takeBaskets(hand.container).length, takeBaskets(container).length]
    report.check(
        'basket: two players clicking in one tick get one basket',
        filled[0] + filled[1] === 1 && !chicken.isValid,
        `${filled.join(' + ')} filled baskets`,
    )
}

const checkWithHelper = async ({ player, report }: SelfTestContext, hand: TestHand): Promise<void> => {
    if (!(await askHelper(player, 'ping'))) {
        report.info('basket: real clicks', `no simulated player helper: ${MANUAL_STEP}`)
        return
    }
    const { x, y, z } = player.location
    const spot: Vector3 = { x: Math.floor(x) + 2.5, y: Math.floor(y), z: Math.floor(z) + 0.5 }
    try {
        await checkRealClick(player, report, hand, await spawnOnGround(player, spot))
        await checkRealUse(player, report, hand, spot)
        await checkTwoPlayers(player, report, hand, spot)
    } finally {
        await askHelper(player, 'leave')
        player.dimension.getEntities({ type: COAL_CHICKEN_ID, location: spot, maxDistance: 4 }).forEach((entity) => entity.remove())
    }
}

export const basketSuite: SelfTestSuite = {
    name: 'basket',
    run: async (context) => {
        const { player, report, arena } = context
        await withTestHand(player, GameMode.Survival, async (hand) => {
            if (hand.container.emptySlotsCount < 2) throw new Error('Free two inventory slots and run again')
            await checkWithHelper(context, hand)
            await checkEveryKind(context, hand)
            await checkCycles(context, hand)
            await checkStack(context, hand)
            await checkFullInventory(context, hand)
            await checkRefusals(context, hand)
            await checkWithoutData(context, hand)
            await checkWithGenes(context, hand)
            await checkPlaces(context, hand)
            await checkEmerging(context, hand)
        })
        await withTestHand(player, GameMode.Creative, async (hand) => {
            const chicken = await spawnInSource(arena, COAL_CHICKEN_ID, NAMED)
            hand.hold(new ItemStack(ITEM_IDS.basket))
            await system.waitTicks(UNLOCKED_TICKS)
            catchWith(player, chicken, hand.held())
            await system.waitTicks(2)
            const emptyKept = hand.held()?.typeId === ITEM_IDS.basket && hand.held()?.amount === 1
            const baskets = takeBaskets(hand.container)
            report.check('basket: creative keeps the empty basket', emptyKept && baskets.length === 1, `${baskets.length} filled basket`)
            const [basket] = baskets
            if (!basket) return
            const released = await releaseOne(context, hand, basket, COAL_CHICKEN_ID)
            report.check(
                'basket: creative keeps the filled basket',
                released !== undefined && hand.held()?.typeId === COAL_BASKET_ID,
                String(hand.held()?.typeId),
            )
        })
    },
}
