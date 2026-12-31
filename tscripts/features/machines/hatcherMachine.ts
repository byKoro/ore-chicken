import type { Machine, MachineContext, MachineKind, MachineRun } from '../../core/machines'
import { HATCHER_COMPONENT_ID } from '../../shared/identifiers'
import { HATCHER } from './catalog'
import { hatcherIntake, runHatcher } from './Hatcher'
import { nextWake } from './nextWake'

const CRACK_SOUND = 'oc.egg.crack'
const CRACK_GAP_TICKS = 5

const crackedAt = new Map<string, number>()

const playCrack = ({ dimension, block }: Machine, { key, tick }: MachineContext): void => {
    if (tick - (crackedAt.get(key) ?? -CRACK_GAP_TICKS) < CRACK_GAP_TICKS) return
    crackedAt.set(key, tick)
    dimension.playSound(CRACK_SOUND, block.center())
}

export const hatcherMachine: MachineKind = {
    blockId: HATCHER.blockId,
    componentId: HATCHER_COMPONENT_ID,
    outputs: HATCHER.slots.outputs,
    gauges: HATCHER.gauges,
    intake: hatcherIntake,
    run(machine: Machine, context: MachineContext): MachineRun {
        const { state, eggsUsed, ticksToNext } = runHatcher(machine, context)
        if (eggsUsed > 0) playCrack(machine, context)
        return { wakeIn: nextWake(context.watched, ticksToNext), progress: state.progress / HATCHER.cycleTicks, waitsForRoom: state.status === 'full' }
    },
    forgotten: (key: string): void => {
        crackedAt.delete(key)
    },
}
