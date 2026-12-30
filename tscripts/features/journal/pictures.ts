import { EGGSHELL_ID, ITEM_IDS, mineralEggId } from '../../shared/identifiers'
import type { ChickenKind, OreChicken } from '../chickens'
import type { Upgrade } from '../upgrades'
import { blockPicture, isPicturedBlock } from './blockPictures'
import type { BookStep } from './types'

export const bookPicture = (path: string): string => `textures/oc/ui/book/${path}`
export const itemPicture = (path: string): string => `textures/oc/items/${path}`

export const rendered = (id: string): string => bookPicture(`render/${id}`)

export const silhouette = (id: string): string => bookPicture(`silhouette/${id}`)

const nameOf = (id: string): string => id.slice(id.indexOf(':') + 1)

export const vanillaPicture = (id: string): string => {
    const name = nameOf(id)
    return isPicturedBlock(name) ? blockPicture(name) : bookPicture(`item/${name}`)
}

const upgradePicture = ({ family, level }: Upgrade): string => itemPicture(`upgrades/${level === undefined ? family : `${family}_${level}`}`)

export const pictureOf = (id: string, chickens: readonly OreChicken[], upgrades: readonly Upgrade[]): string => {
    if (id === ITEM_IDS.basket) return itemPicture('basket/basket')
    if (id === EGGSHELL_ID) return itemPicture('eggshell')
    const upgrade = upgrades.find((candidate) => candidate.id === id)
    if (upgrade) return upgradePicture(upgrade)
    const chicken = chickens.find(({ kind }) => mineralEggId(kind) === id)
    return chicken ? eggPicture(chicken.kind) : vanillaPicture(id)
}

export const eggPicture = (kind: ChickenKind): string => itemPicture(`eggs/${kind}_egg`)

export const stepPicture = ({ id, kind }: BookStep): string => {
    if (id === 'nest') return rendered('nest_wood')
    if (kind !== 'item') return rendered(id)
    if (id === 'guide') return itemPicture('guide_book')
    return itemPicture(id === 'basket' ? 'basket/basket' : `upgrades/${id}`)
}

export const lockedPicture = (step: BookStep): string => {
    const picture = stepPicture(step)
    return picture.startsWith(rendered('')) ? silhouette(step.id === 'nest' ? 'nest_wood' : step.id) : picture
}
