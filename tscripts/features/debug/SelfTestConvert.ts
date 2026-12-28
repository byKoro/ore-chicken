import { GameMode, ItemStack, system, type Entity, type Player } from '@minecraft/server'
import { ENTITY_EVENT_IDS, oreChickenId } from '../../shared/identifiers'
import { convertChicken, ORE_CHICKENS_BY_ID } from '../chickens'
import { ageOf, failedNames, hasFinalKind, isBaby } from './SelfTestChecks'
import { withTestHand, type TestHand } from './SelfTestHand'
import type { SelfTestArena } from './SelfTestArena'
import type { SelfTestContext, SelfTestSuite } from './types'

const NAME = 'Self-test'
const HELD_AMOUNT = 2
const VANILLA_CHICKEN = 'minecraft:chicken'
const DIAMOND_ID = oreChickenId('diamond')
const NETHERITE_ID = oreChickenId('netherite')
const ORE_BLOCKS = [
    'minecraft:coal_block',
    'minecraft:copper_block',
    'minecraft:iron_block',
    'minecraft:gold_block',
    'minecraft:diamond_block',
    'minecraft:netherite_block',
] as const

const click = (player: Player, target: Entity, itemStack?: ItemStack): boolean => {
    const event = { cancel: false, player, target, itemStack }
    convertChicken(event)
    return event.cancel
}

const templateOf = (): string => {
    const item = ORE_CHICKENS_BY_ID.get(NETHERITE_ID)?.conversion?.item
    if (!item) throw new Error(`${NETHERITE_ID} has no conversion in the catalog`)
    return item
}

const spawnSource = (arena: SelfTestArena, typeId: string, baby: boolean): Entity => {
    arena.clear()
    const source = arena.dimension.spawnEntity(typeId, arena.cell(0).bottomCenter(), {
        spawnEvent: baby ? ENTITY_EVENT_IDS.born : ENTITY_EVENT_IDS.growUp,
    })
    source.nameTag = NAME
    return source
}

const convertDiamond = async ({ player, report, arena }: SelfTestContext, hand: TestHand, baby: boolean): Promise<void> => {
    const source = spawnSource(arena, DIAMOND_ID, baby)
    await system.waitTicks(20)
    const wasBaby = isBaby(source)
    hand.hold(new ItemStack(templateOf(), HELD_AMOUNT))
    const cancelled = click(player, source, hand.held())
    await system.waitTicks(4)

    const [chicken, ...others] = arena.entitiesIn(0)
    const problems = failedNames({
        'the click is taken': cancelled,
        'one netherite chicken is left': chicken?.typeId === NETHERITE_ID && others.length === 0,
        'the age is kept': wasBaby === baby && chicken !== undefined && ageOf(chicken) === (baby ? 'baby' : 'adult'),
        'the name is kept': chicken?.nameTag === NAME,
        'it has the netherite lineage': chicken !== undefined && hasFinalKind(chicken),
        'one item is used': hand.held()?.amount === HELD_AMOUNT - 1,
    })
    report.check(
        `convert: ${baby ? 'baby' : 'adult'} diamond becomes netherite`,
        problems.length === 0,
        problems.join('; ') || 'age, name and lineage as expected',
    )
}

const checkIgnored = async (
    { player, report, arena }: SelfTestContext,
    hand: TestHand,
    name: string,
    typeId: string,
    items: readonly string[],
): Promise<void> => {
    const chicken = spawnSource(arena, typeId, false)
    await system.waitTicks(2)
    const taken: string[] = []
    for (const item of items) {
        hand.hold(new ItemStack(item))
        if (click(player, chicken, hand.held())) taken.push(item)
        await system.waitTicks(2)
    }
    report.check(name, taken.length === 0 && chicken.isValid && arena.entitiesIn(0).length === 1, `clicks taken: ${taken.join(', ') || 'none'}`)
}

export const convertSuite: SelfTestSuite = {
    name: 'convert',
    run: async (context) => {
        const { player, report, arena } = context
        await withTestHand(player, GameMode.Survival, async (hand) => {
            await convertDiamond(context, hand, false)
            await convertDiamond(context, hand, true)
            await checkIgnored(context, hand, 'convert: an ore block on a vanilla chicken does nothing', VANILLA_CHICKEN, ORE_BLOCKS)
            await checkIgnored(context, hand, 'convert: the template on a vanilla chicken does nothing', VANILLA_CHICKEN, [templateOf()])
            await checkIgnored(context, hand, 'convert: another item on a diamond chicken does nothing', DIAMOND_ID, ['minecraft:stick'])
        })
        await withTestHand(player, GameMode.Creative, async (hand) => {
            const chicken = spawnSource(arena, DIAMOND_ID, false)
            await system.waitTicks(2)
            hand.hold(new ItemStack(templateOf(), HELD_AMOUNT))
            click(player, chicken, hand.held())
            await system.waitTicks(3)
            report.check(
                'convert: creative spends nothing',
                !chicken.isValid && hand.held()?.amount === HELD_AMOUNT,
                `${String(hand.held()?.amount)} of ${HELD_AMOUNT} left`,
            )
        })
    },
}
