import { advanceWork } from '../../core/machines'
import { successes } from '../../shared/chance'
import { isHit, nextDraw } from '../../shared/GuaranteedDraw'
import { EGGSHELL_ID } from '../../shared/identifiers'
import { HATCHER } from './catalog'
import { deposit } from './stacks'
import type { HatchResult, HatchRoll, HatchSupply, MachineState, Stack } from './types'

const SHELL_MAX_AMOUNT = 64
const SURE_EXTRA_PERCENT = 100
const MAX_EXTRAS_PER_ITEM = 2

const extraPercent = (production: number): number => production + Math.max(0, production - SURE_EXTRA_PERCENT)

const drawRoll = ({ amount }: Stack, production: number, random: () => number): HatchRoll => ({
    shell: random() < HATCHER.shellChance,
    extra: successes(amount, extraPercent(production), random),
})

const SHELL: Stack = { typeId: EGGSHELL_ID, amount: 1, maxAmount: SHELL_MAX_AMOUNT }

type Outputs = readonly (Stack | undefined)[]

const store = (outputs: Outputs, { shell, extra }: HatchRoll, product: Stack | undefined): Outputs | undefined => {
    const items = product ? [{ ...product, amount: product.amount + Math.min(extra, product.amount * MAX_EXTRAS_PER_ITEM) }] : []
    const stored = deposit(outputs, items)
    return stored && shell ? (deposit(stored, [SHELL]) ?? stored) : stored
}

export const hatch = (previous: MachineState, supply: HatchSupply, now: number, random: () => number = Math.random): HatchResult => {
    const { eggs, product, upgrade, bonus, production } = supply
    let roll = previous.roll
    let { outputs, draw } = supply
    const { state, done, ticksToNext } = advanceWork(previous, { cycles: eggs, upgrade, bonus }, now, HATCHER, () => {
        roll ??= drawRoll(product, production, random)
        const next = store(outputs, roll, isHit(draw, HATCHER.itemOdds) ? product : undefined)
        if (!next) return false
        outputs = next
        roll = undefined
        draw = nextDraw(draw, HATCHER.itemOdds, random)
        return true
    })

    return { state: { ...state, roll }, eggsUsed: done, draw, outputs, ticksToNext }
}
