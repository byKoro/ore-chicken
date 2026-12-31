import type { Entity } from '@minecraft/server'
import { blockAt } from '../../shared/blocks'
import { TIME_ZONE_ID, TIME_ZONE_TIER_PROPERTY_ID } from '../../shared/identifiers'
import { coopOf } from '../coop'
import { machines } from '../machines'
import { nests } from '../nests'

const factorOf = (zone: Entity): number | undefined => {
    if (!zone.isValid) return undefined
    const tier = zone.getProperty(TIME_ZONE_TIER_PROPERTY_ID)
    return 2 ** ((typeof tier === 'number' ? tier : 0) + 1)
}

export const isTimeZone = ({ typeId }: Entity): boolean => typeId === TIME_ZONE_ID

export const speedUpBlock = (zone: Entity): void => {
    const touched = zone.isValid ? blockAt(zone.dimension, zone.location) : undefined
    if (!touched) return
    const block = coopOf(touched)
    const factor = (): number | undefined => factorOf(zone)
    machines.speedUp(block, factor)
    nests.speedUp(block, factor)
}
