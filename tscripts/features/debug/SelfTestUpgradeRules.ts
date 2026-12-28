import { workedTicks } from '../../core/machines'
import { laidEggs } from '../coop'
import { decodeMachineState, hatch, HATCHER, type MachineState, type Stack } from '../machines'
import { effectsOf, UPGRADES, type UpgradeEffect } from '../upgrades'
import { checkAll } from './SelfTestChecks'
import type { CoopContext } from './SelfTestCoopContext'

const DRAWS = 4000
const HATCHES = 2000
const BATCH = 500
const HOUR = 72000
const COAL = 'minecraft:coal'
const VALUES: Readonly<Record<UpgradeEffect, readonly number[]>> = {
    speed: [1, 2, 3],
    production: [15, 30, 50],
    simulator: [1],
}

const band = (tries: number, chance: number): readonly [number, number] => {
    const spread = 4 * Math.sqrt(tries * chance * (1 - chance))
    return [Math.floor(tries * chance - spread), Math.ceil(tries * chance + spread)]
}

const inBand = (value: number, tries: number, chance: number): boolean => {
    const [low, high] = band(tries, chance)
    return value >= low && value <= high
}

const checkCatalog = ({ report }: CoopContext): void => {
    const wrong = Object.entries(VALUES).filter(([family, values]) => UPGRADES.filter((upgrade) => upgrade.family === family).map(({ value }) => value).join() !== values.join())
    checkAll(report, 'upgrades: every level has its number', UPGRADES.length, wrong.map(([family]) => family))
    const stacked = UPGRADES.flatMap((first) =>
        UPGRADES.filter((second) => second.family === first.family && first.family !== 'speed' && effectsOf([first.id, second.id])[first.family] !== first.value + second.value).map(
            (second) => `${first.id}+${second.id}`,
        ),
    )
    checkAll(report, 'upgrades: two of the same effect add up', UPGRADES.length, stacked)
}

const checkSpeed = ({ report }: CoopContext): void => {
    const levels = [0, 20, 50, 100, 1900]
    const wrong = levels.filter((upgrade) => workedTicks(200, upgrade) !== 200 + 2 * upgrade)
    checkAll(report, 'upgrades: a speed upgrade adds its percent to the work', levels.length, wrong.map(String))
}

const working = (state: Partial<MachineState>): MachineState => ({ status: 'working', progress: 0, updatedAt: 0, ...state })

const product: Stack = { typeId: COAL, amount: 2, maxAmount: 64 }
const room = (slots: number): undefined[] => Array.from({ length: slots }, () => undefined)

const checkTime = ({ report }: CoopContext): void => {
    const supply = { eggs: 64, product, outputs: room(64), upgrade: 50, production: 0 }
    const changed = hatch(working({ upgrade: 0 }), supply, 100)
    const after = hatch(changed.state, supply, 140)
    report.check(
        'upgrades: a change of speed counts only from then on',
        changed.state.progress === 100 && changed.eggsUsed === 0 && after.state.progress === 160,
        `100 ticks at 1x gave ${changed.state.progress}, 40 more at 1.5x ${after.state.progress}`,
    )
    const long = hatch(working({ upgrade: supply.upgrade }), { ...supply, eggs: 4000, outputs: room(2000) }, 100 * HOUR)
    report.check(
        'upgrades: catch-up uses the speed saved and never more than 2 h',
        long.eggsUsed === (2 * HOUR * 1.5) / HATCHER.cycleTicks,
        `${long.eggsUsed} eggs after 100 h`,
    )
    const old = decodeMachineState('{"v":1,"s":"working","p":50,"b":300,"t":1000,"r":[1,0]}', 1100)
    report.check(
        'upgrades: machine data saved before this part still load',
        old.progress === 50 &&
            old.updatedAt === 1000 &&
            old.roll?.shell === false &&
            old.upgrade === undefined,
        JSON.stringify(old),
    )
}

const hatchMany = (production: number): { readonly eggsUsed: number; readonly outputs: readonly (Stack | undefined)[] } => {
    let outputs: readonly (Stack | undefined)[] = room(600)
    let eggsUsed = 0
    while (eggsUsed < HATCHES) {
        const batch = hatch(working({}), { eggs: BATCH, product, outputs, upgrade: 0, production }, BATCH * HATCHER.cycleTicks)
        outputs = batch.outputs
        eggsUsed += batch.eggsUsed
    }
    return { eggsUsed, outputs }
}

const checkChances = ({ report }: CoopContext): void => {
    for (const percent of [15, 30, 50]) {
        const extra = laidEggs(DRAWS, percent) - DRAWS
        report.check(`upgrades: production ${percent} % on coop eggs`, inBand(extra, DRAWS, percent / 100), `${extra} extra of ${DRAWS}, band ${band(DRAWS, percent / 100).join('-')}`)
        const hatched = hatchMany(percent)
        const items = hatched.outputs.reduce((total, slot) => total + (slot?.typeId === COAL ? slot.amount : 0), 0) - HATCHES * product.amount
        report.check(
            `upgrades: production ${percent} % on every product item of the hatcher`,
            hatched.eggsUsed === HATCHES && inBand(items, HATCHES * product.amount, percent / 100),
            `${items} extra of ${HATCHES * product.amount}, band ${band(HATCHES * product.amount, percent / 100).join('-')}`,
        )
    }
}

const checkSureEggs = ({ report }: CoopContext): void => {
    const lucky = laidEggs(6, 150, () => 0)
    const unlucky = laidEggs(6, 150, () => 0.99)
    report.check('upgrades: production over 100 % gives one sure egg and a chance of another', lucky === 18 && unlucky === 12, `${unlucky} to ${lucky} eggs from 6`)
}

export const upgradeRuleChecks = [checkCatalog, checkSpeed, checkTime, checkChances, checkSureEggs]
