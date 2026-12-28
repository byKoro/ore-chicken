import { system, type Entity } from '@minecraft/server'
import { ENTITY_EVENT_IDS, oreChickenId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { CELL_COUNT, type SelfTestArena } from './SelfTestArena'
import { checkAll, hasFinalKind, isBaby, kindOf, lineageIn, lineageOf, setLineage, spawnAdult, tally } from './SelfTestChecks'
import type { SelfTestContext, SelfTestSuite } from './types'

const COAL_ID = oreChickenId('coal')
const DRAW_COUNT = 40
const PUREBRED_COUNT = 20
const [MIN_COAL, MAX_COAL] = [5, 28] as const
const SETTLE_TICKS = 2
const BIRTH_TICKS = 20

const chickensInArena = (arena: SelfTestArena): Entity[] =>
    Array.from({ length: CELL_COUNT }, (_, index) => arena.entitiesIn(index))
        .flat()
        .filter(({ typeId }) => ORE_CHICKENS_BY_ID.has(typeId))

const breedCoal = async (arena: SelfTestArena, count: number, lineages: readonly (number | undefined)[], event: string = ENTITY_EVENT_IDS.born): Promise<Entity[]> => {
    arena.clear()
    const parents = Array.from({ length: count }, (_, index) => spawnAdult(COAL_ID, arena.dimension, arena.cell(index % CELL_COUNT).bottomCenter()))
    await system.waitTicks(1)
    parents.forEach((parent, index) => setLineage(parent, lineages[index % lineages.length]))
    await system.waitTicks(SETTLE_TICKS)
    parents.forEach((parent) => parent.triggerEvent(event))
    await system.waitTicks(BIRTH_TICKS)
    return chickensInArena(arena)
}

const checkDraw = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const drawn = await breedCoal(arena, DRAW_COUNT, [lineageOf(oreChickenId('stone')), lineageOf(oreChickenId('wood'))])
    const coal = drawn.filter(({ typeId }) => typeId === COAL_ID)
    const others = drawn.filter(({ typeId }) => typeId !== COAL_ID)
    const kinds = tally(drawn.map(kindOf))
    report.check('lineage: every chick is still there', drawn.length === DRAW_COUNT, `${drawn.length} of ${DRAW_COUNT}: ${kinds}`)
    report.check(`lineage: ${MIN_COAL} to ${MAX_COAL} chicks stay coal`, coal.length >= MIN_COAL && coal.length <= MAX_COAL, kinds)
    const otherKinds = new Set(others.map(kindOf))
    report.check('lineage: the rest become stone and wood', otherKinds.size === 2 && otherKinds.has('stone') && otherKinds.has('wood'), kinds)
    const babies = drawn.filter(isBaby).length
    report.check('lineage: every chick is a baby', babies === drawn.length, `${babies} of ${drawn.length}`)
    checkAll(
        report,
        'lineage: every chick has the lineage of its own kind',
        drawn.length,
        drawn.filter((chick) => !hasFinalKind(chick)).map((chick) => `${kindOf(chick)} has ${String(lineageIn(chick))}`),
    )

    const purebred = await breedCoal(arena, PUREBRED_COUNT, [undefined])
    const stayed = purebred.filter(({ typeId }) => typeId === COAL_ID)
    report.check('lineage: a coal line stays coal', stayed.length === PUREBRED_COUNT, `${PUREBRED_COUNT} born: ${tally(purebred.map(kindOf))}`)
}

const checkRestored = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const foreign = lineageOf(oreChickenId('stone'))
    const chicks = await breedCoal(arena, DRAW_COUNT, [foreign], ENTITY_EVENT_IDS.restoreChick)
    const drawn = chicks.filter((chick) => chick.typeId !== COAL_ID || !isBaby(chick) || lineageIn(chick) !== foreign)
    report.check(
        'lineage: a chick restored from a state is not drawn again',
        chicks.length === DRAW_COUNT && drawn.length === 0,
        `${chicks.length} of ${DRAW_COUNT} chicks, ${drawn.length} drawn`,
    )
}

export const lineageSuite: SelfTestSuite = {
    name: 'lineage',
    run: async (context) => {
        await checkDraw(context)
        await checkRestored(context)
    },
}
