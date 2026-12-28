import { GameMode, ItemStack, system, type Block, type Entity, type Vector3 } from '@minecraft/server'
import { COPPER_CHICKEN_ID, COOP_SLOT_PROPERTY_ID, COOP_STATE_PROPERTY_ID, filledBasketId, HOME_COOP_PROPERTY_ID, ITEM_IDS, oreChickenId } from '../../shared/identifiers'
import { blockKey } from '../../shared/blocks'
import { catchChicken } from '../basket'
import { convertChicken, encodeChickenState, readChickenState, spawnOreChicken } from '../chickens'
import { coops } from '../coop'
import { freshState } from './SelfTestChecks'
import { reset, type CoopContext } from './SelfTestCoopContext'
import { chickenNamed, chickensNear, containerOf, enter, favouriteOf, homeOf, house, isEmpty, isLoose, isVacant, leave, nameIn, placeCoop, placesOf, resident, seekNow, settle, slotsOf, slotType, spawnLoose, timesFound } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'
import { askHelper } from './SelfTestHelper'
import { withTestHand } from './SelfTestHand'
import { basketWithGenes } from './SelfTestFlowRig'

const AIR = 'minecraft:air'
const STONE = 'minecraft:stone'
const FAR_OFFSET = 1200
const COOP_AREA = 'oc_coop_far'
const HELD_TICKS = 200

const walking = async (context: CoopContext, kind: string, name: string): Promise<{ readonly block: Block; readonly chicken: Entity }> => {
    await reset(context)
    const block = placeCoop(context.room.block(2, 3))
    context.room.block(3, 3, -1).setType(favouriteOf(kind))
    house(block, 0, { kind, name })
    await settle(block)
    const chicken = await leave(block)
    await system.waitTicks(10)
    return { block, chicken }
}

const whereIs = (block: Block, chicken: Entity): string => {
    const { x, y, z } = chicken.location
    return `${String(chicken.getProperty('oc:housed'))} at ${[x - block.x, y - block.y, z - block.z].map((value) => value.toFixed(2)).join(' ')}, coop vacant ${isVacant(block)}`
}

const checkEnds = async (context: CoopContext): Promise<void> => {
    const { report, player, room } = context
    for (const how of ['killed', 'removed', 'caught'] as const) {
        const { block, chicken } = await walking(context, 'stone', how)
        let baskets = 0
        if (how === 'killed') chicken.kill()
        else if (how === 'removed') chicken.remove()
        else {
            await withTestHand(player, GameMode.Survival, async (hand) => {
                hand.hold(new ItemStack(ITEM_IDS.basket))
                catchChicken({ player, target: chicken, itemStack: hand.held(), cancel: false })
                await system.waitTicks(5)
                for (let slot = 0; slot < hand.container.size; slot++) {
                    if (hand.container.getItem(slot)?.typeId !== filledBasketId('stone')) continue
                    baskets++
                    hand.container.setItem(slot)
                }
            })
        }
        await system.waitTicks(20)
        const outcome = timesFound([block], how) === 0 && baskets === (how === 'caught' ? 1 : 0)
        const empty = isEmpty(block, 0)
        spawnLoose(room.block(2, 5), { kind: 'stone', name: 'Next' })
        const { place, ticks } = await enter([block], 'Next', 600)
        report.check(`coop: a chicken ${how} on a walk leaves nothing behind and another one takes the place`, outcome && empty && place?.index === 0, `slot empty ${empty}, ${baskets} basket caught, next in after ${ticks} ticks`)
    }
}

const checkConverted = async (context: CoopContext): Promise<void> => {
    const { report, player } = context
    const { block, chicken } = await walking(context, 'diamond', 'Smith')
    await withTestHand(player, GameMode.Survival, async (hand) => {
        hand.hold(new ItemStack('minecraft:netherite_upgrade_smithing_template'))
        convertChicken({ player, target: chicken, itemStack: hand.held(), cancel: false })
        await system.waitTicks(20)
    })
    const once = timesFound([block], 'Smith') === 1
    const { place, ticks } = await enter([block], 'Smith')
    const kind = place && slotsOf(place.block)[place.index].kind
    report.check('coop: a chicken turned into netherite on a walk is there once and goes in as netherite', once && kind === 'netherite', `there once ${once}, ${String(kind)} in after ${ticks} ticks`)
}

const checkHeld = async (context: CoopContext): Promise<void> => {
    const { report, player, arena, room } = context
    for (const how of ['leashed', 'ridden'] as const) {
        const { block, chicken } = await walking(context, 'stone', how)
        chicken.teleport(room.block(4, 5).bottomCenter())
        const leash = chicken.getComponent('minecraft:leashable')
        const cart = how === 'ridden' ? arena.dimension.spawnEntity('minecraft:minecart', chicken.location) : undefined
        if (cart) cart.getComponent('minecraft:rideable')?.addRider(chicken)
        else leash?.leashTo(player)
        await system.waitTicks(10)
        seekNow(chicken)
        await system.waitTicks(HELD_TICKS)
        const held = chicken.isValid && isEmpty(block, 0)
        if (cart) {
            cart.getComponent('minecraft:rideable')?.ejectRider(chicken)
            chicken.teleport(room.block(4, 5).bottomCenter())
            await system.waitTicks(5)
            cart.remove()
        } else chicken.getComponent('minecraft:leashable')?.unleash()
        const { place, ticks } = await enter([block], how, 800)
        report.check(`coop: a chicken ${how} on a walk stays out, and goes in when let go`, held && place !== undefined, `out while ${how} ${held}, in ${ticks} ticks after${chicken.isValid ? `, now ${whereIs(block, chicken)}` : ''}`)
    }
}

export const checkLosses = async (context: CoopContext): Promise<void> => {
    await checkEnds(context)
    await checkConverted(context)
    await checkHeld(context)
}

const basketsNear = (context: CoopContext, block: Block): number =>
    context.arena.dimension
        .getEntities({ type: 'minecraft:item', location: block.center(), maxDistance: 20 })
        .filter((entity) => /basket|nest_chick/.test(entity.getComponent('minecraft:item')?.itemStack.typeId ?? '')).length

export const checkBreaks = async (context: CoopContext): Promise<void> => {
    const { report, player, arena, room } = context
    for (const breaker of ['hand', 'setblock', 'explosion'] as const) {
        const { block, chicken } = await walking(context, 'stone', 'Outside')
        chicken.teleport(room.block(7, 7).bottomCenter())
        room.block(1, 3, -1).setType(favouriteOf('wood'))
        house(block, 1, { kind: 'wood', name: 'Grown' })
        house(block, 0, { kind: 'stone', name: 'Chick', baby: true })
        await settle(block, 0, 1)
        await system.waitTicks(3)
        const { x, y, z } = block.bottomCenter()
        if (breaker === 'hand') {
            player.teleport({ x: x - 2, y, z }, { facingLocation: block.center() })
            await system.waitTicks(3)
            await withTestHand(player, GameMode.Survival, async () => {
                await askHelper(player, 'break', { location: block.location })
                await system.waitTicks(15)
            })
        } else if (breaker === 'setblock') arena.dimension.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`)
        else {
            player.setGameMode(GameMode.Creative)
            arena.dimension.createExplosion(block.above()?.center() ?? block.center(), 2, { breaksBlocks: true })
        }
        await system.waitTicks(15)
        const names = ['Grown', 'Chick']
        const freed = names.flatMap((name) => chickenNamed(block, name) ?? [])
        const ages = freed.map((entity) => entity.hasComponent('minecraft:is_baby')).join()
        const baskets = basketsNear(context, block)
        report.check(
            `coop: broken by ${breaker}: both chickens inside are alive and loose, the one outside is not touched, no basket drops`,
            block.typeId === AIR && freed.length === 2 && freed.every(isLoose) && ages === 'false,true' && baskets === 0 && chicken.isValid && chickensNear(arena.dimension, block.location).length === 3,
            `${freed.length} from inside, baby ${ages}, outside ${chicken.isValid ? 'alive' : 'gone'}, ${baskets} baskets`,
        )
        chicken.remove()
        const next = placeCoop(block)
        const ticks = await waitFor(() => names.every((name) => placesOf([next], name).length === 1), 800)
        report.check(`coop: broken by ${breaker}, they move into the next coop near`, ticks < 800, `${ticks} ticks`)
        player.setGameMode(GameMode.Creative)
        chickensNear(arena.dimension, block.location, 60).forEach((entity) => entity.remove())
    }
}

export const checkSavedGenes = async (context: CoopContext): Promise<void> => {
    const { report, room, arena } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    const states = [false, true].map((baby) => freshState({ baby, nameTag: baby ? 'Young' : 'Old', oxidation: 2, waxed: true }))
    states.forEach((state, slot) => containerOf(block).setItem(slot, resident(basketWithGenes('copper', state))))
    await settle(block, 0, 1)
    await system.waitTicks(20)
    arena.dimension.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`)
    await system.waitTicks(20)
    const freed = chickensNear(arena.dimension, block.location, 20)
        .filter((chicken) => chicken.typeId === COPPER_CHICKEN_ID && isLoose(chicken))
        .map((chicken) => encodeChickenState(readChickenState(chicken)))
    report.check(
        'coop: chickens saved with genes come out with age, name, oxidation and wax',
        freed.length === states.length && states.every((state) => freed.includes(encodeChickenState(state))),
        freed.join(' ') || 'none',
    )
}

const saveOldWalk = (block: Block, name: string): Entity => {
    const chicken = spawnOreChicken(oreChickenId('stone'), block.dimension, block.offset({ x: 0, y: 0, z: 2 })?.bottomCenter() ?? block.location, freshState({ nameTag: name }))
    chicken.setDynamicProperty(HOME_COOP_PROPERTY_ID, blockKey(block.dimension.id, block.location))
    chicken.setDynamicProperty(COOP_SLOT_PROPERTY_ID, 0)
    chicken.triggerEvent('oc:go_outing')
    block.getComponent('minecraft:dynamic_properties')?.set(COOP_STATE_PROPERTY_ID, JSON.stringify({ v: 2, s: [{ k: 'stone', e: 300, o: chicken.id, b: 999999999 }, { k: 'coal', e: 200, l: 999999999 }] }))
    return chicken
}

const isFreed = (chicken: Entity): boolean => homeOf(chicken) === undefined && chicken.isValid && chicken.getDynamicProperty(COOP_SLOT_PROPERTY_ID) === undefined

export const checkOldSave = async (context: CoopContext): Promise<void> => {
    const { report, room } = context
    await reset(context)
    const block = placeCoop(room.block(2, 3))
    house(block, 1, { kind: 'coal', name: 'Kept' })
    const chicken = saveOldWalk(block, 'Old')
    const kept = slotsOf(block)
    report.check('coop: a slot saved with a chicken outside is read as empty, the other one is kept', Object.values(kept[0]).every((value) => value === undefined) && kept[1].kind === 'coal' && kept[1].eggIn === 200, JSON.stringify(kept))
    await system.waitTicks(3)
    coops.adopt(chicken)
    await system.waitTicks(25)
    const { place, ticks } = await enter([block], 'Old')
    report.check('coop: a chicken saved with a fixed coop is free when it loads, and goes into a coop', place?.index === 0 && nameIn(block, 1) === 'Kept' && timesFound([block], 'Old') === 1, `in after ${ticks} ticks, beside ${String(nameIn(block, 1))}`)
}

export const checkUnload = async (context: CoopContext): Promise<void> => {
    const { report, arena } = context
    const { dimension } = arena
    const home = arena.cell(0).location
    const far = { x: home.x + FAR_OFFSET, y: home.y, z: home.z }
    const at = (x: number, y: number, z: number): Vector3 => ({ x: far.x + x, y: far.y + y, z: far.z + z })
    const add = (): void => void dimension.runCommand(`tickingarea add circle ${far.x} ${far.y} ${far.z} 2 ${COOP_AREA}`)
    const drop = (): void => void dimension.runCommand(`tickingarea remove ${COOP_AREA}`)
    const loaded = async (): Promise<Block> => {
        await waitFor(() => dimension.getBlock(far) !== undefined, 400)
        const block = dimension.getBlock(far)
        if (!block) throw new Error('The far chunk never loaded')
        return block
    }
    const reload = async (): Promise<boolean> => {
        drop()
        await waitFor(() => dimension.getBlock(far) === undefined, 600)
        const gone = dimension.getBlock(far) === undefined
        await system.waitTicks(300)
        add()
        await loaded()
        return gone
    }
    const platform = (floor: string, wall: string): void => {
        for (let x = -4; x <= 4; x++)
            for (let z = -4; z <= 4; z++) {
                dimension.getBlock(at(x, -1, z))?.setType(floor)
                if (Math.abs(x) === 4 || Math.abs(z) === 4) for (const y of [0, 1]) dimension.getBlock(at(x, y, z))?.setType(wall)
            }
    }
    add()
    try {
        await loaded()
        platform('minecraft:glass', 'minecraft:glass')
        await system.waitTicks(20)
        const block = placeCoop(await loaded())
        dimension.getBlock(at(1, -1, 0))?.setType(STONE)
        house(block, 0, { kind: 'stone', name: 'Walker' })
        house(block, 1, { kind: 'stone', name: 'Young', baby: true })
        await settle(block, 0, 1)
        const { grownAt } = slotsOf(block)[1]
        await Promise.all([leave(block, 0), leave(block, 1)])
        await system.waitTicks(10)
        const gone = await reload()
        const names = ['Walker', 'Young']
        await waitFor(() => names.every((name) => timesFound([block], name) > 0), 400)
        const counts = names.map((name) => timesFound([block], name)).join()
        report.check('coop: unloaded with both chickens outside and loaded again, each is there once', gone && counts === '1,1', `unloaded ${gone}, found ${counts}`)
        const walker = await enter([block], 'Walker')
        const young = await enter([block], 'Young', 4000)
        const lost = chickenNamed(block, 'Young')
        const after = young.place && slotsOf(block)[young.place.index].grownAt
        report.check(
            'coop: after the unload both go in by themselves, and the chick keeps the time it grows up',
            walker.place !== undefined && young.place !== undefined && grownAt !== undefined && after === grownAt && names.every((name) => timesFound([block], name) === 1),
            `in after ${walker.ticks} and ${walker.ticks + young.ticks} ticks, grows at ${String(grownAt)} and ${String(after)}${lost ? `, outside: ${whereIs(block, lost)}` : ''}`,
        )

        ;[0, 1].forEach((slot) => block.getComponent('minecraft:inventory')?.container?.setItem(slot))
        await system.waitTicks(30)
        saveOldWalk(block, 'Veteran')
        await system.waitTicks(2)
        const again = await reload()
        await waitFor(() => {
            const found = chickenNamed(block, 'Veteran')
            return found === undefined ? placesOf([block], 'Veteran').length > 0 : isFreed(found)
        }, 200)
        const veteran = chickenNamed(block, 'Veteran')
        const free = veteran ? isFreed(veteran) : placesOf([block], 'Veteran').length === 1
        const { place, ticks } = await enter([block], 'Veteran')
        report.check('coop: a chicken of the old rules is freed by the load itself and goes in', again && free && place !== undefined && timesFound([block], 'Veteran') === 1, `unloaded ${again}, freed ${free}, in after ${ticks} ticks, slot ${slotType(block, 0)}`)
        block.setType(AIR)
        await system.waitTicks(5)
        platform(AIR, AIR)
        dimension.getEntities({ location: far, maxDistance: 24, excludeTypes: ['minecraft:player'] }).forEach((entity) => entity.remove())
    } finally {
        drop()
    }
}
