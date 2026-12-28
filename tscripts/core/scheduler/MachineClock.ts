import { system, world } from '@minecraft/server'
import { MACHINE_CLOCK_PROPERTY_ID } from '../../shared/identifiers'

const SAVE_TICKS = 100

let offset: number | undefined

const readOffset = (tick: number): number => {
    const saved = world.getDynamicProperty(MACHINE_CLOCK_PROPERTY_ID)
    return (typeof saved === 'number' ? saved : 0) - tick
}

export const machineTime = (tick = system.currentTick): number => {
    offset ??= readOffset(tick)
    return offset + tick
}

export const saveMachineTime = (): void => {
    const tick = system.currentTick
    if (tick % SAVE_TICKS === 0) world.setDynamicProperty(MACHINE_CLOCK_PROPERTY_ID, machineTime(tick))
}
