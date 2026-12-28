import { system, type Entity } from '@minecraft/server'
import { COPPER_CHICKEN_ID, ENTITY_EVENT_IDS, statueId } from '../../shared/identifiers'
import { MAX_OXIDATION, readChickenState, spawnOreChicken, STATUE_OXIDATION } from '../chickens'
import { freeSavedChicken } from '../copper'
import { freshState, movementOf } from './SelfTestChecks'
import type { SelfTestArena } from './SelfTestArena'
import type { SelfTestContext, SelfTestSuite } from './types'

const MAX_TIMER_EVENTS = 100
const WAXED_TIMER_EVENTS = 40
const OXIDIZED_STATUE_ID = statueId('oxidized')

const spawnCopper = async (arena: SelfTestArena, oxidation: number, waxed = false): Promise<Entity> => {
    arena.clear()
    const chicken = spawnOreChicken(COPPER_CHICKEN_ID, arena.dimension, arena.cell(0).bottomCenter(), freshState({ oxidation, waxed }))
    await system.waitTicks(4)
    return chicken
}

const oxidationOf = (chicken: Entity): number => readChickenState(chicken).oxidation

const trigger = async (chicken: Entity, eventId: string): Promise<void> => {
    chicken.triggerEvent(eventId)
    await system.waitTicks(2)
}

const checkTimerEvent = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const chicken = await spawnCopper(arena, STATUE_OXIDATION - 1)
    let events = 0
    while (oxidationOf(chicken) < STATUE_OXIDATION && events < MAX_TIMER_EVENTS) {
        await trigger(chicken, ENTITY_EVENT_IDS.oxidationTick)
        events += 1
    }
    const reached = oxidationOf(chicken) === STATUE_OXIDATION
    report.check('copper: the empty timer event reaches the script', reached, reached ? `stage 3 after ${events} events` : `no change after ${events} events`)
    if (reached) report.check('copper: stage 3 freezes the chicken', movementOf(chicken) === 0, `movement ${String(movementOf(chicken))}`)
}

const checkWax = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const chicken = await spawnCopper(arena, 2)
    await trigger(chicken, ENTITY_EVENT_IDS.waxOn)
    const waxed = readChickenState(chicken).waxed
    Array.from({ length: WAXED_TIMER_EVENTS }).forEach(() => chicken.triggerEvent(ENTITY_EVENT_IDS.oxidationTick))
    await system.waitTicks(3)
    report.check('copper: a waxed chicken does not oxidize', waxed && oxidationOf(chicken) === 2, `waxed ${waxed}, stage ${oxidationOf(chicken)}`)
    await trigger(chicken, ENTITY_EVENT_IDS.waxOff)
    const after = readChickenState(chicken)
    report.check('copper: removing wax keeps the stage', !after.waxed && after.oxidation === 2, `waxed ${after.waxed}, stage ${after.oxidation}`)
}

const checkScrape = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const chicken = await spawnCopper(arena, MAX_OXIDATION)
    await trigger(chicken, ENTITY_EVENT_IDS.scrape)
    report.check(
        'copper: scraping stage 4 gives a frozen stage 3',
        oxidationOf(chicken) === STATUE_OXIDATION && movementOf(chicken) === 0,
        `stage ${oxidationOf(chicken)}, movement ${String(movementOf(chicken))}`,
    )
    await trigger(chicken, ENTITY_EVENT_IDS.scrape)
    report.check(
        'copper: scraping stage 3 frees the chicken',
        oxidationOf(chicken) === STATUE_OXIDATION - 1 && (movementOf(chicken) ?? 0) > 0,
        `stage ${oxidationOf(chicken)}, movement ${String(movementOf(chicken))}`,
    )
}

const checkSavedChicken = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const chicken = await spawnCopper(arena, 0)
    const before = movementOf(chicken)
    await trigger(chicken, ENTITY_EVENT_IDS.becomeStatue)
    const frozen = movementOf(chicken)
    freeSavedChicken(chicken)
    await system.waitTicks(2)
    const freed = movementOf(chicken)
    report.check(
        'copper: a chicken frozen by an old save is freed',
        frozen === 0 && freed !== undefined && freed > 0 && freed === before,
        `movement ${String(before)}, frozen ${String(frozen)}, freed ${String(freed)}`,
    )
}

const checkStatue = async ({ report, arena }: SelfTestContext): Promise<void> => {
    const blocked = await spawnCopper(arena, MAX_OXIDATION)
    arena.cell(0).setType('minecraft:white_carpet')
    await trigger(blocked, ENTITY_EVENT_IDS.oxidationTick)
    report.check('copper: a blocked cell keeps the stage 4 chicken', blocked.isValid, arena.cell(0).typeId)

    const chicken = await spawnCopper(arena, MAX_OXIDATION)
    chicken.setRotation({ x: 0, y: 90 })
    await trigger(chicken, ENTITY_EVENT_IDS.oxidationTick)
    const { typeId, permutation } = arena.cell(0)
    report.check('copper: stage 4 becomes the oxidized statue', typeId === OXIDIZED_STATUE_ID && !chicken.isValid, typeId)
    report.info('copper: statue of a chicken that looked west', `faces ${String(permutation.getAllStates()['minecraft:cardinal_direction'])}`)
}

export const copperSuite: SelfTestSuite = {
    name: 'copper',
    run: async (context) => {
        await checkTimerEvent(context)
        await checkWax(context)
        await checkScrape(context)
        await checkSavedChicken(context)
        await checkStatue(context)
    },
}
