import type { RawMessage } from '@minecraft/server'
import { ITEM_IDS } from '../../shared/identifiers'
import { MARKS } from './marks'
import { NEST_KINDS, NEXT_STEPS, PAGE_BUTTONS, PAGE_CELLS } from './pageCells'
import { bookPicture, lockedPicture, pictureOf, rendered, stepPicture } from './pictures'
import { stepPage } from './stepPages'
import { bookSteps, stepsAfter, stepStates } from './steps'
import type { BookButton, BookFacts, BookScreen, BookStep, PageRow, StepId, StepPage, StepProgress, StepState, Target } from './types'

const MAP: Target = { screen: 'map' }
const SHOWN = '§r'
const GREY = '§7'

type Cell = readonly [index: number, button: BookButton]

const bookTitle = (mark: string): RawMessage => ({ rawtext: [{ text: mark }, { translate: `item.${ITEM_IDS.journal}` }] })

const FRAME_ENDS: Readonly<Record<StepState, string>> = { locked: '_locked', unlocked: '_closed', opened: '' }

const frameOf = ({ kind }: BookStep, state: StepState): string => bookPicture(`map/${kind === 'machine' ? 'frame_machine' : 'frame'}${FRAME_ENDS[state]}`)

export const mapScreen = (facts: BookFacts, progress: StepProgress): BookScreen => {
    const steps = bookSteps(facts)
    const states = stepStates(facts, progress)
    const stateOf = ({ id }: BookStep): StepState => states.get(id) ?? 'locked'
    return {
        title: bookTitle(MARKS.map),
        buttons: [
            ...steps.map((step): BookButton => {
                const state = stateOf(step)
                return { text: { text: SHOWN }, icon: frameOf(step, state), target: state === 'locked' ? MAP : { screen: 'step', id: step.id } }
            }),
            ...steps.map((step): BookButton => ({ text: { text: SHOWN }, icon: stateOf(step) === 'locked' ? lockedPicture(step) : stepPicture(step), target: MAP })),
        ],
    }
}

const amountText = (amount: number): RawMessage => ({ text: amount > 1 ? `${SHOWN}${amount}` : SHOWN })

const rowText = ({ label, value }: PageRow): RawMessage => ({ rawtext: [{ text: GREY }, label, { text: '§r\n' }, value] })

const craftCells = (facts: BookFacts, step: BookStep, { craft }: StepPage, here: Target): readonly Cell[] => {
    if (!craft) return []
    return [
        [PAGE_CELLS.sideLabel, { text: { translate: 'oc.journal.recipe' }, target: here }],
        ...craft.grid.map((id, slot): Cell => [
            PAGE_CELLS.grid + slot,
            { text: { text: SHOWN }, ...(id ? { icon: pictureOf(id, facts.chickens, facts.upgrades) } : {}), target: here },
        ]),
        [PAGE_CELLS.result, { text: amountText(craft.amount), icon: stepPicture(step), target: here }],
    ]
}

const productCells = ({ product }: StepPage, here: Target): readonly Cell[] => {
    if (!product) return []
    const { egg, item, amount, text } = product
    return [
        [PAGE_CELLS.sideLabel, { text: { translate: 'oc.book.label.in_hatcher' }, target: here }],
        [PAGE_CELLS.egg, { text: { text: SHOWN }, icon: egg, target: here }],
        [PAGE_CELLS.product, { text: amountText(amount), icon: item, target: here }],
        [PAGE_CELLS.productText, { text, target: here }],
    ]
}

const kindCells = ({ nests }: BookFacts, here: Target): readonly Cell[] => [
    [PAGE_CELLS.footLabel, { text: { translate: 'oc.book.label.kinds' }, target: here }],
    ...nests.slice(0, NEST_KINDS).map(({ kind }, index): Cell => [PAGE_CELLS.kinds + index, { text: { text: SHOWN }, icon: rendered(`nest_${kind}`), target: here }]),
]

const nextCells = (facts: BookFacts, id: StepId, progress: StepProgress, here: Target): readonly Cell[] => {
    const next = stepsAfter(facts, id).slice(0, NEXT_STEPS)
    if (next.length === 0) return []
    const states = stepStates(facts, progress)
    return [
        [PAGE_CELLS.footLabel, { text: { translate: 'oc.book.label.next' }, target: here }],
        ...next.flatMap((step, index): readonly Cell[] => {
            const state = states.get(step.id) ?? 'locked'
            const locked = state === 'locked'
            const target: Target = locked ? here : { screen: 'step', id: step.id }
            return [
                [PAGE_CELLS.next + index, { text: { text: SHOWN }, icon: frameOf(step, state), target }],
                [PAGE_CELLS.nextIcons + index, { text: { text: locked ? MARKS.unknown : SHOWN }, icon: locked ? lockedPicture(step) : stepPicture(step), target }],
            ]
        }),
    ]
}

const pageCells = (facts: BookFacts, step: BookStep, page: StepPage, progress: StepProgress): readonly Cell[] => {
    const here: Target = { screen: 'step', id: step.id }
    return [
        [PAGE_CELLS.back, { text: { translate: 'oc.journal.back' }, target: MAP }],
        [PAGE_CELLS.picture, { text: page.name, icon: stepPicture(step), target: here }],
        [PAGE_CELLS.frame, { text: { text: SHOWN }, icon: bookPicture(step.kind === 'machine' ? 'map/page_frame_machine' : 'map/page_frame'), target: here }],
        [PAGE_CELLS.stage, { text: { text: SHOWN }, icon: bookPicture(`map/stage_${step.stage}`), target: here }],
        ...page.rows.map((row, index): Cell => [PAGE_CELLS.rows + index, { text: rowText(row), icon: row.icon, target: here }]),
        ...craftCells(facts, step, page, here),
        ...productCells(page, here),
        ...(step.id === 'nest' ? kindCells(facts, here) : nextCells(facts, step.id, progress, here)),
    ]
}

export const stepScreen = (facts: BookFacts, id: StepId, progress: StepProgress): BookScreen => {
    const step = bookSteps(facts).find((candidate) => candidate.id === id)
    const page = stepPage(facts, id)
    if (!step || !page) return mapScreen(facts, progress)
    const cells = new Map(pageCells(facts, step, page, progress))
    const empty: BookButton = { text: { text: '' }, target: { screen: 'step', id } }
    return { title: bookTitle(MARKS[`step_${progress.pageSize}`]), body: page.text, buttons: Array.from({ length: PAGE_BUTTONS }, (_, index) => cells.get(index) ?? empty) }
}
