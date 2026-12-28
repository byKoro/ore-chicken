import { BlockVolume, system, type Block, type Dimension, type Entity, type Vector3 } from '@minecraft/server'
import { ENTITY_EVENT_IDS } from '../../shared/identifiers'

const REACH = 8
const HEIGHT_REACH = 3
const LIMIT_TICKS = 30 * 20
const LEFT_DISTANCE = 16
const STUCK_DISTANCE = 0.1
const SIDESTEP = 0.35

export interface CommuteRoute {
    readonly seat: Vector3
    readonly favourites: readonly string[]
}

const distanceSquared = (a: Vector3, b: Vector3): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2

const around = ({ x, y, z }: Vector3, reach: number, height: number): BlockVolume =>
    new BlockVolume({ x: x - reach, y: y - height, z: z - reach }, { x: x + reach, y: y + height, z: z + reach })

export class Commute {
    private arrived = false
    private lastSeen?: Vector3

    private constructor(
        private readonly chicken: Entity,
        private readonly seat: Vector3,
        private readonly startedAt: number,
    ) {}

    static findFavourite(dimension: Dimension, { seat, favourites }: CommuteRoute): Vector3 | undefined {
        const centre = { x: Math.floor(seat.x), y: Math.floor(seat.y), z: Math.floor(seat.z) }
        const found = [...dimension.getBlocks(around(centre, REACH, HEIGHT_REACH), { includeTypes: [...favourites] }, true).getBlockLocationIterator()]
        return found.sort((first, second) => distanceSquared(first, centre) - distanceSquared(second, centre))[0]
    }

    static isAreaLoaded({ dimension, x, y, z }: Block): boolean {
        const offsets = [-LEFT_DISTANCE, 0, LEFT_DISTANCE]
        return offsets.every((dx) => offsets.every((dz) => dimension.isChunkLoaded({ x: x + dx, y, z: z + dz })))
    }

    static hasLeft(chicken: Entity, home: Block): boolean {
        return (
            chicken.dimension.id !== home.dimension.id ||
            Math.hypot(chicken.location.x - home.x - 0.5, chicken.location.z - home.z - 0.5) > LEFT_DISTANCE ||
            chicken.getComponent('minecraft:leashable')?.isLeashed === true ||
            chicken.getComponent('minecraft:riding') !== undefined
        )
    }

    static seat(chicken: Entity, seat: Vector3): void {
        chicken.teleport(seat)
        chicken.triggerEvent(ENTITY_EVENT_IDS.sitDown)
    }

    static approach(chicken: Entity, seat: Vector3): Commute {
        return new Commute(chicken, seat, system.currentTick)
    }

    signal(eventId: string): void {
        if (eventId === ENTITY_EVENT_IDS.arrivedHome) this.arrived = true
    }

    hasArrived(): boolean {
        if (this.arrived || system.currentTick - this.startedAt >= LIMIT_TICKS) {
            Commute.seat(this.chicken, this.seat)
            return true
        }
        this.sidestep()
        return false
    }

    private sidestep(): void {
        const { location } = this.chicken
        const stuck = this.lastSeen !== undefined && distanceSquared(location, this.lastSeen) < STUCK_DISTANCE ** 2
        this.lastSeen = location
        if (!stuck) return
        const { seat } = this
        const distance = Math.hypot(seat.x - location.x, seat.z - location.z)
        if (distance === 0) return
        const side = Math.random() < 0.5 ? -SIDESTEP : SIDESTEP
        this.chicken.applyImpulse({ x: (-(seat.z - location.z) / distance) * side, y: 0, z: ((seat.x - location.x) / distance) * side })
    }
}
