import type { Entity } from '@minecraft/server'
import { thrownEggId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from './catalog'

const THROW_SOUND = 'entity.egg.throw'
const VOLUME = 0.5
const PITCH = { min: 0.33, max: 0.5 } as const

const THROWN_EGG_IDS: ReadonlySet<string> = new Set([...ORE_CHICKENS_BY_ID.values()].map(({ kind }) => thrownEggId(kind)))

export const isThrownEgg = ({ typeId }: Entity): boolean => THROWN_EGG_IDS.has(typeId)

export const playEggThrow = ({ dimension, location }: Entity): void => {
    dimension.playSound(THROW_SOUND, location, { volume: VOLUME, pitch: PITCH.min + Math.random() * (PITCH.max - PITCH.min) })
}
