import type { Block, Container, ItemStack, Vector3 } from '@minecraft/server'
import { blockAt, isStore } from '../../shared/blocks'
import { Machine } from './Machine'
import type { MachineKind } from './MachineKind'

const FACES: readonly Vector3[] = [
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: -1 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
]

interface Target {
    readonly receiver?: Block
    insert(item: ItemStack): ItemStack | undefined
}

export interface Delivery {
    readonly outcome: 'empty' | 'moved' | 'stuck'
    readonly receivers: readonly Block[]
}

const machineTarget = (block: Block, kind: MachineKind): Target[] => {
    const machine = Machine.at(block, kind.holder?.(block))
    if (!machine) return []
    return [
        {
            receiver: block,
            insert: (item): ItemStack | undefined =>
                kind.intake(item).reduce<ItemStack | undefined>((left, slot) => left && machine.insert(slot, left), item),
        },
    ]
}

const storeTarget = (container: Container): Target => ({ insert: (item) => container.addItem(item) })

const targetsAround = ({ dimension, location }: Machine, kindOf: (typeId: string) => MachineKind | undefined): readonly Target[] => {
    const neighbours = FACES.map(({ x, y, z }) => blockAt(dimension, { x: location.x + x, y: location.y + y, z: location.z + z })).filter(
        (neighbour): neighbour is Block => neighbour !== undefined,
    )
    const machines = neighbours.flatMap((neighbour) => {
        const kind = kindOf(neighbour.typeId)
        return kind ? machineTarget(neighbour, kind) : []
    })
    const stores = neighbours.flatMap((neighbour) => {
        const container = isStore(neighbour.typeId) ? neighbour.getComponent('minecraft:inventory')?.container : undefined
        return container ? [storeTarget(container)] : []
    })
    return [...machines, ...stores]
}

export const deliver = (machine: Machine, outputs: readonly number[], kindOf: (typeId: string) => MachineKind | undefined): Delivery => {
    const pending = outputs.flatMap((slot) => {
        const item = machine.item(slot)
        return item ? [{ slot, item }] : []
    })
    if (pending.length === 0) return { outcome: 'empty', receivers: [] }

    const targets = targetsAround(machine, kindOf)
    const receivers = new Set<Block>()
    let outcome: Delivery['outcome'] = 'stuck'
    pending.forEach(({ slot, item }) => {
        const amount = item.amount
        let left: ItemStack | undefined = item
        for (const { receiver, insert } of targets) {
            if (!left) break
            const before: number = left.amount
            left = insert(left)
            if (receiver && (left?.amount ?? 0) < before) receivers.add(receiver)
        }
        if ((left?.amount ?? 0) === amount) return
        machine.setItem(slot, left)
        outcome = 'moved'
    })
    return { outcome, receivers: [...receivers] }
}
