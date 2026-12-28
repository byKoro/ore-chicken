import { ListBlockVolume, system, type Block, type Dimension, type Entity, type Vector3 } from '@minecraft/server'
import type { Machine, MachineContext } from '../../core/machines'
import { blockAt } from '../../shared/blocks'
import { COOP_MARKER_ID, ENTITY_PROPERTY_IDS, MARKER_FACES, markerLookEvent, NAMESPACE } from '../../shared/identifiers'
import { markedLookOf, ORE_CHICKENS_BY_ID, type OreChicken } from '../chickens'

interface Marker {
    readonly entity: Entity
    readonly cell: Vector3
    readonly look: number
    readonly faces: number
}

type Target = Pick<Marker, 'cell' | 'look'>
type Markers = Map<string, Marker>

const CHECK_TICKS = 20
const BREAK_LOOK = 0
const RING_CELLS = 8
const UNBREAKABLE = new Set(['bedrock', 'barrier', 'end_portal_frame', 'reinforced_deepslate'].map((name) => `minecraft:${name}`))
const REPLACEABLE = new Set(['short_grass', 'fern', 'tall_grass', 'large_fern', 'deadbush', 'snow_layer', 'seagrass'].map((name) => `minecraft:${name}`))
const LIQUIDS = ['water', 'flowing_water', 'lava', 'flowing_lava'].map((name) => `minecraft:${name}`)
const OPEN_TYPES = ['minecraft:air', ...LIQUIDS, ...REPLACEABLE]
const DEFAULT_FACES = 1
const OFFSETS: Readonly<Record<(typeof MARKER_FACES)[number], Vector3>> = {
    up: { x: 0, y: 1, z: 0 },
    down: { x: 0, y: -1, z: 0 },
    north: { x: 0, y: 0, z: -1 },
    south: { x: 0, y: 0, z: 1 },
    west: { x: -1, y: 0, z: 0 },
    east: { x: 1, y: 0, z: 0 },
}
const FALLING = new Set(['minecraft:sand'])
const FAVOURITES = new Set([...ORE_CHICKENS_BY_ID.values()].flatMap(({ favouriteBlocks }) => favouriteBlocks))

const markersByCoop = new Map<string, Markers>()
const checkedAt = new Map<string, number>()
const rings = new Map<string, ListBlockVolume>()

const RING = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => ({ x, z }))).filter(({ x, z }) => x !== 0 || z !== 0)

const ringAround = ({ x, y, z }: Vector3): ListBlockVolume => new ListBlockVolume(RING.map((cell) => ({ x: x + cell.x, y: y - 1, z: z + cell.z })))

export const hasFavourite = (machine: Machine, key: string, { favouriteBlocks }: OreChicken): boolean => {
    const ring = rings.get(key) ?? ringAround(machine.location)
    rings.set(key, ring)
    return machine.dimension.containsBlock(ring, { includeTypes: [...favouriteBlocks] }, true)
}

const groundAround = ({ dimension, location, front }: Machine): readonly Block[] => {
    const right = { x: -front.z, z: front.x }
    const at = (side: number, ahead: number): Vector3 => ({
        x: location.x + right.x * side + front.x * ahead,
        y: location.y - 1,
        z: location.z + right.z * side + front.z * ahead,
    })
    const ring = [at(1, 0), at(-1, 0), at(1, 1), at(-1, 1), at(1, -1), at(-1, -1), at(0, -1), at(0, 1)]
    return ring.flatMap((cell) => blockAt(dimension, cell) ?? [])
}

const isSame = (first: Vector3, second: Vector3): boolean => first.x === second.x && first.y === second.y && first.z === second.z
const isOpen = ({ isAir, isLiquid, typeId }: Block): boolean => isAir || isLiquid || REPLACEABLE.has(typeId)
const hasFloor = (cell: Block): boolean => {
    const below = cell.below()
    return below !== undefined && !isOpen(below)
}
const isWalkable = (cell: Block): boolean => cell.above()?.isAir === true

const favouritesIn = (cells: readonly Block[], { favouriteBlocks }: OreChicken): readonly Block[] => cells.filter(({ typeId }) => favouriteBlocks.includes(typeId))

const canBreak = (cell: Block, cells: readonly Block[], housed: readonly OreChicken[]): boolean =>
    !UNBREAKABLE.has(cell.typeId) &&
    !cell.typeId.startsWith(`${NAMESPACE}:`) &&
    cell.getComponent('minecraft:inventory') === undefined &&
    !housed.some((species) => species.favouriteBlocks.includes(cell.typeId) && favouritesIn(cells, species).length === 1)

const isMarked = ({ id }: Dimension, cell: Vector3, own?: Marker): boolean =>
    [...markersByCoop.values()].some((markers) =>
        [...markers.values()].some((marker) => marker !== own && isSame(marker.cell, cell) && marker.entity.isValid && marker.entity.dimension.id === id),
    )

const openFacesOf = (dimension: Dimension, cell: Vector3): number => {
    const beside = MARKER_FACES.map((face) => ({ x: cell.x + OFFSETS[face].x, y: cell.y + OFFSETS[face].y, z: cell.z + OFFSETS[face].z }))
    const open = [...dimension.getBlocks(new ListBlockVolume(beside), { includeTypes: OPEN_TYPES }, true).getBlockLocationIterator()]
    return beside.reduce((faces, place, index) => (open.some((found) => isSame(found, place)) && !isMarked(dimension, place) ? faces + 2 ** index : faces), 0)
}

const targetFor = (cells: readonly Block[], housed: readonly OreChicken[], species: OreChicken, own?: Marker): Target | undefined => {
    if (favouritesIn(cells, species).length > 0) return undefined
    const look = markedLookOf(species.kind)
    const untaken = cells.filter((cell) => !isMarked(cell.dimension, cell, own))
    const held = species.favouriteBlocks.some((typeId) => FALLING.has(typeId)) ? untaken.filter(hasFloor) : []
    const free = held.length > 0 ? held : untaken
    const inOrder = [...free.filter(isWalkable), ...free.filter((cell) => !isWalkable(cell))]
    const kept = inOrder.filter((cell) => own !== undefined && isSame(own.cell, cell))
    const open = [...kept, ...inOrder].find(isOpen)
    if (open) return { cell: open.location, look }
    const plain = inOrder.filter(({ typeId }) => !FAVOURITES.has(typeId))
    const solid = [...kept, ...plain, ...inOrder].find((cell) => canBreak(cell, cells, housed))
    return solid && { cell: solid.location, look: BREAK_LOOK }
}

const discard = (markers: Markers, kind: string): void => {
    const entity = markers.get(kind)?.entity
    if (entity?.isValid) entity.remove()
    markers.delete(kind)
}

const show = (coop: Block, markers: Markers, kind: string, { cell, look }: Target): void => {
    const own = markers.get(kind)
    const stays = own?.entity.isValid === true && isSame(own.cell, cell)
    if (stays && own.look === look) return
    const event = markerLookEvent(look)
    if (stays) {
        own.entity.triggerEvent(event)
        markers.set(kind, { ...own, look })
        return
    }
    discard(markers, kind)
    const entity = coop.dimension.spawnEntity(COOP_MARKER_ID, { x: cell.x + 0.5, y: cell.y + 1, z: cell.z + 0.5 }, { initialRotation: 0, spawnEvent: event })
    markers.set(kind, { entity, cell, look, faces: DEFAULT_FACES })
}

const hideTouchingFaces = (markers: Markers): void =>
    markers.forEach((marker, kind) => {
        const { entity, cell } = marker
        if (!entity.isValid) return
        const faces = openFacesOf(entity.dimension, cell)
        if (faces === marker.faces) return
        entity.setProperty(ENTITY_PROPERTY_IDS.markerFaces, faces)
        markers.set(kind, { ...marker, faces })
    })

export const markGround = (
    machine: Machine,
    { key, tick }: MachineContext,
    residents: readonly (OreChicken | undefined)[],
    hasGround: (species: OreChicken) => boolean,
): void => {
    const markers: Markers = markersByCoop.get(key) ?? new Map()
    const housed = [...new Set(residents.flatMap((species) => species ?? []))]
    const gone = [...markers.keys()].filter((kind) => !housed.some((species) => species.kind === kind))
    gone.forEach((kind) => discard(markers, kind))
    if (tick < (checkedAt.get(key) ?? 0)) return
    checkedAt.set(key, tick + CHECK_TICKS)
    if (markers.size === 0 && housed.every(hasGround)) return
    markersByCoop.set(key, markers)
    const cells = groundAround(machine)
    if (cells.length < RING_CELLS) return
    housed.forEach((species) => {
        const { kind } = species
        const target = targetFor(cells, housed, species, markers.get(kind))
        if (target) show(machine.block, markers, kind, target)
        else discard(markers, kind)
    })
    if (markers.size > 0) system.run(() => hideTouchingFaces(markers))
}

export const forgetMarkers = (key: string): void => {
    const markers = markersByCoop.get(key)
    if (markers) [...markers.keys()].forEach((kind) => discard(markers, kind))
    markersByCoop.delete(key)
    checkedAt.delete(key)
    rings.delete(key)
}

export const adoptMarker = (entity: Entity): void => {
    if (entity.typeId !== COOP_MARKER_ID) return
    const isKnown = [...markersByCoop.values()].some((markers) => [...markers.values()].some((marker) => marker.entity.id === entity.id))
    if (!isKnown) entity.remove()
}
