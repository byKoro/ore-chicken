import { system, world, type Block } from '@minecraft/server'
import { COOP_VISUAL_ID, ENTITY_EVENT_IDS } from '../../shared/identifiers'
import { reset, type CoopContext } from './SelfTestCoopContext'
import { clearSky, NIGHT, NOON } from './SelfTestCoopDay'
import { chickenNamed, coopStateOf, eggsOf, house, park, placeCoop, setSlot, settle, slotsOf } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'

const STONE = 'minecraft:stone'
const GLASS = 'minecraft:glass'
const DUE_TICKS = 137
const WATCH_TICKS = 400
const LONGEST_SLEEP = 100
const FOUL_TICKS = 260
const GROUND_TICKS = 270
const SLACK = 4
const SKY_SPREAD = 20 + SLACK

const eggLeft = (block: Block): number => slotsOf(block)[0].eggIn ?? 0

const wakesIn = async (block: Block, ticks: number): Promise<number> => {
    const looks = new Set<number | undefined>()
    await waitFor(() => {
        looks.add(coopStateOf(block).at)
        return false
    }, ticks)
    return looks.size
}

const checkWakes = async ({ report }: CoopContext, block: Block): Promise<void> => {
    const wakes = await wakesIn(block, WATCH_TICKS)
    report.check('coop: with nothing due it is looked at about every 100 ticks', wakes >= 4 && wakes <= 6, `${wakes} looks in ${WATCH_TICKS} ticks`)
    setSlot(block, 0, { eggIn: DUE_TICKS })
    const laid = await waitFor(() => eggsOf(block, 'stone') > 0, DUE_TICKS * 2)
    park(block)
    setSlot(block, 0, { leaveAt: (coopStateOf(block).at ?? 0) + DUE_TICKS })
    const left = await waitFor(() => chickenNamed(block, 'Sleeper') !== undefined, DUE_TICKS * 2)
    report.check('coop: asleep, the egg and the walk still come on time', Math.abs(laid - DUE_TICKS) <= SLACK && Math.abs(left - DUE_TICKS) <= SLACK, `egg after ${laid} and out after ${left} ticks, both due after ${DUE_TICKS}`)
}

const checkSkyWork = async ({ report }: CoopContext, block: Block): Promise<void> => {
    let changedAt = 0
    const listener = world.afterEvents.dataDrivenEntityTrigger.subscribe(() => (changedAt = system.currentTick), { entityTypes: [COOP_VISUAL_ID], eventTypes: [ENTITY_EVENT_IDS.skyChanged] })
    try {
        park(block)
        const start = system.currentTick
        const before = eggLeft(block)
        await system.waitTicks(DUE_TICKS)
        world.setTimeOfDay(NIGHT)
        await waitFor(() => changedAt > start, FOUL_TICKS)
        const fair = changedAt - start
        await system.waitTicks(FOUL_TICKS)
        const evening = before - eggLeft(block)
        const dark = changedAt
        world.setTimeOfDay(NOON)
        await waitFor(() => changedAt > dark, FOUL_TICKS)
        await system.waitTicks(SKY_SPREAD)
        const morning = before - eggLeft(block)
        report.check('coop: the time before dark counts whole for the egg and the night does not', fair >= DUE_TICKS && evening >= fair - SLACK && evening <= fair + SKY_SPREAD && morning - evening <= SKY_SPREAD, `${fair} fair ticks gave ${evening}, the night ${morning - evening}`)
    } finally {
        world.afterEvents.dataDrivenEntityTrigger.unsubscribe(listener)
    }
}

const checkGroundWork = async ({ report }: CoopContext, block: Block, spot: Block): Promise<void> => {
    park(block)
    const before = eggLeft(block)
    await system.waitTicks(GROUND_TICKS)
    spot.setType(GLASS)
    await system.waitTicks(GROUND_TICKS)
    const without = before - eggLeft(block)
    spot.setType(STONE)
    await system.waitTicks(LONGEST_SLEEP)
    const placed = before - eggLeft(block)
    report.check(
        'coop: time without the favourite block never counts, and at most one sleep is lost',
        without <= GROUND_TICKS + SLACK && without >= GROUND_TICKS - LONGEST_SLEEP - SLACK && placed - without <= LONGEST_SLEEP + SLACK,
        `${without} counted of ${GROUND_TICKS} with the block and as many without, ${placed - without} in the ${LONGEST_SLEEP} after it came back`,
    )
}

export const checkSleep = async (context: CoopContext): Promise<void> => {
    const { room } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    const spot = room.block(3, 3, -1)
    spot.setType(STONE)
    house(block, 0, { kind: 'stone', name: 'Sleeper' })
    await settle(block)
    try {
        await clearSky(context)
        await checkSkyWork(context, block)
        await checkGroundWork(context, block, spot)
        await checkWakes(context, block)
    } finally {
        await clearSky(context)
    }
}
