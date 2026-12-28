import { system, type Player } from '@minecraft/server'

const HELPER_EVENT_ID = 'bds:basket'
const HELPER_ACK_TAG = 'bds_ack'
const WAIT_TICKS = 100
const PING_TICKS = 5

export const askHelper = async (player: Player, action: string, detail: object = {}): Promise<boolean> => {
    player.removeTag(HELPER_ACK_TAG)
    system.sendScriptEvent(HELPER_EVENT_ID, JSON.stringify({ action, playerId: player.id, ...detail }))
    for (let tick = 0; tick < WAIT_TICKS && !player.hasTag(HELPER_ACK_TAG); tick += 1) {
        await system.waitTicks(1)
        if (tick > PING_TICKS && action === 'ping') break
    }
    return player.removeTag(HELPER_ACK_TAG)
}
