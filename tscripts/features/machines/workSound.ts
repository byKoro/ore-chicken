import type { Machine, MachineContext } from '../../core/machines'
import type { WorkSound } from './types'

const nextAt = new Map<string, number>()

const between = ([low, high]: readonly [number, number]): number => low + Math.random() * (high - low)

export const playWorkSound = ({ dimension, block }: Machine, { key, tick }: MachineContext, { ids, pitch, everyTicks }: WorkSound): void => {
    if (tick < (nextAt.get(key) ?? 0)) return
    nextAt.set(key, tick + Math.round(between(everyTicks)))
    dimension.playSound(ids[Math.floor(Math.random() * ids.length)], block.center(), { pitch: between(pitch) })
}

export const forgetWorkSound = (key: string): void => {
    nextAt.delete(key)
}
