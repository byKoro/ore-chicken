import { EntityTypes, GameMode, ItemStack, system, type Block, type Entity } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { COOP_EXPANSION_ID, EXPANDED_COOP_ID, TIME_ZONE_ID } from '../../shared/identifiers'
import { BREEDING_CHAMBER, HATCHER } from '../machines'
import { nests } from '../nests'
import { chamberAt, coopAt, coopProbe, hatcherAt, incubatorAt, near, ratesOf, standBy } from './SelfTestBoostRig'
import type { CoopContext } from './SelfTestCoopContext'
import { favouriteOf, house, keepIn, park, placeCoop, settle, slotsOf } from './SelfTestCoopRig'
import { itemAt, roomSuite, stack } from './SelfTestFlowRig'
import { amountAt, stateOf, waitFor } from './SelfTestHatcherRig'
import { withTestHand } from './SelfTestHand'
import { askHelper } from './SelfTestHelper'
import { eggsOf as nestEggs, favouriteOf as nestFavourite, placeNest, residentOf, settle as settleNest, stateOf as nestState } from './SelfTestNestRig'
import type { SelfTestSuite } from './types'

const BOTTLE_ID = 'temporal_bottle:temporal_bottle'
const FASTER_EVENT = 'temporal_bottle:increase_tier'
const LAST_TIER = 9
const ZONE_TICKS = 601

type Check = (context: CoopContext) => Promise<void>

const zoneOn = (block: Block): Entity => block.dimension.spawnEntity(TIME_ZONE_ID, block.bottomCenter())

const zonesOn = ({ dimension, location }: Block): readonly Entity[] => dimension.getEntitiesAtBlockLocation(location).filter(({ typeId }) => typeId === TIME_ZONE_ID)

const raise = async (zone: Entity, tiers: number): Promise<void> => {
    for (let tier = 0; tier < tiers; tier++) {
        zone.triggerEvent(FASTER_EVENT)
        await system.waitTicks(2)
    }
}

const withBottle =
    (check: Check): Check =>
    async (context) => {
        if (EntityTypes.get(TIME_ZONE_ID)) await check(context)
        else context.report.info('bottle', 'the Temporal Bottle is not in this world: nothing to check')
    }

const fixed = (rates: readonly number[]): string => rates.map((rate) => rate.toFixed(3)).join(' ')

const checkClick: Check = async (context) => {
    const { report, player, room } = context
    await standBy(context)
    const block = room.block(4, 2)
    const probe = hatcherAt(block)
    await withTestHand(player, GameMode.Creative, async (hand) => {
        hand.hold(new ItemStack(BOTTLE_ID))
        const use = async (): Promise<void> => {
            await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: block.location })
            await system.waitTicks(3)
        }
        await use()
        const [first] = await ratesOf([probe])
        const zones = zonesOn(block).length
        await use()
        const [second] = await ratesOf([probe])
        report.check('bottle: one use of the real bottle doubles a hatcher, the second makes it four times', zones === 1 && near(first, 2) && near(second, 4), `${zones} zones, ${fixed([first, second])}`)
    })
}

const checkRates: Check = async (context) => {
    const { report, room } = context
    await standBy(context)
    const blocks = [room.block(1, 2), room.block(7, 2), room.block(1, 5), room.block(4, 5)]
    const probes = [hatcherAt(blocks[0]), incubatorAt(blocks[1]), chamberAt(blocks[2]), await coopAt(blocks[3])]
    const plain = await ratesOf(probes)
    report.check('bottle: without it every machine keeps its own speed', plain.every((rate) => near(rate, 1)), fixed(plain))
    const zones = blocks.map(zoneOn)
    const doubled = await ratesOf(probes)
    report.check('bottle: hatcher, incubator, chamber and coop work twice as fast', doubled.every((rate) => near(rate, 2)), fixed(doubled))
    zones.forEach((zone) => zone.remove())
    const after = await ratesOf(probes)
    report.check('bottle: when the time zone ends they go back to their own speed', after.every((rate) => near(rate, 1)), fixed(after))
}

const checkWhole: Check = async (context) => {
    const { report, room } = context
    await standBy(context)
    const block = room.block(4, 2)
    const probe = hatcherAt(block)
    await system.waitTicks(20)
    const before = probe()
    const zone = zoneOn(block)
    const lived = await waitFor(() => !zone.isValid, ZONE_TICKS + 60)
    await system.waitTicks(40)
    const after = probe()
    const extra = after.work - before.work - (after.at - before.at)
    report.check('bottle: 30 seconds of a zone give 30 seconds of work more, never beyond', extra <= lived && extra >= lived - 15, `${extra} ticks more in a zone of ${lived}`)
}

const checkLimit: Check = async (context) => {
    const { report, room } = context
    await standBy(context)
    const hatcher = room.block(1, 2)
    const chamber = room.block(5, 2)
    hatcherAt(hatcher)
    chamberAt(chamber)
    await system.waitTicks(20)
    const zones = [zoneOn(hatcher), zoneOn(chamber)]
    await system.waitTicks(2)
    await Promise.all(zones.map((zone) => raise(zone, LAST_TIER)))
    const ticks = await waitFor(() => amountAt(hatcher, HATCHER.slots.input) === 0, 200)
    const { feed, baskets, outputs } = BREEDING_CHAMBER.slots
    const chicks = outputs.filter((slot) => itemAt(chamber, slot)).length
    report.check('bottle: at 1024 times 64 eggs hatch and the hatcher stops empty', amountAt(hatcher, HATCHER.slots.input) === 0, `${ticks} ticks, ${stateOf(hatcher).status}`)
    report.check(
        'bottle: at 1024 times the chamber uses only what it gives back in chicks',
        chicks === 1 && amountAt(chamber, baskets) === 8 - chicks && amountAt(chamber, feed) === 8 - chicks * BREEDING_CHAMBER.feedPerChick,
        `${chicks} chick, ${amountAt(chamber, feed)} seeds, ${amountAt(chamber, baskets)} baskets, ${stateOf(chamber).status}`,
    )
}

const checkChick: Check = async (context) => {
    const { report, room } = context
    await standBy(context)
    const block = placeCoop(room.block(4, 4))
    house(block, 0, { kind: 'stone', name: 'Little', baby: true })
    await settle(block)
    keepIn(block)
    await system.waitTicks(20)
    const left = (): number => (slotsOf(block)[0].grownAt ?? 0) - machineTime()
    const { leaveAt } = slotsOf(block)[0]
    const zone = zoneOn(block)
    await system.waitTicks(2)
    await raise(zone, 1)
    await system.waitTicks(20)
    const [before, start] = [left(), machineTime()]
    await system.waitTicks(100)
    const rate = (before - left()) / (machineTime() - start)
    report.check('bottle: a chick in the coop grows four times as fast', Math.abs(rate - 4) < 0.4, rate.toFixed(3))
    report.check('bottle: the walk of the chick keeps its time', slotsOf(block)[0].leaveAt === leaveAt, `${String(leaveAt)} and ${String(slotsOf(block)[0].leaveAt)}`)
    await raise(zone, 5)
    const grown = await waitFor(() => slotsOf(block)[0].kind === 'stone' && slotsOf(block)[0].grownAt === undefined, 600)
    report.check('bottle: the chick becomes an adult in the coop', slotsOf(block)[0].grownAt === undefined, `after ${grown} ticks`)
}

const checkTop: Check = async (context) => {
    const { report, room, player } = context
    await standBy(context)
    const coop = placeCoop(room.block(4, 4))
    room.block(5, 4, -1).setType(favouriteOf('stone'))
    await system.waitTicks(5)
    await withTestHand(player, GameMode.Creative, async (hand) => {
        hand.hold(stack(COOP_EXPANSION_ID))
        await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: coop.location })
        await system.waitTicks(5)
    })
    const top = coop.above()
    if (!top || coop.typeId !== EXPANDED_COOP_ID) {
        report.check('bottle: the expanded coop was built', false, coop.typeId)
        return
    }
    house(coop, 0, { kind: 'stone', name: 'Upstairs' })
    await settle(coop)
    park(coop)
    zoneOn(top)
    const [rate] = await ratesOf([coopProbe(coop)])
    report.check('bottle: used on the top half it speeds up the whole expanded coop', near(rate, 2), rate.toFixed(3))
}

const checkNest: Check = async (context) => {
    const { report, room } = context
    const block = placeNest(room.block(4, 4), 'stone')
    room.block(6, 4, -1).setType(nestFavourite('stone'))
    await waitFor(() => nestState(block).dueAt !== undefined, 100)
    const left = (): number => (nestState(block).dueAt ?? 0) - machineTime()
    const zone = zoneOn(block)
    await system.waitTicks(20)
    const [before, start] = [left(), machineTime()]
    await system.waitTicks(100)
    const rate = (before - left()) / (machineTime() - start)
    report.check('bottle: the chicken of a nest comes twice as soon', Math.abs(rate - 2) < 0.2, rate.toFixed(3))
    zone.remove()
    nests.attract(block)
    await settleNest(block)
    const faster = zoneOn(block)
    await system.waitTicks(2)
    await raise(faster, 5)
    const ticks = await waitFor(() => nestEggs(block) > 0, 1500)
    report.check('bottle: a resident lays sooner and stays the resident', nestEggs(block) > 0 && nestEggs(block) <= 4 && residentOf(block)?.isValid === true, `${nestEggs(block)} eggs after ${ticks} ticks`)
}

const checkElsewhere: Check = async (context) => {
    const { report, room } = context
    const block = room.block(2, 2)
    block.setType('minecraft:stone')
    const zone = zoneOn(block)
    await system.waitTicks(30)
    report.check('bottle: a zone on a block that is not ours is left alone', zone.isValid, String(zone.isValid))
}

export const bottleMachinesSuite: SelfTestSuite = roomSuite('bottle_machines', [checkClick, checkRates, checkElsewhere].map(withBottle))
export const bottleLimitSuite: SelfTestSuite = roomSuite('bottle_limit', [checkWhole, checkLimit].map(withBottle))
export const bottleCoopSuite: SelfTestSuite = roomSuite('bottle_coop', [checkTop, checkChick].map(withBottle))
export const bottleNestSuite: SelfTestSuite = roomSuite('bottle_nest', [checkNest].map(withBottle))
