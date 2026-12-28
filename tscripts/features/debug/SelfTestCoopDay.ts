import { system, WeatherType, world, type Block, type Entity } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { ENTITY_EVENT_IDS } from '../../shared/identifiers'
import { reset, type CoopContext } from './SelfTestCoopContext'
import { chickenNamed, distanceTo, eggsOf, enter, house, isEmpty, isVacant, leave, marksAround, nameIn, onGround, placeCoop, seekNow, setSlot, settle } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'

const STONE = 'minecraft:stone'
export const NIGHT = 18000
export const NOON = 6000
export const SKY_NOTICED_TICKS = 250
export const EARLY_LIMIT = 700
const STAY_TICKS = 600

export const clearSky = async ({ arena }: CoopContext): Promise<void> => {
    arena.dimension.setWeather(WeatherType.Clear)
    world.setTimeOfDay(NOON)
    await system.waitTicks(SKY_NOTICED_TICKS)
}

export const checkIndoors = async (context: CoopContext): Promise<void> => {
    const { report, room, arena } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    room.block(3, 3, -1).setType(STONE)
    house(block, 0, { kind: 'stone', name: 'Night' })
    await settle(block)
    const stays = async (): Promise<string> => {
        const eggs = eggsOf(block, 'stone')
        setSlot(block, 0, { eggIn: 0, leaveAt: 0 })
        await system.waitTicks(100)
        return `${eggsOf(block, 'stone') - eggs} eggs, ${nameIn(block, 0) === 'Night' ? 'in' : 'out'}`
    }
    try {
        world.setTimeOfDay(NIGHT)
        await system.waitTicks(SKY_NOTICED_TICKS)
        const night = await stays()
        world.setTimeOfDay(NOON)
        arena.dimension.setWeather(WeatherType.Rain, 4000)
        await system.waitTicks(SKY_NOTICED_TICKS)
        const rain = await stays()
        report.check('coop: at night and in the rain she stays in and lays nothing', night === '0 eggs, in' && rain === night, `night ${night}; rain ${rain}`)

        arena.dimension.setWeather(WeatherType.Clear)
        const waited = await waitFor(() => chickenNamed(block, 'Night') !== undefined, 400)
        world.setTimeOfDay(NIGHT)
        const dusk = await enter([block], 'Night')
        report.check('coop: by day and dry she goes out, and at dusk she looks for a coop early', waited < 400 && dusk.ticks < EARLY_LIMIT, `out after ${waited} ticks, in ${dusk.ticks} ticks after dark`)
        await system.waitTicks(SKY_NOTICED_TICKS)
        setSlot(block, dusk.place?.index ?? 0, { eggIn: 0 })
        const evening = eggsOf(block, 'stone')
        await system.waitTicks(60)
        const kept = eggsOf(block, 'stone') - evening
        await clearSky(context)
        const laid = eggsOf(block, 'stone') - evening
        report.check('coop: by day she lays the egg she kept overnight', kept === 0 && laid === 1, `${kept} at night, ${laid} by day`)

        await leave(block, dusk.place?.index)
        await system.waitTicks(20)
        arena.dimension.setWeather(WeatherType.Rain, 4000)
        const shower = await enter([block], 'Night')
        report.check('coop: when it starts to rain she looks for a coop early', shower.ticks < EARLY_LIMIT, `in ${shower.ticks} ticks after the rain began`)
    } finally {
        await clearSky(context)
    }
}

const withoutFavourite = async ({ report }: CoopContext, block: Block, spot: Block): Promise<void> => {
    house(block, 0, { kind: 'stone', name: 'Waits' })
    await settle(block)
    const planned = machineTime() + STAY_TICKS
    setSlot(block, 0, { eggIn: 0, leaveAt: planned })
    await system.waitTicks(STAY_TICKS - 60)
    const marks = marksAround(block).length
    const stayed = nameIn(block, 0) === 'Waits'
    report.check('coop: without the favourite block she stays, her block is shown and she lays nothing', stayed && marks === 1 && eggsOf(block, 'stone') === 0, `inside ${stayed}, ${marks} mark, ${eggsOf(block, 'stone')} eggs`)

    let chicken: Entity | undefined
    await waitFor(() => (chicken = chickenNamed(block, 'Waits')) !== undefined, 200)
    const late = machineTime() - planned
    let farthest = 0
    let pecks = 0
    const listener = world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
        if (entity.id === chicken?.id && eventId === ENTITY_EVENT_IDS.reachedFavourite) pecks++
    })
    await waitFor(() => {
        if (chicken?.isValid) farthest = Math.max(farthest, distanceTo(block, chicken))
        return false
    }, 600)
    world.afterEvents.dataDrivenEntityTrigger.unsubscribe(listener)
    report.check(
        'coop: at her time she goes out like the others, and nothing is shown any more',
        late >= 0 && late < 60 && isEmpty(block, 0) && isVacant(block) && marksAround(block).length === 0 && pecks === 0 && farthest > 1.5,
        `out ${late} ticks after her time, ${marksAround(block).length} marks, up to ${farthest.toFixed(1)} blocks away`,
    )
    if (chicken) seekNow(chicken)
    const { place, ticks } = await enter([block], 'Waits')
    await system.waitTicks(40)
    const none = eggsOf(block, 'stone')
    const shown = marksAround(block).length
    spot.setType(STONE)
    setSlot(block, place?.index ?? 0, { eggIn: 0 })
    await system.waitTicks(60)
    report.check(
        'coop: inside again her block is shown again; with the block placed she lays',
        place !== undefined && none === 0 && shown === 1 && marksAround(block).length === 0 && eggsOf(block, 'stone') === 1,
        `in after ${ticks} ticks, ${none} eggs and ${shown} mark, then ${eggsOf(block, 'stone')} egg and ${marksAround(block).length} marks`,
    )
}

export const checkNoFavourite = async (context: CoopContext): Promise<void> => {
    await reset(context)
    await onGround(context, -20, (block, spot) => withoutFavourite(context, block, spot))
}
