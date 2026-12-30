import { ItemStack, system, type Block, type Dimension, type Entity, type Vector3 } from '@minecraft/server'
import { showPicture, type Machine } from '../../core/machines'
import { machineTime } from '../../core/scheduler/MachineClock'
import { asleepChickenId, asleepChickId, EGG_IN_PROPERTY_ID, GROWN_AT_PROPERTY_ID, nestChickenId, nestChickId, RESIDENT_PROPERTY_ID } from '../../shared/identifiers'
import { BASKET_BY_CHICKEN, CHICKEN_BY_BASKET, fillBasket, readBasket } from '../basket'
import { ORE_CHICKENS_BY_ID, readChickenState, spawnOreChicken, type ChickenKind, type ChickenState, type OreChicken } from '../chickens'
import { growthEnd } from './CoopRule'
import type { CoopSlot } from './types'

const DROP_REACH = 3

export interface Resident {
    readonly species: OreChicken
    readonly chickenId: string
    readonly state: ChickenState
}

export interface NestGuest {
    readonly kind: ChickenKind
    readonly baby: boolean
    readonly asleep: boolean
}

const numberIn = (holder: Entity | ItemStack, propertyId: string): number | undefined => {
    const value = holder.getDynamicProperty(propertyId)
    return typeof value === 'number' ? value : undefined
}

export const rememberBirth = (chick: Entity): void => {
    if (!chick.isValid || !chick.hasComponent('minecraft:is_baby') || numberIn(chick, GROWN_AT_PROPERTY_ID) !== undefined) return
    chick.setDynamicProperty(GROWN_AT_PROPERTY_ID, growthEnd(machineTime()))
}

export const residentIn = (item: ItemStack | undefined): Resident | undefined => {
    const chickenId = item && CHICKEN_BY_BASKET.get(item.typeId)
    const species = chickenId === undefined ? undefined : ORE_CHICKENS_BY_ID.get(chickenId)
    return item && chickenId && species ? { species, chickenId, state: readBasket(item) } : undefined
}

export const isSettled = (item: ItemStack): boolean => item.getDynamicProperty(RESIDENT_PROPERTY_ID) === true

export const settle = (machine: Machine, slot: number, chickenId: string, state: ChickenState, grownAt?: number): void => {
    const basketId = BASKET_BY_CHICKEN.get(chickenId)
    if (!basketId) return
    const basket = fillBasket(basketId, state)
    basket.setDynamicProperty(RESIDENT_PROPERTY_ID, true)
    basket.setDynamicProperty(GROWN_AT_PROPERTY_ID, grownAt)
    machine.setItem(slot, basket)
}

export const unsettle = (item: ItemStack): ItemStack => {
    item.setDynamicProperty(RESIDENT_PROPERTY_ID, undefined)
    item.setDynamicProperty(GROWN_AT_PROPERTY_ID, undefined)
    return item
}

export const settleEntity = (machine: Machine, slot: number, chicken: Entity): CoopSlot => {
    const { typeId } = chicken
    const state = readChickenState(chicken)
    const kind = ORE_CHICKENS_BY_ID.get(typeId)?.kind
    const grownAt = state.baby ? (numberIn(chicken, GROWN_AT_PROPERTY_ID) ?? growthEnd(machineTime())) : undefined
    const eggIn = state.baby ? undefined : numberIn(chicken, EGG_IN_PROPERTY_ID)
    settle(machine, slot, typeId, state, grownAt)
    chicken.remove()
    return { kind, eggIn, grownAt }
}

export const sendOut = (chicken: Entity, { eggIn, grownAt }: CoopSlot): void => {
    chicken.setDynamicProperty(EGG_IN_PROPERTY_ID, eggIn)
    chicken.setDynamicProperty(GROWN_AT_PROPERTY_ID, grownAt)
}

const pictureOf = ({ kind, baby, asleep }: NestGuest): string => {
    if (asleep) return baby ? asleepChickId(kind) : asleepChickenId(kind)
    return baby ? nestChickId(kind) : nestChickenId(kind)
}

export const showNest = (machine: Machine, slot: number, guest: NestGuest | undefined): void => showPicture(machine, slot, guest && pictureOf(guest))

export const freeResident = (item: ItemStack, dimension: Dimension, location: Vector3): boolean => {
    const resident = isSettled(item) ? residentIn(item) : undefined
    if (resident) sendOut(spawnOreChicken(resident.chickenId, dimension, location, resident.state, true), { grownAt: numberIn(item, GROWN_AT_PROPERTY_ID) })
    return resident !== undefined
}

export const freeDroppedResidents = (block: Block): void => {
    const { dimension } = block
    const place = block.bottomCenter()
    system.run(() =>
        dimension.getEntities({ type: 'minecraft:item', location: place, maxDistance: DROP_REACH }).forEach((drop) => {
            const item = drop.getComponent('minecraft:item')?.itemStack
            if (item && freeResident(item, dimension, place)) drop.remove()
        }),
    )
}
