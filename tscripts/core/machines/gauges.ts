import { ItemStack, system, type Block } from '@minecraft/server'
import { GAUGE_ID, isGaugeId } from '../../shared/identifiers'
import { GAUGE_STEPS, GAUGE_WEAR } from './catalog'
import type { Machine } from './Machine'
import type { Gauge, GaugePicture } from './types'

const DROP_REACH = 3

const wearFor = (picture: GaugePicture, progress: number): number => {
    const last = GAUGE_STEPS[picture] - 1
    return (Math.min(last, Math.max(0, Math.floor(progress * last))) * GAUGE_WEAR) / last
}

const wornGauge = (wear: number): ItemStack => {
    const item = new ItemStack(GAUGE_ID)
    const durability = item.getComponent('minecraft:durability')
    if (durability) durability.damage = wear
    return item
}

const showGauge = (machine: Machine, slot: number, wear: number): void => {
    const shown = machine.returnStray(slot, isGaugeId)
    if (shown?.typeId === GAUGE_ID && shown.getComponent('minecraft:durability')?.damage === wear) return
    machine.setItem(slot, wornGauge(wear))
}

export const showPicture = (machine: Machine, slot: number, pictureId: string | undefined): void => {
    machine.returnStray(slot, isGaugeId)
    if (machine.typeAt(slot) !== pictureId) machine.setItem(slot, pictureId ? new ItemStack(pictureId) : undefined)
}

export const showGauges = (machine: Machine, gauges: readonly Gauge[], progress: number): void =>
    gauges.forEach(({ slot, picture }) => showGauge(machine, slot, wearFor(picture, progress)))

export const removeDroppedGauges = ({ dimension, location }: Block): void => {
    system.run(() =>
        dimension
            .getEntities({ type: 'minecraft:item', location, maxDistance: DROP_REACH })
            .filter((drop) => isGaugeId(drop.getComponent('minecraft:item')?.itemStack.typeId ?? ''))
            .forEach((drop) => drop.remove()),
    )
}
