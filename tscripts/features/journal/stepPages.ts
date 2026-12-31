import type { RawMessage } from '@minecraft/server'
import {
    BREEDING_CHAMBER_ID,
    COOP_EXPANSION_ID,
    COOP_ID,
    HATCHER_ID,
    INCUBATOR_ID,
    ITEM_IDS,
    nestId,
    oreChickenId,
    upgradeId,
} from '../../shared/identifiers'
import type { ChickenKind, OreChicken } from '../chickens'
import { blockPicture } from './blockPictures'
import { CRAFTS } from './crafts'
import { eggPicture, itemPicture, pictureOf, rendered, vanillaPicture } from './pictures'
import { parentsOf } from './tree'
import { speedPercent } from '../upgrades'
import type { BookFacts, PageRow, StepId, StepPage } from './types'

const TICKS_PER_SECOND = 20
const SECONDS_PER_MINUTE = 60
const NATURAL_VARIANT = /:(deepslate|lit|nether_gold|infested)_/
const CLOCK = vanillaPicture('minecraft:clock')
const EXAMPLE_BASKET = itemPicture('baskets/coal')
const EXAMPLE_UPGRADE = itemPicture('upgrades/speed_1')

type OtherStep = Exclude<StepId, ChickenKind>
type UpgradeStep = Extract<StepId, `speed_${string}` | `production_${string}`>

const words = (key: string, ...values: readonly RawMessage[]): RawMessage => ({
    translate: `oc.book.${key}`,
    ...(values.length > 0 ? { with: { rawtext: [...values] } } : {}),
})

const number = (value: number): RawMessage => (Number.isInteger(value) ? { text: String(value) } : words('half', { text: String(Math.floor(value)) }))

const percent = (value: number): RawMessage => words('percent', { text: String(Math.round(value)) })

const minutes = (seconds: number): RawMessage => number(seconds / SECONDS_PER_MINUTE)

const span = ([min, max]: readonly [number, number]): RawMessage => words('minutes', minutes(min), minutes(max))

const secondsSpan = ([min, max]: readonly [number, number]): RawMessage => words('seconds_span', number(min), number(max))

const row = (icon: string, label: string, value: RawMessage): PageRow => ({ icon, label: words(`label.${label}`), value })

const chickenName = (kind: ChickenKind): RawMessage => ({ translate: `entity.${oreChickenId(kind)}.name` })

const joined = (names: readonly RawMessage[]): RawMessage => ({
    rawtext: names.flatMap((name, index) => {
        if (index === 0) return [name]
        return index === names.length - 1 ? [{ text: ' ' }, words('or'), { text: ' ' }, name] : [{ text: ', ' }, name]
    }),
})

const originRow = (facts: BookFacts, { kind, conversion }: OreChicken): PageRow => {
    const nest = facts.nests.find((candidate) => candidate.kind === kind)
    if (nest)
        return row(
            rendered(`nest_${kind}`),
            'origin',
            words(`origin.${nest.dimension ?? 'any'}`, { translate: `tile.${nestId(kind)}.name` }, span(facts.nestRules.arriveSeconds)),
        )
    const parents = parentsOf(facts, kind).map(chickenName)
    if (conversion) return row(vanillaPicture(conversion.item), 'origin', words('origin.template', ...parents))
    const chance = facts.recipes.find(({ result }) => result === kind)?.chance ?? 0
    return row(rendered('breeding_chamber'), 'origin', words('origin.cross', ...parents, percent(chance * 100)))
}

const chickenPage = (facts: BookFacts, chicken: OreChicken): StepPage => {
    const { kind, favouriteBlocks, feedItems, product, sterile } = chicken
    const [fastest, slowest] = facts.coopTimes.eggSeconds
    const { wildSpeed } = facts.nestRules
    const laying = secondsSpan([fastest, slowest])
    const nestLaying = secondsSpan([fastest / wildSpeed, slowest / wildSpeed])
    const wild = facts.nests.some((nest) => nest.kind === kind)
    const favourites = favouriteBlocks.filter((id) => !NATURAL_VARIANT.test(id)).map(facts.nameOf)
    const food = facts.nameOf(feedItems[0])
    return {
        name: chickenName(kind),
        text: words(`text.${kind}`),
        rows: [
            originRow(facts, chicken),
            row(CLOCK, 'laying', wild ? words('laying.wild', laying, nestLaying) : laying),
            row(vanillaPicture(favouriteBlocks[0]), 'favourite', wild ? words('favourite.wild', joined(favourites)) : words('favourite', joined(favourites))),
            row(vanillaPicture(feedItems[0]), 'food', sterile ? words('food.chick', food) : food),
        ],
        product: {
            label: words('label.chance', percent(facts.hatcher.itemOdds.chance * 100)),
            egg: eggPicture(kind),
            item: pictureOf(product.item, facts.chickens, facts.upgrades),
            amount: product.amount,
            text: words(`product.${kind}`, number(product.amount)),
        },
    }
}

const upgradePage = (facts: BookFacts, family: 'speed' | 'production', level: number): Omit<StepPage, 'craft'> => {
    const id = upgradeId(family, level)
    const value = family === 'speed' ? speedPercent(level) : (facts.upgrades.find((upgrade) => upgrade.id === id)?.value ?? 0)
    return {
        name: { translate: `item.${id}` },
        text: words(`text.${family}`),
        rows: [
            row(rendered('hatcher'), 'where', words(`${family}.where`)),
            row(family === 'speed' ? CLOCK : eggPicture('coal'), 'effect', words(`${family}.effect`, percent(value))),
            row(itemPicture(`upgrades/${family}_${level}`), 'repeated', words(`${family}.repeated`)),
        ],
    }
}

const machineName = (id: string): RawMessage => ({ translate: `tile.${id}.name` })

const upgradeRow = (machine: string): PageRow => row(EXAMPLE_UPGRADE, 'upgrades', words(`${machine}.upgrades`))

const timeRow = (machine: string, amount: number): PageRow => row(CLOCK, 'time', words(`${machine}.time`, number(amount)))

const OTHER_PAGES: Readonly<Record<Exclude<OtherStep, UpgradeStep>, (facts: BookFacts) => Omit<StepPage, 'craft'>>> = {
    guide: () => ({
        name: { translate: 'oc.journal.name.journal' },
        text: words('text.guide'),
        rows: [
            row(itemPicture('books/guide_book'), 'use', words('guide.use')),
            row(rendered('coal'), 'chickens', words('guide.chickens')),
            row(rendered('hatcher'), 'machines', words('guide.machines')),
        ],
    }),
    nest: ({ nestRules, favouriteReach }) => ({
        name: words('name.nest'),
        text: words('text.nest'),
        rows: [
            row(CLOCK, 'wait', words('nest.wait', span(nestRules.arriveSeconds))),
            row(vanillaPicture('minecraft:wheat_seeds'), 'seeds', words('nest.seeds', number(nestRules.seedSeconds))),
            row(eggPicture('wood'), 'eggs', words('nest.eggs', number(nestRules.maxEggs), number(favouriteReach))),
            row(vanillaPicture('minecraft:magma'), 'place', words('nest.place')),
        ],
    }),
    basket: () => ({
        name: { translate: `item.${ITEM_IDS.basket}` },
        text: words('text.basket', number(CRAFTS.basket.amount)),
        rows: [
            row(EXAMPLE_BASKET, 'catch', words('basket.catch')),
            row(blockPicture('planks'), 'release', words('basket.release')),
            row(rendered('incubator'), 'in_machines', words('basket.machines')),
        ],
    }),
    hatcher: ({ hatcher }) => ({
        name: machineName(HATCHER_ID),
        text: words('text.hatcher', percent(hatcher.itemOdds.chance * 100), number(hatcher.itemOdds.guarantee)),
        rows: [
            timeRow('hatcher', hatcher.cycleTicks / TICKS_PER_SECOND),
            row(itemPicture('ingredients/eggshell'), 'eggshell', words('hatcher.eggshell', percent(hatcher.shellChance * 100))),
            upgradeRow('hatcher'),
            row(blockPicture('chest'), 'output', words('hatcher.output')),
        ],
    }),
    coop: ({ coop, coopTimes }) => ({
        name: machineName(COOP_ID),
        text: words('text.coop', number(coop.slots.chickens.length), number(coop.slots.upgrades.length)),
        rows: [
            row(EXAMPLE_BASKET, 'chickens', words('coop.chickens')),
            row(eggPicture('coal'), 'eggs', words('coop.eggs', secondsSpan(coopTimes.eggSeconds))),
            row(blockPicture('coal_ore'), 'favourite', words('coop.favourite')),
            row(rendered('hatcher'), 'output', words('coop.output')),
        ],
    }),
    coop_expansion: ({ expandedCoop: { slots } }) => ({
        name: machineName(COOP_EXPANSION_ID),
        text: words('text.coop_expansion'),
        rows: [row(rendered('coop'), 'use', words('coop_expansion.use')), row(rendered('coal'), 'effect', words('coop_expansion.effect', number(slots.chickens.length), number(slots.upgrades.length)))],
    }),
    incubator: ({ incubator }) => ({
        name: machineName(INCUBATOR_ID),
        text: words('text.incubator'),
        rows: [
            timeRow('incubator', incubator.cycleTicks / TICKS_PER_SECOND / SECONDS_PER_MINUTE),
            row(EXAMPLE_BASKET, 'input', words('incubator.input')),
            upgradeRow('incubator'),
            row(blockPicture('chest'), 'output', words('incubator.output')),
        ],
    }),
    breeding_chamber: ({ chamber, recipes: [{ guarantee }] }) => ({
        name: machineName(BREEDING_CHAMBER_ID),
        text: words('text.breeding_chamber', number(guarantee)),
        rows: [
            timeRow('breeding_chamber', chamber.cycleTicks / TICKS_PER_SECOND / SECONDS_PER_MINUTE),
            row(itemPicture('baskets/empty'), 'input', words('breeding_chamber.input', number(chamber.feedPerChick))),
            upgradeRow('breeding_chamber'),
            row(rendered('incubator'), 'output', words('breeding_chamber.output')),
        ],
    }),
    simulator: () => ({
        name: { translate: `item.${upgradeId('simulator')}` },
        text: words('text.simulator'),
        rows: [
            row(rendered('coop'), 'where', machineName(COOP_ID)),
            row(blockPicture('coal_ore'), 'favourite', words('simulator.favourite')),
            row(CLOCK, 'weather', words('simulator.weather')),
        ],
    }),
}

const UPGRADE_STEPS: Readonly<Record<UpgradeStep, readonly ['speed' | 'production', number]>> = {
    speed_1: ['speed', 1],
    speed_2: ['speed', 2],
    speed_3: ['speed', 3],
    production_1: ['production', 1],
    production_2: ['production', 2],
    production_3: ['production', 3],
}

const isUpgradeStep = (id: StepId): id is UpgradeStep => id in UPGRADE_STEPS

const otherPage = (facts: BookFacts, id: OtherStep): StepPage => ({
    ...(isUpgradeStep(id) ? upgradePage(facts, ...UPGRADE_STEPS[id]) : OTHER_PAGES[id](facts)),
    craft: CRAFTS[id],
})

const isOtherStep = (id: StepId): id is OtherStep => id in CRAFTS

export const stepPage = (facts: BookFacts, id: StepId): StepPage | undefined => {
    if (isOtherStep(id)) return otherPage(facts, id)
    const chicken = facts.chickens.find(({ kind }) => kind === id)
    return chicken && chickenPage(facts, chicken)
}
