import { BlockVolume, world, type Block, type Dimension, type Entity, type Player, type Vector3 } from '@minecraft/server'
import { SELF_TEST_ARENA_PROPERTY_ID } from '../../shared/identifiers'

const AIR = 'minecraft:air'
const WALL = 'minecraft:glass'
const SIZE: Vector3 = { x: 11, y: 4, z: 11 }
const CELLS_PER_ROW = 5
export const CELL_COUNT = CELLS_PER_ROW * CELLS_PER_ROW
const HEIGHTS = Array.from({ length: 14 }, (_, index) => 6 + index * 4)
const SHIFTS = [0, 12, -12] as const

interface ArenaSite {
    readonly dimensionId: string
    readonly origin: Vector3
}

const add = (a: Vector3, b: Vector3): Vector3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const farCorner = (origin: Vector3): Vector3 => add(origin, { x: SIZE.x - 1, y: SIZE.y - 1, z: SIZE.z - 1 })
const volumeAt = (origin: Vector3): BlockVolume => new BlockVolume(origin, farCorner(origin))

const isLoaded = (dimension: Dimension, origin: Vector3): boolean => {
    const { x, z } = farCorner(origin)
    return [origin, { ...origin, x }, { ...origin, z }, { ...origin, x, z }].every((corner) => dimension.isChunkLoaded(corner))
}

const entitiesInside = (dimension: Dimension, origin: Vector3): Entity[] => {
    const end = add(origin, SIZE)
    return dimension
        .getEntities({ location: origin, volume: SIZE, excludeTypes: ['minecraft:player'] })
        .filter(({ location: { x, y, z } }) => x >= origin.x && x < end.x && y >= origin.y && y < end.y && z >= origin.z && z < end.z)
}

const isFree = (dimension: Dimension, origin: Vector3): boolean =>
    origin.y + SIZE.y < dimension.heightRange.max &&
    isLoaded(dimension, origin) &&
    !dimension.containsBlock(volumeAt(origin), { excludeTypes: [AIR] }) &&
    dimension.getEntities({ location: origin, volume: SIZE }).length === 0

const findOrigin = ({ dimension, location }: Player): Vector3 | undefined =>
    SHIFTS.flatMap((x) => SHIFTS.flatMap((z) => HEIGHTS.map((y) => ({ x: x - CELLS_PER_ROW, y, z: z - CELLS_PER_ROW }))))
        .map((offset) => add({ x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) }, offset))
        .find((origin) => isFree(dimension, origin))

export class SelfTestArena {
    readonly dimension: Dimension
    private readonly origin: Vector3

    constructor({ dimensionId, origin }: ArenaSite) {
        this.dimension = world.getDimension(dimensionId)
        this.origin = origin
    }

    build(): void {
        this.dimension.fillBlocks(volumeAt(this.origin), WALL)
        this.clear()
    }

    destroy(): void {
        const { x, y, z } = this.origin
        if (!isLoaded(this.dimension, this.origin)) throw new Error(`Test arena at ${x} ${y} ${z} is not loaded: go there and run again`)
        this.clear()
        this.dimension.fillBlocks(volumeAt(this.origin), AIR)
        world.setDynamicProperty(SELF_TEST_ARENA_PROPERTY_ID, undefined)
    }

    clear(): void {
        Array.from({ length: CELL_COUNT }, (_, index) => index).forEach((index) => {
            this.cell(index).setType(AIR)
            this.setFloor(index, WALL)
            this.cell(index).above()?.setType(AIR)
        })
        entitiesInside(this.dimension, this.origin).forEach((entity) => entity.remove())
    }

    cell(index: number): Block {
        const offset = { x: 1 + 2 * (index % CELLS_PER_ROW), y: 1, z: 1 + 2 * Math.floor(index / CELLS_PER_ROW) }
        const block = this.dimension.getBlock(add(this.origin, offset))
        if (!block) throw new Error('The test arena was unloaded')
        return block
    }

    floor(index: number): Block {
        const block = this.cell(index).below()
        if (!block) throw new Error('The test arena was unloaded')
        return block
    }

    setFloor(index: number, typeId: string): void {
        this.floor(index).setType(typeId)
    }

    entitiesIn(index: number, typeId?: string): Entity[] {
        const cell = this.cell(index)
        return entitiesInside(this.dimension, this.origin).filter(
            (entity) =>
                Math.floor(entity.location.x) === cell.x &&
                Math.floor(entity.location.z) === cell.z &&
                (typeId === undefined || entity.typeId === typeId),
        )
    }

    itemsIn(index: number, itemId: string): number {
        return this.entitiesIn(index, 'minecraft:item').filter((entity) => entity.getComponent('minecraft:item')?.itemStack.typeId === itemId).length
    }
}

export const createArena = (player: Player): SelfTestArena => {
    const saved = world.getDynamicProperty(SELF_TEST_ARENA_PROPERTY_ID)
    if (typeof saved === 'string') new SelfTestArena(JSON.parse(saved) as ArenaSite).destroy()

    if (!player.isOnGround) throw new Error('Stand on the ground and run again: some suites switch you to survival for a few seconds')
    const origin = findOrigin(player)
    if (!origin) throw new Error('No free air above you: go to an open place and run again')
    const site: ArenaSite = { dimensionId: player.dimension.id, origin }
    world.setDynamicProperty(SELF_TEST_ARENA_PROPERTY_ID, JSON.stringify(site))
    const arena = new SelfTestArena(site)
    arena.build()
    return arena
}
