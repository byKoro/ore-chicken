import { world } from '@minecraft/server'
import { welcomePlayer } from '../features/journal'

world.afterEvents.playerSpawn.subscribe(welcomePlayer)
