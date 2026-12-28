import { BlockPermutation, type Block, type Dimension, type Vector3 } from '@minecraft/server'

export const blockAt = (dimension: Dimension, { x, y, z }: Vector3): Block | undefined => {
    try {
        return dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) })
    } catch {
        return undefined
    }
}

export const setBlockState = (block: Block, name: string, value: string | boolean): void => {
    const { permutation } = block
    const states = permutation.getAllStates()
    if (states[name] === value) return
    block.setPermutation(BlockPermutation.resolve<string>(permutation.type.id, { ...states, [name]: value }))
}

export interface BlockPlace {
    readonly dimensionId: string
    readonly location: Vector3
}

export const blockKey = (dimensionId: string, { x, y, z }: Vector3): string => `${dimensionId}|${Math.floor(x)}|${Math.floor(y)}|${Math.floor(z)}`

export const parseBlockKey = (key: string): BlockPlace | undefined => {
    const [dimensionId, ...parts] = key.split('|')
    const [x, y, z] = parts.map(Number)
    return dimensionId && [x, y, z].every(Number.isInteger) ? { dimensionId, location: { x, y, z } } : undefined
}

const STORE_ID = /[:_](chest|barrel|shulker_box)$/

export const isStore = (typeId: string): boolean => STORE_ID.test(typeId)
