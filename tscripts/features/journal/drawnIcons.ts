import { BlockTypes } from '@minecraft/server'
import { NAMESPACE } from '../../shared/identifiers'
import { MARKS } from './marks'
import { backwards, numberBlocks, ownBlock } from './ownBlocks'
import type { BookButton } from './types'

const VANILLA = 'minecraft:'
const OWN = `${NAMESPACE}:`

let numbers: ReadonlyMap<string, string> = new Map()

export const customBlocks = (): readonly string[] =>
    BlockTypes.getAll()
        .map(({ id }) => id)
        .filter((id) => !id.startsWith(VANILLA))

export const learnBlockNumbers = (): void => {
    numbers = numberBlocks(backwards(customBlocks().filter((id) => id.startsWith(OWN))))
}

export const drawnButton = (button: BookButton): BookButton => {
    const block = button.icon && ownBlock(button.icon)
    if (!block) return button
    return { ...button, text: { rawtext: [{ text: MARKS.drawn }, button.text] }, icon: numbers.get(block) }
}
