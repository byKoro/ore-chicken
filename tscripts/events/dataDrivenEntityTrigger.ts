import { world } from '@minecraft/server'
import { ORE_CHICKENS_BY_ID } from '../features/chickens'
import { coops } from '../features/coop'
import { oxidizeChicken } from '../features/copper'
import { discoverBirth } from '../features/journal'
import { nests } from '../features/nests'
import { COOP_VISUAL_ID, ENTITY_EVENT_IDS } from '../shared/identifiers'

world.afterEvents.dataDrivenEntityTrigger.subscribe(
    (event) => {
        if (event.eventId === ENTITY_EVENT_IDS.oxidationTick) {
            oxidizeChicken(event)
            return
        }
        if (event.eventId === ENTITY_EVENT_IDS.drawSpecies || event.eventId === ENTITY_EVENT_IDS.transformed) {
            discoverBirth(event.entity)
            return
        }
        if (event.eventId === ENTITY_EVENT_IDS.chickenAtCoop) {
            coops.receive(event.entity)
            return
        }
        if (event.eventId === ENTITY_EVENT_IDS.skyChanged) {
            coops.skyChanged(event.entity)
            return
        }
        nests.signal(event.entity, event.eventId)
        coops.signal(event.entity, event.eventId)
    },
    {
        entityTypes: [...ORE_CHICKENS_BY_ID.keys(), COOP_VISUAL_ID],
        eventTypes: [ENTITY_EVENT_IDS.oxidationTick, ENTITY_EVENT_IDS.reachedFavourite, ENTITY_EVENT_IDS.chickenAtCoop, ENTITY_EVENT_IDS.skyChanged, ENTITY_EVENT_IDS.arrivedHome, ENTITY_EVENT_IDS.drawSpecies, ENTITY_EVENT_IDS.transformed],
    },
)
