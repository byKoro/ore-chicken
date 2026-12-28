import { GameMode, system, type Block } from '@minecraft/server'
import { BREEDING_CHAMBER_ID, filledBasketId, gaugeId, ITEM_IDS, nestChickId, oreChickenId } from '../../shared/identifiers'
import { BREEDING_RECIPES, offspringOf } from '../breeding'
import { ORE_CHICKENS_BY_ID, type ChickenKind, type OreChicken } from '../chickens'
import { BREEDING_CHAMBER, machineTime } from '../machines'
import { checkAll, tally } from './SelfTestChecks'
import { reset, type CoopContext } from './SelfTestCoopContext'
import { amountAt, containerOf, propertiesOf, setState, stateOf, typeAt, withScreens } from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'
import { withTestHand } from './SelfTestHand'
import { basketWith, census, censusText, clearDrops, describe, itemAt, placeFacing, put, roomSuite, stack, until } from './SelfTestFlowRig'

const { parents: PARENTS, feed: FEED, baskets: BASKETS, outputs: OUTPUTS, upgrade: UPGRADE, offspring: OFFSPRING, retired: RETIRED } = BREEDING_CHAMBER.slots
const [OUTPUT] = OUTPUTS
const CROSS_FATE = 0.1
const PARENT_FATES = [0.5, 0.9] as const
const DIRT = 'minecraft:dirt'
const DRAWS = 1000
const ROUNDS = 40
const PROMISE_ROUNDS = 5
const CROSS_SPOTS = BREEDING_RECIPES.map((_, index) => ({ x: index % 7, z: 3 + 2 * Math.floor(index / 7) }))

const speciesOf = (kind: ChickenKind): OreChicken => {
    const species = ORE_CHICKENS_BY_ID.get(oreChickenId(kind))
    if (!species) throw new Error(`${kind} is not in the catalog`)
    return species
}

const place = (block: Block): Block => placeFacing(block, BREEDING_CHAMBER_ID)

interface Setup {
    readonly kinds: readonly [ChickenKind, ChickenKind]
    readonly seeds?: number
    readonly baskets?: number
}

const load = (block: Block, { kinds, seeds = 16, baskets = 8 }: Setup): Block => {
    kinds.forEach((kind, side) => put(block, PARENTS[side], basketWith(kind, { nameTag: `P${side}` })))
    put(block, FEED, seeds > 0 ? stack(BREEDING_CHAMBER.feedId, seeds) : undefined)
    put(block, BASKETS, baskets > 0 ? stack(ITEM_IDS.basket, baskets) : undefined)
    return block
}

const working = (block: Block): Promise<boolean> => until(() => stateOf(block).status === 'working', 60)

const advance = (block: Block, left: number): void => setState(block, { progress: BREEDING_CHAMBER.cycleTicks - left, updatedAt: machineTime() })

const childrenOf = (block: Block): string[] => OUTPUTS.map((slot) => describe(itemAt(block, slot))).filter((text) => text !== 'empty')

const supplies = (block: Block): string => [FEED, BASKETS].map((slot) => amountAt(block, slot)).join('/')

const parentsOf = (block: Block): string => PARENTS.map((slot) => describe(itemAt(block, slot))).join(' | ')

const checkDraws = ({ report }: CoopContext): void => {
    const [first, second] = [speciesOf('stone'), speciesOf('wood')]
    const drawn = Array.from({ length: DRAWS }, () => offspringOf(first, second, Math.random()))
    const count = (species: ChickenKind): number => drawn.filter((kind) => kind === species).length
    const band = (rate: number): readonly [number, number] => {
        const spread = 4 * Math.sqrt(DRAWS * rate * (1 - rate))
        return [Math.floor(DRAWS * rate - spread), Math.ceil(DRAWS * rate + spread)]
    }
    const inBand = (value: number, rate: number): boolean => value >= band(rate)[0] && value <= band(rate)[1]
    const coal = count('coal')
    const stone = count('stone')
    const wood = count('wood')
    report.check(
        `chamber: ${DRAWS} draws of stone x wood give coal 40 % and the parents the rest`,
        inBand(coal, 0.4) && inBand(stone, 0.3) && inBand(wood, 0.3) && coal + stone + wood === DRAWS,
        `coal ${coal} (band ${band(0.4).join('-')}), stone ${stone}, wood ${wood} (band ${band(0.3).join('-')})`,
    )
    const forced = BREEDING_RECIPES.filter(({ parents: [a, b], result }) => {
        const [first, second] = [speciesOf(a), speciesOf(b)]
        const swapped = [CROSS_FATE, ...PARENT_FATES].some((fate) => offspringOf(first, second, fate) !== offspringOf(second, first, fate))
        return swapped || offspringOf(first, second, CROSS_FATE) !== result || PARENT_FATES.map((fate) => offspringOf(first, second, fate)).join() !== [a, b].join()
    })
    checkAll(report, 'chamber: every cross gives its species or a parent, the same in either slot order', BREEDING_RECIPES.length, forced.map(({ result }) => result))
}

const checkCycle = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = load(place(room.block(2, 3)), { kinds: ['gold', 'gold'], seeds: 6, baskets: 3 })
    const parents = parentsOf(block)
    await working(block)
    advance(block, 100)
    await system.waitTicks(60)
    const early = `${supplies(block)} ${childrenOf(block).length}`
    await until(() => childrenOf(block).length === 1, 100)
    const child = childrenOf(block)[0] ?? 'none'
    report.check(
        'chamber: after 1200 ticks two seeds and one basket give one chick of the same species',
        BREEDING_CHAMBER.cycleTicks === 1200 && early === '6/3 0' && supplies(block) === '4/2' && child === `${filledBasketId('gold')}  chick ox0 lore1`,
        `before ${early}, after ${supplies(block)}, ${child}`,
    )
    report.check('chamber: the parents stay as they were and the saved state is small', parentsOf(block) === parents && propertiesOf(block).totalByteCount() < 1024, `${parentsOf(block)}, ${propertiesOf(block).totalByteCount()} bytes`)
}

const checkCrosses = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const chambers = BREEDING_RECIPES.map((recipe, index) => ({
        recipe,
        seen: [] as string[],
        block: load(place(room.block(CROSS_SPOTS[index].x, CROSS_SPOTS[index].z)), { kinds: recipe.parents, seeds: 64, baskets: 16 }),
    }))
    const waiting = (): typeof chambers => chambers.filter(({ recipe, seen }) => !seen.includes(filledBasketId(recipe.result)))
    let rounds = 0
    let births = 0
    await withScreens(context.player, chambers.map(({ block }) => block), async () => {
        await system.waitTicks(30)
        while (waiting().length > 0 && rounds < ROUNDS) {
            const open = waiting()
            open.forEach(({ block }) => {
                put(block, BASKETS, stack(ITEM_IDS.basket, 16))
                put(block, FEED, stack(BREEDING_CHAMBER.feedId, 64))
                advance(block, 0)
            })
            await until(() => open.every(({ block }) => childrenOf(block).length > 0), 60)
            open.forEach(({ block, seen }) =>
                OUTPUTS.forEach((slot) => {
                    const child = itemAt(block, slot)
                    if (!child) return
                    seen.push(child.typeId)
                    births++
                    put(block, slot)
                }),
            )
            rounds++
        }
    })
    const problems = chambers.flatMap(({ recipe: { parents, result }, seen }) => {
        const allowed = [result, ...parents].map(filledBasketId)
        const good = seen.includes(filledBasketId(result)) && seen.every((id) => allowed.includes(id))
        return good ? [] : [`${parents.join(' x ')}: ${tally(seen)}`]
    })
    checkAll(report, 'chamber: all 14 crosses give their species in real chambers', chambers.length, problems)
    report.info('chamber: crosses', `${births} chicks in ${rounds} rounds`)
}

const checkCannot = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const pairs: readonly (readonly [ChickenKind, ChickenKind])[] = [
        ['netherite', 'netherite'],
        ['netherite', 'diamond'],
        ['gold', 'iron'],
        ['wood', 'clay'],
    ]
    const blocks = pairs.map((kinds, index) => load(place(room.block(1 + 2 * index, 3)), { kinds }))
    await withScreens(context.player, blocks, async () => {
        await system.waitTicks(40)
        blocks.forEach((block) => advance(block, 0))
        await system.waitTicks(30)
    })
    const problems = pairs.filter((_, index) => childrenOf(blocks[index]).length > 0 || supplies(blocks[index]) !== '16/8' || typeAt(blocks[index], OFFSPRING) !== 'empty' || stateOf(blocks[index]).status !== 'idle')
    checkAll(report, 'chamber: a pair that cannot breed does nothing and shows no chicken', pairs.length, problems.map((kinds) => kinds.join(' x ')))
}

const checkMissing = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    const [wrong, bare, hungry] = [1, 3, 5].map((x) => load(place(room.block(x, 3)), { kinds: ['stone', 'wood'] }))
    put(wrong, FEED, stack('minecraft:wheat', 4))
    put(bare, BASKETS)
    put(hungry, FEED, stack(BREEDING_CHAMBER.feedId, 1))
    await system.waitTicks(60)
    report.check(
        'chamber: wrong food, no basket or a single seed does nothing',
        [wrong, bare, hungry].every((block) => stateOf(block).status === 'idle' && childrenOf(block).length === 0) && supplies(wrong) === '0/8' && supplies(bare) === '16/0' && supplies(hungry) === '1/8',
        [wrong, bare, hungry].map((block) => `${stateOf(block).status} ${supplies(block)}`).join(', '),
    )
    player.getComponent('minecraft:inventory')?.container.clearAll()
}

const picture = (block: Block): string => typeAt(block, OFFSPRING)

const checkPreview = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = place(room.block(2, 3))
    const shown: string[] = []
    const look = async (): Promise<void> => {
        await system.waitTicks(25)
        shown.push(picture(block))
    }
    await withScreens(context.player, [block], async () => {
        put(block, PARENTS[0], basketWith('stone'))
        await look()
        put(block, PARENTS[1], basketWith('wood'))
        await look()
        const fate = stateOf(block).fate
        setState(block, { fate: CROSS_FATE })
        await look()
        put(block, PARENTS[1], basketWith('stone'))
        await look()
        put(block, PARENTS[1])
        await look()
        put(block, PARENTS[0], basketWith('wood'))
        put(block, PARENTS[1], basketWith('stone'))
        await look()
        const [alone, first, ...rest] = shown
        const possible = (['coal', 'stone', 'wood'] as const).map(nestChickId)
        const wanted = [nestChickId('coal'), nestChickId('stone'), 'empty', nestChickId('coal')]
        report.check(
            'chamber: the picture is a chick, needs both parents, no seeds, and changing baskets draws nothing again',
            alone === 'empty' && possible.includes(first) && fate !== undefined && rest.join() === wanted.join() && stateOf(block).fate === CROSS_FATE,
            shown.join(' '),
        )
    })
}

const checkPromise = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const blocks = CROSS_SPOTS.map(({ x, z }) => load(place(room.block(x, z)), { kinds: ['stone', 'wood'], seeds: 64, baskets: 16 }))
    const problems: string[] = []
    const seen: string[] = []
    let redrawn = 0
    await withScreens(context.player, blocks, async () => {
        await system.waitTicks(30)
        for (let round = 0; round < PROMISE_ROUNDS; round++) {
            const promised = blocks.map(picture)
            const fates = blocks.map((block) => stateOf(block).fate)
            blocks.forEach((block) => advance(block, 0))
            await until(() => blocks.every((block) => typeAt(block, OUTPUT) !== 'empty'), 60)
            blocks.forEach((block, index) => {
                const born = typeAt(block, OUTPUT)
                const kind = (['coal', 'stone', 'wood'] as const).find((option) => filledBasketId(option) === born)
                if (!kind || nestChickId(kind) !== promised[index]) problems.push(`${promised[index]} gave ${born}`)
                if (stateOf(block).fate !== fates[index]) redrawn++
                seen.push(born)
                put(block, OUTPUT)
            })
            await system.waitTicks(25)
        }
    })
    report.check('chamber: the chick is always the one of the picture, and every birth draws the next', problems.length === 0 && redrawn === seen.length, problems.join('; ') || `${tally(seen)}, ${redrawn} drawn again`)
}

const checkHearts = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = load(place(room.block(2, 3)), { kinds: ['stone', 'stone'] })
    const [{ slot }] = BREEDING_CHAMBER.gauges
    await withScreens(context.player, [block], async () => {
        await working(block)
        const steps: string[] = []
        for (const part of [0, 0.49, 0.98]) {
            advance(block, Math.round(BREEDING_CHAMBER.cycleTicks * (1 - part)))
            await system.waitTicks(15)
            steps.push(typeAt(block, slot))
        }
        advance(block, 0)
        await until(() => typeAt(block, OUTPUT) !== 'empty', 60)
        await system.waitTicks(15)
        steps.push(typeAt(block, slot))
        report.check('chamber: the hearts fill step by step and are grey again after a birth', steps.join() === [0, 21, 42, 0].map((step) => gaugeId('heart', step)).join(), steps.join(' '))
    })
}

const checkOlder = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    const block = load(place(room.block(2, 3)), { kinds: ['stone', 'wood'], seeds: 4, baskets: 2 })
    const [food, fuel, ...births] = RETIRED
    put(block, food, stack(BREEDING_CHAMBER.feedId, 9))
    put(block, fuel, stack(DIRT, 3))
    births.forEach((slot, index) => put(block, slot, basketWith('coal', { baby: true, nameTag: `Old${index}` })))
    put(block, OFFSPRING, stack(gaugeId('arrow', 0)))
    await system.waitTicks(30)
    const found = censusText(census([], player, block))
    report.check(
        'chamber: what an older chamber held in the slots that are gone goes to the player, a gauge vanishes',
        RETIRED.every((slot) => typeAt(block, slot) === 'empty') &&
            picture(block).startsWith(nestChickId('')) &&
            supplies(block) === '4/2' &&
            [`${BREEDING_CHAMBER.feedId}=9`, `${DIRT}=3`, 'Old0 chick', 'Old1 chick'].every((part) => found.includes(part)) &&
            !found.includes('gauge'),
        `${found}; ${picture(block)}`,
    )
    player.getComponent('minecraft:inventory')?.container.clearAll()
}

const checkRestart = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = load(place(room.block(2, 3)), { kinds: ['stone', 'stone'] })
    await withScreens(context.player, [block], async () => {
        await working(block)
        advance(block, BREEDING_CHAMBER.cycleTicks / 2)
        await system.waitTicks(30)
        const kept = stateOf(block).progress
        put(block, PARENTS[0], basketWith('wood'))
        await system.waitTicks(30)
        report.check('chamber: a parent of another species starts a new cycle', kept >= BREEDING_CHAMBER.cycleTicks / 2 && stateOf(block).progress < 100, `${kept} then ${stateOf(block).progress}`)
    })
}

const checkStrays = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    const block = place(room.block(2, 3))
    put(block, PARENTS[0], basketWith('stone', { baby: true, nameTag: 'Young' }))
    put(block, PARENTS[1], stack(DIRT, 1))
    put(block, FEED, stack(DIRT, 2))
    put(block, BASKETS, stack(DIRT, 3))
    put(block, OFFSPRING, stack(DIRT, 4))
    put(block, UPGRADE, stack(DIRT, 5))
    await system.waitTicks(30)
    const found = censusText(census([], player, block))
    report.check(
        'chamber: a chick as parent and foreign items go back to the player',
        containerOf(block).emptySlotsCount === BREEDING_CHAMBER.slotCount - BREEDING_CHAMBER.gauges.length && found.includes('Young chick') && found.includes(`${DIRT}=15`),
        found,
    )
    player.getComponent('minecraft:inventory')?.container.clearAll()
}

const checkFull = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const block = load(place(room.block(2, 3)), { kinds: ['stone', 'stone'] })
    OUTPUTS.forEach((slot) => put(block, slot, stack(DIRT, 64)))
    await withScreens(context.player, [block], async () => {
        await working(block)
        advance(block, 0)
        await system.waitTicks(80)
        const held = `${stateOf(block).status} ${supplies(block)}`
        put(block, OUTPUT)
        await until(() => typeAt(block, OUTPUT) === filledBasketId('stone'), 40)
        report.check('chamber: a full output uses nothing, then the chick comes at once', held === 'full 16/8' && supplies(block) === '14/7', `${held}, then ${supplies(block)}`)
    })
}

const checkCatchUp = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const rich = load(place(room.block(2, 3)), { kinds: ['stone', 'stone'] })
    const poor = load(place(room.block(4, 3)), { kinds: ['stone', 'stone'], seeds: 3, baskets: 2 })
    await withScreens(context.player, [rich, poor], async () => {
        await working(rich)
        await working(poor)
        for (const block of [rich, poor]) setState(block, { progress: 0, updatedAt: machineTime() - 1000000 })
        await system.waitTicks(20)
    })
    report.check(
        'chamber: catch-up gives one chick and waits, or stops without seeds',
        childrenOf(rich).length === 1 && supplies(rich) === '14/7' && stateOf(rich).status === 'full' && childrenOf(poor).length === 1 && supplies(poor) === '1/1' && stateOf(poor).status === 'idle',
        `${childrenOf(rich).length} with ${supplies(rich)} left, ${childrenOf(poor).length} with ${supplies(poor)} left`,
    )
}

const checkBreak = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    const block = load(place(room.block(4, 4)), { kinds: ['stone', 'wood'] })
    await working(block)
    advance(block, BREEDING_CHAMBER.cycleTicks / 2)
    await system.waitTicks(30)
    clearDrops(block)
    const before = censusText(census([block], player, block))
    let after = ''
    const count = (): void => {
        after = censusText(census([], player, block))
    }
    const real = await askHelper(player, 'ping')
    if (real) {
        const { x, y, z } = room.block(4, 2).bottomCenter()
        player.teleport({ x, y, z }, { facingLocation: block.center() })
        await system.waitTicks(5)
        await withTestHand(player, GameMode.Survival, async () => {
            await askHelper(player, 'break', { location: block.location })
            await system.waitTicks(30)
            count()
        })
    } else {
        block.dimension.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`)
        await system.waitTicks(30)
        count()
    }
    const own = `${BREEDING_CHAMBER_ID}=1`
    report.check(
        'chamber: broken half way it loses nothing',
        block.typeId === 'minecraft:air' && after.split(', ').filter((entry) => entry !== own).join(', ') === before,
        `before ${before}; after ${after}`,
    )
    player.getComponent('minecraft:inventory')?.container.clearAll()
    clearDrops(block)
    await reset(context)
}

export const chamberSuite = roomSuite('chamber', [
    checkDraws,
    checkCycle,
    checkCrosses,
    checkCannot,
    checkMissing,
    checkPreview,
    checkPromise,
    checkHearts,
    checkOlder,
    checkRestart,
    checkStrays,
    checkFull,
    checkCatchUp,
    checkBreak,
])
