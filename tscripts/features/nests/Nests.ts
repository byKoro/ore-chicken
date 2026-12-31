import {
    ItemStack,
    system,
    world,
    type Block,
    type BlockPermutation,
    type Dimension,
    type Entity,
    type EntityHurtAfterEvent,
    type Player,
    type PlayerInteractWithEntityBeforeEvent,
    type Vector3,
} from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { boostedWait, timeBoosts, type BoostFactor } from '../../core/scheduler/TimeBoosts'
import { WakeQueue } from '../../core/scheduler/WakeQueue'
import { blockAt, blockKey, parseBlockKey } from '../../shared/blocks'
import { isAlive } from '../../shared/entity'
import { consumeHeldItem, heldItem } from '../../shared/heldItem'
import { ENTITY_EVENT_IDS, ENTITY_PROPERTY_IDS, HOME_NEST_PROPERTY_ID, ITEM_IDS, mineralEggId, NEST_STATE_IDS } from '../../shared/identifiers'
import { catchWithBasket, CHICKEN_BY_BASKET } from '../basket'
import { Commute } from '../chickens'
import { isSeed, NEST_RULES } from './catalog'
import { findHiddenSpot, isUnseen } from './HiddenSpot'
import { Nest, NESTS_BY_BLOCK } from './Nest'
import { showNestSign } from './NestSigns'
import { arriveTicks, attractsIn, catchUp, feedSeed, FIRST_REST_TICKS, hurried, LAY_REST_TICKS, nestLayTicks } from './NestRule'
import type { NestState } from './types'

const IDLE_WAIT = 20
const LONGEST_WAIT = 100
const TRIES_BEFORE_SEAT = 30
const TRIP_WAIT = 10
const RECHECK_TICKS = 100
const MISSES_TO_FREE = 3
const CHICKEN_SEARCH = 32
const SEAT_SLACK = 0.6
const WAKE_TICKS = 12
const LEAP = { away: 0.16, up: 0.36 }
const WAKE_ANIMATION = 'animation.oc_chicken.wake_up'
const VACANT: NestState = { residentId: undefined, dueAt: undefined }
const SIDES = [
    { x: 1, y: 1, z: 0 },
    { x: -1, y: 1, z: 0 },
    { x: 0, y: 1, z: 1 },
    { x: 0, y: 1, z: -1 },
] as const
const GROWTH_PARTICLE = 'minecraft:crop_growth_emitter'
const ENTER_ANIMATION = 'animation.oc_chicken.enter_nest'
const ENTER_STOP = 'q.anim_time >= 0.55'
const LAY_ANIMATION = 'animation.oc_chicken.lay'

interface NestEntry {
    readonly dimensionId: string
    readonly location: Vector3
    due: number
    misses: number
    tries: number
    strolling: boolean
    commute?: Commute
}

const moveOut = (chicken: Entity): void => {
    chicken.setDynamicProperty(HOME_NEST_PROPERTY_ID, undefined)
    chicken.triggerEvent(ENTITY_EVENT_IDS.moveOut)
}

const playLaying = (chicken: Entity): void => {
    chicken.playAnimation(LAY_ANIMATION)
    chicken.dimension.playSound('mob.chicken.plop', chicken.location)
}

const leapDirection = ({ block, seat }: Nest, from: Vector3): Vector3 => {
    const awayness = ({ x, z }: Vector3): number => x * (seat.x - from.x) + z * (seat.z - from.z)
    const [side] = SIDES.filter((offset) => block.offset(offset)?.isAir).sort((first, second) => awayness(second) - awayness(first))
    return { x: (side?.x ?? 0) * LEAP.away, y: LEAP.up, z: (side?.z ?? 0) * LEAP.away }
}

const isSitting = (chicken: Entity): boolean => chicken.getProperty(ENTITY_PROPERTY_IDS.housed) === 'sitting'

const leap = (chicken: Entity, impulse: Vector3): void => {
    if (!isAlive(chicken) || !isSitting(chicken)) return
    chicken.triggerEvent(ENTITY_EVENT_IDS.getUp)
    chicken.applyImpulse(impulse)
}

const wakeUp = (nest: Nest, chicken: Entity, from: Vector3): void => {
    const impulse = leapDirection(nest, from)
    chicken.playAnimation(WAKE_ANIMATION)
    chicken.dimension.playSound('mob.chicken.say', chicken.location)
    system.runTimeout(() => leap(chicken, impulse), WAKE_TICKS)
}

const drop = (dimension: Dimension, location: Vector3, typeId: string, amount: number): void => {
    if (amount > 0) dimension.spawnItem(new ItemStack(typeId, amount), location)
}

export class Nests {
    private readonly queue = new WakeQueue<NestEntry>('Nests')

    get size(): number {
        return this.queue.size
    }

    learn(block: Block): void {
        if (NESTS_BY_BLOCK.has(block.typeId)) this.entryOf(block)
    }

    touch(block: Block): void {
        if (!NESTS_BY_BLOCK.has(block.typeId)) return
        this.entryOf(block)
        this.queue.schedule(blockKey(block.dimension.id, block.location), 1)
    }

    speedUp(block: Block, factor: BoostFactor): void {
        if (!NESTS_BY_BLOCK.has(block.typeId)) return
        timeBoosts.start(blockKey(block.dimension.id, block.location), factor)
        this.touch(block)
    }

    remove(block: Block, broken: BlockPermutation): void {
        const definition = NESTS_BY_BLOCK.get(broken.type.id)
        if (!definition) return
        const { dimension } = block
        const key = blockKey(dimension.id, block.location)
        const states = broken.getAllStates()
        const centre = block.center()
        this.queue.delete(key)
        drop(dimension, centre, mineralEggId(definition.kind), Number(states[NEST_STATE_IDS.eggs]))
        dimension
            .getEntities({ families: ['chicken'], location: centre, maxDistance: CHICKEN_SEARCH })
            .filter((chicken) => chicken.getDynamicProperty(HOME_NEST_PROPERTY_ID) === key)
            .forEach(moveOut)
    }

    adopt(chicken: Entity): void {
        if (!chicken.isValid) return
        const home = chicken.getDynamicProperty(HOME_NEST_PROPERTY_ID)
        if (typeof home !== 'string') return
        const place = parseBlockKey(home)
        const block = place && blockAt(world.getDimension(place.dimensionId), place.location)
        if (place && !block) {
            system.runTimeout(() => this.adopt(chicken), RECHECK_TICKS)
            return
        }
        const nest = block && Nest.at(block)
        if (nest?.loadState().residentId !== chicken.id) {
            moveOut(chicken)
            return
        }
        this.learn(nest.block)
        if (isSitting(chicken)) chicken.triggerEvent(ENTITY_EVENT_IDS.sitDown)
    }

    signal(chicken: Entity, eventId: string): void {
        if (!chicken.isValid) return
        const home = chicken.getDynamicProperty(HOME_NEST_PROPERTY_ID)
        if (typeof home !== 'string') return
        this.queue.get(home)?.commute?.signal(eventId)
    }

    wakeByHand({ player, target, itemStack }: PlayerInteractWithEntityBeforeEvent): void {
        if (itemStack || !this.nestAsleepOn(target)) return
        system.run(() => {
            const nest = this.nestAsleepOn(target)
            if (!nest) return
            this.expectEgg(nest)
            wakeUp(nest, target, player.location)
        })
    }

    wakeByHit({ hurtEntity, damageSource }: EntityHurtAfterEvent): void {
        const { damagingEntity } = damageSource
        const nest = damagingEntity && this.nestAsleepOn(hurtEntity)
        if (!nest) return
        this.expectEgg(nest)
        leap(hurtEntity, leapDirection(nest, damagingEntity.location))
    }

    attract(block: Block, spot?: Vector3): boolean {
        const nest = Nest.at(block)
        if (!nest || nest.isBlocked || nest.loadState().residentId) return false
        nest.saveState(this.welcome(this.entryOf(block), nest, spot))
        this.touch(block)
        return true
    }

    use(block: Block, player: Player): void {
        const nest = Nest.at(block)
        if (!nest) return
        const item = heldItem(player)?.typeId
        if (item && isSeed(item) && !nest.loadState().residentId) this.feed(nest, player)
        else if (item === ITEM_IDS.basket) this.catchResident(nest, player)
        else if (!item || !CHICKEN_BY_BASKET.has(item)) this.collect(nest, player)
    }

    tick(tick = system.currentTick): void {
        this.queue.run(tick, (key, entry) => this.wake(key, entry, tick))
    }

    private nestAsleepOn(chicken: Entity): Nest | undefined {
        if (!chicken.isValid) return undefined
        const home = chicken.getDynamicProperty(HOME_NEST_PROPERTY_ID)
        if (typeof home !== 'string' || !isSitting(chicken)) return undefined
        const place = parseBlockKey(home)
        const block = place && blockAt(world.getDimension(place.dimensionId), place.location)
        const nest = block && Nest.at(block)
        return nest?.loadState().residentId === chicken.id ? nest : undefined
    }

    private expectEgg(nest: Nest): void {
        nest.saveState({ ...nest.loadState(), dueAt: machineTime() + nestLayTicks() })
    }

    private feed(nest: Nest, player: Player): void {
        const { block, seat, definition } = nest
        if (nest.isBlocked || !attractsIn(definition, block.dimension.id)) return
        const state = nest.loadState()
        if (state.dueAt === undefined || state.dueAt <= machineTime()) return
        nest.saveState({ ...state, dueAt: feedSeed(state.dueAt) })
        this.touch(block)
        consumeHeldItem(player)
        block.dimension.playSound('item.bone_meal.use', seat)
        block.dimension.spawnParticle(GROWTH_PARTICLE, seat)
        showNestSign(player, nest)
    }

    private expect(entry: NestEntry, nest: Nest, state: NestState): NestState {
        if (!attractsIn(nest.definition, nest.block.dimension.id)) return { ...state, dueAt: undefined }
        const now = machineTime()
        if (state.dueAt === undefined) return { ...state, dueAt: now + arriveTicks() }
        if (now < state.dueAt || nest.isBlocked) return state
        const { dimension } = nest.block
        const spot = findHiddenSpot(dimension, nest.seat)
        if (spot) return this.welcome(entry, nest, spot)
        entry.tries += 1
        return entry.tries >= TRIES_BEFORE_SEAT && isUnseen(dimension, nest.seat) ? this.welcome(entry, nest) : state
    }

    private welcome(entry: NestEntry, nest: Nest, spot?: Vector3): NestState {
        const { dimension, location } = nest.block
        const chicken = dimension.spawnEntity(nest.chickenId, nest.seat, { spawnEvent: spot ? ENTITY_EVENT_IDS.approach : ENTITY_EVENT_IDS.moveIn })
        chicken.setDynamicProperty(HOME_NEST_PROPERTY_ID, blockKey(dimension.id, location))
        entry.tries = 0
        entry.commute = undefined
        if (spot) {
            chicken.teleport(spot, { facingLocation: nest.seat })
            entry.commute = Commute.approach(chicken, nest.seat)
        }
        dimension.playSound('mob.chicken.say', spot ?? nest.seat)
        return { residentId: chicken.id, dueAt: undefined }
    }

    private catchResident(nest: Nest, player: Player): void {
        const { residentId } = nest.loadState()
        const chicken = residentId === undefined ? undefined : world.getEntity(residentId)
        if (chicken?.isValid && isSitting(chicken)) catchWithBasket(player, chicken)
    }

    private collect(nest: Nest, player: Player): void {
        const { eggs, block, definition } = nest
        const inventory = player.getComponent('minecraft:inventory')?.container
        if (eggs === 0 || !inventory) return
        nest.eggs = 0
        const leftover = inventory.addItem(new ItemStack(mineralEggId(definition.kind), eggs))
        if (leftover) block.dimension.spawnItem(leftover, player.location)
        block.dimension.playSound('random.pop', block.center())
    }

    private entryOf(block: Block): NestEntry {
        const dimensionId = block.dimension.id
        const key = blockKey(dimensionId, block.location)
        return this.queue.get(key) ?? this.queue.add(key, { dimensionId, location: block.location, due: 0, misses: 0, tries: 0, strolling: false }, 1 + (this.queue.size % IDLE_WAIT))
    }

    private wake(key: string, entry: NestEntry, tick: number): void {
        const block = blockAt(world.getDimension(entry.dimensionId), entry.location)
        const nest = block && Nest.at(block)
        if (!nest) {
            this.queue.delete(key)
            return
        }
        const boost = timeBoosts.take(key, tick)
        const state = hurried(nest.loadState(), boost.bonus)
        entry.strolling = false
        const next = state.residentId ? this.run(entry, nest, state.residentId, state) : this.expect(entry, nest, state)
        nest.saveState(next)
        this.queue.schedule(key, boostedWait(this.waitAfter(entry, nest, next), boost))
    }

    private waitAfter({ commute, strolling }: NestEntry, { definition, block }: Nest, { residentId, dueAt }: NestState): number {
        if (commute) return TRIP_WAIT
        if (residentId && !strolling) return IDLE_WAIT
        if (!residentId && !attractsIn(definition, block.dimension.id)) return LONGEST_WAIT
        return dueAt === undefined ? IDLE_WAIT : Math.min(LONGEST_WAIT, Math.max(IDLE_WAIT, dueAt - machineTime()))
    }

    private run(entry: NestEntry, nest: Nest, residentId: string, state: NestState): NestState {
        const chicken = world.getEntity(residentId)
        if (!chicken?.isValid) {
            entry.commute = undefined
            entry.misses = Commute.isAreaLoaded(nest.block) ? entry.misses + 1 : 0
            return entry.misses < MISSES_TO_FREE ? state : VACANT
        }
        entry.misses = 0
        if (!isAlive(chicken)) {
            entry.commute = undefined
            return VACANT
        }
        if (Commute.hasLeft(chicken, nest.block)) {
            entry.commute = undefined
            moveOut(chicken)
            return VACANT
        }
        if (entry.commute) return this.followArrival(entry, nest, chicken, state)
        if (isSitting(chicken)) return this.rest(nest, chicken, state)
        if (chicken.getProperty(ENTITY_PROPERTY_IDS.housed) === 'free') return this.stroll(entry, nest, chicken, state)
        Commute.seat(chicken, nest.seat)
        return this.arrive(nest, chicken, state)
    }

    private followArrival(entry: NestEntry, nest: Nest, chicken: Entity, state: NestState): NestState {
        if (!entry.commute?.hasArrived()) return state
        entry.commute = undefined
        return this.arrive(nest, chicken, state)
    }

    private arrive(nest: Nest, chicken: Entity, state: NestState): NestState {
        const now = machineTime()
        if (state.dueAt === undefined) {
            chicken.playAnimation(ENTER_ANIMATION, { stopExpression: ENTER_STOP })
            return { ...state, dueAt: now + FIRST_REST_TICKS }
        }
        nest.eggs = catchUp(nest.eggs, Math.max(0, now - state.dueAt))
        playLaying(chicken)
        return { ...state, dueAt: now + LAY_REST_TICKS }
    }

    private rest(nest: Nest, chicken: Entity, state: NestState): NestState {
        const { seat } = nest
        const { x, y, z } = chicken.location
        if (Math.hypot(x - seat.x, y - seat.y, z - seat.z) > SEAT_SLACK) {
            Commute.seat(chicken, seat)
            return state
        }
        const now = machineTime()
        if (state.dueAt === undefined) return { ...state, dueAt: now + FIRST_REST_TICKS }
        if (now < state.dueAt) return state
        const turn = Math.random() * 2 * Math.PI
        wakeUp(nest, chicken, { x: seat.x + Math.cos(turn), y: seat.y, z: seat.z + Math.sin(turn) })
        return { ...state, dueAt: now + nestLayTicks() }
    }

    private stroll(entry: NestEntry, nest: Nest, chicken: Entity, state: NestState): NestState {
        const now = machineTime()
        entry.strolling = true
        if (state.dueAt !== undefined && now < state.dueAt) return state
        const canLay = nest.eggs < NEST_RULES.maxEggs && Commute.findFavourite(chicken.dimension, nest.route) !== undefined
        if (state.dueAt === undefined || !canLay) return { ...state, dueAt: now + nestLayTicks() }
        chicken.triggerEvent(ENTITY_EVENT_IDS.goHome)
        entry.commute = Commute.approach(chicken, nest.seat)
        return state
    }
}

export const nests = new Nests()
