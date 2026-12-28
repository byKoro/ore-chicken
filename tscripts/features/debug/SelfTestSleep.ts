import { system, WeatherType, world, type Block } from '@minecraft/server'
import { HATCHER_ID, INCUBATOR_ID, ITEM_IDS } from '../../shared/identifiers'
import { HATCHER, INCUBATOR, machines, machineTime } from '../machines'
import type { CoopContext } from './SelfTestCoopContext'
import { NOON } from './SelfTestCoopDay'
import { coopStateOf, keepIn, setCoopState, settle } from './SelfTestCoopRig'
import { placeFacing, put, roomSuite, set, stack } from './SelfTestFlowRig'
import { containerOf, setState, stateOf, typeAt, waitFor } from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'
import { SECOND_PLAYER } from './SelfTestJournalRig'
import { checkArrival, checkFavourite, checkSky } from './SelfTestSleepCoop'
import {
    AT_ONCE_LIMIT,
    firstTicks,
    followGauge,
    isGaugeRight,
    isWithin,
    MEASURE_LIMIT,
    NOTICE_LIMIT,
    openScreen,
    placeSleeper,
    SETTLE_TICKS,
    SLEEPERS,
    stepsIn,
    watchWakes,
    type Sleeper,
} from './SelfTestSleepRig'
import type { SelfTestContext, SelfTestSuite } from './types'

const AIR = 'minecraft:air'
const CHEST = 'minecraft:chest'
const DIRT = 'minecraft:dirt'
const EMPTY = 'empty'
const WORK_LEFT = 240
const WINDOW_TICKS = 200
const WAKES_IN_WINDOW = 4
const AFTER_CLOSE_TICKS = 50
const WAKES_AFTER_CLOSE = 1
const DUE_SLACK = 5
const FOLLOW_TICKS = 40
const PART_DONE = 0.6

interface Job {
    readonly sleeper: Sleeper
    readonly block: Block
    readonly due: number
    readonly receiver: Block
}

const beside = ({ room }: CoopContext, { spot: { x, z } }: Sleeper): Block => room.block(x + 1, z)

const placeReceiver = (context: CoopContext, sleeper: Sleeper): Block => {
    const block = beside(context, sleeper)
    if (sleeper.name === 'coop') return placeFacing(block, HATCHER_ID)
    if (sleeper.name !== 'chamber') return set(block, CHEST)
    placeFacing(block, INCUBATOR_ID)
    put(block, INCUBATOR.slots.baskets, stack(ITEM_IDS.basket))
    return block
}

const hasReceived = (receiver: Block): boolean => {
    if (receiver.typeId === CHEST) return containerOf(receiver).emptySlotsCount < containerOf(receiver).size
    return typeAt(receiver, receiver.typeId === HATCHER_ID ? HATCHER.slots.input : INCUBATOR.slots.input) !== EMPTY
}

const shorten = async (block: Block, { work }: Sleeper): Promise<number> => {
    if (work) {
        const progress = Math.max(0, work.cycleTicks - WORK_LEFT)
        setState(block, { progress, updatedAt: machineTime() })
        machines.touch(block)
        return machineTime() + work.cycleTicks - progress
    }
    await settle(block)
    keepIn(block)
    const { slots, rate } = coopStateOf(block)
    setCoopState(block, { rate, at: machineTime(), slots: slots.map((slot, index) => (index === 0 ? { ...slot, eggIn: WORK_LEFT } : slot)) })
    machines.touch(block)
    return machineTime() + WORK_LEFT
}

const prepareJobs = async (context: CoopContext): Promise<readonly Job[]> => {
    const placed = SLEEPERS.map((sleeper) => ({ sleeper, block: placeSleeper(context, sleeper), receiver: placeReceiver(context, sleeper) }))
    placed.forEach(({ sleeper, block }) => sleeper.supply(block))
    await waitFor(() => placed.every(({ sleeper, block }) => sleeper.noticed(block)), NOTICE_LIMIT)
    const jobs: Job[] = []
    for (const { sleeper, block, receiver } of placed) jobs.push({ sleeper, block, receiver, due: await shorten(block, sleeper) })
    return jobs
}

const checkClosedWork = async (context: CoopContext): Promise<void> => {
    const { report } = context
    const jobs = await prepareJobs(context)
    await system.waitTicks(DUE_SLACK)
    const watch = watchWakes()
    try {
        const start = machineTime()
        const events = new Map(
            jobs.flatMap(({ sleeper: { name }, receiver }): [string, () => boolean][] => [
                [name, () => hasReceived(receiver)],
                ...(receiver.typeId === CHEST ? [] : [[`after ${name}`, () => stateOf(receiver).status === 'working'] as [string, () => boolean]]),
            ]),
        )
        const watching = firstTicks(events, WORK_LEFT + NOTICE_LIMIT)
        await system.waitTicks(WINDOW_TICKS)
        const wakes = jobs.map(({ block }) => watch.since(block))
        const found = await watching

        jobs.forEach(({ sleeper: { name }, due, receiver }, index) => {
            const wanted = due - start
            const arrived = found.get(name) ?? 0
            report.check(
                `sleep: a closed ${name} with a player beside it ends its work in time and hands it over`,
                Math.abs(arrived - wanted) <= DUE_SLACK,
                `in ${receiver.typeId} after ${arrived} ticks, due after ${wanted}`,
            )
            report.check(`sleep: a closed ${name} at work wakes at most ${WAKES_IN_WINDOW} times in ${WINDOW_TICKS} ticks`, wakes[index] <= WAKES_IN_WINDOW, `${wakes[index]} wakes`)
            const started = found.get(`after ${name}`)
            if (started === undefined) return
            report.check(
                `sleep: the machine beside the ${name} starts at once with what it is given`,
                arrived >= 0 && isWithin(started, arrived + AT_ONCE_LIMIT),
                `given after ${arrived} ticks, started after ${started}`,
            )
        })
    } finally {
        watch.stop()
    }
}

const checkItemsPutIn = async (context: CoopContext): Promise<void> => {
    const placed = SLEEPERS.map((sleeper) => ({ sleeper, block: placeSleeper(context, sleeper) }))
    await system.waitTicks(SETTLE_TICKS)
    placed.forEach(({ sleeper, block }) => sleeper.supply(block))
    const found = await firstTicks(new Map(placed.map(({ sleeper, block }) => [sleeper.name, () => sleeper.noticed(block)])), MEASURE_LIMIT)
    context.report.check(
        `sleep: what a script puts in a closed machine is noticed within ${NOTICE_LIMIT} ticks`,
        [...found.values()].every((ticks) => isWithin(ticks, NOTICE_LIMIT)),
        [...found].map(([name, ticks]) => `${name} ${ticks}`).join(', '),
    )
}

const checkRest = async ({ report }: CoopContext, name: string, block: Block): Promise<void> => {
    await system.waitTicks(DUE_SLACK)
    const watch = watchWakes()
    try {
        await system.waitTicks(AFTER_CLOSE_TICKS)
        const wakes = watch.since(block)
        report.check(`sleep: after closing, the ${name} wakes at most ${WAKES_AFTER_CLOSE} time in ${AFTER_CLOSE_TICKS} ticks`, wakes <= WAKES_AFTER_CLOSE, `${wakes} wakes`)
    } finally {
        watch.stop()
    }
}

const checkOneScreen = async (context: CoopContext, sleeper: Sleeper, block: Block): Promise<void> => {
    const { report, player } = context
    const { name, picture, work, upgrade } = sleeper
    sleeper.supply(block)
    const { tick, real } = await openScreen(context, block)
    const isRight = (): boolean =>
        sleeper.noticed(block) && (!picture || picture.wanted.includes(typeAt(block, picture.slot))) && (!work || isGaugeRight(block, work))
    await waitFor(isRight, MEASURE_LIMIT)
    const ticks = system.currentTick - tick
    report.check(
        `sleep: opening the ${name} shows its new content at once`,
        isRight() && ticks <= AT_ONCE_LIMIT,
        `right ${String(isRight())} after ${ticks} ticks, ${real ? 'opened by the player' : 'opened through the handler'}${picture ? `, ${typeAt(block, picture.slot)}` : ''}`,
    )
    if (work) {
        setState(block, { progress: Math.floor(work.cycleTicks * PART_DONE), updatedAt: machineTime() })
        await system.waitTicks(AT_ONCE_LIMIT)
        const { changes, wrong } = await followGauge(block, work, FOLLOW_TICKS)
        report.check(
            `sleep: the picture of the open ${name} moves with the work`,
            wrong === 0 && changes >= stepsIn(FOLLOW_TICKS, work),
            `${changes} steps in ${FOLLOW_TICKS} ticks, wanted ${stepsIn(FOLLOW_TICKS, work)}, wrong in ${wrong} ticks`,
        )
    }
    if (work) setState(block, { progress: 0, updatedAt: machineTime() })
    else keepIn(block)
    put(block, upgrade, stack(DIRT))
    machines.closed(block, player)
    const noticed = await waitFor(() => typeAt(block, upgrade) === EMPTY, MEASURE_LIMIT)
    report.check(`sleep: what is in the ${name} when its screen closes is noticed at once`, noticed <= AT_ONCE_LIMIT, `after ${noticed} ticks`)
    await checkRest(context, name, block)
}

const checkScreens = async (context: CoopContext): Promise<void> => {
    const placed = SLEEPERS.map((sleeper) => ({ sleeper, block: placeSleeper(context, sleeper) }))
    await system.waitTicks(SETTLE_TICKS)
    for (const { sleeper, block } of placed) {
        await checkOneScreen(context, sleeper, block)
        block.setType(AIR)
        await system.waitTicks(DUE_SLACK)
    }
}

const checkTwoViewers = async (context: CoopContext): Promise<void> => {
    const { report, player } = context
    const [hatcher] = SLEEPERS
    const { work } = hatcher
    if (!work || !(await askHelper(player, 'ping'))) {
        report.info('sleep: two viewers', 'no test server helper: two players open one hatcher, one closes it, the arrow of the other goes on')
        return
    }
    const block = placeSleeper(context, hatcher)
    hatcher.supply(block)
    await askHelper(player, 'join', { location: player.location })
    const second = world.getAllPlayers().find(({ name }) => name === SECOND_PLAYER)
    try {
        await openScreen(context, block)
        machines.opened(block, second)
        await system.waitTicks(AT_ONCE_LIMIT)
        const wanted = stepsIn(FOLLOW_TICKS, work)
        const restart = (): void => setState(block, { progress: 0, updatedAt: machineTime() })
        restart()
        machines.closed(block, player)
        await system.waitTicks(AT_ONCE_LIMIT)
        const { changes, wrong } = await followGauge(block, work, FOLLOW_TICKS)
        report.check(
            'sleep: when one of two viewers closes the hatcher its arrow goes on for the other',
            second !== undefined && wrong === 0 && changes >= wanted,
            `${changes} steps in ${FOLLOW_TICKS} ticks, wanted ${wanted}, wrong in ${wrong} ticks`,
        )
        machines.closed(block, second)
        restart()
        await system.waitTicks(AT_ONCE_LIMIT)
        const after = await followGauge(block, work, FOLLOW_TICKS)
        report.check('sleep: when the last viewer closes it the arrow rests', after.changes <= 1, `${after.changes} steps in ${FOLLOW_TICKS} ticks`)
    } finally {
        await askHelper(player, 'leave')
    }
}

const checks = roomSuite('sleep', [checkClosedWork, checkItemsPutIn, checkScreens, checkTwoViewers, checkFavourite, checkSky, checkArrival])

const run = async (context: SelfTestContext): Promise<void> => {
    const { dimension } = context.arena
    const time = world.getTimeOfDay()
    const start = system.currentTick
    let weather: WeatherType | undefined
    const listener = world.afterEvents.weatherChange.subscribe(({ previousWeather }) => {
        weather ??= previousWeather
    })
    try {
        dimension.setWeather(WeatherType.Clear)
        world.setTimeOfDay(NOON)
        await checks.run(context)
        context.report.info('sleep: length', `${system.currentTick - start} ticks`)
    } finally {
        world.afterEvents.weatherChange.unsubscribe(listener)
        dimension.setWeather(weather ?? WeatherType.Clear)
        world.setTimeOfDay(time)
    }
}

export const sleepSuite: SelfTestSuite = { name: checks.name, run }
