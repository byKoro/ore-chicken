import type { ItemStack } from '@minecraft/server'
import { advanceWork, showPicture, type Machine, type MachineContext, type MachineKind, type MachineRun } from '../../core/machines'
import { BREEDING_CHAMBER_COMPONENT_ID, filledBasketId, ITEM_IDS, nestChickId } from '../../shared/identifiers'
import { CHICKEN_BY_BASKET, fillBasket, readBasket } from '../basket'
import { canBreed, countBirth, upcomingOffspring } from '../breeding'
import { DEFAULT_CHICKEN_STATE, ORE_CHICKENS_BY_ID, type ChickenKind, type OreChicken } from '../chickens'
import { readUpgrades } from '../upgrades'
import { BREEDING_CHAMBER } from './catalog'
import { loadState, resumeState, saveState } from './machineStore'
import { nextWake } from './nextWake'
import { forgetWorkSound, playWorkSound } from './workSound'

type Pair = readonly [OreChicken, OreChicken]

const isAdultBasket = (typeId: string, item: ItemStack): boolean => CHICKEN_BY_BASKET.has(typeId) && !readBasket(item).baby

const parentIn = (machine: Machine, slot: number): OreChicken | undefined =>
    ORE_CHICKENS_BY_ID.get(CHICKEN_BY_BASKET.get(machine.typeAt(slot) ?? '') ?? '')

const pairIn = (machine: Machine): Pair | undefined => {
    const [first, second] = BREEDING_CHAMBER.slots.parents.map((slot) => parentIn(machine, slot))
    return first && second && canBreed(first, second) ? [first, second] : undefined
}

const keyOf = (pair: Pair): string => pair.map(({ kind }) => kind).join('+')

const supplied = (machine: Machine): number => {
    const { feed, baskets } = BREEDING_CHAMBER.slots
    return Math.min(Math.floor((machine.item(feed)?.amount ?? 0) / BREEDING_CHAMBER.feedPerChick), machine.item(baskets)?.amount ?? 0)
}

const take = (machine: Machine, slot: number, amount: number): void => machine.setAmount(slot, (machine.item(slot)?.amount ?? amount) - amount)

const breed = (machine: Machine, kind: ChickenKind): boolean => {
    const { feed, baskets, outputs } = BREEDING_CHAMBER.slots
    const free = outputs.find((slot) => !machine.item(slot))
    if (free === undefined) return false
    machine.setItem(free, fillBasket(filledBasketId(kind), { ...DEFAULT_CHICKEN_STATE, baby: true }))
    take(machine, feed, BREEDING_CHAMBER.feedPerChick)
    take(machine, baskets, 1)
    return true
}

const returnStrays = (machine: Machine, playerNear: boolean): void => {
    const { parents, feed, baskets, retired } = BREEDING_CHAMBER.slots
    for (const slot of parents) machine.returnStray(slot, isAdultBasket)
    machine.returnStray(feed, (typeId) => typeId === BREEDING_CHAMBER.feedId)
    machine.returnStray(baskets, (typeId) => typeId === ITEM_IDS.basket)
    if (playerNear) for (const slot of retired) machine.returnStray(slot, () => false)
}

export const chamberMachine: MachineKind = {
    blockId: BREEDING_CHAMBER.blockId,
    componentId: BREEDING_CHAMBER_COMPONENT_ID,
    outputs: BREEDING_CHAMBER.slots.outputs,
    gauges: BREEDING_CHAMBER.gauges,
    intake(item: ItemStack): readonly number[] {
        return item.typeId === ITEM_IDS.basket ? [BREEDING_CHAMBER.slots.baskets] : []
    },
    run(machine: Machine, context: MachineContext): MachineRun {
        const { now, bonus, playerNear, watched } = context
        const { upgrade, offspring } = BREEDING_CHAMBER.slots
        returnStrays(machine, playerNear)
        const effects = readUpgrades(machine, [upgrade], BREEDING_CHAMBER.upgrades)

        const pair = pairIn(machine)
        const cycles = pair ? supplied(machine) : 0
        const key = pair && cycles > 0 ? keyOf(pair) : undefined
        const saved = loadState(machine, now)
        let fate = saved.fate ?? Math.random()
        const { state, ticksToNext } = advanceWork(resumeState(saved, key), { cycles, upgrade: effects.speed, bonus }, now, BREEDING_CHAMBER, () => {
            if (!pair || !breed(machine, upcomingOffspring(...pair, fate))) return false
            countBirth(...pair, fate)
            fate = Math.random()
            return true
        })
        saveState(machine, { ...state, key: state.status === 'idle' ? undefined : key, fate })
        machine.setStatus(state.status)
        if (playerNear) showPicture(machine, offspring, pair && nestChickId(upcomingOffspring(...pair, fate)))
        const soundIn = playerNear && state.status === 'working' ? playWorkSound(machine, context, BREEDING_CHAMBER.sound) : undefined
        return { wakeIn: nextWake(watched, ticksToNext, soundIn), progress: state.progress / BREEDING_CHAMBER.cycleTicks, waitsForRoom: state.status === 'full' }
    },
    forgotten: forgetWorkSound,
}
