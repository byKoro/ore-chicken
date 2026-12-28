import { system } from '@minecraft/server'
import { saveMachineTime } from '../core/scheduler/MachineClock'
import { machines } from '../features/machines'
import { nests, showNestSigns } from '../features/nests'

system.runInterval(() => {
    const tick = system.currentTick
    saveMachineTime()
    machines.tick()
    nests.tick(tick)
    showNestSigns(tick, nests.size)
})
