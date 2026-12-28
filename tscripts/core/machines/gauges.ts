import { ItemStack, system, type Block } from '@minecraft/server'
import { gaugeId, isGaugeId } from '../../shared/identifiers'
import { GAUGE_STEPS } from './catalog'
import type { Machine } from './Machine'
import type { Gauge, GaugePicture } from './types'

const DROP_REACH = 3

const stepOf = (picture: GaugePicture, progress: number): number => {
    const last = GAUGE_STEPS[picture] - 1
    return Math.min(last, Math.max(0, Math.floor(progress * last)))
}

export const showPicture = (machine: Machine, slot: number, pictureId: string | undefined): void => {
    machine.returnStray(slot, isGaugeId)
    if (machine.typeAt(slot) !== pictureId) machine.setItem(slot, pictureId ? new ItemStack(pictureId) : undefined)
}

export const showGauges = (machine: Machine, gauges: readonly Gauge[], progress: number): void =>
    gauges.forEach(({ slot, picture }) => showPicture(machine, slot, gaugeId(picture, stepOf(picture, progress))))

export const removeDroppedGauges = ({ dimension, location }: Block): void => {
    system.run(() =>
        dimension
            .getEntities({ type: 'minecraft:item', location, maxDistance: DROP_REACH })
            .filter((drop) => isGaugeId(drop.getComponent('minecraft:item')?.itemStack.typeId ?? ''))
            .forEach((drop) => drop.remove()),
    )
}
