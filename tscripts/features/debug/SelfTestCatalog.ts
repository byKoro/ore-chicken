import { BlockTypes, EntityTypes, ItemTypes } from '@minecraft/server'
import { BREEDING_CHAMBER_ID, EGGSHELL_ID, filledBasketId, INCUBATOR_ID, HATCHER_ID, ITEM_IDS, mineralEggId, STATUE_STAGES, statueId } from '../../shared/identifiers'
import { BREEDING_RECIPES } from '../breeding/recipes'
import { ORE_CHICKENS_BY_ID, type ChickenKind } from '../chickens'
import { checkAll } from './SelfTestChecks'
import type { SelfTestRecorder, SelfTestSuite } from './types'

const SPECIES_COUNT = 23
const WILD_KINDS: readonly ChickenKind[] = ['clay', 'wood', 'stone', 'sand', 'ice', 'slime', 'magma', 'end']
const TEMPLATE_KIND: ChickenKind = 'netherite'
const PLAN_LINEAGES: Readonly<Record<ChickenKind, number>> = {
    wood: 1,
    stone: 2,
    coal: 3,
    clay: 4,
    sand: 5,
    ice: 6,
    slime: 7,
    magma: 8,
    end: 9,
    copper: 10,
    lapis: 11,
    quartz: 12,
    iron: 13,
    redstone: 14,
    amethyst: 15,
    gold: 16,
    emerald: 17,
    diamond: 18,
    gunpowder: 19,
    obsidian: 20,
    glowstone: 21,
    experience: 22,
    netherite: 23,
}

const repeated = (values: readonly string[]): string[] => values.filter((value, index) => values.indexOf(value) !== index)

const reachableKinds = (): ReadonlySet<ChickenKind> => {
    const chickens = [...ORE_CHICKENS_BY_ID.values()]
    const reached = new Set(WILD_KINDS)
    let previousSize = 0
    while (reached.size > previousSize) {
        previousSize = reached.size
        BREEDING_RECIPES.filter(({ parents }) => parents.every((parent) => reached.has(parent))).forEach(({ result }) => reached.add(result))
        chickens
            .filter(({ conversion }) => [...reached].some((kind) => ORE_CHICKENS_BY_ID.get(conversion?.source ?? '')?.kind === kind))
            .forEach(({ kind }) => reached.add(kind))
    }
    return reached
}

const checkTree = (report: SelfTestRecorder): void => {
    const chickens = [...ORE_CHICKENS_BY_ID.values()]
    const lineages = chickens.map(({ lineage }) => String(lineage))
    report.check(
        `catalog: ${SPECIES_COUNT} species`,
        chickens.length === SPECIES_COUNT,
        `${chickens.length} species`,
    )
    checkAll(report, 'catalog: no lineage repeats', lineages.length, repeated(lineages))
    checkAll(
        report,
        'catalog: lineage numbers match the plan',
        chickens.length,
        chickens.filter(({ kind, lineage }) => PLAN_LINEAGES[kind] !== lineage).map(({ kind, lineage }) => `${kind} has ${lineage}`),
    )
    const parents = new Set(BREEDING_RECIPES.flatMap((recipe) => recipe.parents))
    checkAll(
        report,
        'catalog: every crossing parent breeds and has food',
        parents.size,
        chickens.filter(({ kind, sterile, feedItems }) => parents.has(kind) && (sterile === true || feedItems.length === 0)).map(({ kind }) => kind),
    )
    checkAll(
        report,
        'catalog: no parent pair repeats',
        BREEDING_RECIPES.length,
        repeated(BREEDING_RECIPES.map(({ parents }) => [...parents].sort().join(' + '))),
    )
    const crossed = chickens.filter(({ kind }) => !WILD_KINDS.includes(kind) && kind !== TEMPLATE_KIND)
    checkAll(
        report,
        'catalog: every bred species comes from exactly one cross',
        crossed.length,
        crossed.filter(({ kind }) => BREEDING_RECIPES.filter(({ result }) => result === kind).length !== 1).map(({ kind }) => kind),
    )
    const reached = reachableKinds()
    checkAll(
        report,
        'catalog: every species is reachable from the wild ones',
        chickens.length,
        chickens.filter(({ kind }) => !reached.has(kind)).map(({ kind }) => kind),
    )
}

export const catalogSuite: SelfTestSuite = {
    name: 'catalog',
    run: async ({ report }) => {
        const entries = [...ORE_CHICKENS_BY_ID]
        const statues = STATUE_STAGES.map(statueId)
        const entities = new Set(entries.flatMap(([id, { conversion }]) => (conversion ? [id, conversion.source] : [id])))
        const items = new Set([
            ...Object.values(ITEM_IDS),
            ...entries.map(([, { kind }]) => filledBasketId(kind)),
            ...statues,
            EGGSHELL_ID,
            HATCHER_ID,
            INCUBATOR_ID,
            BREEDING_CHAMBER_ID,
            ...entries.map(([, { kind }]) => mineralEggId(kind)),
            ...entries.flatMap(([id, { conversion, feedItems, temptItems = [] }]) => [
                `${id}_spawn_egg`,
                ...(conversion ? [conversion.item] : []),
                ...feedItems,
                ...temptItems,
            ]),
        ])
        checkAll(report, 'catalog: entity ids exist', entities.size, [...entities].filter((id) => !EntityTypes.get(id)))
        const blocks = [...statues, HATCHER_ID, INCUBATOR_ID, BREEDING_CHAMBER_ID]
        checkAll(report, 'catalog: block ids exist', blocks.length, blocks.filter((id) => !BlockTypes.get(id)))
        checkAll(report, 'catalog: item ids exist', items.size, [...items].filter((id) => !ItemTypes.get(id)))
        checkTree(report)
    },
}
