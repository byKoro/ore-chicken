import { BlockPermutation, GameMode, ItemStack, system, world, type Block, type Container, type Player, type PlayerInteractWithBlockBeforeEvent } from '@minecraft/server'
import { COOP_EXPANSION_ID, COOP_ID, EXPANDED_COOP_ID, EXPANDED_COOP_TOP_ID, MACHINE_STATE_IDS, upgradeId } from '../../shared/identifiers'
import { closeCoopHalf, COOP, EXPANDED_COOP, openCoopHalf, refuseBusyCoop, separateLoneHalf } from '../coop'
import type { CoopContext } from './SelfTestCoopContext'
import { basketIdentity, chickenNamed, chickensNear, containerOf, eggsOf, house, isLoose, layNow, leave, nameIn, outing, placeCoop, setSlot, settle, slotsOf, visualsAt } from './SelfTestCoopRig'
import { census, censusText, itemAt, put, roomSuite, stack } from './SelfTestFlowRig'
import { withTestHand } from './SelfTestHand'
import { askHelper } from './SelfTestHelper'
import type { NestRoom } from './SelfTestNestRig'

const FAST_TICKS = 1200
const DIRT = 'minecraft:dirt'
const STONE = 'minecraft:stone'
const UPGRADES = [upgradeId('speed', 1), upgradeId('production', 1), upgradeId('simulator')]
const AIR = 'minecraft:air'
const CLOSE_SPOTS = [
    [-0.31, 0.5],
    [-0.6, 0.5],
    [-1.1, 0.5],
    [1.31, 0.5],
    [1.6, 0.5],
    [2.1, 0.5],
    [0.5, -0.31],
    [0.5, 1.31],
    [0.5, 1.8],
] as const
const DIRECTIONS = ['north', 'south', 'east', 'west'] as const

const directionOf = (block: Block): string => String(block.permutation.getAllStates()[MACHINE_STATE_IDS.direction])
const isExpanded = (coop: Block, top: Block): boolean =>
    coop.typeId === EXPANDED_COOP_ID && top.typeId === EXPANDED_COOP_TOP_ID && directionOf(coop) === directionOf(top)
const typesOf = (...blocks: readonly Block[]): string => blocks.map((block) => `${block.typeId} ${directionOf(block)}`).join(', ')
const placeExpansion = (block: Block): void => block.setPermutation(BlockPermutation.resolve<string>(COOP_EXPANSION_ID))

const goodsOf = (player: Player, centre: Block, ...blocks: readonly Block[]): string =>
    censusText(new Map([...census(blocks, player, centre)].filter(([key]) => !/basket|nest_chick|asleep_chick/.test(key))))

const containerOfPlayer = (player: Player): Container | undefined => player.getComponent('minecraft:inventory')?.container

const placeExpanded = async (room: NestRoom, x: number, z: number, direction = 'west'): Promise<{ readonly coop: Block; readonly top: Block }> => {
    const coop = placeCoop(room.block(x, z), direction)
    const top = room.block(x, z, 1)
    placeExpansion(top)
    await system.waitTicks(5)
    return { coop, top }
}

const checkConnection = async ({ report, room }: CoopContext): Promise<void> => {
    const seen: string[] = []
    for (const [index, direction] of DIRECTIONS.entries()) {
        const x = 1 + index * 2
        const coop = placeCoop(room.block(x, 3), direction)
        room.block(x, 4, -1).setType(STONE)
        house(coop, 0, { kind: 'stone', name: 'Pip' })
        await settle(coop)
        const due = slotsOf(coop)[0].leaveAt
        const top = room.block(x, 3, 1)
        placeExpansion(top)
        await system.waitTicks(5)
        const joined = isExpanded(coop, top) && directionOf(coop) === direction
        const housed = basketIdentity(containerOf(coop).getItem(0)) !== undefined && slotsOf(coop)[0].leaveAt === due
        const visuals = visualsAt(coop.dimension, coop.bottomCenter()).length
        top.setType(AIR)
        await system.waitTicks(5)
        const parted = coop.typeId === COOP_ID && directionOf(coop) === direction && basketIdentity(containerOf(coop).getItem(0)) !== undefined
        if (!joined || !housed || !parted || visuals !== 1) seen.push(`${direction}: joined ${joined}, housed ${housed}, parted ${parted}, ${visuals} visuals`)
    }
    report.check('expansion: faces like its coop in all 4 directions, joins, and parts when it goes; the coop keeps its chicken', seen.length === 0, seen.join('; '))
}

const checkCoopGone = async ({ report, room }: CoopContext): Promise<void> => {
    const { coop, top } = await placeExpanded(room, 4, 3)
    coop.setType(AIR)
    await system.waitTicks(20)
    report.check('expansion: stays when its coop goes', top.typeId === COOP_EXPANSION_ID, top.typeId)
    placeCoop(coop, 'east')
    await system.waitTicks(5)
    report.check('expansion: joins a coop put under it', isExpanded(coop, top) && directionOf(top) === 'east', typesOf(coop, top))
}

const checkLoneHalves = async ({ report, room, player }: CoopContext): Promise<void> => {
    const top = room.block(2, 2, 1)
    const coop = room.block(6, 2)
    const click = { block: top, player, isFirstEvent: true, cancel: false } as PlayerInteractWithBlockBeforeEvent
    top.setType(EXPANDED_COOP_TOP_ID)
    separateLoneHalf(click)
    coop.setType(EXPANDED_COOP_ID)
    await system.waitTicks(10)
    const hasScreen = top.getComponent('minecraft:inventory') !== undefined
    report.check('expansion: with no coop under it, it has no screen', click.cancel && top.typeId === COOP_EXPANSION_ID && !hasScreen, `${top.typeId}, click stopped ${click.cancel}, container ${hasScreen}`)
    report.check('expansion: a joined coop put down alone is a common coop', coop.typeId === COOP_ID, coop.typeId)
    const above = room.block(6, 2, 1)
    above.setType(EXPANDED_COOP_TOP_ID)
    await system.waitTicks(10)
    report.check('expansion: a joined top put on a common coop joins it', isExpanded(coop, above), typesOf(coop, above))
}

const fillExpanded = (block: Block): void => {
    const { chickens, outputs, upgrades } = EXPANDED_COOP.slots
    chickens.forEach((slot, index) => house(block, slot, { kind: 'stone', name: `Pip${index}` }))
    outputs.forEach((slot, index) => put(block, slot, stack(DIRT, 10 + index)))
    upgrades.forEach((slot, index) => put(block, slot, stack(UPGRADES[index])))
}

const checkParting = async ({ report, room, player }: CoopContext): Promise<void> => {
    const { coop, top } = await placeExpanded(room, 4, 4)
    room.block(5, 4, -1).setType(STONE)
    fillExpanded(coop)
    await system.waitTicks(30)
    const kept = [...EXPANDED_COOP.slots.chickens, ...EXPANDED_COOP.slots.outputs, ...EXPANDED_COOP.slots.upgrades].filter((slot) => itemAt(coop, slot)).length
    report.check('expansion: the coop takes 4 chickens, 9 stacks and 3 upgrades', kept === 16 && slotsOf(coop).every(({ kind }) => kind !== undefined), `${kept} slots, ${JSON.stringify(slotsOf(coop))}`)
    const before = goodsOf(player, coop, coop)
    top.setType(AIR)
    await system.waitTicks(10)
    const after = goodsOf(player, coop, coop)
    const loose = chickensNear(coop.dimension, coop.location, 8).map(({ nameTag }) => nameTag).sort().join()
    const { chickens, outputs, upgrades } = COOP.slots
    const inPlace = [...chickens, ...outputs, ...upgrades].every((slot) => itemAt(coop, slot))
    report.check('expansion: gone, the coop keeps 2 chickens, 9 stacks and 2 upgrades, the other 2 chickens come out and the rest is given back', before === after && inPlace && loose === 'Pip2,Pip3', `${before} | ${after}, loose ${loose}`)
}

const checkFourthChicken = async ({ report, room }: CoopContext): Promise<void> => {
    const { coop, top } = await placeExpanded(room, 2, 3, 'south')
    room.block(3, 3, -1).setType('minecraft:stone')
    house(coop, 3, { kind: 'stone', name: 'Rocky' })
    await settle(coop, 3)
    layNow(coop, 3)
    await system.waitTicks(30)
    const { wentOut, broken, place } = await outing(coop, 3)
    report.check('expansion: the fourth chicken lays, goes out and takes any free nest', wentOut && broken === 0 && place !== undefined && eggsOf(coop, 'stone') === 1, `out ${wentOut}, broken ${broken}, nest ${String(place?.index)}, ${eggsOf(coop, 'stone')} eggs`)
    if (!place) return
    house(coop, 1, { kind: 'stone', name: 'Friend' })
    house(coop, 2, { kind: 'stone', name: 'Third' })
    await settle(coop, 1, 2)
    const chicken = await leave(coop, place.index)
    top.setType(AIR)
    await system.waitTicks(10)
    const third = chickenNamed(coop, 'Third')
    const names = [nameIn(coop, 0), nameIn(coop, 1)]
    const isThirdSafe = third ? isLoose(third) && names[0] === undefined : names[0] === 'Third'
    const outside = chickensNear(coop.dimension, coop.location, 12).length
    report.check(
        'expansion: gone while one chicken is out, she is not touched, the third comes out or takes the free place and the others stay',
        chicken.isValid && coop.typeId === COOP_ID && isThirdSafe && names[1] === 'Friend' && outside === (third ? 2 : 1),
        `outside ${chicken.isValid}, third loose ${third !== undefined && isLoose(third)}, inside ${names.join()}, ${outside} outside, ${coop.typeId}`,
    )
}

const checkFastest = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const { coop } = await placeExpanded(room, 1, 3, 'south')
    const plain = placeCoop(room.block(7, 3))
    room.block(2, 3, -1).setType('minecraft:stone')
    room.block(6, 3, -1).setType('minecraft:stone')
    EXPANDED_COOP.slots.upgrades.forEach((slot) => put(coop, slot, stack(upgradeId('speed', 3))))
    for (const block of [coop, plain]) house(block, 0, { kind: 'stone', name: 'Fast' })
    await settle(coop)
    await settle(plain)
    for (const block of [coop, plain]) setSlot(block, 0, { eggIn: 0 })
    await system.waitTicks(30)
    const before = [coop, plain].map((block) => eggsOf(block, 'stone'))
    await system.waitTicks(FAST_TICKS)
    const [fast, slow] = [coop, plain].map((block, index) => eggsOf(block, 'stone') - before[index])
    report.check('expansion: three speed III give an egg every 4 to 6 s and a plain coop one every 40 to 60 s', fast >= FAST_TICKS / 120 - 1 && fast <= FAST_TICKS / 80 + 1 && slow >= 1 && slow <= FAST_TICKS / 800 + 1, `${fast} and ${slow} eggs in ${FAST_TICKS} ticks`)
}

const checkSimulated = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    const seen: string[] = []
    for (const [index, level] of [1, 2, 3].entries()) {
        const x = 1 + index * 3
        const { coop } = await placeExpanded(room, x, 3, 'south')
        room.block(x + 1, 3, -1).setType('minecraft:stone')
        const [first, second, third] = EXPANDED_COOP.slots.upgrades
        for (const slot of [first, second]) put(coop, slot, stack(upgradeId('speed', level)))
        put(coop, third, stack(upgradeId('simulator')))
        for (const slot of EXPANDED_COOP.slots.chickens) house(coop, slot, { kind: 'stone', name: `Sim${slot}` })
        await settle(coop, ...EXPANDED_COOP.slots.chickens)
        EXPANDED_COOP.slots.chickens.forEach((slot) => layNow(coop, slot))
        await system.waitTicks(60)
        seen.push(`${eggsOf(coop, 'stone')} ${JSON.stringify(slotsOf(coop)[0])}`)
    }
    report.check('expansion: two speed upgrades and a simulator over the favourite block lay', seen.every((line) => Number(line.split(' ')[0]) >= 4), seen.join('; '))
}

const clickOf = (block: Block, player: Player): PlayerInteractWithBlockBeforeEvent => ({ block, player, isFirstEvent: false, cancel: false }) as PlayerInteractWithBlockBeforeEvent

const isRefused = (block: Block, player: Player): boolean => {
    const click = clickOf(block, player)
    refuseBusyCoop(click)
    return click.cancel
}

const checkSameScreen = async (context: CoopContext): Promise<void> => {
    const { report, room, player } = context
    if (!(await askHelper(player, 'ping'))) {
        report.info('expansion: same contents', 'no test server helper: open the coop and the expansion by hand')
        return
    }
    const { coop, top } = await placeExpanded(room, 4, 4)
    fillExpanded(coop)
    await system.waitTicks(30)
    const before = censusText(census([coop, top], player, coop))
    const goods = goodsOf(player, coop, coop, top)
    const beside = { x: coop.x - 1.5, y: coop.y, z: coop.z + 0.5 }
    player.teleport(beside, { facingLocation: top.center() })
    await askHelper(player, 'open', { location: top.location })
    await system.waitTicks(15)
    const { slotCount } = EXPANDED_COOP
    const moved = containerOf(top).emptySlotsCount === 0 && containerOf(coop).emptySlotsCount === slotCount
    report.check('expansion: opened by the expansion it shows what is in the coop', moved, `${containerOf(top).emptySlotsCount} empty above, ${containerOf(coop).emptySlotsCount} below`)
    report.check('expansion: while one block is open the other is refused', isRefused(coop, player) && !isRefused(top, player), `coop ${isRefused(coop, player)}, top ${isRefused(top, player)}`)
    put(top, EXPANDED_COOP.slots.chickens[0], stack(DIRT))
    await system.waitTicks(15)
    report.check('expansion: the coop works on what the open screen shows', itemAt(top, EXPANDED_COOP.slots.chickens[0]) === undefined, String(itemAt(top, EXPANDED_COOP.slots.chickens[0])?.typeId))
    house(top, 0, { kind: 'stone', name: 'Pip0' })
    closeCoopHalf(top, player)
    await system.waitTicks(15)
    const back = containerOf(top).emptySlotsCount === slotCount && containerOf(coop).emptySlotsCount === 0
    const after = censusText(census([coop, top], player, coop)).replace(`${DIRT}=127`, `${DIRT}=126`)
    report.check('expansion: closed, everything is back in the coop and nothing is lost', back && before === after && !isRefused(coop, player), `${before} | ${after}`)
    openCoopHalf(top, player)
    await system.waitTicks(5)
    coop.setType(AIR)
    await system.waitTicks(20)
    const loose = goodsOf(player, coop, top).replace(`${DIRT}=127`, `${DIRT}=126`)
    const free = chickensNear(coop.dimension, coop.location, 8).length
    report.check('expansion: the coop broken with the expansion open drops everything and lets the 4 chickens out', top.typeId === COOP_EXPANSION_ID && loose === goods && free === 4, `${top.typeId}, ${goods} | ${loose}, ${free} chickens`)
}

const checkPlayerPlaces = async ({ report, room, player }: CoopContext): Promise<void> => {
    if (!(await askHelper(player, 'ping'))) {
        report.info('expansion: real path', 'no test server helper: use it on a coop, then on the ground')
        return
    }
    let opened = 0
    const floor = room.block(3, 2, -1)
    const coop = placeCoop(room.block(4, 4), 'west')
    player.teleport({ x: coop.x - 1.5, y: coop.y, z: coop.z + 0.5 }, { facingLocation: coop.center() })
    await system.waitTicks(5)
    await withTestHand(player, GameMode.Survival, async (hand) => {
        hand.hold(new ItemStack(COOP_EXPANSION_ID, 3))
        await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: floor.location })
        await system.waitTicks(15)
        report.check('expansion: a player puts it on the ground', room.block(3, 2).typeId === COOP_EXPANSION_ID, room.block(3, 2).typeId)
        const listener = world.afterEvents.blockContainerOpened.subscribe(() => opened++)
        await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: coop.location })
        await system.waitTicks(15)
        world.afterEvents.blockContainerOpened.unsubscribe(listener)
        const top = room.block(4, 4, 1)
        const left = containerOfPlayer(player)?.getItem(player.selectedSlotIndex)?.amount
        report.check(
            'expansion: used on a coop it goes on top, one item is spent and the coop stays closed',
            isExpanded(coop, top) && directionOf(top) === 'west' && left === 1 && opened === 0,
            `${typesOf(coop, top)}, ${left} left, opened ${opened}`,
        )
        const held = (typeId: string): number => census([], player, coop).get(typeId) ?? 0
        const expansions = held(COOP_EXPANSION_ID)
        await askHelper(player, 'break', { location: top.location })
        await system.waitTicks(15)
        report.check(
            'expansion: broken by hand it drops itself and the coop is alone again',
            top.typeId === AIR && coop.typeId === COOP_ID && held(COOP_EXPANSION_ID) === expansions + 1,
            `${top.typeId}, ${coop.typeId}, ${held(COOP_EXPANSION_ID) - expansions} dropped`,
        )
        placeExpansion(top)
        await system.waitTicks(5)
        await askHelper(player, 'break', { location: coop.location })
        await system.waitTicks(15)
        report.check(
            'expansion: the coop below broken by hand drops a common coop',
            coop.typeId === AIR && top.typeId === COOP_EXPANSION_ID && held(COOP_ID) === 1,
            `${coop.typeId}, ${top.typeId}, ${held(COOP_ID)} coops`,
        )
    })
}

const checkPlayerClose = async ({ report, room, player }: CoopContext): Promise<void> => {
    if (!(await askHelper(player, 'ping'))) return
    const coop = placeCoop(room.block(4, 4), 'west')
    room.block(5, 4, -1).setType(STONE)
    house(coop, 0, { kind: 'stone', name: 'Pip' })
    const top = room.block(4, 4, 1)
    const refused: string[] = []
    await withTestHand(player, GameMode.Survival, async (hand) => {
        for (const [x, z] of CLOSE_SPOTS) {
            top.setType(AIR)
            hand.hold(new ItemStack(COOP_EXPANSION_ID))
            player.teleport({ x: coop.x + x, y: coop.y, z: coop.z + z }, { facingLocation: coop.center() })
            await system.waitTicks(20)
            await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: coop.location })
            await system.waitTicks(10)
            if (!isExpanded(coop, top)) refused.push(`${x} ${z}`)
        }
    })
    report.check('expansion: goes on a coop with a chicken from every side, the player close to it', refused.length === 0, `refused at ${refused.join(', ') || 'none'}`)
}

export const coopExpansionSuite = roomSuite('coop_expansion', [checkConnection, checkCoopGone, checkLoneHalves, checkParting, checkFourthChicken, checkFastest, checkSimulated, checkSameScreen, checkPlayerPlaces, checkPlayerClose])
