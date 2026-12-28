import { GameMode, ItemStack, system, world, type Entity } from '@minecraft/server'
import { machines } from '../../core/machines'
import { ITEM_IDS } from '../../shared/identifiers'
import { catchChicken, CHICKEN_BY_BASKET } from '../basket'
import { coops, COOP } from '../coop'
import type { CoopContext } from './SelfTestCoopContext'
import { field, type Field } from './SelfTestCoopField'
import {
    basketIdentity,
    basketOf,
    chickensNear,
    containerOf,
    entityIdentity,
    favouriteOf,
    house,
    OUTING_LIMIT,
    park,
    placeCoop,
    resident,
    seekNow,
    setSlot,
    slotType,
    swapItem,
    type Housed,
} from './SelfTestCoopRig'
import { machineTime } from '../../core/scheduler/MachineClock'
import { waitFor } from './SelfTestHatcherRig'
import { withTestHand } from './SelfTestHand'

const FAR_OFFSET = 1200
const WANTED_OUTINGS = 200
const ROUND_LIMIT = 60
const KINDS = ['stone', 'wood', 'coal', 'clay'] as const
const COOP_SPOTS: readonly (readonly [x: number, z: number])[] = [
    [1, 1],
    [4, 1],
    [7, 1],
    [10, 1],
    [13, 1],
    [1, 8],
]
const RECOUNT_TICKS = 2
const PERF_COOPS = 50
const PERF_TICKS = 600
const PERF_LIMIT_MS = 1
const SLOTS = COOP.slots.chickens

type Disturbance = 'none' | 'kill' | 'catch' | 'break' | 'unload'
const PLAN: readonly Disturbance[] = ['none', 'kill', 'catch', 'break', 'unload', 'none']

export const checkCounting = async ({ report, player, arena }: CoopContext): Promise<void> => {
    const home = arena.cell(0).location
    const yard: Field = field(arena.dimension, { x: home.x + FAR_OFFSET, y: home.y, z: home.z + FAR_OFFSET }, 15, 14, 'oc_coop_count')
    const expected = new Set<string>()
    const pocket: ItemStack[] = []
    const problems: string[] = []
    const done = { kill: 0, catch: 0, break: 0, unload: 0 }
    let born = 0
    let outings = 0
    let censuses = 0

    const newChicken = (): Housed => {
        const index = born++
        return { kind: KINDS[index % KINDS.length], name: `c${index}`, baby: index % 4 === 3 }
    }
    const coopAt = (index: number): ReturnType<Field['block']> => yard.block(...COOP_SPOTS[index])
    const register = (chicken: Housed): Housed => {
        const identity = basketIdentity(basketOf(chicken))
        if (identity) expected.add(identity)
        return chicken
    }
    const items = (): Entity[] =>
        arena.dimension
            .getEntities({ type: 'minecraft:item', location: yard.centre, maxDistance: 40 })
            .filter((entity) => CHICKEN_BY_BASKET.has(entity.getComponent('minecraft:item')?.itemStack.typeId ?? ''))

    const miscount = (): string | undefined => {
        const found = [
            ...COOP_SPOTS.map((_, index) => coopAt(index))
                .filter((block) => block.typeId === COOP.blockId)
                .flatMap((block) => SLOTS.map((slot) => basketIdentity(containerOf(block).getItem(slot)))),
            ...items().map((entity) => basketIdentity(entity.getComponent('minecraft:item')?.itemStack)),
            ...pocket.map(basketIdentity),
            ...chickensNear(arena.dimension, yard.centre).map(entityIdentity),
        ].filter((identity): identity is string => identity !== undefined)
        const unique = new Set(found)
        const missing = [...expected].filter((identity) => !unique.has(identity))
        const unknown = [...unique].filter((identity) => !expected.has(identity))
        if (found.length !== expected.size || missing.length > 0 || unknown.length > 0) {
            return `${found.length} found for ${expected.size}, missing ${missing.join(' ')}, unknown ${unknown.join(' ')}`
        }
        return undefined
    }

    const census = async (when: string): Promise<void> => {
        censuses++
        if (miscount() === undefined) return
        await system.waitTicks(RECOUNT_TICKS)
        const problem = miscount()
        if (problem) problems.push(`${when}: ${problem}`)
    }

    const catchToPocket = async (chicken: Entity): Promise<void> => {
        await withTestHand(player, GameMode.Survival, async (hand) => {
            hand.hold(new ItemStack(ITEM_IDS.basket))
            catchChicken({ player, target: chicken, itemStack: hand.held(), cancel: false })
            await system.waitTicks(10)
            for (let slot = 0; slot < hand.container.size; slot++) {
                const item = hand.container.getItem(slot)
                if (!item || !CHICKEN_BY_BASKET.has(item.typeId)) continue
                pocket.push(item)
                hand.container.setItem(slot)
            }
        })
    }

    const outside = (): readonly Entity[] => chickensNear(arena.dimension, yard.centre)

    const disturb = async (kind: Disturbance): Promise<void> => {
        if (kind === 'none') return
        if (kind === 'unload') {
            if (!(await yard.unload())) problems.push('the yard did not unload')
            await system.waitTicks(200)
            await yard.load()
            done.unload++
            return
        }
        const [target] = outside()
        if (!target) return
        if (kind === 'kill') {
            expected.delete(entityIdentity(target))
            target.kill()
            done.kill++
        } else if (kind === 'catch') {
            await catchToPocket(target)
            done.catch++
        } else {
            const block = coopAt(outings % COOP_SPOTS.length)
            arena.dimension.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`)
            await system.waitTicks(3)
            await census('after a break')
            placeCoop(block)
            done.break++
        }
    }

    const refill = (): void =>
        COOP_SPOTS.forEach((_, index) => {
            const block = coopAt(index)
            SLOTS.forEach((slot) => {
                if (slotType(block, slot) !== 'empty') return
                const caught = pocket.pop()
                if (caught) swapItem(block, slot, resident(caught))
                else house(block, slot, register(newChicken()))
            })
        })

    try {
        await yard.load()
        yard.build()
        await system.waitTicks(20)
        COOP_SPOTS.forEach(([x, z], index) => {
            placeCoop(coopAt(index))
            KINDS.forEach((kind, place) => yard.block(x + (place % 2 === 0 ? 1 : -1), z + Math.floor(place / 2), -1).setType(favouriteOf(kind)))
        })
        refill()
        await system.waitTicks(40)
        await census('at the start')

        for (let round = 0; round < ROUND_LIMIT && outings < WANTED_OUTINGS; round++) {
            const departed = new Set<string>()
            const watch = (): void => outside().forEach(({ id }) => departed.add(id))
            COOP_SPOTS.forEach((_, coop) =>
                SLOTS.forEach((slot) => {
                    setSlot(coopAt(coop), slot, { leaveAt: 0 })
                    containerOf(coopAt(coop)).setItem(COOP.slots.outputs[0])
                }),
            )
            await waitFor(() => {
                watch()
                return departed.size >= COOP_SPOTS.length * SLOTS.length
            }, 60)
            outings += departed.size
            await disturb(PLAN[round % PLAN.length])
            const start = system.currentTick
            while (system.currentTick - start < OUTING_LIMIT) {
                COOP_SPOTS.forEach((_, coop) => SLOTS.forEach((slot) => park(coopAt(coop), slot)))
                outside().forEach(seekNow)
                await census(`round ${round}`)
                if (outside().length === 0) break
                await system.waitTicks(10)
            }
            if (outside().length > 0) problems.push(`round ${round}: ${outside().length} chickens found no coop in ${OUTING_LIMIT} ticks`)
            refill()
            await system.waitTicks(30)
            await census(`end of round ${round}`)
            if (problems.length > 0) break
        }

        report.check(
            'coop: at least 200 outings, chicks too, with coops broken and unloaded and chickens killed and caught',
            outings >= WANTED_OUTINGS && done.kill > 1 && done.catch > 1 && done.break > 1 && done.unload > 1,
            `${outings} outings, ${done.kill} killed, ${done.catch} caught, ${done.break} coops broken, ${done.unload} unloads`,
        )
        report.check(
            'coop: every chicken is found exactly once, none lost and none doubled',
            problems.length === 0,
            problems.length === 0 ? `${expected.size} of ${expected.size} at ${censuses} counts, ${born} chickens made` : problems.slice(0, 3).join('; '),
        )
    } finally {
        await yard.destroy()
    }
}

export const checkCost = async ({ report, arena }: CoopContext): Promise<void> => {
    const home = arena.cell(0).location
    const yard = field(arena.dimension, { x: home.x - FAR_OFFSET, y: home.y, z: home.z - FAR_OFFSET }, 20, 15, 'oc_coop_cost')
    const tick = machines.tick.bind(machines)
    const learn = machines.learn.bind(machines)
    const signal = coops.signal.bind(coops)
    const receive = coops.receive.bind(coops)
    try {
        await yard.load()
        yard.build()
        await system.waitTicks(20)
        const blocks = Array.from({ length: PERF_COOPS }, (_, index) => placeCoop(yard.block(2 * (index % 10), 3 * Math.floor(index / 10))))
        blocks.forEach((_, index) => yard.block(2 * (index % 10) + 1, 3 * Math.floor(index / 10), -1).setType(favouriteOf('stone')))
        blocks.forEach((block, index) => SLOTS.forEach((slot) => house(block, slot, { kind: 'stone', name: `p${index}-${slot}`, baby: slot === 1 && index % 2 === 0 })))
        await system.waitTicks(100)
        blocks.forEach((block) => SLOTS.forEach((slot) => setSlot(block, slot, { leaveAt: machineTime() + Math.floor(Math.random() * PERF_TICKS) })))

        const spent = new Map<number, number>()
        const parts = new Map<string, number>()
        const timed = <Args extends unknown[]>(part: string, run: (...args: Args) => void) => (...args: Args): void => {
            const start = Date.now()
            run(...args)
            const taken = Date.now() - start
            spent.set(system.currentTick, (spent.get(system.currentTick) ?? 0) + taken)
            parts.set(part, (parts.get(part) ?? 0) + taken)
        }
        machines.tick = timed('tick', tick)
        machines.learn = timed('learn', learn)
        coops.signal = timed('signal', signal)
        coops.receive = timed('receive', receive)
        const gone = new Set<string>()
        const listener = world.afterEvents.entitySpawn.subscribe(({ entity }) => {
            if (entity.isValid && entity.typeId === 'oc:stone_chicken') gone.add(entity.id)
        })
        await system.waitTicks(PERF_TICKS)
        world.afterEvents.entitySpawn.unsubscribe(listener)
        const total = [...spent.values()].reduce((sum, value) => sum + value, 0)
        const average = total / PERF_TICKS
        report.check(
            'coop: 50 coops with two chickens each, a quarter of them chicks, cost little script time',
            average < PERF_LIMIT_MS && gone.size >= PERF_COOPS,
            `${average.toFixed(3)} ms per tick over ${PERF_TICKS} ticks, worst tick ${Math.max(0, ...spent.values())} ms, ${gone.size} outings started, ${[...parts].map(([part, ms]) => `${part} ${(ms / PERF_TICKS).toFixed(3)}`).join(', ')}`,
        )
    } finally {
        machines.tick = tick
        machines.learn = learn
        coops.signal = signal
        coops.receive = receive
        await yard.destroy()
    }
}
