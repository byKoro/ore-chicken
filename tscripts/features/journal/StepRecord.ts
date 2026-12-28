import type { Player } from '@minecraft/server'
import { OPENED_STEPS_PROPERTY_ID, REACHED_STEPS_PROPERTY_ID } from '../../shared/identifiers'
import { bookFacts } from './facts'
import { decodeJournal, encodeJournal } from './JournalCodec'
import { bookSteps } from './steps'
import type { StepId } from './types'

const IDS: readonly StepId[] = bookSteps(bookFacts).map(({ id }) => id)

export class StepRecord {
    constructor(
        private readonly player: Player,
        private readonly propertyId: string,
    ) {}

    all(): ReadonlySet<StepId> {
        return decodeJournal(this.player.getDynamicProperty(this.propertyId), IDS)
    }

    isNew(): boolean {
        return this.player.getDynamicProperty(this.propertyId) === undefined
    }

    clear(): void {
        this.player.setDynamicProperty(this.propertyId, encodeJournal(new Set()))
    }

    add(ids: readonly StepId[]): void {
        const saved = this.all()
        if (ids.every((id) => saved.has(id))) return
        this.player.setDynamicProperty(this.propertyId, encodeJournal(new Set([...saved, ...ids])))
    }
}

export const openedSteps = (player: Player): StepRecord => new StepRecord(player, OPENED_STEPS_PROPERTY_ID)

export const reachedSteps = (player: Player): StepRecord => new StepRecord(player, REACHED_STEPS_PROPERTY_ID)
