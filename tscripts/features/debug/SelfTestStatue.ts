import { BlockPermutation, Direction, GameMode, ItemStack, system, type Block, type Player } from '@minecraft/server'
import { COPPER_CHICKEN_ID, STATUE_STAGES, STATUE_STATE_IDS, statueId, type StatueStage } from '../../shared/identifiers'
import { readChickenState } from '../chickens'
import { copperStatue } from '../copper'
import { ageOf, checkAll } from './SelfTestChecks'
import { withTestHand, type TestHand } from './SelfTestHand'
import type { SelfTestContext, SelfTestSuite } from './types'

const DIRECTIONS = ['north', 'south', 'east', 'west'] as const
const POSES = [0, 1, 2, 3] as const
const AXE = 'minecraft:iron_axe'
const HONEYCOMB = 'minecraft:honeycomb'
const MAX_RANDOM_TICKS = 200
const NO_PARAMS = { params: {} }

const statue = (stage: StatueStage, waxed = false, pose = 0, direction = 'north'): BlockPermutation =>
    BlockPermutation.resolve<string>(statueId(stage), {
        [STATUE_STATE_IDS.pose]: pose,
        [STATUE_STATE_IDS.wax]: waxed,
        'minecraft:cardinal_direction': direction,
    })

const poseOf = (block: Block): unknown => block.permutation.getAllStates()[STATUE_STATE_IDS.pose]
const isWaxed = (permutation: BlockPermutation): boolean => permutation.getAllStates()[STATUE_STATE_IDS.wax] === true
const damageOf = (item?: ItemStack): number | undefined => item?.getComponent('minecraft:durability')?.damage

const use = (player: Player, block: Block): void =>
    copperStatue.onPlayerInteract?.({ block, dimension: block.dimension, face: Direction.Up, player }, NO_PARAMS)

const checkPermutations = ({ report, arena }: SelfTestContext): void => {
    const block = arena.cell(0)
    const permutations = STATUE_STAGES.flatMap((stage) =>
        [false, true].flatMap((waxed) => POSES.flatMap((pose) => DIRECTIONS.map((direction) => statue(stage, waxed, pose, direction)))),
    )
    const wrong = permutations.filter((permutation) => {
        block.setPermutation(permutation)
        return !block.permutation.matches(permutation.type.id, permutation.getAllStates())
    })
    checkAll(report, 'statue: every state resolves and places', permutations.length, wrong.map(({ type }) => type.id))
}

const checkPoses = ({ player, report, arena }: SelfTestContext, hand: TestHand): void => {
    const block = arena.cell(0)
    block.setPermutation(statue('exposed'))
    hand.hold()
    const seen = POSES.map(() => {
        use(player, block)
        return poseOf(block)
    })
    report.check('statue: an empty hand cycles the pose', seen.join() === '1,2,3,0', seen.join(', '))
}

const checkTools = async ({ player, report, arena }: SelfTestContext, hand: TestHand): Promise<void> => {
    const block = arena.cell(0)
    block.setPermutation(statue('exposed'))
    hand.hold(new ItemStack(HONEYCOMB, 3))
    use(player, block)
    use(player, block)
    report.check(
        'statue: honeycomb waxes once',
        isWaxed(block.permutation) && hand.held()?.amount === 2,
        `waxed ${isWaxed(block.permutation)}, ${String(hand.held()?.amount)} of 3 left`,
    )

    hand.hold(new ItemStack(AXE))
    use(player, block)
    report.check('statue: the axe removes the wax first', !isWaxed(block.permutation) && block.typeId === statueId('exposed'), block.typeId)
    use(player, block)
    report.check('statue: then one stage', block.typeId === statueId('unoxidized'), block.typeId)
    use(player, block)
    await system.waitTicks(3)
    const chickens = arena.entitiesIn(0, COPPER_CHICKEN_ID)
    report.check(
        'statue: then it frees a clean adult chicken',
        block.isAir && chickens.length === 1 && ageOf(chickens[0]) === 'adult' && readChickenState(chickens[0]).oxidation === 0,
        `${block.typeId}, ${chickens.length} chicken`,
    )
    report.check('statue: each axe use wears it by 1', damageOf(hand.held()) === 3, `damage ${String(damageOf(hand.held()))}`)

    const worn = new ItemStack(AXE)
    const durability = worn.getComponent('minecraft:durability')
    if (durability) durability.damage = durability.maxDurability - 1
    block.setPermutation(statue('oxidized'))
    hand.hold(worn)
    use(player, block)
    report.check('statue: the last use breaks the axe', hand.held() === undefined, hand.held()?.typeId ?? 'empty hand')
}

const checkRandomTicks = ({ report, arena }: SelfTestContext): void => {
    const block = arena.cell(0)
    const tick = (): void => copperStatue.onRandomTick?.({ block, dimension: block.dimension }, NO_PARAMS)

    block.setPermutation(statue('unoxidized', true))
    Array.from({ length: MAX_RANDOM_TICKS }).forEach(tick)
    report.check('statue: a waxed statue does not oxidize', block.typeId === statueId('unoxidized'), block.typeId)

    block.setPermutation(statue('unoxidized', false, 2, 'west'))
    let ticks = 0
    while (block.typeId === statueId('unoxidized') && ticks < MAX_RANDOM_TICKS) {
        tick()
        ticks += 1
    }
    report.check(
        'statue: an unwaxed one gains a stage and keeps pose and direction',
        block.permutation.matches(statueId('exposed'), statue('exposed', false, 2, 'west').getAllStates()),
        `${block.typeId} after ${ticks} random ticks`,
    )
}

const checkWaxMemory = ({ player, report, arena }: SelfTestContext): void => {
    const block = arena.cell(0)
    const { dimension } = block
    const place = (stage: StatueStage): boolean => {
        const event = { block, dimension, face: Direction.Up, player, cancel: false, permutationToPlace: statue(stage) }
        copperStatue.beforeOnPlayerPlace?.(event, NO_PARAMS)
        return isWaxed(event.permutationToPlace)
    }
    copperStatue.onPlayerBreak?.({ block, dimension, player, brokenBlockPermutation: statue('exposed', true) }, NO_PARAMS)
    const placed = [place('oxidized'), place('exposed'), place('exposed')]
    report.check('statue: wax returns once, on the same stage', placed.join() === 'false,true,false', placed.join(', '))
}

export const statueSuite: SelfTestSuite = {
    name: 'statue',
    run: async (context) => {
        const { player, report, arena } = context
        checkPermutations(context)
        checkRandomTicks(context)
        checkWaxMemory(context)
        await withTestHand(player, GameMode.Survival, async (hand) => {
            checkPoses(context, hand)
            await checkTools(context, hand)
        })
        await withTestHand(player, GameMode.Creative, async (hand) => {
            const block = arena.cell(0)
            block.setPermutation(statue('exposed'))
            hand.hold(new ItemStack(HONEYCOMB))
            use(player, block)
            const honeycombLeft = hand.held()?.amount
            hand.hold(new ItemStack(AXE))
            use(player, block)
            report.check(
                'statue: creative spends nothing',
                honeycombLeft === 1 && damageOf(hand.held()) === 0,
                `honeycomb ${String(honeycombLeft)}, axe damage ${String(damageOf(hand.held()))}`,
            )
        })
    },
}
