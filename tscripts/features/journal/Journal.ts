import type { Player } from '@minecraft/server'
import { JOURNAL_PROPERTY_ID } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID, type ChickenKind } from '../chickens'
import { decodeJournal, encodeJournal } from './JournalCodec'

const KINDS: readonly ChickenKind[] = [...ORE_CHICKENS_BY_ID.values()].map(({ kind }) => kind)

export class Journal {
    constructor(private readonly player: Player) {}

    known(): ReadonlySet<ChickenKind> {
        return decodeJournal(this.player.getDynamicProperty(JOURNAL_PROPERTY_ID), KINDS)
    }

    discover(kind: ChickenKind): void {
        const known = this.known()
        if (known.has(kind)) return
        this.player.setDynamicProperty(JOURNAL_PROPERTY_ID, encodeJournal(new Set([...known, kind])))
    }
}
