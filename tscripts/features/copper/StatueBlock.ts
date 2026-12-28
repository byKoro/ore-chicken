import type { Block, BlockComponentPlayerInteractEvent, BlockComponentRandomTickEvent, BlockCustomComponent, Player } from '@minecraft/server'
import { consumeHeldItem, heldItem, wearHeldItem } from '../../shared/heldItem'
import { COPPER_CHICKEN_ID } from '../../shared/identifiers'
import { spawnOreChicken } from '../chickens'
import { LAST_STAGE, readStatue, withNextPose, withStage, withWax } from './StatuePermutation'
import { keepWaxOnPlace, rememberWax } from './WaxMemory'

const OXIDATION_CHANCE = 0.15
const HONEYCOMB = 'minecraft:honeycomb'
const AXE_TAG = 'minecraft:is_axe'

const freeChicken = (block: Block, yaw: number): void => {
    const { dimension } = block
    const location = block.bottomCenter()
    const chicken = spawnOreChicken(COPPER_CHICKEN_ID, dimension, location, { baby: false, nameTag: '', oxidation: 0, waxed: false })
    chicken.setRotation({ x: 0, y: yaw })
    block.setType('minecraft:air')
    dimension.playSound('mob.copper_golem.spawn', location)
}

const useAxe = (block: Block, player: Player): void => {
    const { permutation } = block
    const { stage, waxed, yaw } = readStatue(permutation)
    block.dimension.playSound('copper.wax.off', block.center())
    if (waxed) block.setPermutation(withWax(permutation, false))
    else if (stage > 0) block.setPermutation(withStage(permutation, stage - 1))
    else freeChicken(block, yaw)
    wearHeldItem(player)
}

const wax = (block: Block, player: Player): void => {
    if (readStatue(block.permutation).waxed) return
    block.setPermutation(withWax(block.permutation, true))
    block.dimension.playSound('dig.honey_block', block.center(), { volume: 3, pitch: 1.2 })
    consumeHeldItem(player)
}

const changePose = (block: Block): void => {
    block.setPermutation(withNextPose(block.permutation))
    block.dimension.playSound('mob.copper_golem.becoming_statue', block.center(), { volume: 0.8 })
}

const interact = ({ block, player }: BlockComponentPlayerInteractEvent): void => {
    if (!player) return
    const item = heldItem(player)
    if (!item) changePose(block)
    else if (item.typeId === HONEYCOMB) wax(block, player)
    else if (item.hasTag(AXE_TAG)) useAxe(block, player)
}

const oxidize = ({ block }: BlockComponentRandomTickEvent): void => {
    if (Math.random() >= OXIDATION_CHANCE) return
    const { stage, waxed } = readStatue(block.permutation)
    if (waxed || stage === LAST_STAGE) return
    block.setPermutation(withStage(block.permutation, stage + 1))
    block.dimension.playSound('random.fizz', block.center(), { volume: 0.4, pitch: 0.8 })
}

export const copperStatue: BlockCustomComponent = {
    onPlayerInteract: interact,
    onRandomTick: oxidize,
    onPlayerBreak: rememberWax,
    beforeOnPlayerPlace: keepWaxOnPlace,
}
