import type { Block, Dimension, Entity, Vector3 } from '@minecraft/server'
import { describeError } from '../../shared/errors'

const SAME_CELL = 0.5

const visualsAt = (dimension: Dimension, visualId: string, location: Vector3): Entity[] =>
    dimension.getEntities({ type: visualId, location, maxDistance: SAME_CELL })

export const removeVisuals = (dimension: Dimension, visualId: string, location: Vector3): void =>
    visualsAt(dimension, visualId, location).forEach((entity) => entity.remove())

export const findOrSpawnVisual = (block: Block, visualId: string, yaw: number): Entity | undefined => {
    const location = block.bottomCenter()
    const [kept, ...extra] = visualsAt(block.dimension, visualId, location)
    extra.forEach((entity) => entity.remove())
    if (kept) return kept
    try {
        return block.dimension.spawnEntity(visualId, location, { initialRotation: yaw })
    } catch (error) {
        console.warn(`[OC:Machines] cannot spawn ${visualId}: ${describeError(error)}`)
        return undefined
    }
}
