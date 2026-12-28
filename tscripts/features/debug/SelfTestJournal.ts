import { BlockVolume, ItemStack, system, type Entity, type Player, type Vector3 } from '@minecraft/server'
import {
    COOP_ID,
    ENTITY_EVENT_IDS,
    filledBasketId,
    GUIDE_GIVEN_PROPERTY_ID,
    ITEM_IDS,
    JOURNAL_PROPERTY_ID,
    oreChickenId,
} from '../../shared/identifiers'
import { catchWithBasket, fillBasket } from '../basket'
import { ORE_CHICKENS_BY_ID, type ChickenKind } from '../chickens'
import { decodeJournal, encodeJournal, giveGuideOnce, Journal, welcomePlayer } from '../journal'
import { feedItemOf } from './SelfTestBreeding'
import { freshState, hasFinalKind, isBaby, lineageOf, setLineage, spawnAdult, tally, kindOf } from './SelfTestChecks'
import { CELL_COUNT, type SelfTestArena } from './SelfTestArena'
import { withTestHand, type TestHand } from './SelfTestHand'
import { askHelper } from './SelfTestHelper'
import { checkBook } from './SelfTestJournalBook'
import { booksOf, forget, inventory, joinSecond, keepingJournal, knownOf, slotsWith } from './SelfTestJournalRig'
import type { SelfTestContext, SelfTestSuite } from './types'

const KINDS: readonly ChickenKind[] = [...ORE_CHICKENS_BY_ID.values()].map(({ kind }) => kind)
const EVENT_TICKS = 5
const UNLOCKED_TICKS = 12
const BIRTH_TICKS = 30
const DRAWN_CHICKS = 24
const FEED_LIMIT = 2400
const POLL_TICKS = 10
const FAR = 40
const WORLD_LIMIT = 32767
const CORRUPT: readonly unknown[] = [undefined, 7, true, '', 'x', '{', 'null', '[]', '{"v":2,"s":["coal"]}', '{"v":1,"s":"coal"}', '{"v":1}']

const releaseSpot = ({ location: { x, y, z } }: Player): Vector3 => ({ x: Math.floor(x) + 2, y: Math.floor(y) - 1, z: Math.floor(z) })

const checkWelcome = async ({ player, report }: SelfTestContext): Promise<void> => {
    const container = inventory(player)
    report.check(
        'journal: joining gave exactly one book',
        booksOf(player) === 1 && player.getDynamicProperty(GUIDE_GIVEN_PROPERTY_ID) === true,
        `${booksOf(player)} books, given ${String(player.getDynamicProperty(GUIDE_GIVEN_PROPERTY_ID))}`,
    )
    welcomePlayer({ player, initialSpawn: true })
    report.check('journal: joining again gives no second book', booksOf(player) === 1, `${booksOf(player)} books`)
    player.setDynamicProperty(GUIDE_GIVEN_PROPERTY_ID, undefined)
    welcomePlayer({ player, initialSpawn: false })
    report.check('journal: a respawn gives nothing', booksOf(player) === 1, `${booksOf(player)} books`)

    const fillers = Array.from({ length: container.size }, (_, slot) => slot).filter((slot) => !container.getItem(slot))
    try {
        fillers.forEach((slot) => container.setItem(slot, new ItemStack('minecraft:dirt', 64)))
        giveGuideOnce(player)
        await system.waitTicks(2)
        const dropped = player.dimension
            .getEntities({ type: 'minecraft:item', location: player.location, maxDistance: 6 })
            .filter((entity) => entity.getComponent('minecraft:item')?.itemStack.typeId === ITEM_IDS.journal)
        dropped.forEach((entity) => entity.remove())
        report.check('journal: a full inventory drops the book at the feet', dropped.length === 1, `${dropped.length} dropped`)
    } finally {
        fillers.forEach((slot) => container.setItem(slot, undefined))
    }
}

const checkSaved = ({ player, report }: SelfTestContext): void => {
    const broken = CORRUPT.filter((saved) => decodeJournal(saved, KINDS).size !== 0)
    report.check('journal: corrupt data reads as nothing discovered', broken.length === 0, `${CORRUPT.length - broken.length} of ${CORRUPT.length}`)
    const mixed = [...decodeJournal('{"v":1,"s":["coal","dragon",3,"coal"]}', KINDS)]
    report.check('journal: unknown and repeated entries are dropped', mixed.join() === 'coal', mixed.join() || 'nothing')

    forget(player)
    const journal = new Journal(player)
    journal.discover('coal')
    journal.discover('stone')
    journal.discover('coal')
    report.check('journal: saved on the player and read back', knownOf(player) === 'coal,stone', String(player.getDynamicProperty(JOURNAL_PROPERTY_ID)))
    player.setDynamicProperty(JOURNAL_PROPERTY_ID, '{"v":1,"s":')
    new Journal(player).discover('wood')
    report.check('journal: a corrupt record is replaced by the next discovery', knownOf(player) === 'wood', knownOf(player))
    const full = encodeJournal(new Set(KINDS)).length
    report.check('journal: every species fits the property limit', full < WORLD_LIMIT, `${full} of ${WORLD_LIMIT} characters`)
}

const checkBaskets = async ({ player, report, arena }: SelfTestContext, hand: TestHand): Promise<void> => {
    arena.clear()
    const chicken = spawnAdult(oreChickenId('coal'), arena.dimension, arena.cell(0).bottomCenter())
    hand.hold(new ItemStack(ITEM_IDS.basket))
    await system.waitTicks(UNLOCKED_TICKS)
    forget(player)
    catchWithBasket(player, chicken)
    await system.waitTicks(EVENT_TICKS)
    report.check('journal: catching with a basket discovers the species', knownOf(player) === 'coal', knownOf(player))
    slotsWith(hand.container, filledBasketId('coal')).forEach((slot) => hand.container.setItem(slot, undefined))
    await system.waitTicks(EVENT_TICKS)

    hand.hold(undefined)
    const cell = arena.cell(1)
    cell.setType(COOP_ID)
    const coop = cell.getComponent('minecraft:inventory')?.container
    if (!coop) throw new Error('The coop has no container')
    forget(player)
    coop.setItem(3, fillBasket(filledBasketId('gold'), freshState()))
    coop.moveItem(3, player.selectedSlotIndex, hand.container)
    await system.waitTicks(EVENT_TICKS)
    report.check('journal: taking a filled basket out of a machine discovers the species', knownOf(player) === 'gold', knownOf(player))
    hand.hold(undefined)
    cell.setType('minecraft:air')

    const spot = releaseSpot(player)
    const basket = fillBasket(filledBasketId('diamond'), freshState())
    hand.hold(basket)
    await system.waitTicks(UNLOCKED_TICKS)
    forget(player)
    const used = await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: spot })
    await system.waitTicks(EVENT_TICKS)
    const released = player.dimension.getEntities({ type: oreChickenId('diamond'), location: player.location, maxDistance: 6 })
    if (used) {
        report.check(
            'journal: releasing from a basket discovers the species',
            released.length === 1 && knownOf(player) === 'diamond',
            `${released.length} released, ${knownOf(player)}`,
        )
    } else report.info('journal: release', 'no simulated player helper: release a basket and open the book')
    released.forEach((entity) => entity.remove())
}

const chickensIn = (arena: SelfTestArena): Entity[] =>
    Array.from({ length: CELL_COUNT }, (_, index) => arena.entitiesIn(index))
        .flat()
        .filter(({ typeId }) => ORE_CHICKENS_BY_ID.has(typeId))

const hatchCoal = async (arena: SelfTestArena, count: number): Promise<Entity[]> => {
    arena.clear()
    const parents = Array.from({ length: count }, (_, index) => spawnAdult(oreChickenId('coal'), arena.dimension, arena.cell(index).bottomCenter()))
    await system.waitTicks(1)
    parents.forEach((parent, index) => setLineage(parent, lineageOf(oreChickenId(index % 2 ? 'stone' : 'wood'))))
    await system.waitTicks(2)
    parents.forEach((parent) => parent.triggerEvent(ENTITY_EVENT_IDS.born))
    await system.waitTicks(BIRTH_TICKS)
    return chickensIn(arena)
}

const checkFed = async ({ player, report }: SelfTestContext, hand: TestHand): Promise<void> => {
    if (!(await askHelper(player, 'ping'))) {
        report.info('journal: fed pair', 'no simulated player helper: breed two chickens and open the book')
        return
    }
    const home = player.location
    const base = { x: Math.floor(home.x) + 4, y: Math.floor(home.y), z: Math.floor(home.z) + 4 }
    const walls = new BlockVolume(base, { x: base.x + 3, y: base.y + 1, z: base.z + 3 })
    const floorSpace = new BlockVolume({ x: base.x + 1, y: base.y, z: base.z + 1 }, { x: base.x + 2, y: base.y + 1, z: base.z + 2 })
    const center = { x: base.x + 2, y: base.y, z: base.z + 2 }
    const near = (): Entity[] => player.dimension.getEntities({ location: center, maxDistance: 4, families: ['chicken'] })
    player.dimension.fillBlocks(walls, 'minecraft:glass')
    player.dimension.fillBlocks(floorSpace, 'minecraft:air')
    try {
        forget(player)
        for (const dx of [1.5, 2.5]) spawnAdult(oreChickenId('coal'), player.dimension, { x: base.x + dx, y: base.y, z: base.z + 2 })
        hand.hold(new ItemStack(feedItemOf('coal'), 2))
        const start = system.currentTick
        while (!knownOf(player).includes('coal') && system.currentTick - start < FEED_LIMIT) await system.waitTicks(POLL_TICKS)
        const chicks = near().filter(isBaby)
        report.check(
            'journal: feeding a pair discovers the chick',
            chicks.length > 0 && knownOf(player) === 'coal',
            `${chicks.length} chicks, ${knownOf(player)} after ${system.currentTick - start} ticks`,
        )
    } finally {
        near().forEach((entity) => entity.remove())
        player.dimension.fillBlocks(walls, 'minecraft:air')
        player.teleport(home)
        hand.hold(undefined)
    }
}

const checkBirths = async (context: SelfTestContext, second: Player): Promise<void> => {
    const { player, report, arena } = context
    const home = second.location
    const far = { x: player.location.x + FAR, y: player.location.y, z: player.location.z }
    second.teleport(far)
    forget(player)
    forget(second)
    const born = await hatchCoal(arena, DRAWN_CHICKS)
    const kinds = [...new Set(born.filter(hasFinalKind).map(kindOf))].sort().join(',')
    report.check('journal: births discover the species born, also after a transformation', kinds === 'coal,stone,wood' && knownOf(player) === kinds, `born ${tally(born.map(kindOf))}, known ${knownOf(player)}`)
    report.check('journal: a player farther than 16 blocks gets nothing', knownOf(second) === 'nothing', knownOf(second))

    second.teleport(arena.cell(CELL_COUNT - 1).bottomCenter())
    forget(player)
    arena.clear()
    second.teleport(arena.cell(CELL_COUNT - 1).bottomCenter())
    const chick = spawnAdult(oreChickenId('iron'), arena.dimension, arena.cell(CELL_COUNT - 2).bottomCenter())
    await system.waitTicks(2)
    chick.triggerEvent(ENTITY_EVENT_IDS.born)
    await system.waitTicks(BIRTH_TICKS)
    report.check(
        'journal: only the nearest player gets a birth',
        knownOf(second) === 'iron' && knownOf(player) === 'nothing',
        `near ${knownOf(second)}, farther ${knownOf(player)}`,
    )

    forget(player)
    forget(second)
    second.teleport(far)
    arena.clear()
    await system.waitTicks(2)
    spawnAdult(oreChickenId('iron'), arena.dimension, arena.cell(0).bottomCenter())
    await system.waitTicks(BIRTH_TICKS)
    report.check('journal: a spawned chicken that was not born discovers nothing', knownOf(player) === 'nothing', knownOf(player))
    second.teleport(home)
}

const checkTwoPlayers = async (context: SelfTestContext): Promise<void> => {
    const { player, report } = context
    const second = await joinSecond(player)
    if (!second) {
        report.info('journal: two players', 'no simulated player helper: join with a second player')
        return
    }
    try {
        await system.waitTicks(EVENT_TICKS)
        report.check('journal: the second player got one book on joining', booksOf(second) === 1, `${booksOf(second)} books`)
        forget(player)
        forget(second)
        const container = inventory(second)
        const slot = container.size - 1
        container.setItem(slot, fillBasket(filledBasketId('lapis'), freshState()))
        await system.waitTicks(EVENT_TICKS)
        new Journal(player).discover('sand')
        report.check('journal: two players keep their own discoveries', knownOf(second) === 'lapis' && knownOf(player) === 'sand', `first ${knownOf(player)}, second ${knownOf(second)}`)
        container.setItem(slot, undefined)
        await checkBirths(context, second)
    } finally {
        await askHelper(player, 'leave')
    }
}

export const journalSuite: SelfTestSuite = {
    name: 'journal',
    run: async (context) => {
        const { player } = context
        await keepingJournal(player, async () => {
            await checkWelcome(context)
            checkSaved(context)
            await withTestHand(player, player.getGameMode(), async (hand) => {
                await checkBaskets(context, hand)
                await checkFed(context, hand)
            })
            await checkTwoPlayers(context)
            await checkBook(context)
        })
    },
}
