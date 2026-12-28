import { system, type Block, type ItemStack } from '@minecraft/server'
import { containerOf } from './SelfTestCoopRig'
import type { NestRoom } from './SelfTestNestRig'
import type { SelfTestContext } from './types'

export interface CoopContext extends SelfTestContext {
    readonly room: NestRoom
}

export const reset = async ({ room, player }: CoopContext): Promise<void> => {
    room.open()
    await system.waitTicks(3)
    room.open()
    player.teleport(room.block(0, 0).bottomCenter())
    await system.waitTicks(5)
}

export const fill = (block: Block, slot: number, item: ItemStack): void => containerOf(block).setItem(slot, item)
