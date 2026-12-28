import { system } from '@minecraft/server'
import { handleDebugScriptEvent } from '../features/debug'
import { NAMESPACE } from '../shared/identifiers'

system.afterEvents.scriptEventReceive.subscribe(handleDebugScriptEvent, { namespaces: [NAMESPACE] })
