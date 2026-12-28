import { advanceWork } from '../../core/machines'
import { EGGSHELL_ID } from '../../shared/identifiers'
import { HATCHER } from './catalog'
import { deposit } from './stacks'
import type { HatchResult, HatchRoll, HatchSupply, MachineState, Stack } from './types'

const SHELL_MAX_AMOUNT = 64

const drawRoll = ({ amount }: Stack, production: number, random: () => number): HatchRoll => {
    const shell = random() < HATCHER.shellChance
    let extra = 0
    for (let item = 0; production > 0 && item < amount; item++) if (random() < production / 100) extra++
    return { shell, extra }
}

const SHELL: Stack = { typeId: EGGSHELL_ID, amount: 1, maxAmount: SHELL_MAX_AMOUNT }

type Outputs = readonly (Stack | undefined)[]

const store = (outputs: Outputs, { shell, extra }: HatchRoll, product: Stack): Outputs | undefined => {
    const stored = deposit(outputs, [{ ...product, amount: product.amount + Math.min(extra, product.amount) }])
    return stored && shell ? (deposit(stored, [SHELL]) ?? stored) : stored
}

export const hatch = (previous: MachineState, supply: HatchSupply, now: number, random: () => number = Math.random): HatchResult => {
    const { eggs, product, upgrade, production } = supply
    let roll = previous.roll
    let outputs = supply.outputs
    const { state, done, ticksToNext } = advanceWork(previous, { cycles: eggs, upgrade }, now, HATCHER, () => {
        roll ??= drawRoll(product, production, random)
        const next = store(outputs, roll, product)
        if (!next) return false
        outputs = next
        roll = undefined
        return true
    })

    return { state: { ...state, roll }, eggsUsed: done, outputs, ticksToNext }
}
