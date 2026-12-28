import type { Entity } from '@minecraft/server'

export const isAlive = (entity: Entity): boolean => entity.isValid && (entity.getComponent('minecraft:health')?.currentValue ?? 0) > 0
