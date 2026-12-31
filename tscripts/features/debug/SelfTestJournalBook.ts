import { ItemStack, system, type Player } from '@minecraft/server'
import { uiManager } from '@minecraft/server-ui'
import { COOP_ID, ITEM_IDS, OPENED_STEPS_PROPERTY_ID, REACHED_STEPS_PROPERTY_ID } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import {
    bookFacts,
    bookSteps,
    BUSY_ATTEMPTS,
    guideBook,
    Journal,
    MARKS,
    openedSteps,
    PAGE_BUTTONS,
    PAGE_CELLS,
    presentForm,
    reachedSteps,
    screenFor,
    type BookScreen,
    type Choice,
    stepStates,
    type StepId,
    type StepProgress,
    type Target,
    learnBlockNumbers,
} from '../journal'
import { drawnButton } from '../journal/drawnIcons'
import { ownBlock } from '../journal/ownBlocks'
import { resetBook } from './SelfTestReset'
import { withTestHand } from './SelfTestHand'
import { askHelper } from './SelfTestHelper'
import { inventory, joinSecond } from './SelfTestJournalRig'
import type { SelfTestContext, SelfTestRecorder } from './types'

const STEPS_ON_MAP = 38
const SHOW_TICKS = 3
const EVENT_TICKS = 5
const BUSY_TEST = 3
const NO_STEP: ReadonlySet<StepId> = new Set()
const EVERY_STEP: ReadonlySet<StepId> = new Set(bookSteps(bookFacts).map(({ id }) => id))
const START: StepProgress = { reached: NO_STEP, opened: NO_STEP, pageSize: 'large' }
const UNREAD: StepProgress = { reached: EVERY_STEP, opened: NO_STEP, pageSize: 'large' }
const FINISHED: StepProgress = { reached: EVERY_STEP, opened: EVERY_STEP, pageSize: 'large' }

const checkNames = (report: SelfTestRecorder): void => {
    const names = [...ORE_CHICKENS_BY_ID.values()]
        .flatMap(({ feedItems, favouriteBlocks, product, conversion }) => [feedItems[0], favouriteBlocks[0], product.item, ...(conversion ? [conversion.item] : [])])
    const unnamed = [...new Set(names.filter((id) => bookFacts.nameOf(id).translate === undefined))]
    report.check('journal: every food, block and product has a game name', unnamed.length === 0, unnamed.join(' ') || `${names.length} names`)
    report.info('journal: sample names', JSON.stringify(['minecraft:coal', 'minecraft:coal_ore', 'minecraft:magma'].map(bookFacts.nameOf)))
}

const allScreens = (): BookScreen[] => {
    const steps: readonly Target[] = [{ screen: 'map' }, ...[...EVERY_STEP].map((id): Target => ({ screen: 'step', id }))]
    return [START, UNREAD, FINISHED].flatMap((progress) => steps.map((target) => screenFor(bookFacts, target, progress)))
}

const checkForms = async (player: Player, report: SelfTestRecorder): Promise<void> => {
    const problems: string[] = []
    const screens = allScreens()
    for (const screen of screens) {
        const shown = presentForm(player, screen).then(
            () => undefined,
            (error: unknown) => problems.push(`${JSON.stringify(screen.title)}: ${String(error)}`),
        )
        await Promise.race([shown, system.waitTicks(SHOW_TICKS)])
        uiManager.closeAllForms(player)
    }
    report.check('journal: the game accepts every form', problems.length === 0, problems.slice(0, 3).join('; ') || `${screens.length} forms`)
}

interface Reading {
    readonly screens: BookScreen[]
}

const scripted = (choices: readonly Choice[]): Reading => {
    const screens: BookScreen[] = []
    guideBook.present = (_, screen) => {
        screens.push(screen)
        return Promise.resolve(choices[screens.length - 1] ?? 'closed')
    }
    return { screens }
}

const framesOf = ({ buttons }: BookScreen, frame: string): number => buttons.filter(({ icon }) => icon?.endsWith(`/frames/${frame}`)).length

const stateOf = (id: StepId, ...reached: readonly StepId[]): string => stepStates(bookFacts, { reached: new Set(reached), opened: EVERY_STEP, pageSize: 'large' }).get(id) ?? 'none'

const readOnce = async (player: Player): Promise<readonly BookScreen[]> => {
    const { screens } = scripted([])
    await guideBook.open(player)
    return screens
}

const checkUnlocking = async (player: Player, report: SelfTestRecorder): Promise<void> => {
    const states = [stateOf('nest'), stateOf('basket'), stateOf('coal', 'wood'), stateOf('coal', 'wood', 'stone'), stateOf('incubator', 'hatcher'), stateOf('incubator', 'coop'), stateOf('magma'), stateOf('magma', 'nest')]
    report.check(
        'journal: a step unlocks when every earlier step was reached',
        states.join() === 'opened,locked,locked,opened,locked,opened,locked,opened',
        states.join(),
    )
    report.check('journal: reaching a step also counts the ones before it', stateOf('hatcher', 'coop') === 'opened' && stateOf('basket', 'coal') === 'opened', stateOf('hatcher', 'coop'))

    player.setDynamicProperty(REACHED_STEPS_PROPERTY_ID, undefined)
    const container = inventory(player)
    const slot = container.firstEmptySlot()
    if (slot === undefined) throw new Error('The inventory is full')
    container.setItem(slot, new ItemStack(COOP_ID))
    await system.waitTicks(EVENT_TICKS)
    container.setItem(slot, undefined)
    const taken = reachedSteps(player).all().has('coop')
    report.check('journal: getting an item reaches its step', taken, String(player.getDynamicProperty(REACHED_STEPS_PROPERTY_ID)))
    player.setDynamicProperty(REACHED_STEPS_PROPERTY_ID, undefined)
    scripted([])
    await guideBook.open(player)
    report.check('journal: opening the book counts what the player carries', reachedSteps(player).all().has('guide'), String(player.getDynamicProperty(REACHED_STEPS_PROPERTY_ID)))

    new Journal(player).discover('coal')
    openedSteps(player).add(['guide'])
    resetBook(player)
    const [first] = await readOnce(player)
    const visible = first.buttons.length / 2 - framesOf(first, 'frame_locked') - framesOf(first, 'frame_machine_locked')
    const grey = framesOf(first, 'frame_closed')
    report.check('journal: a reset leaves only the guide and the nest, whatever the player carries', visible === 2 && grey === 2, `${visible} visible, ${grey} grey`)
}

const checkSteps = async (player: Player, report: SelfTestRecorder): Promise<void> => {
    const ids = bookSteps(bookFacts).map(({ id }) => id)
    const [start, closed, opened] = [START, UNREAD, FINISHED].map((progress) => screenFor(bookFacts, { screen: 'map' }, progress))
    const hidden = framesOf(start, 'frame_locked') + framesOf(start, 'frame_machine_locked')
    const grey = framesOf(closed, 'frame_closed') + framesOf(closed, 'frame_machine_closed')
    const orange = framesOf(opened, 'frame') + framesOf(opened, 'frame_machine')
    report.check(
        'journal: steps are a question mark, then grey, then orange once opened',
        hidden === ids.length - 2 && grey === ids.length && orange === ids.length,
        `${hidden} hidden, ${grey} grey, ${orange} orange`,
    )
    const pages = ids.map((id) => screenFor(bookFacts, { screen: 'step', id }, UNREAD))
    report.check(
        'journal: every step opens its own page',
        pages.every(({ buttons }) => buttons.length === PAGE_BUTTONS && buttons[PAGE_CELLS.back].target.screen === 'map'),
        `${pages.length} pages`,
    )
    const icons = [screenFor(bookFacts, { screen: 'map' }, FINISHED), ...pages].flatMap(({ buttons }) => buttons.flatMap(({ icon }) => icon ?? []))
    const own = [...new Set(icons.filter((icon) => ownBlock(icon)))]
    const began = Date.now()
    learnBlockNumbers()
    const took = Date.now() - began
    const numbers = new Set(own.map((icon) => drawnButton({ text: { text: '' }, icon, target: { screen: 'map' } }).icon).filter((icon) => icon && /^\d+$/.test(icon)))
    report.check('journal: every block of ours has its own number', own.length > 0 && numbers.size === own.length, `${numbers.size} of ${own.length}, numbered in ${took} ms`)

    const hatcher = ids.indexOf('hatcher')
    await checkUnlocking(player, report)
    player.setDynamicProperty(OPENED_STEPS_PROPERTY_ID, undefined)
    reachedSteps(player).add(['hatcher'])
    const path = scripted([hatcher, PAGE_CELLS.next, PAGE_CELLS.back])
    await guideBook.open(player)
    const [, , coop, map] = path.screens
    const saved = [...openedSteps(player).all()].sort().join()
    report.check('journal: a step, the way it opens and Back lead where they say', path.screens.length === 4 && coop.buttons.length === PAGE_BUTTONS && map.buttons.length === 2 * ids.length, `${path.screens.length} screens`)
    report.check('journal: opened steps are saved and turn orange', saved === 'coop,hatcher' && framesOf(map, 'frame_machine') === 2, saved)
}

const checkNavigation = async (player: Player, report: SelfTestRecorder): Promise<void> => {
    const start = scripted([])
    await guideBook.open(player)
    report.check(
        'journal: the book opens on the map alone',
        start.screens.length === 1 && start.screens[0].buttons.length === 2 * STEPS_ON_MAP && JSON.stringify(start.screens[0].title).includes(MARKS.map),
        `${start.screens.length} screens, ${start.screens[0].buttons.length} buttons`,
    )

    const busy = scripted(Array.from({ length: BUSY_TEST }, (): Choice => 'busy'))
    const askedAt = system.currentTick
    await guideBook.open(player)
    report.check('journal: a busy player is asked again', busy.screens.length === BUSY_TEST + 1, `${busy.screens.length} shows in ${system.currentTick - askedAt} ticks`)
    const always = scripted(Array.from({ length: BUSY_ATTEMPTS * 2 }, (): Choice => 'busy'))
    await guideBook.open(player)
    report.check('journal: retrying stops', always.screens.length === BUSY_ATTEMPTS, `${always.screens.length} shows`)

    let answer: (choice: Choice) => void = () => undefined
    let shows = 0
    guideBook.present = () => {
        shows++
        return new Promise<Choice>((resolve) => (answer = resolve))
    }
    const first = guideBook.open(player)
    await guideBook.open(player)
    report.check('journal: a second use while the book is open does nothing', shows === 1, `${shows} shows`)
    answer('closed')
    await first
    const after = scripted([])
    await guideBook.open(player)
    report.check('journal: it opens again after closing', after.screens.length === 1, `${after.screens.length} shows`)

    guideBook.present = () => Promise.reject(new Error('broken'))
    const failure = await guideBook.open(player).then(
        () => 'swallowed',
        () => 'raised',
    )
    report.check('journal: an unexpected form error is not hidden', failure === 'raised', failure)
}

const checkLeaving = async (player: Player, report: SelfTestRecorder): Promise<void> => {
    const second = await joinSecond(player)
    if (!second) {
        report.info('journal: leaving with the book open', 'no simulated player helper')
        return
    }
    guideBook.present = async () => {
        await askHelper(player, 'leave')
        await system.waitTicks(5)
        throw new Error('the player left')
    }
    const outcome = await guideBook.open(second).then(
        () => 'quiet',
        () => 'raised',
    )
    report.check('journal: leaving with the book open raises nothing', outcome === 'quiet' && !second.isValid, `${outcome}, still here ${second.isValid}`)
    const back = await joinSecond(player)
    const reading = scripted([])
    if (back) await guideBook.open(back)
    report.check('journal: after coming back the book opens', reading.screens.length === 1, `${reading.screens.length} shows`)
    await askHelper(player, 'leave')
}

const checkRealUse = async ({ player, report }: SelfTestContext): Promise<void> => {
    await withTestHand(player, player.getGameMode(), async (hand) => {
        const reading = scripted([])
        hand.hold(new ItemStack(ITEM_IDS.journal))
        const { x, y, z } = player.location
        const used = await askHelper(player, 'use', { slot: player.selectedSlotIndex, block: { x: Math.floor(x) + 1, y: Math.floor(y) - 1, z: Math.floor(z) } })
        await system.waitTicks(5)
        if (used && reading.screens.length > 0) report.check('journal: using the item opens the book', reading.screens.length === 1, `${reading.screens.length} shows`)
        else report.info('journal: real use', `the simulated player raised no item use (${used}): use the book in game`)
    })
}

export const checkBook = async (context: SelfTestContext): Promise<void> => {
    const { player, report } = context
    checkNames(report)
    await checkForms(player, report)
    const original = guideBook.present
    try {
        await checkSteps(player, report)
        await checkNavigation(player, report)
        await checkLeaving(player, report)
        await checkRealUse(context)
    } finally {
        guideBook.present = original
    }
}
