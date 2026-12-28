import { system, TimeOfDay, WeatherType, world, type Block } from '@minecraft/server'
import { EGGSHELL_ID, mineralEggId, upgradeId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { COOP } from '../coop'
import { BREEDING_CHAMBER, HATCHER, INCUBATOR } from '../machines'
import {
    chamberAt,
    coopAt,
    hatcherAt,
    incubatorAt,
    installCoop,
    layFavourite,
    near,
    ratesOf,
    rigged,
    standBy,
    upgradeStack,
} from './SelfTestBoostRig'
import { type CoopContext } from './SelfTestCoopContext'
import { eggsOf, house, layNow, placeCoop, settle } from './SelfTestCoopRig'
import { census, censusText, describe, itemAt, put, roomSuite, stack, until } from './SelfTestFlowRig'
import { ago, fill, INPUT, outputAmount, place, SECOND_UPGRADE, THIRD_UPGRADE, typeAt, UPGRADE, withScreens } from './SelfTestHatcherRig'
import { upgradeRuleChecks } from './SelfTestUpgradeRules'

const COAL = 'minecraft:coal'
const NO_CHANCE = 0.999

const coalPerEgg = ORE_CHICKENS_BY_ID.get('oc:coal_chicken')?.product.amount ?? 0

const checkSpeed = async (context: CoopContext): Promise<void> => {
    const { report, room, player } = context
    await standBy(context)
    const hatchers = [1, 2, 3].map((level) => {
        const block = room.block(2 * level - 1, 2)
        const probe = hatcherAt(block)
        put(block, UPGRADE, upgradeStack('speed', level))
        return probe
    })
    const incubator = incubatorAt(room.block(7, 2))
    put(room.block(7, 2), INCUBATOR.slots.upgrade, upgradeStack('speed', 3))
    const chamber = chamberAt(room.block(1, 5))
    put(room.block(1, 5), BREEDING_CHAMBER.slots.upgrade, upgradeStack('speed', 2))
    const coop = await coopAt(room.block(3, 5))
    installCoop(room.block(3, 5), upgradeStack('speed', 1), upgradeStack('speed', 3))
    const rates = await ratesOf([...hatchers, incubator, chamber, coop])
    const expected = [1.2, 1.5, 2, 2, 1.5, 2.4]
    report.check(
        'upgrades: speed measured on hatcher, incubator, chamber and coop',
        rates.every((rate, index) => near(rate, expected[index])),
        `${rates.map((rate) => rate.toFixed(3)).join(' ')} for ${expected.join(' ')}`,
    )
    const last = room.block(5, 2)
    const slots = [UPGRADE, SECOND_UPGRADE, THIRD_UPGRADE]
    await withScreens(player, [last], () => slots.forEach((slot) => put(last, slot, upgradeStack('speed', 3))))
    const [fastest] = await ratesOf([hatchers[2]])
    report.check('upgrades: three speed III in the hatcher take a tenth of the time', near(fastest, 10), fastest.toFixed(3))
    await withScreens(player, [last], () => slots.forEach((slot) => put(last, slot)))
    const [after] = await ratesOf([hatchers[2]])
    report.check('upgrades: an upgrade taken out stops counting', near(after, 1), after.toFixed(3))
}

const checkWrong = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    await standBy(context)
    const blocks: readonly (readonly [Block, number, ReturnType<typeof stack>])[] = [
        [room.block(1, 2), INCUBATOR.slots.upgrade, upgradeStack('production', 1)],
        [room.block(3, 2), BREEDING_CHAMBER.slots.upgrade, upgradeStack('production', 2)],
        [room.block(5, 2), UPGRADE, upgradeStack('simulator')],
    ]
    incubatorAt(blocks[0][0])
    chamberAt(blocks[1][0])
    place(blocks[2][0])
    blocks.forEach(([block, slot, item]) => put(block, slot, item))
    await system.waitTicks(130)
    const found = censusText(census([], player, room.block(4, 4)))
    const missing = blocks.filter(([block, slot, item]) => typeAt(block, slot) !== 'empty' || !found.includes(`${item.typeId}=1`))
    report.check('upgrades: an upgrade the machine cannot use goes back to the player', missing.length === 0, found)
}

const checkExtra = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    await standBy(context)
    const [hatcher, coop, away] = [room.block(1, 2), room.block(5, 2), room.block(5, 5)]
    const [first, second] = COOP.slots.upgrades
    hatcherAt(hatcher)
    placeCoop(coop)
    const speed = (amount: number): ReturnType<typeof stack> => stack(upgradeId('speed', 3), amount)
    put(hatcher, UPGRADE, speed(16))
    put(coop, first, speed(16))
    put(coop, second, speed(2))
    await system.waitTicks(130)
    const kept = [itemAt(hatcher, UPGRADE), itemAt(coop, first), itemAt(coop, second)].map((item) => item?.amount)
    const back = census([], player, coop).get(upgradeId('speed', 3))
    report.check('upgrades: a slot keeps one and the rest goes back to the player', kept.join() === '1,1,1' && back === 31, `kept ${kept.join()}, ${back} back`)

    player.addEffect('slow_falling', 200)
    player.teleport({ x: away.x, y: away.y + 30, z: away.z })
    put(coop, first, speed(16))
    await system.waitTicks(40)
    const alone = itemAt(coop, first)?.amount
    await standBy(context)
    await system.waitTicks(60)
    report.check('upgrades: with nobody near the extra ones wait in the slot', alone === 16 && itemAt(coop, first)?.amount === 1, `${alone} alone, ${itemAt(coop, first)?.amount} after`)
}

const hatchOne = async (block: Block, random: number, ...upgrade: ReturnType<typeof stack>[]): Promise<void> => {
    place(block)
    upgrade.forEach((item) => put(block, UPGRADE, item))
    await rigged(random, async () => {
        fill(block, INPUT, mineralEggId('coal'))
        await system.waitTicks(20)
        ago(block, HATCHER.cycleTicks)
        await until(() => typeAt(block, INPUT) === 'empty', 120)
    })
}

const checkHatcherCycles = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await standBy(context)
    const cases = [
        { x: 1, random: 0.2, upgrade: [] },
        { x: 7, random: 0.45, upgrade: [upgradeStack('production', 3)] },
    ]
    const got: string[] = []
    for (const { x, random, upgrade } of cases) {
        const block = room.block(x, 3)
        await hatchOne(block, random, ...upgrade)
        got.push([COAL, EGGSHELL_ID].map((typeId) => outputAmount(block, typeId)).join('/'))
    }
    const base = coalPerEgg
    report.check(
        'upgrades: a real hatcher cycle pays production',
        got.join(' ') === `${base}/1 ${base * 2}/0`,
        `coal/shell ${got.join(' ')}, ${base} coal per egg`,
    )
}

const checkIncubator = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await standBy(context)
    const block = room.block(7, 3)
    incubatorAt(block)
    put(block, INCUBATOR.slots.upgrade, upgradeStack('speed', 1))
    await system.waitTicks(20)
    ago(block, Math.ceil(INCUBATOR.cycleTicks / 1.2))
    const done = await until(() => typeAt(block, INCUBATOR.slots.outputs[0]) !== 'empty', 140)
    report.check('upgrades: a real incubator cycle ends early with speed', done, describe(itemAt(block, INCUBATOR.slots.outputs[0])))
}

const simulatorCoop = async (context: CoopContext, ...extra: ReturnType<typeof stack>[]): Promise<Block> => {
    const block = placeCoop(context.room.block(3, 3))
    layFavourite(context, 3, 3)
    installCoop(block, upgradeStack('simulator'), ...extra)
    house(block, 0, { kind: 'stone', name: 'Sim' })
    await settle(block)
    return block
}

const layOnce = async (block: Block, random: number): Promise<void> => {
    await rigged(random, async () => {
        const before = eggsOf(block, 'stone')
        layNow(block)
        await until(() => eggsOf(block, 'stone') > before, 60)
        await system.waitTicks(5)
    })
}

const chickensOut = (): { count: () => number; stop: () => void } => {
    let count = 0
    const listener = world.afterEvents.entitySpawn.subscribe(({ entity }) => {
        if (entity.isValid && entity.typeId === 'oc:stone_chicken') count++
    })
    return { count: () => count, stop: () => world.afterEvents.entitySpawn.unsubscribe(listener) }
}

const checkSimulator = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    await standBy(context)
    const spawned = chickensOut()
    try {
        player.dimension.setWeather(WeatherType.Rain)
        world.setTimeOfDay(TimeOfDay.Midnight)
        const block = await simulatorCoop(context)
        await layOnce(block, NO_CHANCE)
        const laid = eggsOf(block, 'stone')
        room.block(4, 3, -1).setType('minecraft:glass')
        layNow(block)
        await system.waitTicks(60)
        const without = eggsOf(block, 'stone')
        layFavourite(context, 3, 3)
        await until(() => eggsOf(block, 'stone') > without, 60)
        report.check(
            'upgrades: the simulator lays at night in the rain over its block, never without it, and nobody goes out',
            laid === 1 && without === 1 && eggsOf(block, 'stone') === 2 && spawned.count() === 0,
            `laid ${laid}, without the block ${without}, with it again ${eggsOf(block, 'stone')}, ${spawned.count()} chickens out`,
        )
    } finally {
        spawned.stop()
        player.dimension.setWeather(WeatherType.Clear)
        world.setTimeOfDay(TimeOfDay.Noon)
    }
}

const checkProduction = async (context: CoopContext): Promise<void> => {
    const { report } = context
    await standBy(context)
    const block = await simulatorCoop(context, upgradeStack('production', 1))
    await layOnce(block, 0)
    report.check('upgrades: a real coop cycle pays production', eggsOf(block, 'stone') === 2, `${eggsOf(block, 'stone')} eggs from one laying`)
}

export const upgradesSuite = roomSuite('upgrades', [
    ...upgradeRuleChecks,
    checkSpeed,
    checkWrong,
    checkExtra,
    checkHatcherCycles,
    checkIncubator,
    checkSimulator,
    checkProduction,
])
