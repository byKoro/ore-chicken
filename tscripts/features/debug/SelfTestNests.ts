import { BlockTypes, BlockVolume, GameMode, ItemStack, system, TextPrimitive, world, type Block, type Entity } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { filledBasketId, ITEM_IDS, mineralEggId, NEST_STATE_IDS, nestId, oreChickenId } from '../../shared/identifiers'
import { catchChicken } from '../basket'
import { ORE_CHICKENS_BY_ID, readChickenState } from '../chickens'
import { arriveTicks, attractsIn, catchUp, isUnseen, Nest, NEST_RULES, NESTS, nests, nestLayTicks, nestSign, type NestDefinition } from '../nests'
import { waitFor } from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'
import { withTestHand } from './SelfTestHand'
import {
    carried,
    chickensOf,
    eggsOf,
    expire,
    favouriteOf,
    homeOf,
    housedOf,
    isLoose,
    itemsOf,
    nestRoom,
    occupy,
    getUp,
    placeNest,
    residentOf,
    seatDistance,
    setEggs,
    setState,
    settle,
    stateOf,
    useOn,
    type NestRoom,
} from './SelfTestNestRig'
import type { SelfTestContext, SelfTestSuite } from './types'

const STONE_KIND = 'stone'
const AIR = 'minecraft:air'
const DIRT = 'minecraft:dirt'
const STONE = 'minecraft:stone'
const TRIP_LIMIT = 800
const AWAY = 24
const BLOCKED_ROUNDS = 6
const FIELD_OFFSET = 30
const APPROACH_ROUNDS = 8
const TICKS_BETWEEN_USES = 10
const LOOK_TICKS = 12
const COMING = /^\.{1,3} ?$/
const SEED_TICKS = NEST_RULES.seedSeconds * 20
const SEED_ITEMS = ['wheat_seeds', 'beetroot_seeds', 'melon_seeds', 'pumpkin_seeds', 'torchflower_seeds', 'pitcher_pod'].map((name) => `minecraft:${name}`)
const NOON = 6000
const PERF_NESTS = 50
const PERF_TICKS = 600
const PERF_LIMIT_MS = 1
const REAL_NESTS = 5
const LAY_ROUNDS = 20
const PARKED_TICKS = 100000
const PLATFORM = 4
const PUSH_TICKS = 100
const LAY_MIN = nestLayTicks(() => 0)
const FAR_OFFSET = 1200
const FAR_AREA = 'oc_nest_far'
const UNLOAD_AREA = 'oc_nest_unload'

interface NestContext extends SelfTestContext {
    readonly room: NestRoom
}

const reset = async ({ room, player }: NestContext): Promise<void> => {
    room.open()
    await system.waitTicks(3)
    room.open()
    player.teleport(room.block(0, 0).bottomCenter())
    await system.waitTicks(5)
}

const standBy = async ({ player }: NestContext, block: Block): Promise<void> => {
    const { x, y, z } = block.bottomCenter()
    player.teleport({ x: x - 2, y, z }, { facingLocation: block.center() })
    await system.waitTicks(5)
}

const layOnce = async (block: Block): Promise<{ readonly ticks: number; readonly walked: boolean }> => {
    const chicken = await getUp(block)
    expire(block)
    const { dueAt: expired } = stateOf(block)
    const ticks = await waitFor(() => stateOf(block).dueAt !== expired, TRIP_LIMIT)
    return { ticks, walked: chicken !== undefined && housedOf(chicken) === 'sitting' }
}

const checkRule = ({ report }: NestContext): void => {
    const fastest = nestLayTicks(() => 0)
    const slowest = nestLayTicks(() => 1)
    report.check('nests: a wild nest lays every 80 to 120 s', fastest === 1600 && slowest === 2400, `${fastest}-${slowest} ticks`)
    const [none, two, hour] = [100, 2100, 72000].map((overdue) => catchUp(0, overdue, () => 0.5))
    report.check('nests: catch-up counts whole cycles up to 4 eggs', none === 1 && two === 2 && hour === NEST_RULES.maxEggs, `${none}, ${two}, ${hour} eggs`)
    const soonest = arriveTicks(() => 0)
    const latest = arriveTicks(() => 1)
    report.check('nests: without seeds a chicken takes 4 to 6 minutes', soonest === 4800 && latest === 7200, `${soonest}-${latest} ticks`)
    const homes = NESTS.map((nest) => `${nest.kind}:${['overworld', 'nether', 'the_end'].filter((id) => attractsIn(nest, `minecraft:${id}`)).join('+')}`)
    const bound = ['magma:nether', 'end:the_end']
    report.check(
        'nests: only magma and end ask for their dimension',
        homes.every((home) => bound.includes(home) || home.endsWith(':overworld+nether+the_end')) && bound.every((home) => homes.includes(home)),
        homes.join(' '),
    )
}

const signOf = (block: Block): string => {
    const nest = Nest.at(block)
    return (nest && nestSign(nest)?.text) ?? 'none'
}

const checkSeeds = async (context: NestContext, definition: NestDefinition): Promise<void> => {
    const { report, player } = context
    const { kind } = definition
    await reset(context)
    const block = placeNest(context.room.block(4, 4), kind)
    await standBy(context, block)
    await settle(block)
    let left = -1
    const use = async (item: string): Promise<number> => {
        const before = stateOf(block).dueAt ?? 0
        await system.waitTicks(TICKS_BETWEEN_USES)
        await useOn(player, block, new ItemStack(item, 2), (held) => (left = held?.typeId === item ? held.amount : 0))
        return before - (stateOf(block).dueAt ?? 0)
    }
    const byDirt = await use(DIRT)
    report.check(`nests ${kind}: a wrong item spends nothing`, left === 2 && byDirt === 0, `${left} dirt left, ${byDirt} ticks sooner`)
    const floatingTimes = (): string =>
        world.primitiveShapesManager
            .getShapes()
            .map((shape) => (shape instanceof TextPrimitive && shape.backgroundColorOverride?.alpha === 0 ? String(shape.text) : 'shape'))
            .join(' ')
    if (!attractsIn(definition, block.dimension.id)) {
        const spent = await use(SEED_ITEMS[0])
        await askHelper(player, 'look', { location: block.location })
        await system.waitTicks(LOOK_TICKS)
        const floats = floatingTimes()
        report.check(
            `nests ${kind}: outside its dimension it shows an X and keeps the seeds`,
            left === 2 && spent === 0 && stateOf(block).dueAt === undefined && floats === 'X',
            `${left} left, due ${stateOf(block).dueAt}, floating '${floats}'`,
        )
        return
    }
    for (const seed of kind === 'clay' ? SEED_ITEMS : SEED_ITEMS.slice(0, 1)) {
        setState(block, { dueAt: machineTime() + 6000 })
        const sooner = await use(seed)
        await askHelper(player, 'look', { location: block.location })
        await system.waitTicks(LOOK_TICKS)
        const floats = floatingTimes()
        report.check(
            `nests ${kind}: ${seed} is spent once, takes ${NEST_RULES.seedSeconds} s off and the time floats above`,
            left === 1 && sooner === SEED_TICKS && /^4:3\d$/.test(floats) && block.above()?.typeId === AIR,
            `${left} left, ${sooner} ticks sooner, floating '${floats}'`,
        )
    }
    const { x, y, z } = block.location
    await askHelper(player, 'look', { location: { x: x - 4, y: y + 3, z } })
    await system.waitTicks(LOOK_TICKS)
    const after = floatingTimes()
    report.check(`nests ${kind}: the time goes when the player looks away`, after === '', `floating '${after}'`)
}

const checkAttract = async (context: NestContext): Promise<void> => {
    const { report, arena, room, player } = context
    await reset(context)
    const block = placeNest(room.block(4, 4), STONE_KIND)
    const roof = room.block(4, 4, 1)
    roof.setType(STONE)
    report.check('nests: blocked space above keeps chickens away', !nests.attract(block), String(stateOf(block).residentId))
    roof.setType(AIR)
    await standBy(context, block)
    await settle(block)
    expire(block)
    await system.waitTicks(700)
    report.check('nests: a chicken that is due shows the dots', COMING.test(signOf(block)), signOf(block))
    roof.setType(STONE)
    report.check('nests: a nest with no space above shows an X', signOf(block) === 'X', signOf(block))
    roof.setType(AIR)
    report.check('nests: no chicken appears in front of the player', residentOf(block) === undefined, `${chickensOf(arena, block, STONE_KIND).length} chicken after 35 s of looking`)
    const { x, y, z } = player.location
    player.teleport({ x: room.block(0, 0).x - AWAY, y, z }, { facingLocation: { x: x - 2 * AWAY, y, z } })
    const waited = await waitFor(() => residentOf(block) !== undefined, 200)
    await system.waitTicks(30)
    const chicken = residentOf(block)
    if (!chicken) {
        report.check('nests: a closed room still gets its chicken when nobody looks', false, `none after ${waited} ticks`)
        return
    }
    const { baby } = readChickenState(chicken)
    report.check(
        'nests: a closed room still gets its chicken when nobody looks, one adult',
        !baby && housedOf(chicken) === 'sitting' && seatDistance(chicken, block) < 0.2,
        `after ${waited} ticks, baby ${baby}, ${housedOf(chicken)}, ${seatDistance(chicken, block).toFixed(2)} from the seat`,
    )
    chicken.applyDamage(1)
    await system.waitTicks(80)
    report.check('nests: a hurt chicken stays on the nest', seatDistance(chicken, block) < 0.3, `${seatDistance(chicken, block).toFixed(2)} from the seat after 4 s`)
    const again = nests.attract(block)
    report.check('nests: an occupied nest attracts nothing', !again && chickensOf(arena, block, STONE_KIND).length === 1, `${chickensOf(arena, block, STONE_KIND).length} chicken`)
}

const checkApproach = async (context: NestContext): Promise<void> => {
    const { report, player, arena } = context
    const { dimension } = arena
    await reset(context)
    const origin = context.room.block(4, 4).location
    const ground = dimension.getTopmostBlock({ x: origin.x + FIELD_OFFSET, z: origin.z })
    const block = ground?.above()
    if (!ground || !block) {
        report.check('nests: a chicken walks in from outside the view', false, 'no ground beside the arena')
        return
    }
    const seen: string[] = []
    let walked = 0
    try {
        for (let round = 0; round < APPROACH_ROUNDS; round++) {
            placeNest(block, STONE_KIND)
            const turn = (round / APPROACH_ROUNDS) * 2 * Math.PI
            const { x, y, z } = block.bottomCenter()
            player.teleport({ x: x + 4 * Math.cos(turn), y, z: z + 4 * Math.sin(turn) }, { facingLocation: block.center() })
            await settle(block)
            expire(block)
            const waited = await waitFor(() => residentOf(block) !== undefined, 400)
            const chicken = residentOf(block)
            if (!chicken) {
                seen.push(`round ${round}: none after ${waited} ticks`)
                continue
            }
            const start = chicken.location
            const walking = signOf(block)
            const hidden = isUnseen(dimension, start)
            const from = seatDistance(chicken, block)
            let last = start
            let jump = 0
            const ticks = await waitFor(() => {
                const now = chicken.location
                jump = Math.max(jump, Math.hypot(now.x - last.x, now.z - last.z))
                last = now
                return housedOf(chicken) === 'sitting'
            }, TRIP_LIMIT)
            await system.waitTicks(15)
            const seated = signOf(block)
            if (COMING.test(walking) && seated === 'none' && hidden && from >= 9 && jump < 1.6 && seatDistance(chicken, block) < 0.3 && eggsOf(block) === 0) walked++
            seen.push(`${from.toFixed(1)} blocks in ${ticks} ticks${hidden ? '' : ' SEEN'} signs ${walking}/${seated} jump ${jump.toFixed(1)}`)
            chicken.remove()
            block.setType(AIR)
            await system.waitTicks(3)
        }
    } finally {
        block.setType(AIR)
        chickensOf(arena, block, STONE_KIND).forEach((entity) => entity.remove())
    }
    report.check('nests: a chicken appears out of view and walks to the nest', walked === APPROACH_ROUNDS, `${walked} of ${APPROACH_ROUNDS}: ${seen.join(', ')}`)
}

const checkLaying = async (context: NestContext, definition: NestDefinition): Promise<void> => {
    const { report, room, arena, player } = context
    const { kind } = definition
    await reset(context)
    const block = room.block(2, 4)
    const chicken = occupy(block, kind)
    room.block(6, 4).setType(favouriteOf(kind))
    await settle(block)
    const { ticks, walked } = await layOnce(block)
    setState(block, { dueAt: machineTime() + PARKED_TICKS })
    report.check(
        `nests ${kind}: it walks back, lays one egg and lies down`,
        walked && eggsOf(block) === 1 && seatDistance(chicken, block) < 0.1 && chickensOf(arena, block, kind).length === 1,
        `${ticks} ticks, back ${walked}, ${eggsOf(block)} egg, ${seatDistance(chicken, block).toFixed(2)} from the seat`,
    )
    await standBy(context, block)
    const egg = mineralEggId(kind)
    const before = carried(player, egg)
    let taken = 0
    await useOn(player, block, undefined, () => (taken = carried(player, egg) - before))
    report.check(`nests ${kind}: the egg is of its species and taking it wakes nobody`, taken === 1 && eggsOf(block) === 0 && housedOf(chicken) === 'sitting', `${taken} ${egg}, ${housedOf(chicken)}`)
}

const canMove = (chicken: Entity): boolean => chicken.getComponent('minecraft:leashable') !== undefined

const checkAsleep = async (context: NestContext): Promise<void> => {
    const { report, player, room, arena } = context
    await reset(context)
    const block = room.block(4, 4)
    const chicken = occupy(block, STONE_KIND)
    await settle(block)
    const start = chicken.location
    const facing = chicken.getRotation().y
    const crowd = [0.25, -0.3].map((dx) => arena.dimension.spawnEntity('minecraft:pig', { x: start.x + dx, y: start.y, z: start.z + 0.1 }))
    let moved = 0
    let turned = 0
    for (let index = 0; index < PUSH_TICKS; index++) {
        player.teleport({ x: start.x + 0.4 * Math.cos(index), y: start.y, z: start.z + 0.4 * Math.sin(index) })
        await system.waitTicks(1)
        const { x, y, z } = chicken.location
        moved = Math.max(moved, Math.hypot(x - start.x, y - start.y, z - start.z))
        turned = Math.max(turned, Math.abs(chicken.getRotation().y - facing))
    }
    crowd.forEach((pig) => pig.remove())
    report.check('nests: a sleeping chicken cannot be pushed, turned or leashed', moved < 0.01 && turned < 1 && !canMove(chicken), `moved ${moved.toFixed(3)}, turned ${turned.toFixed(1)} degrees, leash ${canMove(chicken)}`)
}

const checkWaking = async (context: NestContext): Promise<void> => {
    const { report, player, room } = context
    const click = (target: Entity, itemStack?: ItemStack): void => nests.wakeByHand({ player, target, itemStack, cancel: false })
    const canHit = await askHelper(player, 'ping')
    if (!canHit) report.info('nests: hit awake', 'no test server helper: hit a sleeping chicken by hand')
    for (const how of canHit ? (['hand', 'hit'] as const) : (['hand'] as const)) {
        await reset(context)
        const block = room.block(4, 4)
        const chicken = occupy(block, STONE_KIND)
        room.block(8, 8).setType(STONE)
        await settle(block)
        setEggs(block, 2)
        await standBy(context, block)
        if (how === 'hand') {
            click(chicken, new ItemStack(DIRT))
            await system.waitTicks(20)
            report.check('nests: an item in the hand does not wake it', housedOf(chicken) === 'sitting' && stateOf(block).residentId === chicken.id, housedOf(chicken))
            click(chicken)
        } else await askHelper(player, 'hit', { entityId: chicken.id })
        const ticks = await waitFor(() => housedOf(chicken) === 'free', 40)
        let highest = 0
        const seatHeight = Nest.at(block)?.seat.y ?? 0
        await waitFor(() => {
            highest = Math.max(highest, chicken.location.y - seatHeight)
            return false
        }, 40)
        const away = seatDistance(chicken, block)
        const left = (stateOf(block).dueAt ?? 0) - machineTime()
        report.check(
            `nests: woken by ${how} it hops off and walks free, and the nest stays its own`,
            housedOf(chicken) === 'free' && canMove(chicken) && highest > 0.3 && away > 0.7 && stateOf(block).residentId === chicken.id && left > LAY_MIN - 100 && eggsOf(block) === 2,
            `free after ${ticks} ticks, hop ${highest.toFixed(2)}, ${away.toFixed(2)} from the seat, next egg in ${left} ticks, ${eggsOf(block)} eggs`,
        )
        chicken.teleport(block.bottomCenter())
        await system.waitTicks(60)
        report.check(`nests: after the ${how} it stays up until the next egg`, housedOf(chicken) === 'free' && stateOf(block).residentId === chicken.id, `${housedOf(chicken)}, resident ${String(stateOf(block).residentId)}`)
    }
}

const checkBlockedPath = async (context: NestContext): Promise<void> => {
    const { report, player, room } = context
    const walks: number[] = []
    for (let round = 0; round < BLOCKED_ROUNDS; round++) {
        await reset(context)
        const block = placeNest(room.block(1, 4), STONE_KIND)
        player.teleport(room.block(4, 4).bottomCenter())
        nests.attract(block, room.block(8, 4).bottomCenter())
        walks.push(await waitFor(() => stateOf(block).dueAt !== undefined, TRIP_LIMIT))
    }
    report.check('nests: a player standing in its line does not stop it', walks.every((ticks) => ticks < 300), `${walks.join(', ')} ticks`)
}

const checkEggs = async (context: NestContext): Promise<void> => {
    const { report, player, room, arena } = context
    await reset(context)
    const block = room.block(2, 4)
    const chicken = occupy(block, STONE_KIND)
    room.block(5, 4).setType(STONE)
    await settle(block)
    setEggs(block, 3)
    await layOnce(block)
    report.check('nests: the fourth egg fills the nest', eggsOf(block) === 4, `${eggsOf(block)} eggs`)
    await getUp(block)
    expire(block)
    await system.waitTicks(80)
    report.check('nests: a full nest makes no more', eggsOf(block) === 4 && housedOf(chicken) === 'free' && stateOf(block).residentId === chicken.id, `${eggsOf(block)} eggs, ${housedOf(chicken)}, due ${String(stateOf(block).dueAt)}`)
    await standBy(context, block)
    const egg = mineralEggId(STONE_KIND)
    let taken = 0
    const takeWith = (item?: ItemStack): Promise<void> => {
        const before = carried(player, egg)
        return useOn(player, block, item, () => (taken = carried(player, egg) - before))
    }
    await takeWith()
    report.check('nests: an empty hand takes all the eggs', taken === 4 && eggsOf(block) === 0, `${taken} taken, ${eggsOf(block)} left`)
    setEggs(block, 3)
    await takeWith(new ItemStack(DIRT, 1))
    report.check('nests: any other item takes them too', taken === 3 && eggsOf(block) === 0, `${taken} taken`)
    const inventory = player.getComponent('minecraft:inventory')?.container
    if (!inventory) return
    const saved = Array.from({ length: inventory.size }, (_, slot) => inventory.getItem(slot))
    try {
        player.setGameMode(GameMode.Survival)
        saved.forEach((_, slot) => inventory.setItem(slot, new ItemStack(STONE, 64)))
        setEggs(block, 4)
        nests.use(block, player)
        await system.waitTicks(3)
        report.check('nests: with no room the eggs drop', itemsOf(arena, block, egg) === 4 && eggsOf(block) === 0, `${itemsOf(arena, block, egg)} on the ground`)
    } finally {
        saved.forEach((item, slot) => inventory.setItem(slot, item))
        player.setGameMode(GameMode.Creative)
    }
}

const checkNoFavourite = async (context: NestContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const block = room.block(2, 4)
    const chicken = occupy(block, STONE_KIND)
    await settle(block)
    await layOnce(block)
    report.check('nests: without the favourite block it stays up and nothing is made', eggsOf(block) === 0 && housedOf(chicken) === 'free', `${housedOf(chicken)}, ${eggsOf(block)} eggs`)
    expire(block, 72000)
    await system.waitTicks(30)
    report.check('nests: without it there is no catch-up either', eggsOf(block) === 0, `${eggsOf(block)} eggs`)
}

const checkAway = async (context: NestContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const near = room.block(1, 1)
    const far = room.block(1, 6)
    occupy(near, STONE_KIND)
    occupy(far, STONE_KIND)
    room.block(5, 4).setType(STONE)
    await getUp(near)
    await getUp(far)
    expire(near, 72000)
    expire(far, 360000)
    await waitFor(() => eggsOf(near) === 4 && eggsOf(far) === 4, TRIP_LIMIT)
    report.check('nests: 1 h and 5 h away both fill 4 eggs', eggsOf(near) === 4 && eggsOf(far) === 4, `${eggsOf(near)} and ${eggsOf(far)} eggs`)
    const next = (stateOf(far).dueAt ?? 0) - machineTime()
    report.check('nests: after catch-up the next laying is ahead', stateOf(far).dueAt === undefined || next > 0, `due ${String(stateOf(far).dueAt)}`)
}

const freed = async (block: Block): Promise<number> => waitFor(() => stateOf(block).residentId === undefined, 200)

const checkLoss = async (context: NestContext): Promise<void> => {
    const { report, room, arena, player } = context
    for (const how of ['caught', 'killed', 'removed'] as const) {
        await reset(context)
        const block = room.block(2, 4)
        const chicken = occupy(block, STONE_KIND)
        room.block(7, 4).setType(STONE)
        await settle(block)
        setEggs(block, 2)
        let baskets = 0
        if (how === 'killed') chicken.kill()
        else if (how === 'removed') chicken.remove()
        else {
            await withTestHand(player, GameMode.Survival, async (hand) => {
                hand.hold(new ItemStack(ITEM_IDS.basket))
                catchChicken({ player, target: chicken, itemStack: hand.held(), cancel: false })
                await system.waitTicks(5)
                baskets = carried(player, filledBasketId(STONE_KIND))
                for (let slot = 0; slot < hand.container.size; slot++) {
                    if (hand.container.getItem(slot)?.typeId === filledBasketId(STONE_KIND)) hand.container.setItem(slot)
                }
            })
        }
        const ticks = await freed(block)
        await system.waitTicks(30)
        const alive = chickensOf(arena, block, STONE_KIND).filter((entity) => (entity.getComponent('minecraft:health')?.currentValue ?? 0) > 0).length
        report.check(
            `nests: ${how} on the nest frees the nest and keeps the eggs`,
            stateOf(block).residentId === undefined && eggsOf(block) === 2 && alive === 0 && (how !== 'caught' || baskets === 1),
            `free after ${ticks} ticks, ${eggsOf(block)} eggs, ${alive} chicken left, ${baskets} basket`,
        )
    }
}

const checkBasketOnNest = async (context: NestContext): Promise<void> => {
    const { report, room, player, arena } = context
    if (!(await askHelper(player, 'ping'))) {
        report.info('nests: empty basket on the nest', 'no test server helper: use an empty basket on the side of a nest with a sitting chicken')
        return
    }
    await reset(context)
    const block = room.block(4, 4)
    occupy(block, STONE_KIND)
    await settle(block)
    setEggs(block, 2)
    await standBy(context, block)
    let caught = 0
    await withTestHand(player, GameMode.Survival, async (hand) => {
        hand.hold(new ItemStack(ITEM_IDS.basket))
        await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: block.location })
        await system.waitTicks(20)
        caught = carried(player, filledBasketId(STONE_KIND))
        for (let slot = 0; slot < hand.container.size; slot++) {
            if (hand.container.getItem(slot)?.typeId === filledBasketId(STONE_KIND)) hand.container.setItem(slot)
        }
    })
    await freed(block)
    const left = chickensOf(arena, block, STONE_KIND).length
    report.check(
        'nests: an empty basket used on the nest catches the sitting chicken once',
        caught === 1 && left === 0 && eggsOf(block) === 2 && stateOf(block).residentId === undefined,
        `${caught} filled basket, ${left} chicken left, ${eggsOf(block)} eggs`,
    )
}

const checkReleased = async (context: NestContext): Promise<void> => {
    const { report, room, player, arena } = context
    if (!(await askHelper(player, 'ping'))) {
        report.info('nests: released on a nest', 'no test server helper: use a filled basket on an empty nest by hand')
        return
    }
    await reset(context)
    const block = placeNest(room.block(4, 4), STONE_KIND)
    setEggs(block, 2)
    await standBy(context, block)
    let after = ''
    await withTestHand(player, GameMode.Survival, async (hand) => {
        hand.hold(new ItemStack(filledBasketId(STONE_KIND)))
        await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: room.block(5, 4, -1).location })
        await system.waitTicks(40)
        after = hand.held()?.typeId ?? 'empty'
    })
    const [chicken] = chickensOf(arena, block, STONE_KIND)
    report.check(
        'nests: a chicken released beside a nest does not move in',
        chicken !== undefined && isLoose(chicken) && stateOf(block).residentId === undefined && eggsOf(block) === 2 && after === ITEM_IDS.basket,
        `${chickensOf(arena, block, STONE_KIND).length} chicken, resident ${String(stateOf(block).residentId)}, ${eggsOf(block)} eggs, hand ${after}`,
    )
}

type NestCase = 'empty' | 'vacant' | 'sitting'
type Breaker = 'hand' | 'setblock' | 'explosion'

const checkBreak = async (context: NestContext, state: NestCase, breaker: Breaker): Promise<void> => {
    const { report, room, arena, player } = context
    await reset(context)
    const block = placeNest(room.block(2, 4), STONE_KIND)
    const chicken: Entity | undefined = state === 'sitting' ? occupy(block, STONE_KIND) : undefined
    if (state !== 'empty') room.block(7, 4).setType(STONE)
    if (chicken) await settle(block)
    if (state !== 'empty') setEggs(block, 3)
    const eggs = state === 'empty' ? 0 : 3
    const held = (typeId: string): number => itemsOf(arena, block, typeId) + carried(player, typeId)
    const before = [mineralEggId(STONE_KIND), nestId(STONE_KIND)].map(held)
    const counts = (): number[] => [mineralEggId(STONE_KIND), nestId(STONE_KIND)].map((typeId, index) => held(typeId) - before[index])
    let found: number[] | undefined
    if (breaker === 'hand') {
        await standBy(context, block)
        await withTestHand(player, GameMode.Survival, async () => {
            await askHelper(player, 'break', { location: block.location })
            await system.waitTicks(15)
            found = counts()
        })
    } else if (breaker === 'setblock') block.setType(AIR)
    else {
        player.setGameMode(GameMode.Creative)
        arena.dimension.createExplosion(block.above()?.center() ?? block.center(), 2, { breaksBlocks: true })
    }
    await system.waitTicks(15)
    const [eggItems, nestItems] = found ?? counts()
    const health = chicken?.isValid ? (chicken.getComponent('minecraft:health')?.currentValue ?? 0) : 0
    const chickenFine = !chicken || (breaker === 'explosion' && health <= 0) || isLoose(chicken)
    report.check(
        `nests: broken ${state} by ${breaker}: the eggs come out, the chicken goes free`,
        block.typeId === AIR && (breaker === 'explosion' ? eggItems <= eggs : eggItems === eggs) && (breaker !== 'hand' || nestItems === 1) && chickenFine,
        `${eggItems}/${eggs} eggs, ${nestItems} nest, chicken ${chicken ? `${housedOf(chicken)} home ${String(homeOf(chicken))} health ${health}` : 'none'}`,
    )
    player.setGameMode(GameMode.Creative)
}

const checkHazard = async (context: NestContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const block = room.block(2, 4)
    const chicken = occupy(block, 'magma')
    room.block(6, 4).setType(favouriteOf('magma'))
    await settle(block)
    await layOnce(block)
    nests.adopt(chicken)
    setState(block, { residentId: undefined })
    nests.adopt(chicken)
    await system.waitTicks(10)
    const avoids = chicken.getComponent('minecraft:navigation.walk')?.avoidDamageBlocks
    const health = chicken.getComponent('minecraft:health')?.currentValue
    report.check('nests: a freed magma chicken avoids damage blocks again and is unhurt', isLoose(chicken) && avoids === true && health === 4, `avoids ${String(avoids)}, health ${String(health)}, ${housedOf(chicken)}`)
}

const checkStray = async (context: NestContext): Promise<void> => {
    const { report, room, arena } = context
    await reset(context)
    const block = room.block(2, 4)
    const chicken = occupy(block, STONE_KIND)
    await settle(block)
    nests.adopt(chicken)
    report.check('nests: the resident is adopted again on load', !isLoose(chicken) && stateOf(block).residentId === chicken.id, `${housedOf(chicken)}, home ${String(homeOf(chicken))}`)
    setState(block, { residentId: undefined })
    nests.adopt(chicken)
    await system.waitTicks(5)
    report.check('nests: a chicken its nest forgot goes free', isLoose(chicken), `${housedOf(chicken)}, home ${String(homeOf(chicken))}`)

    await reset(context)
    const second = occupy(block, STONE_KIND)
    await settle(block)
    const home = second.location
    const away = { x: home.x + FAR_OFFSET, y: home.y, z: home.z }
    second.teleport(away)
    const ticks = await freed(block)
    report.check('nests: a resident gone to an unloaded chunk frees the nest', stateOf(block).residentId === undefined, `after ${ticks} ticks, entity ${second.isValid ? 'loaded' : 'unloaded'}`)
    arena.dimension.runCommand(`tickingarea add circle ${Math.floor(away.x)} ${Math.floor(away.y)} ${Math.floor(away.z)} 1 ${FAR_AREA}`)
    try {
        await waitFor(() => second.isValid && isLoose(second), 600)
        report.check('nests: when it loads again it is an ordinary chicken', isLoose(second), `${second.isValid ? housedOf(second) : 'not loaded'}, home ${String(homeOf(second))}`)
        if (second.isValid) second.remove()
    } finally {
        arena.dimension.runCommand(`tickingarea remove ${FAR_AREA}`)
    }
}

const checkUnload = async ({ report, arena }: NestContext): Promise<void> => {
    const { dimension } = arena
    const home = arena.cell(0).location
    const far = { x: home.x - FAR_OFFSET, y: home.y, z: home.z }
    const add = (): void => void dimension.runCommand(`tickingarea add circle ${far.x} ${far.y} ${far.z} 1 ${UNLOAD_AREA}`)
    add()
    try {
        await waitFor(() => dimension.getBlock(far) !== undefined, 400)
        const yard = new BlockVolume({ x: far.x - PLATFORM, y: far.y - 1, z: far.z - PLATFORM }, { x: far.x + PLATFORM, y: far.y + 1, z: far.z + PLATFORM })
        const inside = new BlockVolume({ x: far.x - PLATFORM + 1, y: far.y, z: far.z - PLATFORM + 1 }, { x: far.x + PLATFORM - 1, y: far.y + 1, z: far.z + PLATFORM - 1 })
        const block = dimension.getBlock(far)
        if (!block) {
            report.check('nests: unload', false, 'the far chunk never loaded')
            return
        }
        dimension.fillBlocks(yard, 'minecraft:glass')
        dimension.fillBlocks(inside, AIR)
        await system.waitTicks(40)
        const chicken = occupy(block, STONE_KIND)
        const { id } = chicken
        const stone = block.east(2)
        stone?.setType(STONE)
        await getUp(block)
        setState(block, { dueAt: machineTime() + 100 })
        dimension.runCommand(`tickingarea remove ${UNLOAD_AREA}`)
        const unloadTicks = await waitFor(() => dimension.getBlock(far) === undefined, 600)
        const unloaded = dimension.getBlock(far) === undefined
        await system.waitTicks(800)
        add()
        await waitFor(() => dimension.getBlock(far) !== undefined && world.getEntity(id) !== undefined, 400)
        await waitFor(() => Number(dimension.getBlock(far)?.permutation.getAllStates()[NEST_STATE_IDS.eggs] ?? 0) > 0, TRIP_LIMIT)
        const again = dimension.getBlock(far)
        const resident = world.getEntity(id)
        const count = dimension.getEntities({ type: oreChickenId(STONE_KIND), location: far, maxDistance: 24 }).length
        report.check(
            'nests: after unload and load: same single chicken, back on the nest, eggs caught up',
            unloaded && again !== undefined && stateOf(again).residentId === id && count === 1 && eggsOf(again) >= 1 && resident !== undefined && housedOf(resident) === 'sitting' && !canMove(resident),
            `unloaded=${unloaded} after ${unloadTicks} ticks, ${count} chicken, same ${again ? stateOf(again).residentId === id : false}, ${again ? eggsOf(again) : -1} eggs`,
        )
        dimension.fillBlocks(yard, AIR)
        dimension.getEntities({ location: far, maxDistance: 24, excludeTypes: ['minecraft:player'] }).forEach((entity) => entity.remove())
    } finally {
        dimension.runCommand(`tickingarea remove ${UNLOAD_AREA}`)
    }
}

const checkCycles = async (context: NestContext): Promise<void> => {
    const { report, room, arena } = context
    await reset(context)
    const blocks = Array.from({ length: REAL_NESTS }, (_, index) => room.block(1, 2 * index))
    const ids = blocks.map((block) => occupy(block, STONE_KIND).id)
    for (let z = 0; z < 9; z += 2) room.block(6, z).setType(STONE)
    await Promise.all(blocks.map(settle))
    let eggs = 0
    let walked = true
    for (let round = 0; round < LAY_ROUNDS; round++) {
        const results = await Promise.all(blocks.map(layOnce))
        walked &&= results.every((result) => result.walked)
        blocks.forEach((block) => {
            eggs += eggsOf(block)
            setEggs(block, 0)
        })
    }
    const cycles = REAL_NESTS * LAY_ROUNDS
    const count = chickensOf(arena, blocks[2], STONE_KIND).length
    const kept = blocks.every((block, index) => stateOf(block).residentId === ids[index])
    report.check(
        `nests: ${cycles} cycles lose and double no chicken`,
        count === REAL_NESTS && kept && walked && eggs === cycles,
        `${count} chickens, same residents ${kept}, all walked back ${walked}, ${eggs} eggs`,
    )
}

const checkCost = async (context: NestContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const spots = Array.from({ length: 81 }, (_, index) => [index % 9, Math.floor(index / 9)] as const).filter(([, z]) => z !== 4)
    const blocks = spots.slice(0, PERF_NESTS).map(([x, z]) => room.block(x, z))
    blocks.forEach((block) => occupy(block, STONE_KIND))
    for (let x = 0; x < 9; x += 2) room.block(x, 4).setType(STONE)
    await system.waitTicks(60)
    const tick = nests.tick.bind(nests)
    const learn = nests.learn.bind(nests)
    const signal = nests.signal.bind(nests)
    const spent: number[] = []
    let other = 0
    const timed = <Args extends unknown[]>(run: (...args: Args) => void) => (...args: Args): void => {
        const start = Date.now()
        run(...args)
        other += Date.now() - start
    }
    nests.tick = (): void => {
        const start = Date.now()
        tick()
        spent.push(Date.now() - start)
    }
    nests.learn = timed(learn)
    nests.signal = timed(signal)
    try {
        for (let index = 0; index < blocks.length; index++) {
            expire(blocks[index])
            if (index % 5 === 4) await system.waitTicks(10)
        }
        await system.waitTicks(PERF_TICKS)
    } finally {
        nests.tick = tick
        nests.learn = learn
        nests.signal = signal
    }
    const mean = (spent.reduce((all, value) => all + value, 0) + other) / spent.length
    const laid = blocks.filter((block) => eggsOf(block) > 0).length
    const residents = blocks.filter((block) => residentOf(block) !== undefined).length
    report.check(
        `nests: ${PERF_NESTS} nests cost under ${PERF_LIMIT_MS} ms per tick`,
        mean < PERF_LIMIT_MS && residents === PERF_NESTS,
        `${mean.toFixed(3)} ms/tick over ${spent.length} ticks, worst tick ${Math.max(...spent)} ms, heartbeat and signals ${other} ms; ${residents} residents, ${laid} laid`,
    )
}

const checkContent = ({ report }: NestContext): void => {
    const missing = NESTS.map(({ kind }) => nestId(kind)).filter((id) => !BlockTypes.get(id))
    const unknown = [...ORE_CHICKENS_BY_ID.values()].flatMap(({ favouriteBlocks }) => favouriteBlocks.filter((id) => !BlockTypes.get(id)))
    report.check('nests: every nest block and favourite block exists', missing.length === 0 && unknown.length === 0, `${NESTS.length} nests, missing ${[...missing, ...unknown].join(',') || 'none'}`)
}

const run = async (base: SelfTestContext): Promise<void> => {
    const { player, arena, report } = base
    const context: NestContext = { ...base, room: nestRoom(arena) }
    const start = player.location
    const mode = player.getGameMode()
    const time = world.getTimeOfDay()
    try {
        world.setTimeOfDay(NOON)
        player.setGameMode(GameMode.Creative)
        checkRule(context)
        checkContent(context)
        for (const definition of NESTS) {
            await checkSeeds(context, definition)
            await checkLaying(context, definition)
        }
        await checkAttract(context)
        await checkApproach(context)
        await checkBlockedPath(context)
        await checkEggs(context)
        await checkNoFavourite(context)
        await checkAsleep(context)
        await checkWaking(context)
        await checkAway(context)
        await checkLoss(context)
        await checkBasketOnNest(context)
        await checkReleased(context)
        await checkBreak(context, 'empty', 'hand')
        await checkBreak(context, 'vacant', 'setblock')
        await checkBreak(context, 'sitting', 'hand')
        await checkBreak(context, 'sitting', 'setblock')
        await checkBreak(context, 'sitting', 'explosion')
        await checkHazard(context)
        await checkStray(context)
        await checkUnload(context)
        await checkCycles(context)
        await checkCost(context)
    } catch (error) {
        report.check('nests: suite ran to the end', false, error instanceof Error ? `${error.message} ${error.stack ?? ''}` : String(error))
    } finally {
        context.room.close()
        world.setTimeOfDay(time)
        player.setGameMode(mode)
        player.teleport(start)
    }
}

export const nestsSuite: SelfTestSuite = { name: 'nests', run }
