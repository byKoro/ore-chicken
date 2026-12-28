import type { BlockCustomComponent } from '@minecraft/server'
import { nests } from './Nests'

export const nestBlock: BlockCustomComponent = {
    onPlace: ({ block }) => nests.touch(block),
    onTick: ({ block }) => nests.learn(block),
    onPlayerInteract: ({ block, player }) => {
        if (player) nests.use(block, player)
    },
    onBreak: ({ block, brokenBlockPermutation }) => nests.remove(block, brokenBlockPermutation),
}
