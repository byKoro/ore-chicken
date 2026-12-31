import { ItemStack, system, type Block, type Container, type Player } from '@minecraft/server'
import type { Gauge } from '../../core/machines'
import { GAUGE_STEPS, GAUGE_WEAR } from '../../core/machines/catalog'
import { saveDraw, SURE_DRAW, type GuaranteedDraw } from '../../shared/GuaranteedDraw'
import { GAUGE_ID, HATCHER_ID, hatchDrawPropertyId, MACHINE_STATE_IDS, MACHINE_STATE_PROPERTY_ID, mineralEggId } from '../../shared/identifiers'
import { decodeMachineState, encodeMachineState, HATCHER, machines, machineTime, type MachineState } from '../machines'

export const { input: INPUT, outputs: OUTPUTS, upgrades: UPGRADES } = HATCHER.slots
export const [UPGRADE, SECOND_UPGRADE, THIRD_UPGRADE] = UPGRADES

export const containerOf = (block: Block): Container => {
    const container = block.getComponent('minecraft:inventory')?.container
    if (!container) throw new Error(`No container in ${block.typeId}`)
    return container
}

export const propertiesOf = (block: Block): { get: (key: string) => unknown; set: (key: string, value: string | number) => void; totalByteCount: () => number } => {
    const properties = block.getComponent('minecraft:dynamic_properties')
    if (!properties) throw new Error(`No dynamic properties in ${block.typeId}`)
    return properties
}

export const stateOf = (block: Block): MachineState => decodeMachineState(propertiesOf(block).get(MACHINE_STATE_PROPERTY_ID), machineTime())

export const setState = (block: Block, state: Partial<MachineState>): void =>
    propertiesOf(block).set(MACHINE_STATE_PROPERTY_ID, encodeMachineState({ ...stateOf(block), ...state }))

export const ago = (block: Block, ticks: number): void => setState(block, { status: 'working', updatedAt: machineTime() - ticks })

export const fill = (block: Block, slot: number, typeId: string, amount = 1): void => containerOf(block).setItem(slot, new ItemStack(typeId, amount))

export const setHatchDraw = (kind: string, draw: GuaranteedDraw): void => saveDraw(hatchDrawPropertyId(kind), draw)

export const place = (block: Block, eggs?: { readonly kind: string; readonly amount: number }): Block => {
    block.setType(HATCHER_ID)
    setHatchDraw(eggs?.kind ?? 'coal', SURE_DRAW)
    if (eggs) fill(block, INPUT, mineralEggId(eggs.kind), eggs.amount)
    return block
}

export const amountAt = (block: Block, slot: number): number => containerOf(block).getItem(slot)?.amount ?? 0

export const gaugeStepAt = (block: Block, { slot, picture }: Gauge): number => {
    const item = containerOf(block).getItem(slot)
    const wear = item?.typeId === GAUGE_ID ? item.getComponent('minecraft:durability')?.damage : undefined
    return wear === undefined ? NaN : (wear * (GAUGE_STEPS[picture] - 1)) / GAUGE_WEAR
}

export const typeAt = (block: Block, slot: number): string => containerOf(block).getItem(slot)?.typeId ?? 'empty'

export const outputAmount = (block: Block, typeId: string): number =>
    OUTPUTS.reduce((total, slot) => total + (typeAt(block, slot) === typeId ? amountAt(block, slot) : 0), 0)

export const outputKinds = (block: Block): string[] => OUTPUTS.map((slot) => typeAt(block, slot)).filter((typeId) => typeId !== 'empty')

export const blockState = (block: Block, name: keyof typeof MACHINE_STATE_IDS): unknown => block.permutation.getAllStates()[MACHINE_STATE_IDS[name]]

export const entitiesIn = (block: Block): number => block.dimension.getEntities({ location: block.bottomCenter(), maxDistance: 0.5, excludeTypes: ['minecraft:item'] }).length

export const withScreens = async (player: Player, blocks: readonly Block[], run: () => void | Promise<void>): Promise<void> => {
    blocks.forEach((block) => machines.opened(block, player))
    try {
        await run()
    } finally {
        blocks.forEach((block) => machines.closed(block, player))
    }
}

export const waitFor = async (done: () => boolean, limit: number): Promise<number> => {
    const start = system.currentTick
    while (!done() && system.currentTick - start < limit) await system.waitTicks(1)
    return system.currentTick - start
}
