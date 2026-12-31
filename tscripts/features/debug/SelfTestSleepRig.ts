import { system, world, type Block, type Vector3 } from '@minecraft/server'
import type { Gauge, MachineKind } from '../../core/machines'
import { GAUGE_STEPS } from '../../core/machines/catalog'
import { blockKey } from '../../shared/blocks'
import { SURE_DRAW } from '../../shared/GuaranteedDraw'
import { BREEDING_CHAMBER_ID, COOP_ID, HATCHER_ID, INCUBATOR_ID, ITEM_IDS, mineralEggId, nestChickenId, nestChickId } from '../../shared/identifiers'
import { COOP, coops } from '../coop'
import { BREEDING_CHAMBER, chamberMachine, HATCHER, hatcherMachine, INCUBATOR, incubatorMachine, machines, machineTime } from '../machines'
import type { CoopContext } from './SelfTestCoopContext'
import { slotsOf } from './SelfTestCoopRig'
import { basketWith, placeFacing, put, stack } from './SelfTestFlowRig'
import { setHatchDraw, stateOf, typeAt, waitFor } from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'

export const NOTICE_LIMIT = 115
export const MEASURE_LIMIT = 200
export const AT_ONCE_LIMIT = 3
export const SETTLE_TICKS = 40
const NEVER = -1
const STONE = 'minecraft:stone'
const HATCHER_EGGS = 64

interface GaugeWork {
    readonly gauge: Gauge
    readonly cycleTicks: number
}

export interface Sleeper {
    readonly name: string
    readonly id: string
    readonly spot: Pick<Vector3, 'x' | 'z'>
    readonly upgrade: number
    readonly work?: GaugeWork
    readonly picture?: { readonly slot: number; readonly wanted: readonly string[] }
    supply(block: Block): void
    noticed(block: Block): boolean
}

const isWorking = (block: Block): boolean => stateOf(block).status === 'working'

const supplyIncubator = (block: Block): void => {
    put(block, INCUBATOR.slots.baskets, stack(ITEM_IDS.basket))
    put(block, INCUBATOR.slots.input, basketWith('stone', { baby: true }))
}

const supplyChamber = (block: Block): void => {
    BREEDING_CHAMBER.slots.parents.forEach((slot) => put(block, slot, basketWith('gold')))
    put(block, BREEDING_CHAMBER.slots.feed, stack(BREEDING_CHAMBER.feedId, 16))
    put(block, BREEDING_CHAMBER.slots.baskets, stack(ITEM_IDS.basket, 8))
}

export const SLEEPERS: readonly Sleeper[] = [
    {
        name: 'hatcher',
        id: HATCHER_ID,
        spot: { x: 2, z: 0 },
        upgrade: HATCHER.slots.upgrades[0],
        work: { gauge: HATCHER.gauges[0], cycleTicks: HATCHER.cycleTicks },
        supply: (block) => {
            setHatchDraw('coal', SURE_DRAW)
            put(block, HATCHER.slots.input, stack(mineralEggId('coal'), HATCHER_EGGS))
        },
        noticed: isWorking,
    },
    {
        name: 'incubator',
        id: INCUBATOR_ID,
        spot: { x: 5, z: 0 },
        upgrade: INCUBATOR.slots.upgrade,
        work: { gauge: INCUBATOR.gauges[0], cycleTicks: INCUBATOR.cycleTicks },
        picture: { slot: INCUBATOR.slots.grown, wanted: [nestChickenId('stone')] },
        supply: supplyIncubator,
        noticed: isWorking,
    },
    {
        name: 'chamber',
        id: BREEDING_CHAMBER_ID,
        spot: { x: 2, z: 3 },
        upgrade: BREEDING_CHAMBER.slots.upgrade,
        work: { gauge: BREEDING_CHAMBER.gauges[0], cycleTicks: BREEDING_CHAMBER.cycleTicks },
        picture: { slot: BREEDING_CHAMBER.slots.offspring, wanted: [nestChickId('gold')] },
        supply: supplyChamber,
        noticed: isWorking,
    },
    {
        name: 'coop',
        id: COOP_ID,
        spot: { x: 2, z: 6 },
        upgrade: COOP.slots.upgrades[0],
        picture: { slot: COOP.slots.nests[0], wanted: [nestChickenId('stone')] },
        supply: (block) => put(block, COOP.slots.chickens[0], basketWith('stone', { nameTag: 'Sleeper' })),
        noticed: (block) => slotsOf(block)[0].kind !== undefined,
    },
]

export const placeSleeper = ({ room }: CoopContext, { id, spot: { x, z } }: Sleeper): Block => {
    if (id === COOP_ID) room.block(x - 1, z, -1).setType(STONE)
    return placeFacing(room.block(x, z), id)
}

export interface WakeWatch {
    since(block: Block): number
    stop(): void
}

export const watchWakes = (): WakeWatch => {
    const wakes = new Map<string, number>()
    const kinds: readonly MachineKind[] = [hatcherMachine, incubatorMachine, chamberMachine, ...coops.kinds]
    const originals = kinds.map((kind) => {
        const run = kind.run.bind(kind)
        kind.run = (machine, context, visual) => {
            wakes.set(context.key, (wakes.get(context.key) ?? 0) + 1)
            return run(machine, context, visual)
        }
        return { kind, run }
    })
    return {
        since: ({ dimension, location }) => wakes.get(blockKey(dimension.id, location)) ?? 0,
        stop: () => originals.forEach(({ kind, run }) => (kind.run = run)),
    }
}

export const firstTicks = async (events: ReadonlyMap<string, () => boolean>, limit: number): Promise<ReadonlyMap<string, number>> => {
    const start = system.currentTick
    const found = new Map<string, number>()
    await waitFor(() => {
        events.forEach((happened, name) => {
            if (!found.has(name) && happened()) found.set(name, system.currentTick - start)
        })
        return found.size === events.size
    }, limit)
    events.forEach((_, name) => {
        if (!found.has(name)) found.set(name, NEVER)
    })
    return found
}

export const isWithin = (ticks: number, limit: number): boolean => ticks !== NEVER && ticks <= limit

export const openScreen = async ({ player }: CoopContext, block: Block): Promise<{ readonly tick: number; readonly real: boolean }> => {
    let tick = NEVER
    const listener = world.afterEvents.blockContainerOpened.subscribe(({ block: { x, y, z } }) => {
        if (x === block.x && y === block.y && z === block.z) tick = system.currentTick
    })
    await askHelper(player, 'open', { location: block.location })
    world.afterEvents.blockContainerOpened.unsubscribe(listener)
    if (tick !== NEVER) return { tick, real: true }
    machines.opened(block, player)
    return { tick: system.currentTick, real: false }
}

const lastStep = ({ gauge }: GaugeWork): number => GAUGE_STEPS[gauge.picture] - 1

const wantedStep = (block: Block, work: GaugeWork): number => {
    const { status, progress, updatedAt } = stateOf(block)
    const done = status === 'working' ? progress + machineTime() - updatedAt : 0
    return Math.floor(Math.min(1, done / work.cycleTicks) * lastStep(work))
}

const shownStep = (block: Block, { gauge }: GaugeWork): number => Number(typeAt(block, gauge.slot).split('_').pop())

export const isGaugeRight = (block: Block, work: GaugeWork): boolean => Math.abs(shownStep(block, work) - wantedStep(block, work)) <= 1

export const stepsIn = (ticks: number, work: GaugeWork): number => Math.max(1, Math.floor((ticks * lastStep(work)) / work.cycleTicks) - 1)

export const followGauge = async (block: Block, work: GaugeWork, ticks: number): Promise<{ readonly changes: number; readonly wrong: number }> => {
    let [last, changes, wrong] = [shownStep(block, work), 0, 0]
    for (let tick = 0; tick < ticks; tick++) {
        await system.waitTicks(1)
        const step = shownStep(block, work)
        if (step !== last) changes++
        if (!isGaugeRight(block, work)) wrong++
        last = step
    }
    return { changes, wrong }
}
