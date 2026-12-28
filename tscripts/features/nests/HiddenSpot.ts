import type { Dimension, Player, Vector3 } from '@minecraft/server'

const NEAR = 10
const FAR = 15
const TRIES_PER_CALL = 6
const DROP_FROM = [4, 1]
const DROP_REACH = 8
const MAX_CLIMB = 4
const HEAD_HEIGHT = 0.8
const WATCH_DISTANCE = 64
const TOO_CLOSE = 5
const VIEW_COSINE = 0.3
const DOWN: Vector3 = { x: 0, y: -1, z: 0 }

const canSee = (player: Player, point: Vector3): boolean => {
    const eyes = player.getHeadLocation()
    const offset = { x: point.x - eyes.x, y: point.y - eyes.y, z: point.z - eyes.z }
    const distance = Math.hypot(offset.x, offset.y, offset.z)
    if (distance < TOO_CLOSE) return true
    const direction = { x: offset.x / distance, y: offset.y / distance, z: offset.z / distance }
    const view = player.getViewDirection()
    if (view.x * direction.x + view.y * direction.y + view.z * direction.z < VIEW_COSINE) return false
    return player.dimension.getBlockFromRay(eyes, direction, { maxDistance: distance, includePassableBlocks: false }) === undefined
}

export const isUnseen = (dimension: Dimension, place: Vector3): boolean => {
    const head = { ...place, y: place.y + HEAD_HEIGHT }
    return !dimension.getPlayers({ location: place, maxDistance: WATCH_DISTANCE }).some((player) => canSee(player, head))
}

const groundAt = (dimension: Dimension, column: Vector3): Vector3 | undefined => {
    if (!dimension.isChunkLoaded(column)) return undefined
    for (const lift of DROP_FROM) {
        const start = { ...column, y: column.y + lift + 0.5 }
        const floor = dimension.getBlockFromRay(start, DOWN, { maxDistance: DROP_REACH, includePassableBlocks: false, includeLiquidBlocks: true })?.block
        if (!floor || floor.isLiquid || floor.y >= Math.floor(start.y)) continue
        const y = floor.y + 1
        if (Math.abs(y - column.y) <= MAX_CLIMB) return { x: floor.x + 0.5, y, z: floor.z + 0.5 }
    }
    return undefined
}

export const findHiddenSpot = (dimension: Dimension, seat: Vector3, random: () => number = Math.random): Vector3 | undefined => {
    for (let attempt = 0; attempt < TRIES_PER_CALL; attempt++) {
        const angle = random() * 2 * Math.PI
        const distance = NEAR + random() * (FAR - NEAR)
        const spot = groundAt(dimension, {
            x: Math.floor(seat.x + Math.cos(angle) * distance) + 0.5,
            y: Math.floor(seat.y),
            z: Math.floor(seat.z + Math.sin(angle) * distance) + 0.5,
        })
        if (spot && isUnseen(dimension, spot)) return spot
    }
    return undefined
}
