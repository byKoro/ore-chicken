import { system, type Block } from '@minecraft/server'
import { Commute } from '../chickens'
import { hatcherMachine, machines } from '../machines'
import { nests } from '../nests'
import { mixedMachines } from './SelfTestBoostRig'
import { field, type Field } from './SelfTestCoopField'
import { favouriteOf, placeCoop } from './SelfTestCoopRig'
import { place as placeHatcher, stateOf as hatcherStateOf } from './SelfTestHatcherRig'
import { describeLoad, measureLoad } from './SelfTestLoad'
import { expire, occupy, stateOf as nestStateOf } from './SelfTestNestRig'
import type { SelfTestContext, SelfTestRecorder, SelfTestSuite } from './types'

const FAR_OFFSET = 1600
const WIDTH = 24
const DEPTH = 44
const NEST_KIND = 'stone'
const MACHINES = 100
const PER_ROW = 10
const NEST_ROWS = [30, 32, 34, 36, 38]
const NESTS_PER_ROW = 20
const COOP_ROWS = [40, 42]
const ROW = 8
const SETTLE_TICKS = 200
const GET_UP_TICKS = 60
const STEADY_TICKS = 800
const BURST_TICKS = 60
const RELOAD_TICKS = 200
const FAILING_TICKS = 130
const RECOVERY_TICKS = 130
const WORST_LIMIT_MS = 25

const rowOf = (yard: Field, z: number, step: number, count: number): readonly Block[] => Array.from({ length: count }, (_, index) => yard.block(index * step, z))

const checkBrokenMachine = async (yard: Field, report: SelfTestRecorder): Promise<void> => {
    const blocks = rowOf(yard, 1, 2, ROW)
    blocks.forEach((block) => placeHatcher(block, { kind: 'coal', amount: 64 }))
    await system.waitTicks(FAILING_TICKS)
    const [broken, ...others] = blocks
    const run = hatcherMachine.run
    hatcherMachine.run = (machine, context, visual): ReturnType<typeof run> => {
        if (machine.block.x === broken.x && machine.block.z === broken.z) throw new Error('self-test: this machine fails on purpose')
        return run(machine, context, visual)
    }
    const stopped = blocks.map((block) => hatcherStateOf(block).updatedAt)
    try {
        blocks.forEach((block) => machines.touch(block))
        await system.waitTicks(FAILING_TICKS)
    } finally {
        hatcherMachine.run = run
    }
    const working = others.filter((block, index) => hatcherStateOf(block).updatedAt > stopped[index + 1] + 1).length
    const stayed = hatcherStateOf(broken).updatedAt === stopped[0]
    report.check('farm: a machine with an error does not stop the others', stayed && working === others.length, `${working} of ${others.length} others kept working, the broken one waited ${stayed}`)
    await system.waitTicks(RECOVERY_TICKS)
    report.check('farm: the machine works again when the error is gone', hatcherStateOf(broken).updatedAt > stopped[0], `last work ${stopped[0]} then ${hatcherStateOf(broken).updatedAt}`)
}

const checkBrokenNest = async (yard: Field, report: SelfTestRecorder): Promise<void> => {
    const blocks = rowOf(yard, 5, 2, ROW)
    const hasLeft = Commute.hasLeft
    const [broken, ...others] = blocks
    Commute.hasLeft = (chicken, home): boolean => {
        if (home.x === broken.x && home.z === broken.z) throw new Error('self-test: this nest fails on purpose')
        return hasLeft(chicken, home)
    }
    try {
        blocks.forEach((block) => occupy(block, NEST_KIND))
        await system.waitTicks(FAILING_TICKS)
    } finally {
        Commute.hasLeft = hasLeft
    }
    const working = others.filter((block) => nestStateOf(block).dueAt !== undefined).length
    const stopped = nestStateOf(broken).dueAt === undefined
    report.check('farm: a nest with an error does not stop the others', stopped && working === others.length, `${working} of ${others.length} others kept working, the broken one waited ${stopped}`)
    await system.waitTicks(RECOVERY_TICKS)
    report.check('farm: the nest works again when the error is gone', nestStateOf(broken).dueAt !== undefined, `due ${String(nestStateOf(broken).dueAt)}`)
}

const farmOn = (yard: Field): { readonly working: readonly Block[]; readonly nestBlocks: readonly Block[]; readonly empty: readonly Block[] } => {
    const working = mixedMachines(yard, MACHINES)
    const nestBlocks = NEST_ROWS.flatMap((z) => rowOf(yard, z, 1, NESTS_PER_ROW))
    NEST_ROWS.forEach((z) => rowOf(yard, z + 1, 1, NESTS_PER_ROW).forEach((block) => block.below()?.setType(favouriteOf(NEST_KIND))))
    nestBlocks.forEach((block) => occupy(block, NEST_KIND))
    const empty = COOP_ROWS.flatMap((z) => rowOf(yard, z, 2, PER_ROW)).map((block) => placeCoop(block))
    return { working, nestBlocks, empty }
}

export const farmSuite: SelfTestSuite = {
    name: 'farm',
    run: async ({ arena, report }: SelfTestContext): Promise<void> => {
        const origin = arena.cell(0).location
        const yard = field(arena.dimension, { x: origin.x - FAR_OFFSET, y: origin.y, z: origin.z }, WIDTH, DEPTH, 'oc_farm')
        try {
            await yard.load()
            yard.build()
            await checkBrokenMachine(yard, report)
            await checkBrokenNest(yard, report)
            arena.dimension.getEntities({ location: yard.centre, maxDistance: WIDTH + DEPTH, families: ['chicken'] }).forEach((chicken) => chicken.remove())
            yard.build()
            await system.waitTicks(20)
            const { working, nestBlocks, empty } = farmOn(yard)
            const size = `${working.length} machines, ${nestBlocks.length} nests and ${empty.length} empty coops`
            await system.waitTicks(SETTLE_TICKS)
            nestBlocks.forEach((block) => expire(block))
            await system.waitTicks(GET_UP_TICKS)
            report.info(`farm: ${size}`, describeLoad(await measureLoad(STEADY_TICKS)))
            const burst = await measureLoad(BURST_TICKS, async () => {
                ;[...working, ...empty].forEach((block) => machines.touch(block))
                nestBlocks.forEach((block) => nests.touch(block))
            })
            report.check(`farm: ${size} due in the same tick`, burst.worst < WORST_LIMIT_MS, describeLoad(burst))
            await yard.unload()
            await system.waitTicks(40)
            const reload = await measureLoad(RELOAD_TICKS, yard.load)
            report.check(`farm: ${size} loading together`, reload.worst < WORST_LIMIT_MS, describeLoad(reload))
        } finally {
            await yard.destroy()
        }
    },
}
