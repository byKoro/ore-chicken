import type { Machine, MachineContext, MachineKind, MachineRun } from '../../core/machines'
import { HATCHER_COMPONENT_ID } from '../../shared/identifiers'
import { HATCHER } from './catalog'
import { hatcherIntake, runHatcher } from './Hatcher'
import { nextWake } from './nextWake'

const CRACK_SOUND = 'oc.egg.crack'

export const hatcherMachine: MachineKind = {
    blockId: HATCHER.blockId,
    componentId: HATCHER_COMPONENT_ID,
    outputs: HATCHER.slots.outputs,
    gauges: HATCHER.gauges,
    intake: hatcherIntake,
    run(machine: Machine, context: MachineContext): MachineRun {
        const { state, eggsUsed, ticksToNext } = runHatcher(machine, context)
        if (eggsUsed > 0) machine.dimension.playSound(CRACK_SOUND, machine.block.center())
        return { wakeIn: nextWake(context.watched, ticksToNext), progress: state.progress / HATCHER.cycleTicks, waitsForRoom: state.status === 'full' }
    },
}
