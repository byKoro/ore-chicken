import { EGGSHELL_ID, ITEM_IDS, mineralEggId } from '../../shared/identifiers'
import type { ChickenKind, OreChicken } from '../chickens'
import type { Upgrade } from '../upgrades'
import type { BookStep } from './types'

export const bookPicture = (path: string): string => `textures/oc/ui/book/${path}`
export const itemPicture = (path: string): string => `textures/oc/items/${path}`

export const rendered = (id: string): string => bookPicture(`render/${id}`)

const RENDERED_BLOCKS: ReadonlySet<string> = new Set([
    'amethyst_block',
    'ancient_debris',
    'bookshelf',
    'clay',
    'coal_ore',
    'cobblestone',
    'copper_ore',
    'diamond_ore',
    'emerald_ore',
    'end_stone',
    'furnace',
    'glowstone',
    'gold_ore',
    'hay_block',
    'ice',
    'iron_ore',
    'lapis_ore',
    'magma',
    'mud',
    'oak_log',
    'obsidian',
    'planks',
    'quartz_ore',
    'redstone_ore',
    'sand',
    'snow',
    'stone',
    'tnt',
])

const nameOf = (id: string): string => id.slice(id.indexOf(':') + 1)

export const vanillaPicture = (id: string): string => {
    const name = nameOf(id)
    return RENDERED_BLOCKS.has(name) ? rendered(`block_${name}`) : bookPicture(`item/${name}`)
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

export const pagePicture = (step: BookStep): string => {
    const picture = stepPicture(step)
    return picture.startsWith(rendered('')) ? rendered(`page_${step.id}`) : picture
}
