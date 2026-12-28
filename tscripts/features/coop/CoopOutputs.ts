import { ItemStack } from '@minecraft/server'
import { isPlain, maxAmountOf, type Machine } from '../../core/machines'

const matching = (machine: Machine, slot: number, typeId: string): ItemStack | undefined => {
    const item = machine.typeAt(slot) === typeId ? machine.item(slot) : undefined
    return item && isPlain(item, typeId) ? item : undefined
}

export const roomFor = (machine: Machine, outputs: readonly number[], typeId: string): number =>
    outputs.reduce((room, slot) => {
        if (!machine.item(slot)) return room + maxAmountOf(typeId)
        const item = matching(machine, slot, typeId)
        return item ? room + item.maxAmount - item.amount : room
    }, 0)

export const addOutput = (machine: Machine, outputs: readonly number[], typeId: string, amount: number): void => {
    let left = amount
    for (const slot of outputs) {
        const item = left === 0 ? undefined : matching(machine, slot, typeId)
        if (!item) continue
        const moved = Math.min(left, item.maxAmount - item.amount)
        machine.setAmount(slot, item.amount + moved)
        left -= moved
    }
    for (const slot of outputs) {
        if (left === 0 || machine.item(slot)) continue
        const moved = Math.min(left, maxAmountOf(typeId))
        machine.setItem(slot, new ItemStack(typeId, moved))
        left -= moved
    }
}
