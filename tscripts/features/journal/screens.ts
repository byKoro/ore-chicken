import { mapScreen, stepScreen } from './stepScreens'
import type { BookFacts, BookScreen, StepProgress, Target } from './types'

export const screenFor = (facts: BookFacts, target: Target, steps: StepProgress): BookScreen =>
    target.screen === 'map' ? mapScreen(facts, steps) : stepScreen(facts, target.id, steps)
