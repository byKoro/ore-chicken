import { ItemStack, type Player } from '@minecraft/server'
import { asleepChickenId, asleepChickId, ITEM_IDS, nestChickenId, nestChickId, STATUE_STAGES, statueId } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { giveItems } from './SelfTestHand'
import type { SelfTestRecorder } from './types'

const OBSERVATIONS: Readonly<Record<string, string>> = {
    netherite: 'use a netherite template on two adult diamond chickens: both turn into netherite and neither shows love hearts',
    'ore block': 'use a gold block on a vanilla chicken: nothing happens to it',
    breeding: 'feed two adult gold chickens a gold ingot each: a gold baby is born',
    'copper chicken': 'in survival, honeycomb waxes a copper chicken; the axe removes the wax, then one stage per use',
    'cross-breeding': 'feed stone and wood chickens wheat seeds: sometimes a coal chick is born',
    'basket button': 'on touch, hold a basket and look at an ore chicken: the button says Catch',
    'basket hold': 'in survival, hold one basket, catch a chicken and keep holding use: the chicken must stay in the basket',
    'basket feel': 'catch: the chicken vanishes and its head pops out of the hay in your hand; release: it hops out facing you; sounds, no particles, no basket on the ground',
    'basket item': 'the filled basket shows its name, its icon and a grey line with its age in your language',
    chickens: 'spawn every ore egg: texture, wings and step animation look right, adult and baby',
    'statue facing': 'place a statue from four sides: it faces you; an empty hand changes the pose',
    'statue wax': 'wax a statue, break it and place it within 10 seconds: an axe must still remove wax first',
    'guide book': 'use the book: Chickens, Machines and Items open, pictures are sharp, Back returns, texts in your language',
    recipe: 'in survival, picking up wheat unlocks the recipe: 4 baskets',
}

const kitItems = (): ItemStack[] => [
    new ItemStack(ITEM_IDS.basket, 16),
    new ItemStack(ITEM_IDS.journal),
    new ItemStack('minecraft:wheat', 16),
    new ItemStack('minecraft:stick', 16),
    new ItemStack('minecraft:honeycomb', 16),
    new ItemStack('minecraft:iron_axe'),
    new ItemStack('minecraft:chicken_spawn_egg', 16),
    new ItemStack('minecraft:gold_block', 8),
    new ItemStack('minecraft:gold_ingot', 16),
    new ItemStack('minecraft:wheat_seeds', 64),
    ...STATUE_STAGES.map((stage) => new ItemStack(statueId(stage), 4)),
    ...[...ORE_CHICKENS_BY_ID.values()].flatMap(({ conversion }) => (conversion ? [new ItemStack(conversion.item, 8)] : [])),
    ...[...ORE_CHICKENS_BY_ID.keys()].map((id) => new ItemStack(`${id}_spawn_egg`, 8)),
]

export const giveKit = (player: Player, report: SelfTestRecorder): void => {
    const dropped = giveItems(player, kitItems())
    report.info('kit', dropped === 0 ? 'items added' : `items added, ${dropped} stacks dropped at your feet`)
    Object.entries(OBSERVATIONS).forEach(([name, detail]) => report.observe(name, detail))
}

const giveCoopPictures = (player: Player, name: string, idOf: (kind: string) => string): void => {
    const dropped = giveItems(player, [...ORE_CHICKENS_BY_ID.values()].map(({ kind }) => new ItemStack(idOf(kind))))
    player.sendMessage(dropped === 0 ? `All ${name} pictures of the coop screen are in your inventory` : `${dropped} ${name} pictures did not fit and lie at your feet`)
}

export const givePictures = (player: Player): void => giveCoopPictures(player, 'chicken', nestChickenId)

export const giveChickPictures = (player: Player): void => giveCoopPictures(player, 'chick', nestChickId)

export const giveAsleepPictures = (player: Player): void => giveCoopPictures(player, 'sleeping chicken', asleepChickenId)

export const giveAsleepChickPictures = (player: Player): void => giveCoopPictures(player, 'sleeping chick', asleepChickId)
