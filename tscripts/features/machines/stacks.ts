import type { Stack } from './types'

export const deposit = (outputs: readonly (Stack | undefined)[], stacks: readonly Stack[]): (Stack | undefined)[] | undefined => {
    const slots = [...outputs]
    for (const { typeId, amount, maxAmount } of stacks) {
        let left = amount
        for (let index = 0; index < slots.length && left > 0; index++) {
            const slot = slots[index]
            if (slot?.typeId !== typeId) continue
            const moved = Math.min(left, slot.maxAmount - slot.amount)
            slots[index] = { ...slot, amount: slot.amount + moved }
            left -= moved
        }
        for (let index = 0; index < slots.length && left > 0; index++) {
            if (slots[index]) continue
            const moved = Math.min(left, maxAmount)
            slots[index] = { typeId, amount: moved, maxAmount }
            left -= moved
        }
        if (left > 0) return undefined
    }
    return slots
}
