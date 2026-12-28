import { Direction, ItemStack, Player, type Dimension, type ItemComponentUseOnEvent, type Vector3 } from '@minecraft/server'
import { blockAt } from '../../shared/blocks'
import { heldItem, replaceHeldItem } from '../../shared/heldItem'
import { ITEM_IDS } from '../../shared/identifiers'
import { spawnOreChicken } from '../chickens'
import { playRelease } from './BasketSounds'
import { CHICKEN_BY_BASKET, readBasket } from './BasketItem'
import { claimHand } from './HandLock'

const FREE_CELLS: ReadonlySet<string> = new Set(['minecraft:air', 'minecraft:water', 'minecraft:flowing_water'])

const FACE_OFFSETS: Readonly<Record<Direction, Vector3>> = {
    [Direction.Down]: { x: 0, y: -1, z: 0 },
    [Direction.Up]: { x: 0, y: 1, z: 0 },
    [Direction.North]: { x: 0, y: 0, z: -1 },
    [Direction.South]: { x: 0, y: 0, z: 1 },
    [Direction.West]: { x: -1, y: 0, z: 0 },
    [Direction.East]: { x: 1, y: 0, z: 0 },
}

const yawTowards = (from: Vector3, to: Vector3): number => (Math.atan2(from.x - to.x, to.z - from.z) * 180) / Math.PI

export const releaseHeldChicken = (player: Player, dimension: Dimension, location: Vector3): void => {
    const basket = heldItem(player)
    const chickenId = basket && CHICKEN_BY_BASKET.get(basket.typeId)
    if (!basket || !chickenId || !claimHand(player.id)) return
    const state = readBasket(basket)
    spawnOreChicken(chickenId, dimension, location, state, true).setRotation({ x: 0, y: yawTowards(location, player.location) })
    replaceHeldItem(player, new ItemStack(ITEM_IDS.basket))
    playRelease({ dimension, location, baby: state.baby })
}

export const releaseChicken = ({ source, block, blockFace }: ItemComponentUseOnEvent): void => {
    if (!(source instanceof Player)) return
    const { dimension } = block
    const offset = FACE_OFFSETS[blockFace]
    const cell = blockAt(dimension, { x: block.x + offset.x, y: block.y + offset.y, z: block.z + offset.z })
    if (cell && FREE_CELLS.has(cell.typeId)) releaseHeldChicken(source, dimension, cell.bottomCenter())
}
