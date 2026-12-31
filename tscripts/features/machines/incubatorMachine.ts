import type { Entity, ItemStack } from '@minecraft/server'
import { advanceWork, showPicture, type Machine, type MachineContext, type MachineKind, type MachineRun } from '../../core/machines'
import { ENTITY_PROPERTY_IDS, INCUBATION_PROPERTY_ID, INCUBATOR_COMPONENT_ID, ITEM_IDS, nestChickenId } from '../../shared/identifiers'
import { CHICKEN_BY_BASKET, fillBasket, readBasket } from '../basket'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { readUpgrades } from '../upgrades'
import { INCUBATOR } from './catalog'
import { loadState, resumeState, saveState } from './machineStore'
import { nextWake } from './nextWake'
import { forgetWorkSound, playWorkSound } from './workSound'

const isChickBasket = (typeId: string, item: ItemStack): boolean => CHICKEN_BY_BASKET.has(typeId) && readBasket(item).baby

const grownPicture = (basketId: string): string | undefined => {
    const species = ORE_CHICKENS_BY_ID.get(CHICKEN_BY_BASKET.get(basketId) ?? '')
    return species && nestChickenId(species.kind)
}

const returnStrays = (machine: Machine, playerNear: boolean): void => {
    const { input, baskets, retired } = INCUBATOR.slots
    machine.returnStray(input, isChickBasket)
    machine.returnStray(baskets, (typeId) => typeId === ITEM_IDS.basket)
    if (playerNear) for (const slot of retired) machine.returnStray(slot, () => false)
}

const tokenOf = (machine: Machine, slot: number, chick: ItemStack): string => {
    const known = chick.getDynamicProperty(INCUBATION_PROPERTY_ID)
    if (typeof known === 'string') return known
    const token = Math.random().toString(36).slice(2, 10)
    chick.setDynamicProperty(INCUBATION_PROPERTY_ID, token)
    machine.setItem(slot, chick)
    return token
}

const raise = (machine: Machine, chick: ItemStack): boolean => {
    const { input, outputs } = INCUBATOR.slots
    const free = outputs.find((slot) => !machine.item(slot))
    if (free === undefined) return false
    machine.setItem(free, fillBasket(chick.typeId, { ...readBasket(chick), baby: false }))
    machine.setItem(input)
    return true
}

const showChick = (visual: Entity, working: boolean): void => {
    if (visual.getProperty(ENTITY_PROPERTY_IDS.working) !== working) visual.setProperty(ENTITY_PROPERTY_IDS.working, working)
}

export const incubatorMachine: MachineKind = {
    blockId: INCUBATOR.blockId,
    visualId: INCUBATOR.visualId,
    componentId: INCUBATOR_COMPONENT_ID,
    outputs: INCUBATOR.slots.outputs,
    gauges: INCUBATOR.gauges,
    intake(item: ItemStack): readonly number[] {
        if (item.typeId === ITEM_IDS.basket) return [INCUBATOR.slots.baskets]
        return isChickBasket(item.typeId, item) ? [INCUBATOR.slots.input] : []
    },
    run(machine: Machine, context: MachineContext, visual: Entity | undefined): MachineRun {
        const { now, bonus, playerNear, watched } = context
        const { input, baskets, upgrade, grown } = INCUBATOR.slots
        returnStrays(machine, playerNear)
        const effects = readUpgrades(machine, [upgrade], INCUBATOR.upgrades)

        const chick = machine.item(input)
        const key = chick && tokenOf(machine, input, chick)
        const previous = resumeState(loadState(machine, now), key)
        const { state, done, ticksToNext } = advanceWork(
            previous,
            { cycles: chick && machine.item(baskets) ? 1 : 0, upgrade: effects.speed, bonus },
            now,
            INCUBATOR,
            () => chick !== undefined && raise(machine, chick),
        )
        saveState(machine, { ...state, key: done > 0 ? undefined : key })
        machine.setStatus(state.status)
        if (visual) showChick(visual, state.status === 'working')
        const growing = done > 0 ? undefined : machine.typeAt(input)
        if (playerNear) showPicture(machine, grown, growing && grownPicture(growing))
        const soundIn = playerNear && state.status === 'working' ? playWorkSound(machine, context, INCUBATOR.sound) : undefined
        return { wakeIn: nextWake(watched || !visual, ticksToNext, soundIn), progress: state.progress / INCUBATOR.cycleTicks, waitsForRoom: state.status === 'full' }
    },
    forgotten: forgetWorkSound,
}
