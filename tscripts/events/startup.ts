import { system } from '@minecraft/server'
import { releaseChicken } from '../features/basket'
import { coopExpansion, coops, expandedCoopTop } from '../features/coop'
import { copperStatue } from '../features/copper'
import { chamberMachine, hatcherMachine, incubatorMachine, machines } from '../features/machines'
import { nestBlock } from '../features/nests'
import { COOP_EXPANSION_COMPONENT_ID, EXPANDED_COOP_TOP_COMPONENT_ID, NEST_COMPONENT_ID, RELEASE_BASKET_COMPONENT_ID, STATUE_COMPONENT_ID } from '../shared/identifiers'

const MACHINE_KINDS = [hatcherMachine, ...coops.kinds, incubatorMachine, chamberMachine]

system.beforeEvents.startup.subscribe(({ blockComponentRegistry, itemComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(STATUE_COMPONENT_ID, copperStatue)
    MACHINE_KINDS.forEach((kind) => {
        machines.register(kind)
        blockComponentRegistry.registerCustomComponent(kind.componentId, machines.component)
    })
    blockComponentRegistry.registerCustomComponent(COOP_EXPANSION_COMPONENT_ID, coopExpansion)
    blockComponentRegistry.registerCustomComponent(EXPANDED_COOP_TOP_COMPONENT_ID, expandedCoopTop)
    blockComponentRegistry.registerCustomComponent(NEST_COMPONENT_ID, nestBlock)
    itemComponentRegistry.registerCustomComponent(RELEASE_BASKET_COMPONENT_ID, { onUseOn: releaseChicken })
})
