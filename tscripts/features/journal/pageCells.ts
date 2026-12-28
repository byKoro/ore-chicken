export const PAGE_ROWS = 4
export const CRAFT_SLOTS = 9
export const NEXT_STEPS = 5
export const NEST_KINDS = 8

const ROWS = 4
const GRID = ROWS + PAGE_ROWS
const RESULT = GRID + CRAFT_SLOTS
const NEXT = RESULT + 6

export const PAGE_CELLS = {
    back: 0,
    picture: 1,
    frame: 2,
    stage: 3,
    rows: ROWS,
    grid: GRID,
    result: RESULT,
    sideLabel: RESULT + 1,
    egg: RESULT + 2,
    product: RESULT + 3,
    productText: RESULT + 4,
    footLabel: RESULT + 5,
    next: NEXT,
    nextIcons: NEXT + NEXT_STEPS,
    kinds: NEXT + 2 * NEXT_STEPS,
} as const

export const PAGE_BUTTONS = PAGE_CELLS.kinds + NEST_KINDS
