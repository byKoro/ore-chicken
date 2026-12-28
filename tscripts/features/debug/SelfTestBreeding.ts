import { ItemStack, system, type Dimension, type Entity, type Vector3 } from '@minecraft/server'
import { oreChickenId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { checkAll, hasFinalKind, isBaby, kindOf, lineageIn, spawnAdult, tally } from './SelfTestChecks'
import { giveItems } from './SelfTestHand'
import type { SelfTestContext, SelfTestRecorder, SelfTestSuite } from './types'

const NEAR_DISTANCE = 32
const POLL_TICKS = 20
const SETTLE_TICKS = 20
const MAX_ROUND_SECONDS = 240

interface Round {
    readonly name: string
    readonly parents: readonly { readonly kind: string; readonly count: number }[]
    readonly feedCount: number
    readonly wanted: number
    readonly expected: readonly (readonly string[])[]
}

const ROUNDS: readonly Round[] = [
    {
        name: 'stone with wood',
        parents: [
            { kind: 'stone', count: 10 },
            { kind: 'wood', count: 10 },
        ],
        feedCount: 64,
        wanted: 10,
        expected: [['coal'], ['stone', 'wood']],
    },
    { name: 'coal with coal', parents: [{ kind: 'coal', count: 4 }], feedCount: 8, wanted: 2, expected: [['coal']] },
    { name: 'stone with stone', parents: [{ kind: 'stone', count: 4 }], feedCount: 8, wanted: 2, expected: [['stone']] },
]

const oreChickensNear = (dimension: Dimension, location: Vector3): Entity[] =>
    dimension
        .getEntities({ location, maxDistance: NEAR_DISTANCE, excludeTypes: ['minecraft:player', 'minecraft:item', 'minecraft:xp_orb'] })
        .filter(({ typeId }) => ORE_CHICKENS_BY_ID.has(typeId))

export const feedItemOf = (kind: string): string => {
    const id = oreChickenId(kind)
    const item = ORE_CHICKENS_BY_ID.get(id)?.feedItems[0]
    if (!item) throw new Error(`${id} has no feed item in the catalog`)
    return item
}

const hasEveryGroup = ({ expected }: Round, kinds: readonly string[]): boolean =>
    expected.every((group) => group.some((kind) => kinds.includes(kind)))

const waitForBabies = async (report: SelfTestRecorder, round: Round, babies: () => Entity[]): Promise<void> => {
    const { name, wanted } = round
    const deadline = system.currentTick + MAX_ROUND_SECONDS * 20
    let kinds: string[] = []
    while ((kinds.length < wanted || !hasEveryGroup(round, kinds)) && system.currentTick < deadline) {
        await system.waitTicks(POLL_TICKS)
        const born = babies().filter(hasFinalKind).map(kindOf)
        if (born.length !== kinds.length) report.info(`breeding: ${name}`, `${born.length} of ${wanted} babies: ${tally(born)}`)
        kinds = born
    }
    await system.waitTicks(SETTLE_TICKS)
}

const checkBabies = (report: SelfTestRecorder, round: Round, babies: readonly Entity[]): void => {
    const { name, wanted, expected } = round
    const label = `breeding: ${name}`
    if (!report.check(`${label}, babies are born`, babies.length > 0, `${babies.length} of ${wanted}`)) return
    const kinds = babies.map(kindOf)
    const allowed = expected.flat()
    report.check(
        `${label}, babies are ${expected.map((group) => group.join(' or ')).join(' and ')}`,
        kinds.every((kind) => allowed.includes(kind)) && hasEveryGroup(round, kinds),
        tally(kinds),
    )
    checkAll(
        report,
        `${label}, babies have the lineage of their kind`,
        babies.length,
        babies
            .filter((baby) => !hasFinalKind(baby))
            .map((baby) => `${kindOf(baby)} has ${String(lineageIn(baby))}`),
    )
}

const playRound = async ({ player, report }: SelfTestContext, round: Round): Promise<void> => {
    const { dimension, location } = player
    const before = new Set(oreChickensNear(dimension, location).map(({ id }) => id))
    const babies = (): Entity[] => oreChickensNear(dimension, location).filter((chicken) => !before.has(chicken.id) && isBaby(chicken))
    const parents: Entity[] = []
    try {
        round.parents.forEach(({ kind, count }) => {
            Array.from({ length: count }).forEach(() => parents.push(spawnAdult(oreChickenId(kind), dimension, location)))
        })
        const feed = feedItemOf(round.parents[0].kind)
        giveItems(player, [new ItemStack(feed, round.feedCount)])
        report.info(
            `breeding: ${round.name}`,
            `this suite needs your hands: feed the chickens at this spot with ${feed}, alternating the kinds, until ${round.wanted} babies are born and the next step shows; the same chicken eats again after 60 s (limit ${MAX_ROUND_SECONDS} s)`,
        )
        await waitForBabies(report, round, babies)
        checkBabies(report, round, babies())
    } finally {
        parents.filter(({ isValid }) => isValid).forEach((parent) => parent.remove())
        babies().forEach((baby) => baby.remove())
    }
}

export const breedingSuite: SelfTestSuite = {
    name: 'breeding',
    run: async (context) => {
        for (const round of ROUNDS) await playRound(context, round)
    },
}
