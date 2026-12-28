import type { Machine } from '../../core/machines'
import { MACHINE_STATE_PROPERTY_ID } from '../../shared/identifiers'
import { decodeMachineState, encodeMachineState } from './MachineStateCodec'
import type { MachineState } from './types'

export const loadState = (machine: Machine, now: number): MachineState => decodeMachineState(machine.load(MACHINE_STATE_PROPERTY_ID), now)

export const saveState = (machine: Machine, state: MachineState): void => {
    const comparable = state.status === 'working' ? state : { ...state, updatedAt: loadState(machine, state.updatedAt).updatedAt }
    machine.save(MACHINE_STATE_PROPERTY_ID, encodeMachineState(comparable))
}

export const resumeState = (saved: MachineState, key: string | undefined): MachineState =>
    saved.key === key ? saved : { status: 'idle', progress: 0, updatedAt: saved.updatedAt }
