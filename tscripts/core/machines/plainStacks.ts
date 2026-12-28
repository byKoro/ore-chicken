import { ItemStack } from '@minecraft/server'

interface PlainStack {
    readonly item: ItemStack
    readonly maxAmount: number
}

const known = new Map<string, PlainStack>()

const plainStack = (typeId: string): PlainStack => {
    const found = known.get(typeId)
    if (found) return found
    const item = new ItemStack(typeId)
    const plain: PlainStack = { item, maxAmount: item.maxAmount }
    known.set(typeId, plain)
    return plain
}

export const maxAmountOf = (typeId: string): number => plainStack(typeId).maxAmount

export const isPlain = (item: ItemStack, typeId: string): boolean => item.isStackableWith(plainStack(typeId).item)
