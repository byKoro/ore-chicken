import { ItemStack, system, WeatherType, world, type Block, type Entity } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { ENTITY_EVENT_IDS, nestChickenId, nestChickId, oreChickenId, upgradeId } from '../../shared/identifiers'
import { readBasket } from '../basket'
import { COOP, COOP_TIMES } from '../coop'
import { isBaby } from './SelfTestChecks'
import { fill, reset, type CoopContext } from './SelfTestCoopContext'
import { clearSky, EARLY_LIMIT, NIGHT, SKY_NOTICED_TICKS } from './SelfTestCoopDay'
import { chickenNamed, containerOf, eggsOf, enter, house, leave, nameIn, onGround, OUTING_LIMIT, placeCoop, placesOf, seekNow, setSlot, settle, slotsOf } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'

const STONE = 'minecraft:stone'
const GROW_TICKS = COOP_TIMES.growSeconds * 20
const DRAWS = 20
const CHICK_OUTING = 2400
const CHICK_LIMIT = CHICK_OUTING + OUTING_LIMIT
const ENTRY_DELAY = 300

const isChickIn = (block: Block, index = 0): boolean | undefined => {
    const item = containerOf(block).getItem(index)
    return item && readBasket(item).baby
}

const growthIdOf = (chicken: Entity, grownAt: number | undefined): string | undefined =>
    grownAt === undefined ? undefined : chicken.getDynamicPropertyIds().find((id) => chicken.getDynamicProperty(id) === grownAt)

const withCoop = (context: CoopContext): Block => {
    const { room } = context
    room.block(3, 3, -1).setType(STONE)
    return placeCoop(room.block(2, 3))
}

export const checkStays = async (context: CoopContext): Promise<void> => {
    const { report } = context
    await reset(context)
    const block = withCoop(context)
    house(block, 0, { kind: 'stone', name: 'Chick', baby: true })
    house(block, 1, { kind: 'stone', name: 'Adult' })
    await settle(block, 0, 1)
    const stays: number[][] = [[], []]
    for (let draw = 0; draw < DRAWS; draw++) {
        for (const index of [0, 1]) setSlot(block, index, { kind: undefined, leaveAt: undefined })
        await waitFor(() => slotsOf(block).every(({ leaveAt }) => leaveAt !== undefined), 60)
        slotsOf(block).forEach(({ leaveAt = 0 }, index) => stays[index].push(leaveAt - machineTime()))
    }
    const [chick, adult] = stays.map((ticks) => [Math.min(...ticks), Math.max(...ticks)] as const)
    report.check('coop: a chick stays 45 to 90 s, a grown chicken 2 to 4 minutes', chick[0] >= 875 && chick[1] <= 1800 && chick[1] - chick[0] > 100 && adult[0] >= 2375 && adult[1] <= 4800, `chick ${chick.join('-')}, adult ${adult.join('-')} ticks in ${DRAWS} draws`)
    const pictures = COOP.slots.nests.map((slot) => containerOf(block).getItem(slot)?.typeId)
    report.check('coop: the screen shows the chick small and the grown chicken big', pictures.join() === [nestChickId('stone'), nestChickenId('stone')].join(), pictures.join())
    report.check('coop: a chick has no egg to lay', slotsOf(block)[0].eggIn === undefined && slotsOf(block)[1].eggIn !== undefined, JSON.stringify(slotsOf(block)))
}

const naturalOuting = async ({ report }: CoopContext, block: Block, spot: Block, simulated: boolean): Promise<void> => {
    const name = simulated ? 'Simulated' : 'Plain'
    spot.setType(STONE)
    if (simulated) fill(block, COOP.slots.upgrades[0], new ItemStack(upgradeId('simulator')))
    house(block, 0, { kind: 'stone', name, baby: true })
    await waitFor(() => slotsOf(block)[0].grownAt !== undefined, 100)
    const { grownAt } = slotsOf(block)[0]
    const chick = await leave(block)
    const small = isBaby(chick)
    const ticks = await waitFor(() => placesOf([block], name).length > 0, CHICK_LIMIT)
    await system.waitTicks(25)
    const after = slotsOf(block)[0].grownAt
    report.check(
        `coop: a chick ${simulated ? 'in a coop with the simulator' : 'in a plain coop'} goes out for about 2 minutes, small, lays nothing and comes back`,
        small && ticks >= CHICK_OUTING - 100 && ticks < CHICK_OUTING + 900 && isChickIn(block) === true && eggsOf(block, 'stone') === 0,
        `${ticks} ticks, small ${small}, back ${String(isChickIn(block))}, ${eggsOf(block, 'stone')} eggs`,
    )
    report.check(`coop: the time it grows up is the same after the walk (${name.toLowerCase()})`, grownAt !== undefined && after === grownAt, `${String(grownAt)} and ${String(after)}`)
}

export const checkChickOutings = async (context: CoopContext): Promise<void> => {
    await reset(context)
    await Promise.all([28, -28].map((offset) => onGround(context, offset, (block, spot) => naturalOuting(context, block, spot, offset < 0))))
}

export const checkBirth = async (context: CoopContext): Promise<void> => {
    const { report, room, arena } = context
    await reset(context)
    const born = machineTime()
    const chick = arena.dimension.spawnEntity(oreChickenId('stone'), room.block(5, 5).bottomCenter(), { spawnEvent: ENTITY_EVENT_IDS.born })
    chick.nameTag = 'Newborn'
    await system.waitTicks(ENTRY_DELAY)
    const block = withCoop(context)
    const { ticks } = await enter([block], 'Newborn', 600)
    const grownAt = slotsOf(block)[0].grownAt ?? 0
    report.check('coop: a chick born outside grows 20 minutes after its birth, not after its first entry', Math.abs(grownAt - born - GROW_TICKS) <= 25, `${grownAt - born} ticks after birth, went in ${ENTRY_DELAY + ticks} ticks after it`)

    const times = new Set<number | undefined>([slotsOf(block)[0].grownAt])
    for (let round = 0; round < 5; round++) {
        const walker = await leave(block)
        seekNow(walker)
        await enter([block], 'Newborn', 600)
        times.add(slotsOf(block)[0].grownAt)
    }
    report.check('coop: going in and out five times never moves that time', times.size === 1 && !times.has(undefined), [...times].join())
}

const adultIn = (block: Block): boolean => isChickIn(block) === false && slotsOf(block)[0].eggIn !== undefined

export const checkGrowth = async (context: CoopContext): Promise<void> => {
    const { report } = context
    await reset(context)
    const inside = withCoop(context)
    house(inside, 0, { kind: 'stone', name: 'Inside', baby: true })
    await settle(inside)
    setSlot(inside, 0, { grownAt: machineTime() + 60 })
    await system.waitTicks(30)
    const before = isChickIn(inside)
    await system.waitTicks(60)
    report.check('coop: inside, a chick is grown when its time comes, and starts an egg', before === true && adultIn(inside), `chick ${String(before)} before, then ${JSON.stringify(slotsOf(inside)[0])}`)

    await reset(context)
    const entry = withCoop(context)
    house(entry, 0, { kind: 'stone', name: 'Entry', baby: true })
    await settle(entry)
    const { grownAt } = slotsOf(entry)[0]
    const chick = await leave(entry)
    await system.waitTicks(5)
    const id = growthIdOf(chick, grownAt)
    if (id) chick.setDynamicProperty(id, machineTime() - 1)
    seekNow(chick)
    await enter([entry], 'Entry', 600)
    await system.waitTicks(25)
    report.check('coop: a chick whose time passed outside is an adult when it goes in', id !== undefined && adultIn(entry), `time kept as ${String(id)}, then ${JSON.stringify(slotsOf(entry)[0])}`)

    await reset(context)
    const exit = withCoop(context)
    house(exit, 0, { kind: 'stone', name: 'Exit', baby: true })
    await settle(exit)
    setSlot(exit, 0, { grownAt: machineTime() - 1, leaveAt: 0 })
    await system.waitTicks(40)
    const outside = chickenNamed(exit, 'Exit')
    report.check('coop: a chick whose time passed is an adult at the latest when it leaves', outside ? !isBaby(outside) : adultIn(exit), outside ? `outside, chick ${isBaby(outside)}` : `inside, ${JSON.stringify(slotsOf(exit)[0])}`)

    await reset(context)
    const grown = withCoop(context)
    house(grown, 0, { kind: 'stone', name: 'Fed', baby: true })
    await settle(grown)
    const fed = await leave(grown)
    await system.waitTicks(5)
    fed.triggerEvent(ENTITY_EVENT_IDS.growUp)
    await system.waitTicks(2)
    seekNow(fed)
    await enter([grown], 'Fed', 600)
    await system.waitTicks(25)
    report.check('coop: a chick fed until it grew up outside goes in as an adult and lays', adultIn(grown), JSON.stringify(slotsOf(grown)[0]))
}

export const checkChickNight = async (context: CoopContext): Promise<void> => {
    const { report, arena } = context
    await reset(context)
    const block = withCoop(context)
    house(block, 0, { kind: 'stone', name: 'Sleepy', baby: true })
    house(block, 1, { kind: 'stone', name: 'Awake', baby: true })
    await settle(block, 0, 1)
    try {
        await leave(block, 1)
        await system.waitTicks(20)
        world.setTimeOfDay(NIGHT)
        const { ticks } = await enter([block], 'Awake')
        report.check('coop: at dusk a chick outside looks for a coop early', ticks < EARLY_LIMIT, `in ${ticks} ticks after dark`)
        await system.waitTicks(SKY_NOTICED_TICKS)
        const inside = async (): Promise<number> => {
            for (const index of [0, 1]) setSlot(block, index, { leaveAt: 0 })
            await system.waitTicks(150)
            return [0, 1].filter((index) => nameIn(block, index) !== undefined).length
        }
        const night = await inside()
        world.setTimeOfDay(6000)
        arena.dimension.setWeather(WeatherType.Rain, 4000)
        await system.waitTicks(SKY_NOTICED_TICKS)
        const rain = await inside()
        report.check('coop: chicks stay in at night and in the rain', night === 2 && rain === 2, `${night} of 2 at night, ${rain} of 2 in the rain`)
        await clearSky(context)
        const out = await waitFor(() => chickenNamed(block, 'Sleepy') !== undefined, 200)
        report.check('coop: by day the chicks go out', out < 200, `after ${out} more ticks`)
    } finally {
        await clearSky(context)
    }
}
