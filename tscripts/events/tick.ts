import { system } from '@minecraft/server'
import { saveMachineTime } from '../core/scheduler/MachineClock'
import { machines } from '../features/machines'
import { nests, showNestSigns } from '../features/nests'

system.runInterval(() => {
    saveMachineTime()
    machines.tick()
    nests.tick()
    showNestSigns()
})
