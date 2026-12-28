import { BlockVolume, system, world, type Block, type Dimension, type Vector3 } from '@minecraft/server'
import { blockKey } from '../../shared/blocks'
import { COOP_MARKER_ID, COOP_SLOT_PROPERTY_ID, COOP_STATE_PROPERTY_ID, HOME_COOP_PROPERTY_ID, SELF_TEST_RELOAD_PROPERTY_ID } from '../../shared/identifiers'
import { chickenNamed, chickensNear, eggsOf, enter, homeOf, house, layNow, leave, outing, OUTING_LIMIT, placeCoop, placesOf, settle, slotsOf, spawnLoose, timesFound } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'
import type { SelfTestContext, SelfTestSuite } from './types'

const HOLD_TICKS = 100000
const OFFSET = 12
const CHICK_LIMIT = OUTING_LIMIT + 2400

interface Saved {
    readonly origin: Vector3
    readonly grownAt: number
}

const NAMES = ['Walker', 'Chick', 'Lonely', 'Veteran'] as const
const [WALKER, CHICK, LONELY, VETERAN] = NAMES

const blockOf = (dimension: Dimension, { x, y, z }: Vector3, dx: number, dz: number): Block => {
    const found = dimension.getBlock({ x: x + dx, y, z: z + dz })
    if (!found) throw new Error('The reload platform is not loaded')
    return found
}

const coopsAt = (dimension: Dimension, origin: Vector3): readonly [Block, Block] => [blockOf(dimension, origin, 1, 1), blockOf(dimension, origin, 3, 6)]

const prepare = async ({ player }: SelfTestContext): Promise<void> => {
    const { dimension } = player
    const { x, y, z } = player.location
    const origin = { x: Math.floor(x) + OFFSET, y: Math.floor(y), z: Math.floor(z) + OFFSET }
    const [coop, other] = coopsAt(dimension, origin).map((block) => placeCoop(block))
    blockOf(dimension, { ...origin, y: origin.y - 1 }, 2, 1).setType('minecraft:stone')
    house(coop, 0, { kind: 'stone', name: WALKER })
    house(coop, 1, { kind: 'stone', name: CHICK, baby: true })
    house(other, 0, { kind: 'stone', name: LONELY })
    await settle(coop, 0, 1)
    await settle(other)
    const { grownAt = 0 } = slotsOf(coop)[1]
    await Promise.all([leave(coop, 0), leave(coop, 1)])
    const veteran = spawnLoose(blockOf(dimension, origin, 1, 4), { kind: 'stone', name: VETERAN })
    await system.waitTicks(25)
    veteran.triggerEvent('oc:go_outing')
    veteran.setDynamicProperty(HOME_COOP_PROPERTY_ID, blockKey(dimension.id, other.location))
    veteran.setDynamicProperty(COOP_SLOT_PROPERTY_ID, 1)
    const { leaveAt, eggIn } = slotsOf(other)[0]
    other.getComponent('minecraft:dynamic_properties')?.set(COOP_STATE_PROPERTY_ID, JSON.stringify({ v: 2, s: [{ k: 'stone', e: eggIn, l: leaveAt }, { k: 'stone', e: 300, o: veteran.id, b: 999999999 }] }))
    const saved: Saved = { origin, grownAt }
    world.setDynamicProperty(SELF_TEST_RELOAD_PROPERTY_ID, JSON.stringify(saved))
    console.warn('[OC:SelfTest] STAGE saved')
    await system.waitTicks(HOLD_TICKS)
}

const verify = async ({ report, player }: SelfTestContext, { origin, grownAt }: Saved): Promise<void> => {
    const { dimension } = player
    const coops = coopsAt(dimension, origin)
    const [coop, other] = coops
    await waitFor(() => NAMES.every((name) => timesFound(coops, name) > 0), 200)
    await system.waitTicks(60)
    const counts = NAMES.map((name) => timesFound(coops, name)).join()
    report.check('coop: after a restart with chickens outside every chicken is there once', counts === '1,1,1,1', `${NAMES.join()} found ${counts}`)
    const veteran = chickenNamed(coop, VETERAN)
    const freed = veteran ? homeOf(veteran) === undefined && veteran.getDynamicProperty(COOP_SLOT_PROPERTY_ID) === undefined : placesOf(coops, VETERAN).length === 1
    report.check('coop: a chicken saved with a fixed coop is free after the restart', freed, veteran ? `home ${String(homeOf(veteran))}` : 'already in a coop')
    const marks = dimension.getEntities({ type: COOP_MARKER_ID, location: other.center(), maxDistance: 2.5 })
    report.check('coop: after a restart a coop without its block has one mark, not the saved one too', marks.length === 1, `${marks.length} marks`)

    const entries = [await enter(coops, WALKER), await enter(coops, VETERAN), await enter(coops, CHICK, CHICK_LIMIT)]
    const chick = entries[2].place
    const after = chick && slotsOf(chick.block)[chick.index].grownAt
    const once = NAMES.every((name) => timesFound(coops, name) === 1)
    report.check('coop: after the restart all go into a coop by themselves, once', entries.every(({ place }) => place !== undefined) && once, `after ${entries.map(({ ticks }) => ticks).join(' + ')} ticks`)
    report.check('coop: the chick still grows up at the same time', grownAt > 0 && after === grownAt, `${grownAt} and ${String(after)}`)

    const [walker] = placesOf(coops, WALKER)
    if (walker) {
        const again = await outing(walker.block, walker.index, coops)
        report.check('coop: after the restart she makes a whole walk again', again.wentOut && again.pecked && again.broken === 0 && again.place !== undefined, `pecked ${again.pecked}, ${again.broken} broken ticks, ${again.ticks} ticks`)
    }
    const adult = [0, 1].find((slot) => slotsOf(coop)[slot].eggIn !== undefined)
    if (adult !== undefined) {
        const before = eggsOf(coop, 'stone')
        layNow(coop, adult)
        await system.waitTicks(40)
        report.check('coop: after the restart the coop still gives eggs', eggsOf(coop, 'stone') === before + 1, `${eggsOf(coop, 'stone') - before} egg`)
    }
    chickensNear(dimension, coop.location).forEach((chicken) => chicken.remove())
    dimension.fillBlocks(new BlockVolume(origin, { x: origin.x + 6, y: origin.y, z: origin.z + 8 }), 'minecraft:air')
}

export const coopReloadSuite: SelfTestSuite = {
    name: 'coop_reload',
    run: async (context: SelfTestContext): Promise<void> => {
        const saved = world.getDynamicProperty(SELF_TEST_RELOAD_PROPERTY_ID)
        if (typeof saved !== 'string') {
            await prepare(context)
            return
        }
        world.setDynamicProperty(SELF_TEST_RELOAD_PROPERTY_ID, undefined)
        await verify(context, JSON.parse(saved) as Saved)
    },
}
