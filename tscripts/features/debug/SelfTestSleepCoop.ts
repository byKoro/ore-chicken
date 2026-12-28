import { system, WeatherType, world, type Block } from '@minecraft/server'
import { COOP_VISUAL_ID, ENTITY_EVENT_IDS } from '../../shared/identifiers'
import { machines } from '../machines'
import type { CoopContext } from './SelfTestCoopContext'
import { NIGHT, NOON } from './SelfTestCoopDay'
import { blockStatus, chickenNamed, eggsOf, house, nameIn, placeCoop, setSlot, settle, slotsOf, spawnLoose } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'
import { AT_ONCE_LIMIT, isWithin, MEASURE_LIMIT, NOTICE_LIMIT } from './SelfTestSleepRig'

const STONE = 'minecraft:stone'
const GLASS = 'minecraft:glass'
const RAIN_TICKS = 4000
const TRY_TICKS = 30
const NAME = 'Sleeper'
const GUEST = 'Guest'

const groundOf = ({ room }: CoopContext): Block => room.block(3, 3, -1)

const placeWith = async (context: CoopContext, name?: string): Promise<Block> => {
    const block = placeCoop(context.room.block(2, 3))
    groundOf(context).setType(STONE)
    if (name === undefined) return block
    house(block, 0, { kind: 'stone', name })
    await settle(block)
    await waitFor(() => blockStatus(block) === 'working', MEASURE_LIMIT)
    return block
}

const until = async (done: () => boolean, limit = MEASURE_LIMIT): Promise<number> => {
    const ticks = await waitFor(done, limit)
    return done() ? ticks : -1
}

export const checkFavourite = async (context: CoopContext): Promise<void> => {
    const block = await placeWith(context, NAME)
    const ground = groundOf(context)
    ground.setType(GLASS)
    const removed = await until(() => blockStatus(block) === 'idle')
    ground.setType(STONE)
    const placed = await until(() => blockStatus(block) === 'working')
    context.report.check(
        `sleep: a closed coop notices its favourite block taken and put back within ${NOTICE_LIMIT} ticks`,
        [removed, placed].every((ticks) => isWithin(ticks, NOTICE_LIMIT)),
        `taken ${removed}, put back ${placed}`,
    )
}

const tryToLeaveAndLay = async (block: Block): Promise<string> => {
    const eggs = eggsOf(block, 'stone')
    setSlot(block, 0, { eggIn: 0, leaveAt: 0 })
    machines.touch(block)
    await system.waitTicks(TRY_TICKS)
    return `${eggsOf(block, 'stone') - eggs} eggs, ${nameIn(block, 0) === NAME ? 'in' : 'out'}`
}

export const checkSky = async (context: CoopContext): Promise<void> => {
    const { report, arena } = context
    const { dimension } = arena
    try {
        const block = await placeWith(context, NAME)
        world.setTimeOfDay(NIGHT)
        const dusk = await until(() => blockStatus(block) === 'idle')
        const night = await tryToLeaveAndLay(block)
        report.check(
            `sleep: a closed coop stops within ${NOTICE_LIMIT} ticks of nightfall, and nobody lays or leaves`,
            isWithin(dusk, NOTICE_LIMIT) && night === '0 eggs, in',
            `stopped after ${dusk} ticks, then ${night}`,
        )

        await settle(block)
        setSlot(block, 0, { eggIn: 0 })
        machines.touch(block)
        world.setTimeOfDay(NOON)
        const dawn = await until(() => eggsOf(block, 'stone') === 1)
        report.check(`sleep: a closed coop lays again within ${NOTICE_LIMIT} ticks of daybreak`, isWithin(dawn, NOTICE_LIMIT), `egg after ${dawn} ticks`)

        await until(() => blockStatus(block) === 'working')
        dimension.setWeather(WeatherType.Rain, RAIN_TICKS)
        const shower = await until(() => blockStatus(block) === 'idle')
        const rain = await tryToLeaveAndLay(block)
        report.check(
            `sleep: a closed coop stops within ${NOTICE_LIMIT} ticks of the first rain, and nobody lays or leaves`,
            isWithin(shower, NOTICE_LIMIT) && rain === '0 eggs, in',
            `stopped after ${shower} ticks, then ${rain}`,
        )

        dimension.setWeather(WeatherType.Clear)
        const out = await until(() => chickenNamed(block, NAME) !== undefined)
        report.check(`sleep: who had to wait goes out within ${NOTICE_LIMIT} ticks of dry weather`, isWithin(out, NOTICE_LIMIT), `out after ${out} ticks`)
    } finally {
        dimension.setWeather(WeatherType.Clear)
        world.setTimeOfDay(NOON)
    }
}

export const checkArrival = async (context: CoopContext): Promise<void> => {
    const block = await placeWith(context)
    await system.waitTicks(NOTICE_LIMIT)
    let calledAt: number | undefined
    const listener = world.afterEvents.dataDrivenEntityTrigger.subscribe(
        () => {
            calledAt ??= system.currentTick
        },
        { entityTypes: [COOP_VISUAL_ID], eventTypes: [ENTITY_EVENT_IDS.chickenAtCoop] },
    )
    try {
        spawnLoose(context.room.block(2, 4), { kind: 'stone', name: GUEST })
        const entered = await until(() => slotsOf(block)[0].kind !== undefined)
        const settledIn = system.currentTick - (calledAt ?? 0)
        const started = await until(() => blockStatus(block) === 'working')
        context.report.check(
            'sleep: a chicken at the door of a closed coop is let in at once and starts to lay',
            entered >= 0 && calledAt !== undefined && settledIn <= AT_ONCE_LIMIT && nameIn(block, 0) === GUEST && isWithin(started, AT_ONCE_LIMIT),
            `in ${entered} ticks after it stood there, ${settledIn} after the coop saw it, at work ${started} ticks later`,
        )
    } finally {
        world.afterEvents.dataDrivenEntityTrigger.unsubscribe(listener)
    }
}
