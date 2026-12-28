import { BlockVolume, ItemStack, system, type Container, type Dimension, type Entity, type Player, type Vector3 } from '@minecraft/server'
import { oreChickenId } from '../../shared/identifiers'
import { BREEDING_RECIPES, type BreedingRecipe } from '../breeding/recipes'
import { convertChicken, ORE_CHICKENS_BY_ID, type ChickenKind } from '../chickens'
import { feedItemOf } from './SelfTestBreeding'
import { checkAll, hasFinalKind, isBaby, kindOf, lineageIn, spawnAdult, tally } from './SelfTestChecks'
import { askHelper } from './SelfTestHelper'
import type { SelfTestContext, SelfTestRecorder, SelfTestSuite } from './types'

type Parents = readonly [ChickenKind, ChickenKind]

interface Plan {
    readonly parents: Parents
    readonly pens: readonly number[]
    readonly quota: number
}

interface Pen {
    readonly index: number
    readonly plan: Plan
    spawnedTick: number
}

interface Collected {
    readonly births: ReadonlyMap<Plan, readonly string[]>
    readonly stalls: number
}

const COLUMNS = 8
const ROWS = 7
const PEN_PITCH = { x: 4, z: 3 } as const
const PEN_WIDTH = 2
const WALL_HEIGHT = 2
const FIELD_SIZE: Vector3 = { x: COLUMNS * PEN_PITCH.x + 1, y: WALL_HEIGHT, z: ROWS * PEN_PITCH.z + 1 }
const FIELD_OFFSET = { x: -16, z: -10 } as const
const AIR = 'minecraft:air'
const WALL = 'minecraft:glass'
const CLICK_TAG = 'bds_click'

const PENS_PER_CROSS = 4
const BIRTHS_PER_CROSS = 30
const RATE_DEVIATIONS = 4
const RATE_FALSE_FAILURE = 0.000064

const POLL_TICKS = 4
const SETTLE_TICKS = 20
const STALL_TICKS = 90 * 20
const CROSS_TICKS = 330 * 20
const SAME_TICKS = 60 * 20
const EAT_TICKS = 40 * 20
const NO_BIRTH_TICKS = 25 * 20
const TEMPLATE_WAIT_TICKS = 10 * 20
const PARTNER_TICKS = 20 * 20
const PROGRESS_TICKS = 30 * 20
const FOOD_REFILL = 16
const STACK = 64

const NO_RECIPE_PAIRS: readonly Parents[] = [
    ['wood', 'clay'],
    ['sand', 'ice'],
    ['slime', 'end'],
    ['coal', 'lapis'],
    ['iron', 'gold'],
    ['quartz', 'amethyst'],
    ['gunpowder', 'obsidian'],
    ['netherite', 'netherite'],
    ['netherite', 'diamond'],
]

const NEIGHBOURS: readonly { readonly pen: number; readonly kind: ChickenKind }[] = [
    { pen: 36, kind: 'stone' },
    { pen: 37, kind: 'wood' },
    { pen: 39, kind: 'stone' },
    { pen: 47, kind: 'wood' },
]

const isSterile = (kind: ChickenKind): boolean => ORE_CHICKENS_BY_ID.get(oreChickenId(kind))?.sterile === true

const templateOf = (): string => {
    const item = ORE_CHICKENS_BY_ID.get(oreChickenId('netherite'))?.conversion?.item
    if (!item) throw new Error('The netherite chicken has no conversion in the catalog')
    return item
}

class Field {
    constructor(
        private readonly dimension: Dimension,
        private readonly origin: Vector3,
    ) {}

    isFree(): boolean {
        return !this.dimension.containsBlock(this.volume(), { excludeTypes: [AIR] })
    }

    build(): void {
        this.dimension.fillBlocks(this.volume(), WALL)
        Array.from({ length: COLUMNS * ROWS }, (_, index) => this.corner(index)).forEach((corner) =>
            this.dimension.fillBlocks(new BlockVolume(corner, { x: corner.x + PEN_WIDTH - 1, y: corner.y + WALL_HEIGHT - 1, z: corner.z }), AIR),
        )
    }

    destroy(): void {
        this.clear()
        this.dimension.fillBlocks(this.volume(), AIR)
    }

    spawn(index: number, side: number, kind: ChickenKind): Entity {
        return spawnAdult(oreChickenId(kind), this.dimension, this.spot(index, side))
    }

    spawnPair(index: number, [first, second]: Parents): void {
        this.spawn(index, 0, first)
        this.spawn(index, 1, second)
    }

    spot(index: number, side: number): Vector3 {
        const { x, y, z } = this.corner(index)
        return { x: x + side + 0.5, y, z: z + 0.5 }
    }

    chickens(): Entity[] {
        return this.entities().filter(({ typeId }) => ORE_CHICKENS_BY_ID.has(typeId))
    }

    chickensByPen(): Map<number, Entity[]> {
        return this.chickens().reduce((pens, chicken) => {
            const column = Math.floor((chicken.location.x - this.origin.x - 1) / PEN_PITCH.x)
            const row = Math.floor((chicken.location.z - this.origin.z - 1) / PEN_PITCH.z)
            const index = row * COLUMNS + column
            return pens.set(index, [...(pens.get(index) ?? []), chicken])
        }, new Map<number, Entity[]>())
    }

    clear(): void {
        this.entities().forEach((entity) => entity.remove())
    }

    private entities(): Entity[] {
        return this.dimension.getEntities({
            location: this.origin,
            volume: { ...FIELD_SIZE, y: WALL_HEIGHT + 2 },
            excludeTypes: ['minecraft:player'],
        })
    }

    private corner(index: number): Vector3 {
        return {
            x: this.origin.x + 1 + PEN_PITCH.x * (index % COLUMNS),
            y: this.origin.y,
            z: this.origin.z + 1 + PEN_PITCH.z * Math.floor(index / COLUMNS),
        }
    }

    private volume(): BlockVolume {
        const { x, y, z } = this.origin
        return new BlockVolume(this.origin, { x: x + FIELD_SIZE.x - 1, y: y + FIELD_SIZE.y - 1, z: z + FIELD_SIZE.z - 1 })
    }
}

const inventoryOf = (player: Player): Container => {
    const container = player.getComponent('minecraft:inventory')?.container
    if (!container) throw new Error('The player has no inventory')
    return container
}

const amountOf = (container: Container, typeId: string): number =>
    Array.from({ length: container.size }, (_, slot) => container.getItem(slot))
        .filter((item) => item?.typeId === typeId)
        .reduce((total, item) => total + (item?.amount ?? 0), 0)

const refill = (container: Container, foods: readonly string[]): void => {
    foods.filter((food) => amountOf(container, food) < FOOD_REFILL).forEach((food) => container.addItem(new ItemStack(food, STACK)))
}

const foodsOf = (kinds: readonly ChickenKind[]): string[] => [...new Set(kinds.map(feedItemOf))]

const collectBirths = async (
    report: SelfTestRecorder,
    label: string,
    field: Field,
    container: Container,
    plans: readonly Plan[],
    limit: number,
): Promise<Collected> => {
    const births = new Map<Plan, string[]>(plans.map((plan) => [plan, []]))
    const bornOf = (plan: Plan): string[] => births.get(plan) ?? []
    const foods = foodsOf(plans.flatMap(({ parents }) => parents))
    const seen = new Map<string, number>()
    const open = new Set<Pen>(plans.flatMap((plan) => plan.pens.map((index) => ({ index, plan, spawnedTick: system.currentTick }))))
    const deadline = system.currentTick + limit
    let nextProgress = system.currentTick + PROGRESS_TICKS
    let stalls = 0
    const restart = (pen: Pen, chickens: readonly Entity[]): void => {
        chickens.filter(({ isValid }) => isValid).forEach((chicken) => chicken.remove())
        if (bornOf(pen.plan).length >= pen.plan.quota) {
            open.delete(pen)
            return
        }
        pen.spawnedTick = system.currentTick
        field.spawnPair(pen.index, pen.plan.parents)
    }
    refill(container, foods)
    open.forEach(({ index, plan }) => field.spawnPair(index, plan.parents))
    while (open.size > 0 && system.currentTick < deadline) {
        await system.waitTicks(POLL_TICKS)
        refill(container, foods)
        const inPens = field.chickensByPen()
        open.forEach((pen) => {
            const chickens = inPens.get(pen.index) ?? []
            const baby = chickens.find((chicken) => isBaby(chicken) && hasFinalKind(chicken))
            if (baby) {
                const since = seen.get(baby.id) ?? system.currentTick
                seen.set(baby.id, since)
                if (system.currentTick - since < SETTLE_TICKS) return
                const born = bornOf(pen.plan)
                if (born.length < pen.plan.quota) born.push(kindOf(baby))
                restart(pen, chickens)
            } else if (system.currentTick - pen.spawnedTick > STALL_TICKS) {
                stalls += 1
                report.info(`${label}: stalled pen`, `${pen.plan.parents.join(' x ')}: ${chickens.map((chicken) => `${kindOf(chicken)}${isBaby(chicken) ? ` baby lineage ${String(lineageIn(chicken))}` : ''}`).join(', ')}`)
                restart(pen, chickens)
            }
        })
        if (system.currentTick >= nextProgress) {
            nextProgress += PROGRESS_TICKS
            report.info(`${label}: progress`, `${[...births.values()].flat().length} of ${plans.reduce((total, { quota }) => total + quota, 0)} births`)
        }
    }
    field.clear()
    return { births, stalls }
}

const checkNoRecipe = async (report: SelfTestRecorder, field: Field, container: Container): Promise<void> => {
    const chickens = [
        ...NO_RECIPE_PAIRS.flatMap((parents, pair) => parents.map((kind, side) => ({ pen: pair * 2, side, kind }))),
        ...NEIGHBOURS.map(({ pen, kind }) => ({ pen, side: 0, kind })),
    ]
    const foods = foodsOf(chickens.map(({ kind }) => kind))
    container.clearAll()
    refill(container, foods)
    const before = new Map(foods.map((food) => [food, amountOf(container, food)]))
    const expected = tally(chickens.filter(({ kind }) => !isSterile(kind)).map(({ kind }) => feedItemOf(kind)).sort())
    const eaten = (): string =>
        tally(foods.flatMap((food) => Array.from({ length: (before.get(food) ?? 0) - amountOf(container, food) }, () => food)).sort())
    chickens.forEach(({ pen, side, kind }) => field.spawn(pen, side, kind))
    let babies = 0
    const countBabies = (): void => {
        babies = Math.max(babies, field.chickens().filter(isBaby).length)
    }
    const eatDeadline = system.currentTick + EAT_TICKS
    while (eaten() !== expected && system.currentTick < eatDeadline) await system.waitTicks(POLL_TICKS)
    const deadline = system.currentTick + NO_BIRTH_TICKS
    while (system.currentTick < deadline) {
        await system.waitTicks(SETTLE_TICKS)
        countBabies()
    }
    report.check('crosses: every fertile chicken of the pairs without a recipe ate, netherite ate nothing', eaten() === expected, eaten())
    report.check(
        'crosses: no recipe, netherite and neighbour pens do not breed',
        babies === 0,
        `${babies} babies from ${NO_RECIPE_PAIRS.map((parents) => parents.join(' x ')).join(', ')} and stone beside wood`,
    )
    field.clear()
}

const checkSameSpecies = async (report: SelfTestRecorder, field: Field, container: Container): Promise<void> => {
    const kinds = [...ORE_CHICKENS_BY_ID.values()].filter(({ sterile }) => !sterile).map(({ kind }) => kind)
    const plans = kinds.map((kind, index): Plan => ({ parents: [kind, kind], pens: [index * 2], quota: 1 }))
    container.clearAll()
    const { births } = await collectBirths(report, 'crosses: same species', field, container, plans, SAME_TICKS)
    checkAll(
        report,
        'crosses: a species with itself gives itself',
        plans.length,
        plans
            .filter((plan) => births.get(plan)?.[0] !== plan.parents[0])
            .map((plan) => `${plan.parents[0]} gave ${births.get(plan)?.[0] ?? 'nothing'}`),
    )
}

const falseFailureBound = (): number =>
    BREEDING_RECIPES.reduce(
        (bound, { chance }) => bound + (1 - chance) ** BIRTHS_PER_CROSS + 2 * (1 - (1 - chance) / 2) ** BIRTHS_PER_CROSS,
        RATE_FALSE_FAILURE,
    )

const checkCross = (report: SelfTestRecorder, { parents, result }: BreedingRecipe, kinds: readonly string[]): void => {
    const species = [result, ...parents]
    report.check(
        `crosses: ${parents.join(' x ')} gives ${result} and both parents`,
        kinds.length === BIRTHS_PER_CROSS && species.every((kind) => kinds.includes(kind)) && kinds.every((kind) => species.some((one) => one === kind)),
        `${kinds.length} of ${BIRTHS_PER_CROSS} births: ${tally([...kinds].sort())}`,
    )
}

const checkCrosses = async (report: SelfTestRecorder, field: Field, container: Container): Promise<void> => {
    const crosses = BREEDING_RECIPES.map((recipe, cross) => ({
        recipe,
        plan: {
            parents: recipe.parents,
            pens: Array.from({ length: PENS_PER_CROSS }, (_, pen) => cross * PENS_PER_CROSS + pen),
            quota: BIRTHS_PER_CROSS,
        },
    }))
    container.clearAll()
    const started = system.currentTick
    const { births, stalls } = await collectBirths(report, 'crosses', field, container, crosses.map(({ plan }) => plan), CROSS_TICKS)
    crosses.forEach(({ recipe, plan }) => checkCross(report, recipe, births.get(plan) ?? []))
    const all = [...births.values()].flat()
    const mean = crosses.reduce((sum, { recipe, plan }) => sum + recipe.chance * (births.get(plan)?.length ?? 0), 0)
    const variance = crosses.reduce((sum, { recipe, plan }) => sum + recipe.chance * (1 - recipe.chance) * (births.get(plan)?.length ?? 0), 0)
    const margin = RATE_DEVIATIONS * Math.sqrt(variance)
    const fresh = crosses.reduce((sum, { recipe, plan }) => sum + (births.get(plan)?.filter((kind) => kind === recipe.result).length ?? 0), 0)
    report.check(
        'crosses: pooled rate of new species',
        all.length > 0 && Math.abs(fresh - mean) <= margin,
        `${fresh} of ${all.length} (${((100 * fresh) / Math.max(all.length, 1)).toFixed(1)} %), expected ${Math.ceil(mean - margin)} to ${Math.floor(mean + margin)}`,
    )
    report.info(
        'crosses: statistics',
        `false failure chance of the random checks ${falseFailureBound().toFixed(5)}, ${stalls} stalled pens, ${Math.round((system.currentTick - started) / 20)} s`,
    )
}

const checkTemplate = async ({ player, report }: SelfTestContext, field: Field, container: Container): Promise<void> => {
    const diamond = feedItemOf('diamond')
    const template = templateOf()
    const netheriteId = oreChickenId('netherite')
    const holdOnly = (item: ItemStack): void => {
        container.clearAll()
        container.setItem(0, item)
        player.selectedSlotIndex = 0
    }
    const waitFor = async (done: () => boolean, limit: number): Promise<boolean> => {
        const deadline = system.currentTick + limit
        while (!done() && system.currentTick < deadline) await system.waitTicks(POLL_TICKS)
        return done()
    }
    const babies = (): number => field.chickens().filter(isBaby).length

    holdOnly(new ItemStack(diamond))
    field.spawn(0, 0, 'diamond')
    const partnerAte = await waitFor(() => amountOf(container, diamond) === 0, EAT_TICKS)
    holdOnly(new ItemStack(template, 2))
    const target = field.spawn(0, 1, 'diamond')
    await system.waitTicks(SETTLE_TICKS)
    player.removeTag(CLICK_TAG)
    player.teleport(field.spot(0, 0))
    await askHelper(player, 'click', { entityId: target.id })
    await system.waitTicks(TEMPLATE_WAIT_TICKS)
    const raised = player.removeTag(CLICK_TAG)
    const born = babies()
    report.check(
        'crosses: a template click on a diamond chicken beside a fed one starts no love',
        partnerAte && born === 0,
        `partner ate ${String(partnerAte)}, ${born} babies, interact event ${raised ? 'raised' : 'not raised by the simulated player'}`,
    )
    if (target.isValid) {
        holdOnly(new ItemStack(diamond))
        const bred = await waitFor(() => babies() > 0, PARTNER_TICKS)
        report.check('crosses: the same pair breeds once both have a diamond', bred, `${babies()} babies`)
    }
    field.clear()

    const chicken = field.spawn(0, 0, 'diamond')
    await system.waitTicks(SETTLE_TICKS)
    holdOnly(new ItemStack(template, 2))
    player.teleport(field.spot(0, 1))
    await askHelper(player, 'click', { entityId: chicken.id })
    await system.waitTicks(SETTLE_TICKS)
    const byClick = !chicken.isValid
    if (!byClick) {
        report.info('crosses: template by a real click', 'the simulated click raises no interact event; the script handler is called with the event it would get')
        convertChicken({ cancel: false, player, target: chicken, itemStack: container.getItem(0) })
        await system.waitTicks(SETTLE_TICKS)
    }
    const [converted, ...others] = field.chickens()
    report.check(
        'crosses: the diamond chicken given a template becomes netherite',
        converted?.typeId === netheriteId && others.length === 0 && amountOf(container, template) === 1,
        `${converted ? kindOf(converted) : 'nothing'} by ${byClick ? 'the real click' : 'the handler'}, ${amountOf(container, template)} of 2 templates left`,
    )
    field.clear()
}

const run = async (context: SelfTestContext): Promise<void> => {
    const { player, report } = context
    if (!(await askHelper(player, 'ping'))) {
        report.check('crosses: the test server helper feeds the chickens', false, 'no answer: run this suite with bds-test')
        return
    }
    const home = player.location
    const field = new Field(player.dimension, {
        x: Math.floor(home.x) + FIELD_OFFSET.x,
        y: Math.floor(home.y),
        z: Math.floor(home.z) + FIELD_OFFSET.z,
    })
    if (!field.isFree()) {
        report.check('crosses: room for the pens', false, 'stand in a flat open place and run again')
        return
    }
    const container = inventoryOf(player)
    const saved = Array.from({ length: container.size }, (_, slot) => container.getItem(slot))
    try {
        field.build()
        field.clear()
        await checkNoRecipe(report, field, container)
        await checkSameSpecies(report, field, container)
        await checkTemplate(context, field, container)
        await checkCrosses(report, field, container)
    } finally {
        field.destroy()
        saved.forEach((item, slot) => container.setItem(slot, item))
        player.teleport(home)
    }
}

export const crossesSuite: SelfTestSuite = { name: 'crosses', run }
