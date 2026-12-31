import { ItemStack, system, type Block, type Entity, type Vector3 } from '@minecraft/server'
import { Machine, machines, type Gauge, type MachineContext, type MachineKind, type MachineRun, type MachineStatus } from '../../core/machines'
import { blockAt, blockKey } from '../../shared/blocks'
import { isAlive } from '../../shared/entity'
import {
    COOP_SLOT_PROPERTY_ID,
    COOP_STATE_PROPERTY_ID,
    ENTITY_EVENT_IDS,
    ENTITY_PROPERTY_IDS,
    HOME_COOP_PROPERTY_ID,
    ITEM_IDS,
    mineralEggId,
} from '../../shared/identifiers'
import { Commute, ORE_CHICKENS_BY_ID, readChickenState, spawnOreChicken, STATUE_OXIDATION, type ChickenKind, type OreChicken } from '../chickens'
import { readUpgrades, type UpgradeEffects } from '../upgrades'
import { COOP, EXPANDED_COOP } from './catalog'
import { freeTop, settleCoop } from './CoopExpansion'
import { holderOf, isTopViewed } from './CoopHalves'
import { forgetMarkers, hasFavourite, markGround } from './CoopMarkers'
import { freeDroppedResidents, isSettled, residentIn, sendOut, settle, settleEntity, showNest, unsettle, type Resident } from './CoopNests'
import { addOutput, roomFor } from './CoopOutputs'
import { coopRate, drawChickStay, drawEgg, drawStay, growthEnd, isAway, laidEggs, layUntil, workedSince } from './CoopRule'
import { decodeCoopState, encodeCoopState } from './CoopStateCodec'
import type { CoopDefinition, CoopSlot, CoopState, Sky } from './types'

const LONGEST_WAIT = 100
const WATCHED_WAIT = 20
const SHORT_WAIT = 2
const SKY_SETTLE_TICKS = 10
const SKY_SPREAD_TICKS = 20
const DOOR_REACH = 2.5
const PECK_ANIMATION = 'animation.oc_chicken.peck'

interface SlotRun {
    readonly slot: CoopSlot
    readonly wait: number
    readonly status?: MachineStatus
}

interface Visit {
    readonly machine: Machine
    readonly index: number
    readonly hasGround: (species: OreChicken) => boolean
    readonly visual: Entity | undefined
    readonly now: number
    readonly sky: Sky
    readonly away: boolean
    readonly worked: number
    readonly bonus: number
    readonly wasLaying: boolean
    readonly effects: UpgradeEffects
    readonly rate: number
}

const SPECIES: ReadonlyMap<ChickenKind | undefined, OreChicken> = new Map([...ORE_CHICKENS_BY_ID.values()].map((species) => [species.kind, species]))

const skyKnownFrom = new Map<string, number>()
const layingSlots = new Map<string, readonly boolean[]>()

const VACANT: SlotRun = { slot: {}, wait: LONGEST_WAIT }

const keyOf = ({ dimension, location }: Block): string => blockKey(dimension.id, location)

const groundReader = (machine: Machine, key: string): ((species: OreChicken) => boolean) => {
    const known = new Map<OreChicken, boolean>()
    return (species) => {
        const found = known.get(species) ?? hasFavourite(machine, key, species)
        known.set(species, found)
        return found
    }
}

const saveState = (machine: Machine, state: CoopState): void => machine.save(COOP_STATE_PROPERTY_ID, encodeCoopState(state))

const isRidden = (chicken: Entity): boolean => (chicken.getComponent('minecraft:rideable')?.getRiders().length ?? 0) > 0

const isLeashed = (chicken: Entity): boolean => chicken.getComponent('minecraft:leashable')?.isLeashed === true

const isHoused = (chicken: Entity): boolean => chicken.getProperty(ENTITY_PROPERTY_IDS.housed) !== 'free'

const doorOf = ({ dimension, location, front }: Machine): Vector3 | undefined => {
    const sides: readonly Vector3[] = [
        front,
        { x: front.z, y: 0, z: -front.x },
        { x: -front.z, y: 0, z: front.x },
        { x: -front.x, y: 0, z: -front.z },
        { x: 0, y: 1, z: 0 },
    ]
    const free = sides
        .map((side) => blockAt(dimension, { x: location.x + side.x, y: location.y + side.y, z: location.z + side.z }))
        .filter((cell): cell is Block => cell?.isAir === true)
    return (free.find((cell) => cell.below()?.isAir === false) ?? free[0])?.bottomCenter()
}

export class Coop implements MachineKind {
    readonly gauges: readonly Gauge[] = []

    constructor(private readonly definition: CoopDefinition) {}

    get blockId(): string {
        return this.definition.blockId
    }

    get visualId(): string {
        return this.definition.visualId
    }

    get componentId(): string {
        return this.definition.componentId
    }

    get outputs(): readonly number[] {
        return this.definition.slots.outputs
    }

    intake(): readonly number[] {
        return []
    }

    run(machine: Machine, context: MachineContext, visual: Entity | undefined): MachineRun {
        const { key, now, bonus } = context
        const { chickens, upgrades, nests } = this.definition.slots
        const sky = this.skyOver(context, visual)
        const state = this.loadState(machine)
        const away = isAway(state, now)
        if (!sky || (away && !Commute.isAreaLoaded(machine.block))) return { wakeIn: SHORT_WAIT, progress: 0 }

        const effects = readUpgrades(machine, upgrades, this.definition.upgrades)
        const rate = coopRate(effects.speed)
        const worked = workedSince(state, now, effects.simulator > 0) + bonus * rate
        const hasGround = groundReader(machine, key)
        const laying = layingSlots.get(key)
        const runs = chickens.map((index, position) => {
            const visit: Visit = { machine, index, hasGround, visual, now, sky, away, worked, bonus, wasLaying: laying?.[position] ?? true, effects, rate }
            return this.house(visit, state.slots[position])
        })

        const slots = runs.map(({ slot }) => slot)
        saveState(machine, { slots, at: now, rate })
        const canLay = sky === 'fair' || effects.simulator > 0
        layingSlots.set(key, runs.map(({ status }) => canLay && status === 'working'))
        slots.forEach(({ kind, grownAt }, position) => {
            const baby = grownAt !== undefined
            showNest(machine, nests[position], kind && { kind, baby, asleep: baby ? sky === 'foul' : !canLay })
        })
        this.showVacancy(visual, slots.some(({ kind }) => kind === undefined))
        const markWait = markGround(machine, key, slots.map(({ kind }) => SPECIES.get(kind)), hasGround)
        const isFull = runs.some(({ status }) => status === 'full')
        machine.setStatus(isFull ? 'full' : runs.some(({ status }) => status === 'working') ? 'working' : 'idle')
        const watchWait = context.watched || isTopViewed(machine.block) ? WATCHED_WAIT : LONGEST_WAIT
        return { wakeIn: Math.min(watchWait, markWait, ...runs.map(({ wait }) => wait)), progress: 0, waitsForRoom: isFull }
    }

    holder(block: Block): Block {
        return holderOf(block)
    }

    welcome(block: Block, chicken: Entity): boolean {
        const machine = Machine.at(block, holderOf(block))
        if (!machine) return false
        const state = this.loadState(machine)
        const place = state.slots.findIndex((_, position) => machine.item(this.definition.slots.chickens[position]) === undefined)
        if (place < 0) return false
        const entered = settleEntity(machine, this.definition.slots.chickens[place], chicken)
        saveState(machine, { ...state, slots: state.slots.map((slot, position) => (position === place ? entered : slot)) })
        machines.touch(block)
        return true
    }

    hasResident(block: Block): boolean {
        return this.lastResident(block) !== undefined
    }

    takeOut(block: Block): ItemStack | undefined {
        const last = this.lastResident(block)
        if (!last) return undefined
        const { machine, slot, item } = last
        machine.setItem(slot)
        machines.touch(block)
        return unsettle(item)
    }

    forgotten(key: string): void {
        forgetMarkers(key)
        skyKnownFrom.delete(key)
        layingSlots.delete(key)
    }

    placed(block: Block): void {
        settleCoop(block)
    }

    broken(block: Block): void {
        this.forgotten(keyOf(block))
        freeTop(block)
        freeDroppedResidents(block)
    }

    private loadState(machine: Machine): CoopState {
        return decodeCoopState(machine.load(COOP_STATE_PROPERTY_ID), this.definition.slots.chickens.length)
    }

    private lastResident(block: Block): { readonly machine: Machine; readonly slot: number; readonly item: ItemStack } | undefined {
        const machine = Machine.at(block, holderOf(block))
        if (!machine) return undefined
        for (const slot of [...this.definition.slots.chickens].reverse()) {
            const item = machine.item(slot)
            if (item && residentIn(item)) return { machine, slot, item }
        }
        return undefined
    }

    private skyOver({ key, tick }: MachineContext, visual: Entity | undefined): Sky | undefined {
        if (!visual) return undefined
        const knownFrom = skyKnownFrom.get(key) ?? tick + SKY_SETTLE_TICKS
        skyKnownFrom.set(key, knownFrom)
        if (tick < knownFrom) return undefined
        return visual.getProperty(ENTITY_PROPERTY_IDS.fair) === true ? 'fair' : 'foul'
    }

    private showVacancy(visual: Entity | undefined, vacant: boolean): void {
        if (visual && visual.getProperty(ENTITY_PROPERTY_IDS.vacant) !== vacant) visual.setProperty(ENTITY_PROPERTY_IDS.vacant, vacant)
    }

    private house(visit: Visit, slot: CoopSlot): SlotRun {
        const { machine, index, hasGround, now, sky, away, worked, bonus, wasLaying, effects } = visit
        const item = machine.item(index)
        const resident = residentIn(item)
        if (!item || !resident || resident.state.oxidation >= STATUE_OXIDATION) {
            machine.returnStray(index, () => false)
            return VACANT
        }
        const { species, chickenId, state } = resident
        const { kind } = species
        const known = slot.kind === kind ? slot : {}
        const grownAt = state.baby ? (known.grownAt ?? growthEnd(now)) - bonus : undefined
        if (!isSettled(item)) {
            settle(machine, index, chickenId, state, grownAt)
            machine.giveBack(new ItemStack(ITEM_IDS.basket))
        } else if (grownAt !== undefined && bonus > 0) settle(machine, index, chickenId, state, grownAt)
        if (grownAt !== undefined) return this.raise(visit, resident, grownAt, known.leaveAt)

        const { eggIn = drawEgg(), leaveAt = now + drawStay() } = known
        const grounded = hasGround(species)
        const left = grounded && known.kind !== undefined && (away || wasLaying) ? eggIn - worked : eggIn
        const laying: CoopSlot = { kind, eggIn: Math.max(0, left), leaveAt }
        const simulated = effects.simulator > 0
        const door = simulated ? undefined : this.wayOut(visit, leaveAt)
        if (door) return this.depart(visit, laying, resident, door)
        const wait = simulated ? LONGEST_WAIT : this.untilLeaving(visit, leaveAt)
        if (!grounded || (!simulated && sky === 'foul' && !away)) return { slot: laying, wait }
        const laid = this.lay(visit, laying, species, left)
        return { ...laid, wait: Math.min(wait, laid.wait) }
    }

    private raise(visit: Visit, resident: Resident, grownAt: number, leaveAt = visit.now + drawChickStay()): SlotRun {
        const { species, chickenId, state } = resident
        const { kind } = species
        if (visit.now >= grownAt) {
            settle(visit.machine, visit.index, chickenId, { ...state, baby: false })
            return { slot: { kind }, wait: SHORT_WAIT }
        }
        const growing: CoopSlot = { kind, grownAt, leaveAt }
        const door = this.wayOut(visit, leaveAt)
        return door ? this.depart(visit, growing, resident, door) : { slot: growing, wait: Math.min(grownAt - visit.now, this.untilLeaving(visit, leaveAt)) }
    }

    private untilLeaving({ now, sky, away }: Visit, leaveAt: number): number {
        if (sky === 'foul') return LONGEST_WAIT
        const left = Math.max(leaveAt - now, away ? WATCHED_WAIT : 0)
        return left > 0 ? left : LONGEST_WAIT
    }

    private wayOut({ machine, now, sky, away }: Visit, leaveAt: number): Vector3 | undefined {
        return sky === 'fair' && !away && now >= leaveAt && Commute.isAreaLoaded(machine.block) ? doorOf(machine) : undefined
    }

    private lay({ machine, effects, rate }: Visit, slot: CoopSlot, { kind }: OreChicken, left: number): SlotRun {
        const { outputs } = this.definition.slots
        const eggId = mineralEggId(kind)
        const room = left > 0 ? 0 : roomFor(machine, outputs, eggId)
        const { cycles, eggIn } = layUntil(left, room)
        const laid: CoopSlot = { ...slot, eggIn }
        if (cycles > 0) {
            addOutput(machine, outputs, eggId, Math.min(laidEggs(cycles, effects.production), room))
            machine.dimension.playSound('mob.chicken.plop', machine.block.center())
        }
        if (eggIn === 0) return { slot: laid, wait: LONGEST_WAIT, status: 'full' }
        return { slot: laid, wait: Math.ceil(eggIn / rate), status: 'working' }
    }

    private depart({ machine, index, visual }: Visit, slot: CoopSlot, { chickenId, state }: Resident, door: Vector3): SlotRun {
        const { dimension } = machine
        sendOut(spawnOreChicken(chickenId, dimension, door, state, false, state.baby ? ENTITY_EVENT_IDS.chickOuting : ENTITY_EVENT_IDS.goOuting), slot)
        machine.setItem(index)
        visual?.playAnimation(this.definition.animations.leave)
        dimension.playSound('mob.chicken.say', door)
        return VACANT
    }
}

const kinds: readonly Coop[] = [new Coop(COOP), new Coop(EXPANDED_COOP)]

const kindOf = (block: Block | undefined): Coop | undefined => kinds.find(({ blockId }) => blockId === block?.typeId)

const canMoveIn = (chicken: Entity): boolean =>
    isAlive(chicken) && !isHoused(chicken) && !isLeashed(chicken) && !isRidden(chicken) && readChickenState(chicken).oxidation < STATUE_OXIDATION

const wakeAfterSky = (block: Block): void => {
    if (block.isValid) machines.touch(block)
}

let skyTurn = 0

export const coops = {
    kinds,

    isCoop: (block: Block): boolean => kindOf(block) !== undefined,

    hasResident: (block: Block): boolean => kindOf(block)?.hasResident(block) === true,

    takeOut: (block: Block): ItemStack | undefined => kindOf(block)?.takeOut(block),

    doorOf: (block: Block): Vector3 | undefined => {
        const machine = Machine.at(block)
        return machine && doorOf(machine)
    },

    signal(chicken: Entity, eventId: string): void {
        if (eventId === ENTITY_EVENT_IDS.reachedFavourite && chicken.isValid) chicken.playAnimation(PECK_ANIMATION)
    },

    skyChanged(visual: Entity): void {
        const block = visual.isValid ? blockAt(visual.dimension, visual.location) : undefined
        skyTurn = (skyTurn % SKY_SPREAD_TICKS) + 1
        if (block) system.runTimeout(() => wakeAfterSky(block), skyTurn)
    },

    receive(visual: Entity): void {
        if (!visual.isValid) return
        const { dimension, location } = visual
        const block = blockAt(dimension, location)
        const coop = kindOf(block)
        if (!block || !coop) return
        const entered = dimension
            .getEntities({ families: ['chicken'], location, maxDistance: DOOR_REACH })
            .filter(canMoveIn)
            .filter((chicken) => coop.welcome(block, chicken))
        if (entered.length === 0) return
        visual.playAnimation(COOP.animations.enter)
        entered.forEach(() => dimension.playSound('mob.chicken.say', location))
    },

    adopt(chicken: Entity): void {
        if (!chicken.isValid || chicken.getDynamicProperty(HOME_COOP_PROPERTY_ID) === undefined) return
        chicken.setDynamicProperty(HOME_COOP_PROPERTY_ID, undefined)
        chicken.setDynamicProperty(COOP_SLOT_PROPERTY_ID, undefined)
        chicken.triggerEvent(ENTITY_EVENT_IDS.moveOut)
    },
}
