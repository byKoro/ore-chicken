import type { Machine, MachineContext } from '../../core/machines'
import type { WorkSound } from './types'

const nextAt = new Map<string, number>()

const between = ([low, high]: readonly [number, number]): number => low + Math.random() * (high - low)

export const playWorkSound = ({ dimension, block }: Machine, { key, tick }: MachineContext, { ids, pitch, everyTicks }: WorkSound): number => {
    const planned = nextAt.get(key) ?? 0
    if (tick < planned) return planned - tick
    const wait = Math.round(between(everyTicks))
    nextAt.set(key, tick + wait)
    dimension.playSound(ids[Math.floor(Math.random() * ids.length)], block.center(), { pitch: between(pitch) })
    return wait
}

export const forgetWorkSound = (key: string): void => {
    nextAt.delete(key)
}
