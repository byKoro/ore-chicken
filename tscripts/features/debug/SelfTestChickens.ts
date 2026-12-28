import { system, world, type Entity } from '@minecraft/server'
import { ENTITY_EVENT_IDS, oreChickenId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID, spawnOreChicken } from '../chickens'
import { CELL_COUNT, type SelfTestArena } from './SelfTestArena'
import { ageOf, checkAll, freshState, hasFinalKind, lineageIn, tally, type AgeName } from './SelfTestChecks'
import type { SelfTestContext, SelfTestSuite } from './types'

const NAME = 'Self-test chicken'
const SPAWNS_PER_AGE = 5
const SETTLE_TICKS = 20
const DEATH_TICKS = 5
const WATCH_SECONDS = 150
const FIRE_SECONDS = 10
const FEATHER = 'minecraft:feather'
const RAW_CHICKEN = 'minecraft:chicken'
const COOKED_CHICKEN = 'minecraft:cooked_chicken'
const FIRE_IMMUNE_IDS: readonly string[] = ['magma', 'netherite'].map(oreChickenId)

const DEATHS = [
    { kind: 'coal', burning: false, meat: RAW_CHICKEN },
    { kind: 'diamond', burning: false, meat: RAW_CHICKEN },
    { kind: 'netherite', burning: false, meat: RAW_CHICKEN },
    { kind: 'magma', burning: false, meat: RAW_CHICKEN },
    { kind: 'stone', burning: true, meat: COOKED_CHICKEN },
] as const

const wrongAges = (chickens: readonly Entity[], expected: readonly AgeName[]): string[] =>
    chickens.filter((chicken) => !expected.includes(ageOf(chicken))).map((chicken) => `${chicken.typeId} is ${ageOf(chicken)}`)

const itemsIn = (arena: SelfTestArena, index: number): string[] =>
    arena.entitiesIn(index, 'minecraft:item').flatMap((entity) => entity.getComponent('minecraft:item')?.itemStack.typeId ?? [])

const allItems = (arena: SelfTestArena): string[] => Array.from({ length: CELL_COUNT }, (_, index) => itemsIn(arena, index)).flat()

const onlyDeathDrops = (drops: readonly string[], meat: string): boolean =>
    drops.includes(meat) && drops.every((drop) => drop === meat || drop === FEATHER)

const checkLootTables = ({ report }: SelfTestContext, adults: readonly Entity[]): void => {
    const loot = world.getLootTableManager()
    const wrongDrops = adults
        .filter((_, index) => index % SPAWNS_PER_AGE === 0)
        .flatMap((chicken) => {
            const drops = (loot.generateLootFromEntity(chicken) ?? []).map(({ typeId }) => typeId)
            return onlyDeathDrops(drops, RAW_CHICKEN) ? [] : [`${chicken.typeId} drops ${drops.join(', ') || 'nothing'}`]
        })
    checkAll(report, 'chickens: every kind has feather and raw chicken as loot', ORE_CHICKENS_BY_ID.size, wrongDrops)
}

const checkDeaths = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const ids = [...ORE_CHICKENS_BY_ID.keys()]
    for (const { kind, burning, meat } of DEATHS) {
        const id = oreChickenId(kind)
        const index = ids.indexOf(id)
        const chicken = arena.entitiesIn(index, id).find((entity) => ageOf(entity) === 'adult')
        if (burning) chicken?.setOnFire(FIRE_SECONDS, true)
        chicken?.kill()
        await system.waitTicks(DEATH_TICKS)
        const drops = itemsIn(arena, index)
        report.check(`chickens: a dead ${kind} chicken drops ${meat}`, onlyDeathDrops(drops, meat), drops.join(', ') || 'nothing')
    }
}

export const chickensSuite: SelfTestSuite = {
    name: 'chickens',
    run: async (context) => {
        const { report, arena } = context
        report.info('chickens', `takes about ${WATCH_SECONDS + 15} seconds, stay near`)
        const babies: Entity[] = []
        const adults: Entity[] = []
        const natural: Entity[] = []
        for (const [index, id] of [...ORE_CHICKENS_BY_ID.keys()].entries()) {
            const location = arena.cell(index).bottomCenter()
            for (let count = 0; count < SPAWNS_PER_AGE; count += 1) {
                babies.push(spawnOreChicken(id, arena.dimension, location, freshState({ baby: true, nameTag: NAME })))
                adults.push(spawnOreChicken(id, arena.dimension, location, freshState({ nameTag: NAME })))
            }
            natural.push(arena.dimension.spawnEntity(id, location))
            await system.waitTicks(1)
        }
        await system.waitTicks(SETTLE_TICKS)

        const restored = [...babies, ...adults]
        checkAll(report, 'chickens: script spawn as baby stays baby', babies.length, wrongAges(babies, ['baby']))
        checkAll(report, 'chickens: script spawn as adult stays adult', adults.length, wrongAges(adults, ['adult']))
        checkAll(report, 'chickens: plain spawn has one age', natural.length, wrongAges(natural, ['baby', 'adult']))
        checkAll(
            report,
            'chickens: the lineage of their kind',
            restored.length + natural.length,
            [...restored, ...natural]
                .filter((chicken) => !hasFinalKind(chicken))
                .map((chicken) => `${chicken.typeId} lineage ${String(lineageIn(chicken))}`),
        )
        checkAll(
            report,
            'chickens: the name is kept',
            restored.length,
            restored.filter(({ nameTag }) => nameTag !== NAME).map(({ typeId }) => typeId),
        )
        checkAll(
            report,
            'chickens: only magma and netherite are fire immune',
            restored.length,
            restored
                .filter((chicken) => chicken.hasComponent('minecraft:fire_immune') !== FIRE_IMMUNE_IDS.includes(chicken.typeId))
                .map(({ typeId }) => typeId),
        )
        checkLootTables(context, adults)

        await system.waitTicks(WATCH_SECONDS * 20)
        const laid = allItems(arena)
        report.check(`chickens: nothing is laid in ${WATCH_SECONDS} s`, laid.length === 0, tally(laid))

        await checkDeaths(context)

        const alive = babies.filter(({ isValid }) => isValid)
        alive.forEach((baby) => baby.triggerEvent(ENTITY_EVENT_IDS.growUp))
        await system.waitTicks(3)
        report.check(
            'chickens: babies grow into adults',
            alive.length === babies.length && wrongAges(alive, ['adult']).length === 0,
            `${alive.length - wrongAges(alive, ['adult']).length} of ${babies.length}`,
        )
    },
}
