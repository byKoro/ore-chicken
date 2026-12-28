import { system, type BlockComponentPlayerBreakEvent, type BlockComponentPlayerPlaceBeforeEvent } from '@minecraft/server'
import { readStatue, withWax } from './StatuePermutation'

const MEMORY_TICKS = 200

interface BrokenStatue {
    readonly typeId: string
    readonly expiresAt: number
}

const brokenByPlayer = new Map<string, BrokenStatue>()

export const rememberWax = ({ player, brokenBlockPermutation }: BlockComponentPlayerBreakEvent): void => {
    if (!player || !readStatue(brokenBlockPermutation).waxed) return
    brokenByPlayer.set(player.id, { typeId: brokenBlockPermutation.type.id, expiresAt: system.currentTick + MEMORY_TICKS })
}

export const keepWaxOnPlace = (event: BlockComponentPlayerPlaceBeforeEvent): void => {
    const { player, permutationToPlace } = event
    const broken = player && brokenByPlayer.get(player.id)
    if (!broken || broken.typeId !== permutationToPlace.type.id) return
    brokenByPlayer.delete(player.id)
    if (system.currentTick <= broken.expiresAt) event.permutationToPlace = withWax(permutationToPlace, true)
}
