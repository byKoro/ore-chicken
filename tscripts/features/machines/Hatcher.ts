import { ItemStack } from '@minecraft/server'
import { isPlain, maxAmountOf, type Machine, type MachineContext } from '../../core/machines'
import { loadDraw, saveDraw, SURE_DRAW } from '../../shared/GuaranteedDraw'
import { hatchDrawPropertyId, mineralEggId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { readUpgrades } from '../upgrades'
import { HATCHER } from './catalog'
import { hatch } from './HatcherRule'
import { loadState, saveState } from './machineStore'
import type { HatchResult, Stack } from './types'

const HATCHER_PRODUCTS: ReadonlyMap<string, { readonly item: string; readonly amount: number; readonly drawId: string }> = new Map(
    [...ORE_CHICKENS_BY_ID.values()].map(({ kind, product }) => [mineralEggId(kind), { ...product, drawId: hatchDrawPropertyId(kind) }]),
)

const outputStack = (machine: Machine, slot: number): Stack | undefined => {
    const item = machine.item(slot)
    const typeId = machine.typeAt(slot)
    if (!item || typeId === undefined) return undefined
    const { amount, maxAmount } = item
    return isPlain(item, typeId) ? { typeId, amount, maxAmount } : { typeId: '', amount: maxAmount, maxAmount }
}

const outputStacks = (machine: Machine): readonly (Stack | undefined)[] => HATCHER.slots.outputs.map((slot) => outputStack(machine, slot))

export const hatcherIntake = ({ typeId }: ItemStack): readonly number[] => (HATCHER_PRODUCTS.has(typeId) ? [HATCHER.slots.input] : [])

const writeOutput = (machine: Machine, slot: number, previous: Stack | undefined, next: Stack | undefined): void => {
    if (next?.typeId === previous?.typeId && next?.amount === previous?.amount) return
    if (!next) machine.setItem(slot)
    else if (previous?.typeId === next.typeId) machine.setAmount(slot, next.amount)
    else machine.setItem(slot, new ItemStack(next.typeId, next.amount))
}

export const runHatcher = (machine: Machine, { now, bonus }: MachineContext): HatchResult => {
    const { input, outputs, upgrades } = HATCHER.slots
    machine.returnStray(input, (typeId) => HATCHER_PRODUCTS.has(typeId))
    const effects = readUpgrades(machine, upgrades, HATCHER.upgrades)

    const eggs = machine.item(input)
    const product = HATCHER_PRODUCTS.get(machine.typeAt(input) ?? '')
    const before = product ? outputStacks(machine) : []
    const result = hatch(
        loadState(machine, now),
        {
            eggs: eggs && product ? eggs.amount : 0,
            product: product
                ? { typeId: product.item, amount: product.amount, maxAmount: maxAmountOf(product.item) }
                : { typeId: '', amount: 0, maxAmount: 0 },
            outputs: before,
            upgrade: effects.speed,
            bonus,
            production: effects.production,
            draw: product ? loadDraw(product.drawId) : SURE_DRAW,
        },
        now,
    )

    result.outputs.forEach((stack, index) => writeOutput(machine, outputs[index], before[index], stack))
    if (eggs && product && result.eggsUsed > 0) {
        machine.setAmount(input, eggs.amount - result.eggsUsed)
        saveDraw(product.drawId, result.draw)
    }
    saveState(machine, result.state)
    machine.setStatus(result.state.status)
    return result
}
