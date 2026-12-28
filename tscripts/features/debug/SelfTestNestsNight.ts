import { system, WeatherType, world, type Block, type Entity } from '@minecraft/server'
import { chickenNamed, distanceTo, enter, isLoose, placeCoop, spawnLoose } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'
import { FIRST_REST_TICKS, nests } from '../nests'
import { eggsOf, favouriteOf, housedOf, placeNest, residentOf, setState, settle, stateOf } from './SelfTestNestRig'
import type { SelfTestContext, SelfTestSuite } from './types'

const AIR = 'minecraft:air'
const NIGHT = 18000
const NOON = 6000
const WALK = 9
const CAMP = 4
const WALK_LIMIT = 700
const STAY_TICKS = 900
const AWAY_TICKS = 400
const FIELD_OFFSET = 24
const LAY_LIMIT = 3200
const FLOCK = [
    { kind: 'stone', name: 'Stone' },
    { kind: 'end', name: 'End' },
    { kind: 'magma', name: 'Magma' },
    { kind: 'copper', name: 'Copper', oxidation: 1 },
    { kind: 'wood', name: 'Chick', baby: true },
] as const

const topOf = ({ arena, player }: SelfTestContext, dx: number, dz: number): Block => {
    const { x, z } = player.location
    const ground = arena.dimension.getTopmostBlock({ x: x + dx, z: z + dz })?.above()
    if (!ground) throw new Error('No ground beside the arena')
    return ground
}

const spread = (nest: Block, chickens: readonly Entity[]): readonly string[] =>
    chickens.map((chicken) => `${chicken.isValid ? `${chicken.nameTag} ${distanceTo(nest, chicken).toFixed(1)}` : 'gone'}`)

const isNear = (nest: Block, chicken: Entity): boolean => chicken.isValid && distanceTo(nest, chicken) <= CAMP

const checkNight = async (context: SelfTestContext): Promise<void> => {
    const { report } = context
    const nest = placeNest(topOf(context, FIELD_OFFSET, 0), 'clay')
    const places = FLOCK.map((_, index) => topOf(context, FIELD_OFFSET + WALK, index * 2 - 4))
    const chickens = FLOCK.map((chicken, index) => spawnLoose(places[index], chicken))
    try {
        await system.waitTicks(40)
        const early = chickens.filter((chicken) => isNear(nest, chicken)).length
        world.setTimeOfDay(NIGHT)
        const walked = await waitFor(() => chickens.every((chicken) => isNear(nest, chicken)), WALK_LIMIT)
        report.check('nests: at night every chicken without a coop goes to the wild nest', early === 0 && walked < WALK_LIMIT, `${walked} ticks: ${spread(nest, chickens).join(', ')}`)

        let strays = 0
        let samples = 0
        await waitFor(() => {
            samples += chickens.length
            strays += chickens.filter((chicken) => !isNear(nest, chicken)).length
            return false
        }, STAY_TICKS)
        report.check('nests: they stay around it all night', strays / samples < 0.1, `${((100 * strays) / samples).toFixed(1)} % of the time farther than ${CAMP} blocks`)

        world.setTimeOfDay(NOON)
        await system.waitTicks(60)
        chickens.forEach((chicken, index) => chicken.teleport(places[index].bottomCenter()))
        await system.waitTicks(AWAY_TICKS)
        const back = chickens.filter((chicken) => isNear(nest, chicken)).length
        const loose = chickens.filter(isLoose).length
        report.check('nests: by day they walk free again', back <= 1 && loose === chickens.length, `${back} near, ${loose} loose: ${spread(nest, chickens).join(', ')}`)
        world.setTimeOfDay(NIGHT)
        chickens.forEach((chicken, index) => chicken.teleport(places[index].bottomCenter()))
        const again = await waitFor(() => chickens.every((chicken) => isNear(nest, chicken)), WALK_LIMIT)
        report.check('nests: the next night they come back', again < WALK_LIMIT, `${again} ticks: ${spread(nest, chickens).join(', ')}`)
    } finally {
        world.setTimeOfDay(NOON)
        chickens.filter(({ isValid }) => isValid).forEach((chicken) => chicken.remove())
        nest.setType(AIR)
        await system.waitTicks(10)
    }
}

const checkCoopFirst = async (context: SelfTestContext): Promise<void> => {
    const { report } = context
    const nest = placeNest(topOf(context, -FIELD_OFFSET, 0), 'clay')
    const coop = placeCoop(topOf(context, -FIELD_OFFSET - 7, 0))
    try {
        world.setTimeOfDay(NIGHT)
        await system.waitTicks(40)
        const cell = topOf(context, -FIELD_OFFSET + 5, 0)
        const names = ['First', 'Second', 'Third']
        names.forEach((name) => spawnLoose(cell, { kind: 'stone', name }))
        const housed = await waitFor(() => names.filter((name) => chickenNamed(nest, name)).length === 1, WALK_LIMIT * 2)
        const [left] = names.flatMap((name) => chickenNamed(nest, name) ?? [])
        const camped = await waitFor(() => left !== undefined && isNear(nest, left), WALK_LIMIT)
        report.check('nests: a coop with room comes first, the one left over goes to the nest', housed < WALK_LIMIT * 2 && camped < WALK_LIMIT, `two inside after ${housed} ticks, the third at the nest after ${camped} more`)
        coop.setType(AIR)
        await system.waitTicks(20)
        names.flatMap((name) => chickenNamed(nest, name) ?? []).forEach((chicken) => chicken.remove())
        const next = placeCoop(topOf(context, -FIELD_OFFSET - 7, 0))
        const camper = spawnLoose(topOf(context, -FIELD_OFFSET + 1, 1), { kind: 'stone', name: 'Camper' })
        const { ticks } = await enter([next], 'Camper', WALK_LIMIT)
        report.check('nests: a chicken at the nest still goes into a coop that has room', ticks < WALK_LIMIT, `${ticks} ticks, ${camper.isValid ? 'outside' : 'inside'}`)
        next.setType(AIR)
    } finally {
        world.setTimeOfDay(NOON)
        await system.waitTicks(10)
        context.arena.dimension.getEntities({ families: ['chicken'], location: nest.location, maxDistance: 24 }).forEach((chicken) => chicken.remove())
        coop.setType(AIR)
        nest.setType(AIR)
    }
}

const checkOwner = async (context: SelfTestContext): Promise<void> => {
    const { report } = context
    const nest = placeNest(topOf(context, FIELD_OFFSET, 0), 'stone')
    const floor = nest.offset({ x: 2, y: -1, z: 0 })
    const ground = floor?.permutation
    const chickens = (): readonly Entity[] => context.arena.dimension.getEntities({ families: ['chicken'], location: nest.location, maxDistance: 32 })
    let coop: Block | undefined
    try {
        floor?.setType(favouriteOf('stone'))
        nests.attract(nest)
        await settle(nest)
        const chicken = residentOf(nest)
        if (!chicken) throw new Error('No chicken in the nest')
        const rested = await waitFor(() => housedOf(chicken) === 'free', FIRST_REST_TICKS + 200)
        report.check('nests: on its arrival it lies down for 1 minute', rested >= FIRST_REST_TICKS - 60 && rested < FIRST_REST_TICKS + 60, `${rested} ticks`)
        let farthest = 0
        const back = await waitFor(() => {
            farthest = Math.max(farthest, distanceTo(nest, chicken))
            return eggsOf(nest) === 1
        }, LAY_LIMIT)
        report.check('nests: then it walks around the nest and comes back to lay', back >= 1500 && back < LAY_LIMIT && farthest > 2 && farthest < 12 && housedOf(chicken) === 'sitting', `egg after ${back} ticks, up to ${farthest.toFixed(1)} blocks away`)
        const up = await waitFor(() => housedOf(chicken) === 'free', 300)
        report.check('nests: after the egg it leaves again, and no other chicken comes', up < 300 && chickens().length === 1 && stateOf(nest).residentId === chicken.id, `${up} ticks, ${chickens().length} chicken`)

        setState(nest, { dueAt: undefined })
        coop = placeCoop(topOf(context, FIELD_OFFSET + 6, 5))
        const housed = await waitFor(() => !chicken.isValid, WALK_LIMIT * 2)
        const freed = await waitFor(() => stateOf(nest).residentId === undefined, 300)
        await system.waitTicks(30)
        report.check('nests: when it goes into a coop the nest waits for a new one', housed < WALK_LIMIT * 2 && freed < 300 && stateOf(nest).dueAt !== undefined, `in after ${housed} ticks, nest free ${freed} ticks later`)
    } finally {
        coop?.setType(AIR)
        nest.setType(AIR)
        if (ground) floor?.setPermutation(ground)
        await system.waitTicks(10)
        chickens().forEach((chicken) => chicken.remove())
    }
}

const runOwner = async (context: SelfTestContext): Promise<void> => {
    context.arena.dimension.setWeather(WeatherType.Clear)
    world.setTimeOfDay(NOON)
    await system.waitTicks(20)
    await checkOwner(context)
}

export const nestsOwnerSuite: SelfTestSuite = { name: 'nests_owner', run: runOwner }

const run = async (context: SelfTestContext): Promise<void> => {
    context.arena.dimension.setWeather(WeatherType.Clear)
    world.setTimeOfDay(NOON)
    await system.waitTicks(20)
    await checkNight(context)
    await checkCoopFirst(context)
}

export const nestsNightSuite: SelfTestSuite = { name: 'nests_night', run }
