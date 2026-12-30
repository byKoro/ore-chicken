import { GameMode, ItemStack, system, type Dimension, type Entity, type Vector3 } from '@minecraft/server'
import { ENTITY_PROPERTY_IDS, HATCHER_ID, mineralEggId, nestId, oreChickenId, thrownEggId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID, type OreChicken } from '../chickens'
import { checkAll } from './SelfTestChecks'
import { withTestHand } from './SelfTestHand'
import { askHelper } from './SelfTestHelper'
import type { SelfTestContext, SelfTestSuite } from './types'

const THROWS = 600
const THROWS_PER_TICK = 10
const FALL_TICKS = 30
const DROP_HEIGHT = 2
const SPREAD = 8
const SIGMAS = 4
const SAMPLED = ['stone', 'iron', 'gold', 'diamond', 'netherite']
const TIERS = ['stone', 'coal', 'iron', 'gold', 'diamond', 'netherite']
const HELD_EGGS = 5

const around = (dimension: Dimension, type: string, location: Vector3): Entity[] => dimension.getEntities({ type, location, maxDistance: 24 })

const chickenOf = (kind: string): OreChicken => {
    const chicken = ORE_CHICKENS_BY_ID.get(oreChickenId(kind))
    if (!chicken) throw new Error(`No ${kind} chicken in the catalog`)
    return chicken
}

const isNewborn = (chick: Entity): boolean =>
    chick.hasComponent('minecraft:is_baby') &&
    chick.getProperty(ENTITY_PROPERTY_IDS.housed) === 'free'

const checkChance = async ({ player, report }: SelfTestContext, kind: string): Promise<void> => {
    const { dimension, location } = player
    const chance = chickenOf(kind).hatchChance
    const eggId = thrownEggId(kind)
    const born: boolean[] = []
    const collect = (): void =>
        around(dimension, oreChickenId(kind), location).forEach((chick) => {
            born.push(isNewborn(chick))
            chick.remove()
        })
    for (let thrown = 0; thrown < THROWS; thrown += THROWS_PER_TICK) {
        for (let index = 0; index < THROWS_PER_TICK; index++) {
            const offset = { x: 3 + (index % 5) * 1.5, z: 3 + Math.floor(index / 5) * 1.5 + (thrown % SPREAD) / 2 }
            const egg = dimension.spawnEntity(eggId, { x: location.x + offset.x, y: location.y + DROP_HEIGHT, z: location.z + offset.z })
            egg.getComponent('minecraft:projectile')?.shoot({ x: 0, y: -1, z: 0 })
        }
        await system.waitTicks(2)
    }
    await system.waitTicks(FALL_TICKS)
    collect()
    const band = SIGMAS * Math.sqrt(THROWS * chance * (1 - chance))
    const expected = THROWS * chance
    const left = around(dimension, eggId, location).length
    report.check(
        `thrown egg: ${kind} hatches ${chance * 100} % of the time`,
        Math.abs(born.length - expected) <= band && left === 0,
        `${born.length} chicks of ${THROWS}, expected ${expected.toFixed(1)} +- ${band.toFixed(1)}, ${left} eggs left over`,
    )
    if (born.length > 0) report.check(`thrown egg: every ${kind} chick is a baby of the same species`, born.every(Boolean), `${born.filter(Boolean).length} of ${born.length}`)
}

const checkHand = async ({ player, report, arena }: SelfTestContext): Promise<void> => {
    const { dimension } = player
    const egg = new ItemStack(mineralEggId('netherite'), HELD_EGGS)
    const flying = thrownEggId('netherite')
    await withTestHand(player, GameMode.Survival, async (hand) => {
        hand.hold(egg)
        const thrown = askHelper(player, 'throw', { slot: player.selectedSlotIndex })
        let seen = 0
        for (let tick = 0; tick < 25; tick++) {
            seen = Math.max(seen, around(dimension, flying, player.location).length)
            await system.waitTicks(1)
        }
        if (!(await thrown)) {
            report.observe('thrown egg: throw', 'needs the test server helper; throw one by hand')
            return
        }
        report.check('thrown egg: using the egg throws one and takes one', seen === 1 && hand.held()?.amount === HELD_EGGS - 1, `${seen} in the air, ${hand.held()?.amount ?? 0} of ${HELD_EGGS} left`)
        for (const blockId of [HATCHER_ID, nestId('stone')]) {
            const block = arena.cell(0)
            block.setType(blockId)
            hand.hold(egg)
            await system.waitTicks(12)
            await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: block.location })
            let loose = 0
            for (let tick = 0; tick < 10; tick++) {
                loose = Math.max(loose, dimension.getEntities({ type: flying }).length)
                await system.waitTicks(1)
            }
            report.check(`thrown egg: using it on ${blockId} throws nothing`, loose === 0 && hand.held()?.amount === HELD_EGGS, `${loose} in the air, ${hand.held()?.amount ?? 0} of ${HELD_EGGS} left`)
        }
    })
}

const checkProjectiles = ({ player, report }: SelfTestContext): void => {
    const { dimension, location } = player
    const wrong = [...ORE_CHICKENS_BY_ID.values()].flatMap(({ kind }) => {
        const egg = dimension.spawnEntity(thrownEggId(kind), { ...location, y: location.y + DROP_HEIGHT })
        const isMob = egg.hasComponent('minecraft:health')
        egg.remove()
        return isMob ? [kind] : []
    })
    checkAll(report, 'thrown egg: a projectile without health, not a mob', ORE_CHICKENS_BY_ID.size, wrong)
}

const run = async (context: SelfTestContext): Promise<void> => {
    const { report } = context
    const chances = TIERS.map((kind) => chickenOf(kind).hatchChance)
    checkAll(
        report,
        'thrown egg: the rarer the chicken, the smaller the chance',
        TIERS.length,
        chances.flatMap((chance, index) => (index > 0 && chance >= chances[index - 1] ? [`${TIERS[index]} ${chance}`] : [])),
    )
    checkProjectiles(context)
    await checkHand(context)
    for (const kind of SAMPLED) await checkChance(context, kind)
}

export const thrownEggSuite: SelfTestSuite = { name: 'thrown_egg', run }
