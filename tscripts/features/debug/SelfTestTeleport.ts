import { system, type Entity, type Vector3 } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { ENTITY_EVENT_IDS, oreChickenId } from '../../shared/identifiers'
import { housedOf, nestRoom, occupy, setState, settle } from './SelfTestNestRig'
import type { SelfTestContext, SelfTestSuite } from './types'

const KIND = 'end'
const FLOCK = 8
const NEST_SPOTS = [1, 4, 7] as const
const WATCH_TICKS = 1400
const JUMP_DISTANCE = 1.5
const CALM_TICKS = 300
const PARKED_TICKS = 100000

interface Jumper {
    readonly chicken: Entity
    last: Vector3
    readonly jumps: number[]
}

const track = (chicken: Entity): Jumper => ({ chicken, last: chicken.location, jumps: [] })

const observe = (jumper: Jumper): void => {
    if (!jumper.chicken.isValid) return
    const now = jumper.chicken.location
    const moved = Math.hypot(now.x - jumper.last.x, now.z - jumper.last.z)
    if (moved > JUMP_DISTANCE) jumper.jumps.push(Math.round(moved * 10) / 10)
    jumper.last = now
}

const describe = (jumpers: readonly Jumper[]): string => jumpers.map(({ chicken, jumps }) => (chicken.isValid ? `[${jumps.join(' ')}]` : 'gone')).join(' ')

const run = async ({ player, report, arena }: SelfTestContext): Promise<void> => {
    const room = nestRoom(arena)
    const ground = player.location
    const spawn = (index: number, spawnEvent: string): Jumper =>
        track(player.dimension.spawnEntity(oreChickenId(KIND), { ...ground, x: ground.x + index - FLOCK / 2, z: ground.z + 3 }, { spawnEvent }))
    room.open()
    const free = Array.from({ length: FLOCK }, (_, index) => spawn(index, ENTITY_EVENT_IDS.spawnAdult))
    const walking = Array.from({ length: FLOCK }, (_, index) => spawn(index, ENTITY_EVENT_IDS.approach))
    const nests = NEST_SPOTS.map((x) => room.block(x, 4))
    const asleep = nests.map((block) => occupy(block, KIND))
    try {
        await Promise.all(nests.map(settle))
        nests.forEach((block) => setState(block, { dueAt: machineTime() + PARKED_TICKS }))
        const sleepers = asleep.map(track)
        const everyone = [...free, ...walking, ...sleepers]
        for (let tick = 0; tick < WATCH_TICKS; tick++) {
            everyone.forEach(observe)
            if (tick === CALM_TICKS) report.check('teleport: none in the first 15 seconds', free.every(({ jumps }) => jumps.length === 0), describe(free))
            await system.waitTicks(1)
        }
        const teleported = free.filter(({ jumps }) => jumps.length > 0).length
        report.check('teleport: free End chickens teleport now and then', teleported >= FLOCK / 2, `${teleported} of ${FLOCK}: ${describe(free)}`)
        report.check('teleport: none on the way to a nest', walking.every(({ chicken, jumps }) => chicken.isValid && jumps.length === 0), describe(walking))
        report.check('teleport: none asleep on a nest', sleepers.every(({ chicken, jumps }) => housedOf(chicken) === 'sitting' && jumps.length === 0), describe(sleepers))
        const [woken] = sleepers
        woken.chicken.triggerEvent(ENTITY_EVENT_IDS.moveOut)
        woken.chicken.teleport({ ...ground, z: ground.z + 3 })
        woken.last = woken.chicken.location
        for (let tick = 0; tick < WATCH_TICKS && woken.jumps.length === 0; tick++) {
            await system.waitTicks(1)
            observe(woken)
        }
        report.check('teleport: it teleports again after leaving the nest', woken.jumps.length > 0, describe([woken]))
    } finally {
        ;[...free, ...walking].forEach(({ chicken }) => chicken.isValid && chicken.remove())
        asleep.forEach((chicken) => chicken.isValid && chicken.remove())
        room.close()
    }
}

export const teleportSuite: SelfTestSuite = { name: 'teleport', run }
