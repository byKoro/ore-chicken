import { BlockPermutation, GameMode, ItemStack, system, world, type Block, type Entity } from '@minecraft/server'
import { COOP_EXPANSION_ID, COOP_MARKER_ID, ENTITY_PROPERTY_IDS, MARKER_FACES, upgradeId } from '../../shared/identifiers'
import { markedLookOf, ORE_CHICKENS_BY_ID } from '../chickens'
import { COOP, EXPANDED_COOP } from '../coop'
import { reset, type CoopContext } from './SelfTestCoopContext'
import { eggsOf, favouriteOf, house, keepIn, layNow, marksAround, markLookOf, outing, placeCoop, settle, slotsOf, swapItem } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'
import { put, roomSuite, stack } from './SelfTestFlowRig'
import { withTestHand } from './SelfTestHand'
import { askHelper } from './SelfTestHelper'
import type { NestRoom } from './SelfTestNestRig'

const STONE = 'minecraft:stone'
const COAL_ORE = 'minecraft:coal_ore'
const DIRT = 'minecraft:dirt'
const AIR = 'minecraft:air'
const BREAK = 0
const [STONE_LOOK, COAL_LOOK] = ['stone', 'coal'].map(markedLookOf)
const NOTICE_TICKS = 50
const ASLEEP_TICKS = 130
const SPOT = [4, 4] as const

const markersIn = (room: NestRoom): readonly Entity[] => room.block(...SPOT).dimension.getEntities({ type: COOP_MARKER_ID, location: room.block(...SPOT).center(), maxDistance: 5 })
const facesOf = (marker: Entity): readonly string[] => MARKER_FACES.filter((_, index) => Math.floor(Number(marker.getProperty(ENTITY_PROPERTY_IDS.markerFaces)) / 2 ** index) % 2 === 1)
const looks = (room: NestRoom): string =>
    markersIn(room)
        .map(markLookOf)
        .sort((first, second) => first - second)
        .join()
const cellOf = (marker: Entity): Block => {
    const { x, y, z } = marker.location
    const cell = marker.dimension.getBlock({ x, y: y - 0.5, z })
    if (!cell) throw new Error('The marked block is not loaded')
    return cell
}

const isSamePlace = (first: Block, second: Block): boolean => first.x === second.x && first.y === second.y && first.z === second.z

const pave = (room: NestRoom, typeId: string): void => {
    for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) room.block(x, z, -1).setType(typeId)
}

const coopWithBoth = (room: NestRoom): Block => {
    const coop = placeCoop(room.block(...SPOT))
    house(coop, 0, { kind: 'stone', name: 'Rocky' })
    house(coop, 1, { kind: 'coal', name: 'Sooty' })
    return coop
}

const isAround = (coop: Block, { x, y, z }: Block): boolean => y === coop.y - 1 && Math.max(Math.abs(x - coop.x), Math.abs(z - coop.z)) === 1

const checkShown = async ({ report, room }: CoopContext): Promise<void> => {
    pave(room, DIRT)
    const coop = coopWithBoth(room)
    await system.waitTicks(NOTICE_TICKS)
    const cells = markersIn(room).map(cellOf)
    const places = new Set(cells.map(({ x, z }) => `${x}/${z}`)).size
    report.check('holograms: two blocks of the floor around the coop turn red, none under it', looks(room) === `${BREAK},${BREAK}` && places === 2 && cells.every((cell) => isAround(coop, cell)), `${looks(room)}, ${places} places`)
    cells[0]?.setType(AIR)
    await system.waitTicks(NOTICE_TICKS)
    const half = looks(room)
    cells[1]?.setType(AIR)
    await system.waitTicks(NOTICE_TICKS)
    report.check('holograms: each hole shows the block to place', half.startsWith(`${BREAK},`) && half !== `${BREAK},${BREAK}` && looks(room) === `${STONE_LOOK},${COAL_LOOK}`, `${half} then ${looks(room)}`)
    swapItem(coop, 1)
    await system.waitTicks(NOTICE_TICKS)
    report.check('holograms: the one of a chicken taken out goes away', looks(room) === `${STONE_LOOK}`, looks(room))
    coop.setType(AIR)
    await system.waitTicks(NOTICE_TICKS)
    report.check('holograms: gone with the coop', looks(room) === '', looks(room))
}

const checkFaces = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    pave(room, DIRT)
    const coop = placeCoop(room.block(...SPOT))
    house(coop, 0, { kind: 'stone', name: 'Rocky' })
    await system.waitTicks(NOTICE_TICKS)
    const [red] = markersIn(room)
    if (!red) {
        report.check('holograms: only faces not touching a block are drawn', false, 'no mark')
        return
    }
    const cell = cellOf(red)
    cell.below()?.setType(DIRT)
    const solid = facesOf(red).join()
    cell.setType(AIR)
    await system.waitTicks(NOTICE_TICKS)
    const [marker] = markersIn(room)
    const hole = marker ? facesOf(marker).join() : 'no mark'
    cell.west()?.setType(AIR)
    cell.south()?.setType(AIR)
    await system.waitTicks(NOTICE_TICKS)
    const [last] = markersIn(room)
    const beside = last && isSamePlace(cellOf(last), cell) ? facesOf(last).join() : 'mark moved'
    report.check('holograms: only faces not touching a block are drawn', solid === 'up' && hole === 'up' && beside === 'up,south,west', `solid ${solid}, hole ${hole}, open beside ${beside}`)
}

const arrowThrough = async (marker: Entity): Promise<string> => {
    const { x, y, z } = marker.location
    const hits: string[] = []
    const onEntity = world.afterEvents.projectileHitEntity.subscribe((event) => hits.push(event.getEntityHit()?.entity?.typeId ?? 'entity'))
    const onBlock = world.afterEvents.projectileHitBlock.subscribe((event) => hits.push(event.getBlockHit().block.typeId))
    const arrow = marker.dimension.spawnEntity('minecraft:arrow', { x, y: y + 1.2, z })
    arrow.getComponent('minecraft:projectile')?.shoot({ x: 0, y: -1, z: 0 })
    await system.waitTicks(20)
    world.afterEvents.projectileHitEntity.unsubscribe(onEntity)
    world.afterEvents.projectileHitBlock.unsubscribe(onBlock)
    if (arrow.isValid) arrow.remove()
    return hits.join()
}

const checkPlaced = async ({ report, room, player }: CoopContext): Promise<void> => {
    pave(room, DIRT)
    room.block(SPOT[0] - 1, SPOT[1] - 1, -1).setType(COAL_ORE)
    coopWithBoth(room)
    await system.waitTicks(NOTICE_TICKS)
    report.check('holograms: none for a block that is already there', looks(room) === `${BREAK}`, looks(room))
    const [marker] = markersIn(room)
    if (!marker) return
    const above = { ...marker.location, y: marker.location.y + 1.5 }
    const seen = marker.dimension.getEntitiesFromRay(above, { x: 0, y: -1, z: 0 }, { maxDistance: 4 }).filter(({ entity }) => entity.typeId === COOP_MARKER_ID)
    const arrow = await arrowThrough(marker)
    const hurt = marker.applyDamage(100)
    report.check('holograms: rays and arrows pass through the mark and nothing hurts it', seen.length === 0 && arrow === DIRT && !hurt && marker.isValid, `${seen.length} seen, arrow hit ${arrow}, hurt ${hurt}`)
    if (!(await askHelper(player, 'ping'))) return
    const cell = cellOf(marker)
    const base = cell.below()
    if (!base) return
    const { permutation } = base
    base.setType(DIRT)
    cell.setType(AIR)
    await system.waitTicks(NOTICE_TICKS)
    const shown = looks(room)
    player.teleport({ x: cell.x + 0.5, y: cell.y + 1, z: cell.z + 2.5 }, { facingLocation: cell.center() })
    await system.waitTicks(5)
    await withTestHand(player, GameMode.Survival, async (hand) => {
        hand.hold(new ItemStack(STONE, 2))
        await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: base.location })
        await system.waitTicks(NOTICE_TICKS)
    })
    report.check('holograms: a player puts the block right into it', shown === `${STONE_LOOK}` && cell.typeId === STONE && looks(room) === '', `${shown}, ${cell.typeId}, ${looks(room)}`)
    base.setPermutation(permutation)
}

const poke = (coop: Block): void =>
    slotsOf(coop).forEach(({ kind }, slot) => {
        if (kind === undefined) return
        keepIn(coop, slot)
        layNow(coop, slot)
    })

const checkSimulator = async ({ report, room }: CoopContext): Promise<void> => {
    pave(room, DIRT)
    room.block(...SPOT, -1).setType(STONE)
    const coop = placeCoop(room.block(...SPOT))
    house(coop, 0, { kind: 'stone', name: 'Rocky' })
    put(coop, COOP.slots.upgrades[0], stack(upgradeId('simulator')))
    await settle(coop)
    layNow(coop)
    await system.waitTicks(100)
    const under = eggsOf(coop, 'stone')
    room.block(SPOT[0] + 1, SPOT[1], -1).setType(STONE)
    await system.waitTicks(100)
    report.check('holograms: with the simulator the block counts around the coop, not under it', under === 0 && eggsOf(coop, 'stone') >= 1, `${under} under, ${eggsOf(coop, 'stone')} around`)
}

const placeExpandedAt = async (room: NestRoom, direction: string): Promise<Block> => {
    const coop = placeCoop(room.block(...SPOT), direction)
    room.block(...SPOT, 1).setPermutation(BlockPermutation.resolve<string>(COOP_EXPANSION_ID))
    await system.waitTicks(5)
    return coop
}

const RING = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => ({ x, z }))).filter(({ x, z }) => x !== 0 || z !== 0)
const FLOW_TICKS = 400
const LAY_LIMIT = 700
const EXPANDED_TICKS = 600
const EXPANDED = [
    ['north', STONE],
    ['east', 'minecraft:infested_stone'],
    ['south', 'minecraft:cobblestone'],
    ['west', 'minecraft:infested_cobblestone'],
] as const

const CORNERS = [
    [1, 1],
    [7, 1],
    [1, 7],
    [7, 7],
] as const

const placeExpanded = (block: Block): Block => {
    const coop = placeCoop(block)
    coop.above()?.setPermutation(BlockPermutation.resolve<string>(COOP_EXPANSION_ID))
    return coop
}

const checkCells = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    for (const kind of ['stone', 'slime'] as const) {
        const problems: string[] = []
        for (const batch of [RING.slice(0, 4), RING.slice(4)]) {
            await reset(context)
            pave(room, 'minecraft:grass_block')
            const coops = batch.map(({ x, z }, index) => {
                const [centreX, centreZ] = CORNERS[index]
                room.block(centreX + x, centreZ + z, -1).setType(favouriteOf(kind))
                return { coop: placeExpanded(room.block(centreX, centreZ)), cell: `${x}/${z}` }
            })
            await system.waitTicks(5)
            coops.forEach(({ coop }, index) => house(coop, 0, { kind, name: `Pecker${index}` }))
            await Promise.all(coops.map(({ coop }) => settle(coop)))
            const walks = await Promise.all(coops.map(({ coop }) => outing(coop, 0, coops.map((other) => other.coop))))
            walks.forEach(({ pecked, events, ticks }, index) => {
                if (!pecked) problems.push(`${coops[index].cell}: ${ticks} ticks, ${events.join(' ')}`)
            })
        }
        report.check(`holograms: the ${kind} chicken pecks its block in all 8 cells`, problems.length === 0, problems.join('; ') || '8 of 8')
    }
}

const checkExpanded = async (context: CoopContext): Promise<void> => {
    const { report, room, player } = context
    if (!(await askHelper(player, 'ping'))) return
    for (const [index, [direction, typeId]] of EXPANDED.entries()) {
        await reset(context)
        pave(room, 'minecraft:grass_block')
        const coop = await placeExpandedAt(room, direction)
        house(coop, index, { kind: 'stone', name: 'Rocky' })
        await system.waitTicks(NOTICE_TICKS)
        const red = looks(room)
        const [marker] = markersIn(room)
        const cell = marker && cellOf(marker)
        if (!cell) {
            report.check(`holograms: expanded coop facing ${direction}`, false, `no mark, ${coop.typeId}`)
            continue
        }
        const base = cell.below()
        if (!base) return
        const { permutation } = base
        base.setType(DIRT)
        const seen: string[] = []
        await withTestHand(player, GameMode.Survival, async (hand) => {
            player.teleport({ x: cell.x + 0.5, y: cell.y + 1, z: cell.z + 0.5 + (cell.z >= coop.z ? 1.5 : -1.5) }, { facingLocation: cell.center() })
            await system.waitTicks(5)
            await askHelper(player, 'break', { location: cell.location })
            seen.push(cell.typeId)
            await system.waitTicks(NOTICE_TICKS)
            seen.push(looks(room))
            hand.hold(new ItemStack(typeId, 2))
            await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: base.location })
            await system.waitTicks(NOTICE_TICKS)
            seen.push(cell.typeId, looks(room))
        })
        base.setPermutation(permutation)
        const laid = await waitFor(() => {
            poke(coop)
            return eggsOf(coop, 'stone') > 0
        }, EXPANDED_TICKS)
        report.check(
            `holograms: expanded coop facing ${direction}, slot ${index}: red, hole, ${typeId} by hand, then it lays`,
            laid < EXPANDED_TICKS && red === `${BREAK}` && seen.join() === `${AIR},${STONE_LOOK},${typeId},`,
            `${red}, ${seen.join()}, ${eggsOf(coop, 'stone')} eggs after ${laid} ticks`,
        )
    }
}

const isEach = <Value>(values: readonly Value[], wanted: Value): boolean => values.every((value) => value === wanted)

const checkFlow =
    (kind: 'stone' | 'coal', typeId: string) =>
    async (context: CoopContext): Promise<void> => {
        const { report, room } = context
        const look = markedLookOf(kind)
        pave(room, DIRT)
        const coops = CORNERS.map(([x, z], index) => {
            const coop = placeCoop(room.block(x, z))
            const expanded = index >= 2
            if (expanded) room.block(x, z, 1).setPermutation(BlockPermutation.resolve<string>(COOP_EXPANSION_ID))
            return { coop, expanded, simulated: index % 2 === 1, hole: room.block(x + (x === 1 ? 1 : -1), z, -1) }
        })
        await system.waitTicks(5)
        coops.forEach(({ coop, expanded, simulated }) => {
            const { chickens, upgrades } = (expanded ? EXPANDED_COOP : COOP).slots
            chickens.forEach((slot) => house(coop, slot, { kind, name: `Flow${slot}` }))
            if (simulated) put(coop, upgrades[0], stack(upgradeId('simulator')))
        })
        const marksOf = (): readonly string[] =>
            coops.map(({ coop }) => marksAround(coop).map(markLookOf).join('+'))
        const eggs = (): readonly number[] => coops.map(({ coop }) => eggsOf(coop, kind))
        const gainedIn = async (ticks: number): Promise<readonly number[]> => {
            const before = eggs()
            const end = system.currentTick + ticks
            while (system.currentTick < end) {
                coops.forEach(({ coop }) => poke(coop))
                await system.waitTicks(20)
            }
            return eggs().map((count, index) => count - before[index])
        }
        const name = `flow of ${kind} (2 chickens, + simulator, 4 chickens, + simulator)`
        const idle = await gainedIn(FLOW_TICKS)
        report.check(`${name}: solid ground, one block red and no eggs`, isEach(marksOf(), `${BREAK}`) && isEach(idle, 0), `marks ${marksOf().join(' ')}, eggs ${idle.join()}`)
        coops.forEach(({ hole }) => hole.setType(AIR))
        await system.waitTicks(NOTICE_TICKS)
        const inHole = marksOf()
        coops.forEach(({ hole }) => hole.setType('minecraft:snow_layer'))
        await system.waitTicks(NOTICE_TICKS)
        report.check(`${name}: a place to put it, nothing red`, isEach(inHole, `${look}`) && isEach(marksOf(), `${look}`), `hole ${inHole.join(' ')}, snow ${marksOf().join(' ')}`)
        coops.forEach(({ hole }) => hole.setType(typeId))
        await system.waitTicks(NOTICE_TICKS)
        const placed = marksOf()
        const laid = await gainedIn(FLOW_TICKS)
        report.check(`${name}: one block, no mark at all and every coop lays`, isEach(placed, '') && isEach(marksOf(), '') && laid.every((count) => count > 0), `marks "${placed.join(' ')}" "${marksOf().join(' ')}", eggs ${laid.join()}`)
        coops.forEach(({ hole }) => hole.setType(AIR))
        const without = await gainedIn(FLOW_TICKS)
        report.check(`${name}: block taken away, shown again and no eggs`, isEach(marksOf(), `${look}`) && isEach(without, 0), `marks ${marksOf().join(' ')}, eggs ${without.join()}`)
        coops.forEach(({ hole }) => hole.setType(typeId))
        const again = await gainedIn(FLOW_TICKS)
        report.check(`${name}: put back, lays again`, isEach(marksOf(), '') && again.every((count) => count > 0), `eggs ${again.join()}`)
    }

const checkEverySpecies = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const kinds = [...ORE_CHICKENS_BY_ID.values()].map(({ kind }) => kind)
    const perCoop = EXPANDED_COOP.slots.chickens.length
    const problems: string[] = []
    for (let first = 0; first < kinds.length; first += perCoop) {
        await reset(context)
        pave(room, 'minecraft:grass_block')
        const housed = kinds.slice(first, first + perCoop)
        const coop = placeExpanded(room.block(...SPOT))
        await system.waitTicks(5)
        housed.forEach((kind, slot) => house(coop, slot, { kind, name: kind }))
        if ((first / perCoop) % 2 === 1) put(coop, EXPANDED_COOP.slots.upgrades[0], stack(upgradeId('simulator')))
        await system.waitTicks(NOTICE_TICKS)
        const marks = marksAround(coop)
        if (marks.length !== housed.length || marks.some((marker) => markLookOf(marker) !== BREAK)) problems.push(`${housed.join('+')}: ${marks.map(markLookOf).join()} on solid ground`)
        marks.map(cellOf).forEach((cell) => {
            cell.below()?.setType(DIRT)
            cell.setType(AIR)
        })
        await system.waitTicks(NOTICE_TICKS)
        const holes = new Map(marksAround(coop).map((marker) => [markLookOf(marker), cellOf(marker)]))
        housed.forEach((kind) => {
            const hole = holes.get(markedLookOf(kind))
            if (hole) hole.setType(favouriteOf(kind))
            else problems.push(`${kind}: not shown in a hole`)
        })
        await system.waitTicks(NOTICE_TICKS)
        const left = marksAround(coop)
        if (left.length > 0) problems.push(`${housed.join('+')}: still ${left.map(markLookOf).join()}`)
        await waitFor(() => {
            poke(coop)
            return housed.every((kind) => eggsOf(coop, kind) > 0)
        }, LAY_LIMIT)
        housed.filter((kind) => eggsOf(coop, kind) === 0).forEach((kind) => problems.push(`${kind}: no egg`))
    }
    report.check('holograms: all species, four to a coop: red, then their block, then no mark, and they lay', problems.length === 0, problems.join('; ') || `${kinds.length} of ${kinds.length}`)
}

const checkFavouriteFloor = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    pave(room, STONE)
    const coop = coopWithBoth(room)
    await system.waitTicks(NOTICE_TICKS)
    const red = looks(room)
    marksAround(coop).map(cellOf).forEach((cell) => cell.setType(AIR))
    await system.waitTicks(NOTICE_TICKS)
    const [hole] = marksAround(coop)
    const shown = marksAround(coop).map(markLookOf).join()
    if (hole) cellOf(hole).setType(COAL_ORE)
    const ticks = await waitFor(() => {
        poke(coop)
        return eggsOf(coop, 'coal') > 0 && eggsOf(coop, 'stone') > 0
    }, LAY_LIMIT)
    report.check('holograms: a floor made of the block of one chicken still has a place for the other', red.split(',').includes(`${BREAK}`) && shown === `${COAL_LOOK}` && ticks < LAY_LIMIT, `${red}, ${shown}, both laid after ${ticks} ticks`)

    pave(room, 'minecraft:bedrock')
    room.block(SPOT[0] + 1, SPOT[1], -1).setType(STONE)
    await system.waitTicks(ASLEEP_TICKS)
    report.check('holograms: the only block a chicken has is never painted red', marksAround(coop).length === 0, `${marksAround(coop).length} marks`)
}

export const hologramsSuite = roomSuite('holograms', [checkEverySpecies, checkFavouriteFloor, checkShown, checkFaces, checkPlaced, checkSimulator, checkExpanded, checkCells])

export const hologramsFlowSuite = roomSuite('holograms_flow', [checkFlow('stone', STONE), checkFlow('coal', COAL_ORE)])
