import { system, world, type Block, type BlockCustomComponent, type Dimension, type Entity, type Vector3 } from '@minecraft/server'
import { blockAt, blockKey } from '../../shared/blocks'
import { machineTime } from '../scheduler/MachineClock'
import { WakeQueue } from '../scheduler/WakeQueue'
import { deliver } from './delivery'
import { removeDroppedGauges, showGauges } from './gauges'
import { Machine } from './Machine'
import { findOrSpawnVisual, removeVisuals } from './MachineVisual'
import type { MachineContext, MachineKind } from './MachineKind'

const NEAR_REACH = 8
const SPREAD = 10
const DELIVERY_IDLE_TICKS = 100
const SMOOTH_WAIT = 1

interface MachineEntry {
    readonly dimensionId: string
    readonly location: Vector3
    readonly kind: MachineKind
    readonly viewers: Set<string>
    due: number
    deliverAt: number
    visual?: Entity
}

interface Round {
    readonly tick: number
    readonly now: number
    readonly players: readonly PlayerPosition[]
    readonly dimensions: Map<string, Dimension>
}

interface PlayerPosition {
    readonly dimensionId: string
    readonly location: Vector3
}

const isNear = (players: readonly PlayerPosition[], { dimensionId, location }: MachineEntry): boolean =>
    players.some(
        (player) =>
            player.dimensionId === dimensionId &&
            Math.hypot(player.location.x - location.x, player.location.y - location.y, player.location.z - location.z) <= NEAR_REACH,
    )

const isWatched = ({ kind, viewers }: MachineEntry): boolean => viewers.size > 0 && kind.gauges.some(({ smooth }) => smooth)

const dimensionIn = ({ dimensions }: Round, dimensionId: string): Dimension => {
    const dimension = dimensions.get(dimensionId) ?? world.getDimension(dimensionId)
    dimensions.set(dimensionId, dimension)
    return dimension
}

const playerPositions = (): PlayerPosition[] =>
    world.getAllPlayers().map(({ dimension, location }) => ({ dimensionId: dimension.id, location }))

export class MachineRegistry {
    readonly component: BlockCustomComponent = {
        onPlace: ({ block }) => this.place(block),
        onTick: ({ block }) => this.learn(block),
        onBreak: ({ block, brokenBlockPermutation }) => this.remove(block, brokenBlockPermutation.type.id),
    }

    private readonly queue = new WakeQueue<MachineEntry>()
    private readonly byBlock = new Map<string, MachineKind>()
    private readonly visuals = new Set<string>()

    get visualIds(): readonly string[] {
        return [...this.visuals]
    }

    register(kind: MachineKind): void {
        this.byBlock.set(kind.blockId, kind)
        if (kind.visualId) this.visuals.add(kind.visualId)
    }

    isVisual(typeId: string): boolean {
        return this.visuals.has(typeId)
    }

    place(block: Block): void {
        this.touch(block)
        this.byBlock.get(block.typeId)?.placed?.(block)
    }

    learn(block: Block): void {
        this.entryOf(block)
    }

    touch(block: Block): void {
        const entry = this.entryOf(block)
        if (!entry) return
        entry.deliverAt = 0
        this.queue.schedule(blockKey(block.dimension.id, block.location), 1)
    }

    opened(block: Block, viewer: Entity | undefined): void {
        if (viewer) this.entryOf(block)?.viewers.add(viewer.id)
        this.touch(block)
    }

    closed(block: Block, viewer: Entity | undefined): void {
        if (viewer) this.entryOf(block)?.viewers.delete(viewer.id)
        this.touch(block)
    }

    remove(block: Block, brokenId: string): void {
        const kind = this.byBlock.get(brokenId)
        if (!kind || this.isSameMachine(kind, block)) return
        this.queue.delete(blockKey(block.dimension.id, block.location))
        if (kind.visualId) removeVisuals(block.dimension, kind.visualId, block.bottomCenter())
        removeDroppedGauges(block)
        kind.broken?.(block)
    }

    adoptVisual(entity: Entity): void {
        if (!entity.isValid) return
        const block = blockAt(entity.dimension, entity.location)
        if (!block) return
        if (this.byBlock.get(block.typeId)?.visualId !== entity.typeId) {
            entity.remove()
            return
        }
        const entry = this.entryOf(block)
        if (!entry) return
        if (entry.visual?.isValid && entry.visual.id !== entity.id) entity.remove()
        else entry.visual = entity
    }

    tick(): void {
        const tick = system.currentTick
        const due = this.queue.takeDue(tick)
        if (due.length === 0) return
        const round: Round = { tick, now: machineTime(tick), players: playerPositions(), dimensions: new Map() }
        due.forEach(([key, entry]) => this.wake(key, entry, round))
    }

    private isSameMachine({ blockId, visualId }: MachineKind, block: Block): boolean {
        return visualId !== undefined && blockId !== block.typeId && this.byBlock.get(block.typeId)?.visualId === visualId
    }

    private entryOf(block: Block): MachineEntry | undefined {
        const kind = this.byBlock.get(block.typeId)
        if (!kind) return undefined
        const dimensionId = block.dimension.id
        const key = blockKey(dimensionId, block.location)
        const known = this.queue.get(key)
        if (known?.kind === kind) return known
        const entry: MachineEntry = { dimensionId, location: block.location, kind, viewers: new Set(), due: 0, deliverAt: 0 }
        return this.queue.add(key, entry, 1 + ((this.queue.size + 1) % SPREAD))
    }

    private wake(key: string, entry: MachineEntry, round: Round): void {
        const { kind } = entry
        const block = blockAt(dimensionIn(round, entry.dimensionId), entry.location)
        if (!block) {
            this.queue.delete(key)
            kind.forgotten?.(key)
            return
        }
        const machine = block.typeId === kind.blockId ? Machine.at(block, kind.holder?.(block)) : undefined
        if (!machine) {
            this.remove(block, kind.blockId)
            return
        }
        const visual = entry.visual?.isValid ? entry.visual : undefined
        if (kind.visualId) {
            if (!visual) entry.visual = findOrSpawnVisual(block, kind.visualId, machine.yaw)
            machine.setVisual(entry.visual !== undefined)
        }
        const { tick, now, players } = round
        const context: MachineContext = { key, tick, now, playerNear: isNear(players, entry) }
        const { wakeIn, progress } = kind.run(machine, context, visual)
        if (context.playerNear) showGauges(machine, kind.gauges, progress)
        this.queue.schedule(key, context.playerNear && isWatched(entry) ? SMOOTH_WAIT : wakeIn, tick)
        if (tick >= entry.deliverAt) this.sendOutputs(entry, machine, tick)
    }

    private sendOutputs(entry: MachineEntry, machine: Machine, tick: number): void {
        const { outcome, receivers } = deliver(machine, entry.kind.outputs, (typeId) => this.byBlock.get(typeId))
        if (outcome === 'stuck') entry.deliverAt = tick + DELIVERY_IDLE_TICKS
        receivers.forEach((receiver) => this.touch(receiver))
    }
}

export const machines = new MachineRegistry()
