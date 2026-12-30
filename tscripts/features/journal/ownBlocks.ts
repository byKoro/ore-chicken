import { bookChickenId, NAMESPACE } from '../../shared/identifiers'
import { ORE_CHICKENS } from '../chickens/catalog'
import { rendered } from './pictures'

const ITEM_AUX = 65536
const FIRST_CUSTOM_BLOCK = 10000
const HIGHEST_BLOCK_ITEM = 255
const RENDERED = rendered('')
const CHICKENS: ReadonlySet<string> = new Set(ORE_CHICKENS.map(({ kind }) => kind))

export const distanceAux = (distance: number): number => distance * ITEM_AUX

export const blockDistance = (index: number): number => FIRST_CUSTOM_BLOCK + index - HIGHEST_BLOCK_ITEM

export const numberBlocks = (ordered: readonly string[]): ReadonlyMap<string, string> => new Map(ordered.map((name, index) => [name, String(distanceAux(blockDistance(index)))]))

export const backwards = (names: readonly string[]): readonly string[] => [...names].sort().reverse()

export const ownBlock = (picture: string): string | undefined => {
    if (!picture.startsWith(RENDERED)) return undefined
    const name = picture.slice(RENDERED.length)
    return CHICKENS.has(name) ? bookChickenId(name) : `${NAMESPACE}:${name}`
}
