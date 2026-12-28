import type { Block, BlockDynamicPropertiesComponent, Container, Dimension, ItemStack, Player, Vector3 } from '@minecraft/server'
import { setBlockState } from '../../shared/blocks'
import { isGaugeId, MACHINE_STATE_IDS } from '../../shared/identifiers'
import type { MachineStatus } from './types'

const RETURN_REACH = 8
const YAWS: Readonly<Record<string, number>> = { north: 180, south: 0, west: 90, east: -90 }
const FRONTS: Readonly<Record<string, Vector3>> = {
    north: { x: 0, y: 0, z: -1 },
    south: { x: 0, y: 0, z: 1 },
    west: { x: -1, y: 0, z: 0 },
    east: { x: 1, y: 0, z: 0 },
}

type BlockStates = Record<string, boolean | number | string>

interface Cell {
    readonly item: ItemStack | undefined
    readonly typeId: string | undefined
}

export class Machine {
    private readonly cells = new Map<number, Cell>()
    private readonly records = new Map<string, unknown>()
    private knownStates?: BlockStates
    private knownDimension?: Dimension
    private knownLocation?: Vector3
    private knownProperties?: BlockDynamicPropertiesComponent

    private constructor(
        readonly block: Block,
        private readonly container: Container,
    ) {}

    static at(block: Block, holder: Block = block): Machine | undefined {
        const container = holder.getComponent('minecraft:inventory')?.container
        return container && new Machine(block, container)
    }

    get dimension(): Dimension {
        return (this.knownDimension ??= this.block.dimension)
    }

    get location(): Vector3 {
        return (this.knownLocation ??= this.block.location)
    }

    get yaw(): number {
        return YAWS[this.direction] ?? 0
    }

    get front(): Vector3 {
        return FRONTS[this.direction] ?? { x: 0, y: 0, z: -1 }
    }

    item(slot: number): ItemStack | undefined {
        return this.cellAt(slot).item
    }

    typeAt(slot: number): string | undefined {
        return this.cellAt(slot).typeId
    }

    setItem(slot: number, item?: ItemStack): void {
        this.container.setItem(slot, item)
        this.keep(slot, item)
    }

    setAmount(slot: number, amount: number): void {
        const item = this.item(slot)
        if (!item || item.amount === amount) return
        if (amount === 0) {
            this.setItem(slot)
            return
        }
        item.amount = amount
        this.setItem(slot, item)
    }

    insert(slot: number, item: ItemStack): ItemStack | undefined {
        const held = this.item(slot)
        if (!held) {
            this.setItem(slot, item)
            return undefined
        }
        if (!held.isStackableWith(item)) return item
        const moved = Math.min(item.amount, held.maxAmount - held.amount)
        if (moved === 0) return item
        this.setAmount(slot, held.amount + moved)
        if (moved === item.amount) return undefined
        item.amount -= moved
        return item
    }

    giveBack(item: ItemStack): void {
        const inventory = this.nearestPlayer()?.getComponent('minecraft:inventory')?.container
        const leftover = inventory ? inventory.addItem(item) : item
        if (leftover) this.dimension.spawnItem(leftover, this.block.above()?.center() ?? this.block.center())
    }

    returnStray(slot: number, accepts: (typeId: string, item: ItemStack) => boolean): ItemStack | undefined {
        const { item, typeId } = this.cellAt(slot)
        if (!item || typeId === undefined || accepts(typeId, item)) return item
        this.setItem(slot)
        if (!isGaugeId(typeId)) this.giveBack(item)
        return undefined
    }

    keepOne(slot: number): void {
        const held = this.item(slot)
        if (!held || held.amount === 1 || !this.nearestPlayer()) return
        const extra = held.clone()
        extra.amount -= 1
        this.setAmount(slot, 1)
        this.giveBack(extra)
    }

    load(propertyId: string): unknown {
        if (!this.records.has(propertyId)) this.records.set(propertyId, this.properties?.get(propertyId))
        return this.records.get(propertyId)
    }

    save(propertyId: string, record: string): void {
        if (this.load(propertyId) === record) return
        this.properties?.set(propertyId, record)
        this.records.set(propertyId, record)
    }

    setStatus(status: MachineStatus): void {
        this.setState(MACHINE_STATE_IDS.status, status)
    }

    setVisual(visual: boolean): void {
        this.setState(MACHINE_STATE_IDS.visual, visual)
    }

    private nearestPlayer(): Player | undefined {
        return this.dimension.getPlayers({ location: this.block.center(), maxDistance: RETURN_REACH, closest: 1 })[0]
    }

    private get direction(): string {
        return String(this.states[MACHINE_STATE_IDS.direction])
    }

    private get states(): BlockStates {
        return (this.knownStates ??= this.block.permutation.getAllStates())
    }

    private get properties(): BlockDynamicPropertiesComponent | undefined {
        return (this.knownProperties ??= this.block.getComponent('minecraft:dynamic_properties'))
    }

    private setState(name: string, value: string | boolean): void {
        if (this.states[name] === value) return
        setBlockState(this.block, name, value)
        this.knownStates = { ...this.states, [name]: value }
    }

    private cellAt(slot: number): Cell {
        return this.cells.get(slot) ?? this.keep(slot, this.container.getItem(slot))
    }

    private keep(slot: number, item: ItemStack | undefined): Cell {
        const cell: Cell = { item, typeId: item?.typeId }
        this.cells.set(slot, cell)
        return cell
    }
}
