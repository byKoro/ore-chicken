import type { ChickenKind } from '../chickens'
import { inTreeOrder, parentsOf } from './tree'
import type { BookFacts, BookStep, StepId, StepProgress, StepState } from './types'

const CHICKEN_STAGES: Readonly<Record<ChickenKind, number>> = {
    sand: 2,
    ice: 2,
    slime: 2,
    stone: 2,
    clay: 2,
    wood: 2,
    magma: 3,
    lapis: 3,
    copper: 3,
    coal: 3,
    quartz: 4,
    obsidian: 4,
    gunpowder: 4,
    redstone: 4,
    iron: 4,
    glowstone: 5,
    amethyst: 5,
    gold: 5,
    end: 6,
    emerald: 6,
    experience: 7,
    diamond: 7,
    netherite: 8,
}

const WILD_STAGE = 2
const WILD_NEEDS: readonly StepId[] = ['nest']

const machine = (id: StepId, stage: number, after: StepId): BookStep => ({ id, kind: 'machine', stage, after: [after], needs: [after] })

const item = (id: StepId, stage: number, ...after: readonly StepId[]): BookStep => ({ id, kind: 'item', stage, after, needs: after })

const chickenSteps = (facts: BookFacts): readonly BookStep[] =>
    inTreeOrder(facts).map(({ kind }) => {
        const stage = CHICKEN_STAGES[kind]
        const parents = parentsOf(facts, kind)
        return { id: kind, kind: 'chicken', stage, after: stage === WILD_STAGE ? WILD_NEEDS : parents, needs: parents.length > 0 ? parents : WILD_NEEDS }
    })

export const bookSteps = (facts: BookFacts): readonly BookStep[] => [
    item('guide', 1),
    item('nest', 1, 'guide'),
    item('basket', 1, 'nest'),
    machine('hatcher', 1, 'basket'),
    ...chickenSteps(facts),
    machine('coop', 3, 'hatcher'),
    machine('coop_expansion', 3, 'coop'),
    machine('incubator', 4, 'coop'),
    machine('breeding_chamber', 5, 'incubator'),
    item('speed_1', 4, 'coop'),
    item('speed_2', 5, 'speed_1'),
    item('speed_3', 7, 'speed_2'),
    item('production_1', 4, 'coop'),
    item('production_2', 6, 'production_1'),
    item('production_3', 8, 'production_2'),
    item('simulator', 4, 'coop'),
]

const withEarlier = (steps: readonly BookStep[], reached: ReadonlySet<StepId>): ReadonlySet<StepId> => {
    const all = new Set<StepId>(['guide', ...reached])
    for (const id of all) steps.find((step) => step.id === id)?.needs.forEach((earlier) => all.add(earlier))
    return all
}

export const stepStates = (facts: BookFacts, { reached, opened }: StepProgress): ReadonlyMap<StepId, StepState> => {
    const steps = bookSteps(facts)
    const done = withEarlier(steps, reached)
    return new Map(
        steps.map(({ id, needs }): [StepId, StepState] => {
            if (!done.has(id) && !needs.every((earlier) => done.has(earlier))) return [id, 'locked']
            return [id, opened.has(id) ? 'opened' : 'unlocked']
        }),
    )
}

export const stepsAfter = (facts: BookFacts, id: StepId): readonly BookStep[] => bookSteps(facts).filter(({ after }) => after.includes(id))
