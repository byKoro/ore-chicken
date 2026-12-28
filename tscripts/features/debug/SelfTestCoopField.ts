import { system, type Block, type Dimension, type Vector3 } from '@minecraft/server'
import { waitFor } from './SelfTestHatcherRig'

const AIR = 'minecraft:air'
const GLASS = 'minecraft:glass'

export interface Field {
    block(x: number, z: number, y?: number): Block
    readonly centre: Vector3
    load(): Promise<void>
    unload(): Promise<boolean>
    build(): void
    destroy(): Promise<void>
}

export const field = (dimension: Dimension, origin: Vector3, width: number, depth: number, name: string): Field => {
    const centre = { x: origin.x + width / 2, y: origin.y, z: origin.z + depth / 2 }
    const at = (x: number, z: number, y = 0): Vector3 => ({ x: origin.x + x, y: origin.y + y, z: origin.z + z })
    const block = (x: number, z: number, y = 0): Block => {
        const found = dimension.getBlock(at(x, z, y))
        if (!found) throw new Error(`The ${name} field is not loaded`)
        return found
    }
    const corners = [at(-1, -1), at(width, -1), at(-1, depth), at(width, depth)]
    const isLoaded = (): boolean => corners.every((corner) => dimension.getBlock(corner) !== undefined)
    const drop = (): void => void dimension.runCommand(`tickingarea remove ${name}`)
    const load = async (): Promise<void> => {
        dimension.runCommand(`tickingarea add circle ${Math.floor(centre.x)} ${centre.y} ${Math.floor(centre.z)} 3 ${name}`)
        await waitFor(isLoaded, 400)
        await system.waitTicks(20)
    }
    const paint = (floor: string, wall: string): void => {
        for (let x = -1; x <= width; x++)
            for (let z = -1; z <= depth; z++) {
                const edge = x === -1 || z === -1 || x === width || z === depth
                block(x, z, -1).setType(floor)
                for (const y of [0, 1]) block(x, z, y).setType(edge ? wall : AIR)
            }
    }
    const clearEntities = (): void =>
        dimension.getEntities({ location: centre, maxDistance: width + depth, excludeTypes: ['minecraft:player'] }).forEach((entity) => entity.remove())
    return {
        block,
        centre,
        load,
        unload: async (): Promise<boolean> => {
            drop()
            await waitFor(() => dimension.getBlock(at(0, 0)) === undefined, 600)
            return dimension.getBlock(at(0, 0)) === undefined
        },
        build: (): void => paint(GLASS, GLASS),
        destroy: async (): Promise<void> => {
            try {
                await load()
                paint(AIR, AIR)
                await system.waitTicks(5)
                clearEntities()
            } finally {
                drop()
            }
        },
    }
}
