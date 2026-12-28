import { system, world, type Block } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { COOP_STATE_PROPERTY_ID, ENTITY_EVENT_IDS, nestChickenId, oreChickenId } from '../../shared/identifiers'
import { readBasket } from '../basket'
import { markedLookOf, ORE_CHICKENS_BY_ID, readChickenState } from '../chickens'
import { COOP } from '../coop'
import { checkAll, freshState } from './SelfTestChecks'
import { reset, type CoopContext } from './SelfTestCoopContext'
import {
    basketIdentity,
    chickenNamed,
    chickensNear,
    containerOf,
    distanceTo,
    eggsOf,
    enter,
    favouriteOf,
    house,
    identity,
    isEmpty,
    isVacant,
    layNow,
    leave,
    marksAround,
    markLookOf,
    nameIn,
    onGround,
    outing,
    OUTING_LIMIT,
    placeCoop,
    placesOf,
    seekNow,
    setSlot,
    settle,
    slotsOf,
    slotType,
    spawnLoose,
    swapItem,
    timesFound,
} from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'

const AIR = 'minecraft:air'
const STONE = 'minecraft:stone'
const DIRT = 'minecraft:dirt'
const [NEST] = COOP.slots.nests
const FORGET_LIMIT = 25
const NO_ROOM_TICKS = 300
const OUTING_TICKS = 1200
const WALK_RADIUS = 10
const PARTLY_BROODED = 700

export const checkTrip = async (context: CoopContext): Promise<void> => {
    const { report, room, arena } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    const favourite = room.block(3, 3, -1)
    favourite.setType(STONE)
    house(block, 0, { kind: 'stone', name: 'Rocky' })
    await settle(block)
    let door = ''
    let left = ''
    const { ticks, wentOut, broken, pecked, place } = await outing(block, 0, [block], ({ location: { x, z } }) => {
        door = `${Math.floor(x) - block.x},${Math.floor(z) - block.z}`
        left = `${String(isEmpty(block, 0))} ${slotType(block, NEST)}`
    })
    await system.waitTicks(20)
    const found = place && basketIdentity(containerOf(place.block).getItem(place.index))
    report.check('coop: the chicken comes out at the door; at once the coop knows nothing of her and her nest is empty', door === '0,1' && left === 'true empty', `cell offset ${door}, slot empty and nest ${left}`)
    report.check(
        'coop: out, peck, into the coop again, no egg from the walk',
        wentOut && pecked && found === identity(oreChickenId('stone'), freshState({ nameTag: 'Rocky' })) && eggsOf(block, 'stone') === 0 && favourite.typeId === STONE,
        `${ticks} ticks, pecked ${pecked}, ${String(found)}, ${eggsOf(block, 'stone')} eggs`,
    )
    const entities = chickensNear(arena.dimension, block.location).length
    report.check('coop: at every tick of the walk the chicken was in exactly one place', broken === 0 && entities === 0, `${broken} ticks without exactly one, ${entities} entity left`)
    const properties = block.getComponent('minecraft:dynamic_properties')
    const bytes = properties?.totalByteCount() ?? 9999
    report.check('coop: saved state is under 1024 bytes and versioned', bytes < 1024 && String(properties?.get(COOP_STATE_PROPERTY_ID)).startsWith('{"v":'), `${bytes} bytes`)
}

const walkOnGround = async ({ report }: CoopContext, block: Block, spot: Block): Promise<void> => {
    spot.setType(STONE)
    house(block, 0, { kind: 'stone', name: 'Free' })
    await settle(block)
    const chicken = await leave(block)
    let pecks = 0
    let farthest = 0
    const listener = world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
        if (entity.id === chicken.id && eventId === ENTITY_EVENT_IDS.reachedFavourite) pecks++
    })
    const ticks = await waitFor(() => {
        if (chicken.isValid) farthest = Math.max(farthest, distanceTo(block, chicken))
        return nameIn(block, 0) === 'Free'
    }, OUTING_LIMIT)
    world.afterEvents.dataDrivenEntityTrigger.unsubscribe(listener)
    report.check(
        'coop: by herself a walk lasts about a minute, with pecks and strolls within 8 blocks, and ends in a coop',
        ticks >= OUTING_TICKS - 100 && ticks < OUTING_TICKS + 700 && pecks >= 1 && farthest > 1.5 && farthest < WALK_RADIUS,
        `${ticks} ticks, ${pecks} pecks, up to ${farthest.toFixed(1)} blocks away`,
    )
}

export const checkWalk = async (context: CoopContext): Promise<void> => {
    await reset(context)
    await onGround(context, 20, (block, spot) => walkOnGround(context, block, spot))
}

export const checkSpecies = async (context: CoopContext): Promise<void> => {
    const { report, room, arena } = context
    const species = [...ORE_CHICKENS_BY_ID.values()]
    const columns = [1, 4, 7]
    const problems: string[] = []
    for (let first = 0; first < species.length; first += 6) {
        await reset(context)
        const batch = species.slice(first, first + 6)
        const coops = columns.slice(0, Math.ceil(batch.length / 2)).map((x) => placeCoop(room.block(x, 1)))
        const placeOf = (index: number): { readonly block: Block; readonly slot: number } => ({ block: coops[Math.floor(index / 2)], slot: index % 2 })
        batch.forEach(({ kind }, index) => {
            const { block, slot } = placeOf(index)
            const spot = room.block(columns[Math.floor(index / 2)] + (slot === 0 ? 1 : -1), 1, -1)
            spot.below()?.setType(DIRT)
            spot.setType(favouriteOf(kind))
            house(block, slot, { kind, name: kind })
        })
        await Promise.all(batch.map((_, index) => settle(placeOf(index).block, placeOf(index).slot)))
        batch.forEach((_, index) => layNow(placeOf(index).block, placeOf(index).slot))
        await system.waitTicks(30)
        const eggs = batch.map(({ kind }, index) => eggsOf(placeOf(index).block, kind))
        const results = await Promise.all(batch.map((_, index) => outing(placeOf(index).block, placeOf(index).slot, coops)))
        await system.waitTicks(30)
        batch.forEach(({ kind }, index) => {
            const { wentOut, broken, pecked, events, ticks, place } = results[index]
            const found = place && basketIdentity(containerOf(place.block).getItem(place.index))
            const picture = place && slotType(place.block, COOP.slots.nests[place.index])
            if (!wentOut || broken > 0 || !pecked || found !== identity(oreChickenId(kind), freshState({ nameTag: kind })) || eggs[index] !== 1 || picture !== nestChickenId(kind)) {
                problems.push(`${kind}: out ${wentOut}, ${broken} broken ticks, ${ticks} ticks, events ${events.join(' ')}, ${String(found)}, ${eggs[index]} eggs, ${String(picture)}`)
            }
        })
        const left = chickensNear(arena.dimension, room.block(4, 4).location).length
        if (left > 0) problems.push(`${left} chickens left after batch ${first / 6 + 1}`)
    }
    checkAll(report, 'coop: all species lay their own egg, make one full walk with a peck and show in the nest of the coop they enter', species.length, problems)
}

export const checkPair = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    room.block(3, 3, -1).setType(STONE)
    room.block(1, 3, -1).setType(favouriteOf('wood'))
    house(block, 0, { kind: 'stone', name: 'One' })
    house(block, 1, { kind: 'wood', name: 'Two' })
    await settle(block, 0, 1)
    const both = [outing(block, 0), outing(block, 1)]
    const together = await waitFor(() => isEmpty(block, 0) && isEmpty(block, 1), 100)
    const [one, two] = await Promise.all(both)
    const found = [0, 1].map((slot) => nameIn(block, slot)).sort().join()
    report.check('coop: two chickens walk on their own and both find a nest', together < 100 && one.broken + two.broken === 0 && found === 'One,Two', `out together ${together < 100}, ${found}, ${one.broken + two.broken} broken ticks`)
}

export const checkOutside = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    room.block(3, 3, -1).setType(STONE)
    house(block, 0, { kind: 'stone', name: 'Before' })
    await settle(block)
    const walker = await leave(block)
    walker.nameTag = 'Renamed'
    seekNow(walker)
    const renamed = await enter([block], 'Renamed')
    report.check('coop: what changed outside comes back with her', renamed.place !== undefined, `after ${renamed.ticks} ticks`)

    await reset(context)
    const coop = placeCoop(room.block(2, 3))
    room.block(3, 3, -1).setType(favouriteOf('copper'))
    house(coop, 0, { kind: 'copper', name: 'Coppy', oxidation: 1 })
    await settle(coop)
    const chicken = await leave(coop)
    await system.waitTicks(3)
    for (let round = 0; round < 100; round++) chicken.triggerEvent('oc:oxidation_tick')
    await system.waitTicks(5)
    const outside = readChickenState(chicken).oxidation
    seekNow(chicken)
    const { place } = await enter([coop], 'Coppy')
    const basket = place && containerOf(place.block).getItem(place.index)
    report.check('coop: copper does not oxidize on a walk and keeps its stage', outside === 1 && basket !== undefined && readBasket(basket).oxidation === 1, `stage ${outside} after 100 oxidation timers, back ${place !== undefined}`)
    coop.setType(AIR)
    await system.waitTicks(20)
    const freed = chickenNamed(coop, 'Coppy')
    for (let round = 0; round < 100 && freed && readChickenState(freed).oxidation < 2; round++) {
        freed.triggerEvent('oc:oxidation_tick')
        await system.waitTicks(1)
    }
    report.check('coop: once loose it oxidizes again', freed !== undefined && readChickenState(freed).oxidation === 2, freed ? `stage ${readChickenState(freed).oxidation}` : 'not found')
}

export const checkMarks = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const block = placeCoop(room.block(4, 4))
    room.block(5, 4, -1).setType(AIR)
    room.block(3, 4, -1).setType(AIR)
    house(block, 0, { kind: 'stone', name: 'Goes' })
    house(block, 1, { kind: 'coal', name: 'Stays' })
    await settle(block, 0, 1)
    const looks = (): string => marksAround(block).map(markLookOf).sort((first, second) => first - second).join()
    const wanted = ['stone', 'coal'].map(markedLookOf)
    const both = [...wanted].sort((first, second) => first - second).join()
    await waitFor(() => looks() === both, 60)
    const before = looks()
    await leave(block)
    const ticks = await waitFor(() => looks() === `${wanted[1]}`, 200)
    report.check('coop: the hologram of a chicken that leaves goes at once, the one of the chicken inside stays', before === both && ticks <= FORGET_LIMIT, `${before}, then ${looks()} after ${ticks} ticks`)
    await system.waitTicks(200)
    report.check('coop: while she is out her block is not shown and the coop is vacant', isEmpty(block, 0) && looks() === `${wanted[1]}` && isVacant(block), `slot ${JSON.stringify(slotsOf(block)[0])}, looks ${looks()}, vacant ${isVacant(block)}`)
}

export const checkNoFixedHome = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    room.block(3, 3, -1).setType(STONE)
    house(block, 0, { kind: 'stone', name: 'First' })
    house(block, 1, { kind: 'stone', name: 'Second' })
    await settle(block, 0, 1)
    const first = await leave(block)
    spawnLoose(room.block(2, 5), { kind: 'stone', name: 'Third' })
    const taken = await enter([block], 'Third', 600)
    report.check('coop: another chicken takes the place of the one outside', taken.place?.index === 0, `in slot ${String(taken.place?.index)} after ${taken.ticks} ticks`)
    seekNow(first)
    await system.waitTicks(NO_ROOM_TICKS)
    const waits = first.isValid && timesFound([block], 'First') === 1 && [0, 1].map((slot) => nameIn(block, slot)).sort().join() === 'Second,Third'
    swapItem(block, 1)
    const { place, ticks } = await enter([block], 'First', 600)
    report.check('coop: without room she stays free, and goes in when a place opens', waits && place?.index === 1, `free for ${NO_ROOM_TICKS} ticks ${waits}, in slot ${String(place?.index)} ${ticks} ticks after it opened`)
}

const twoCoops = async ({ report }: CoopContext, first: Block, clean: (() => void)[]): Promise<void> => {
    const second = first.offset({ x: 7, y: 0, z: 0 })
    const pecked = first.offset({ x: 6, y: -1, z: 0 })
    if (!second || !pecked) throw new Error('No ground for two coops')
    const { permutation } = pecked
    clean.push(() => {
        second.setType(AIR)
        pecked.setPermutation(permutation)
    })
    placeCoop(second)
    pecked.setType(STONE)
    const coops = [first, second]
    house(first, 0, { kind: 'stone', name: 'Rover' })
    await settle(first)
    const there = await outing(first, 0, coops)
    report.check(
        'coop: she goes into the coop nearest to the block she pecked, not into the one she left',
        there.pecked && there.broken === 0 && there.place?.block.x === second.x && isEmpty(first, 0),
        `pecked ${there.pecked}, in ${there.place?.block.x === second.x ? 'the near one' : there.place ? 'the old one' : 'none'} after ${there.ticks} ticks, ${there.broken} broken ticks`,
    )
    if (!there.place) return
    const { block, index } = there.place
    setSlot(block, index, { eggIn: PARTLY_BROODED })
    const rover = await leave(block, index)
    rover.teleport(first.offset({ x: -2, y: 0, z: 0 })?.bottomCenter() ?? rover.location)
    await system.waitTicks(5)
    seekNow(rover)
    await waitFor(() => placesOf(coops, 'Rover').length > 0, 600)
    await system.waitTicks(25)
    const [back] = placesOf(coops, 'Rover')
    const { eggIn = 0, leaveAt = 0 } = back ? slotsOf(back.block)[back.index] : {}
    report.check('coop: another time she goes into the other coop', back?.block.x === first.x && isEmpty(second, 0), back ? `coop at ${back.block.x - first.x}` : 'none')
    report.check('coop: her unfinished egg goes with her', eggIn > PARTLY_BROODED - 60 && eggIn <= PARTLY_BROODED, `${eggIn} of ${PARTLY_BROODED} ticks left`)
    const stay = leaveAt - machineTime()
    report.check('coop: she gets a new stay of 2 to 4 minutes there', stay > 2300 && stay <= 4800, `${stay} ticks`)
}

export const checkTwoCoops = async (context: CoopContext): Promise<void> => {
    await reset(context)
    await onGround(context, -24, async (block) => {
        const clean: (() => void)[] = []
        try {
            await twoCoops(context, block, clean)
        } finally {
            clean.forEach((restore) => restore())
        }
    })
}
