import { system, TextPrimitive, world, type Player, type RGBA } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { blockKey } from '../../shared/blocks'
import { NEST_RULES } from './catalog'
import { Nest } from './Nest'
import { attractsIn } from './NestRule'

const REFRESH_TICKS = 10
const REACH = 7
const FLOAT_HEIGHT = 0.6
const COMING_FRAMES = ['. ', '..', '...', '..'] as const
const WHITE: RGBA = { red: 1, green: 1, blue: 1, alpha: 1 }
const RED: RGBA = { red: 1, green: 0.2, blue: 0.2, alpha: 1 }
const NO_BACKGROUND: RGBA = { red: 0, green: 0, blue: 0, alpha: 0 }
const TICKS_PER_SECOND = 20
const SECONDS_PER_MINUTE = 60

interface FloatingSign {
    readonly nestKey: string
    readonly shape: TextPrimitive
}

interface NestSign {
    readonly text: string
    readonly color: RGBA
}

const floating = new Map<string, FloatingSign>()

const clock = (ticks: number): string => {
    const seconds = Math.ceil(ticks / TICKS_PER_SECOND)
    return `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, '0')}`
}

const comingDots = (): string => COMING_FRAMES[Math.floor(system.currentTick / REFRESH_TICKS) % COMING_FRAMES.length]

export const nestSign = (nest: Nest): NestSign | undefined => {
    const { residentId, dueAt } = nest.loadState()
    if (residentId) return dueAt === undefined && nest.eggs < NEST_RULES.maxEggs ? { text: comingDots(), color: WHITE } : undefined
    if (nest.isBlocked || !attractsIn(nest.definition, nest.block.dimension.id)) return { text: 'X', color: RED }
    if (dueAt === undefined) return undefined
    const left = dueAt - machineTime()
    return left > 0 ? { text: clock(left), color: WHITE } : { text: comingDots(), color: WHITE }
}

const hide = (playerId: string): void => {
    floating.get(playerId)?.shape.remove()
    floating.delete(playerId)
}

export const showNestSign = (player: Player, nest: Nest): boolean => {
    const sign = nestSign(nest)
    if (!sign) return false
    const { dimension, location } = nest.block
    const nestKey = blockKey(dimension.id, location)
    const current = floating.get(player.id)
    if (current?.nestKey === nestKey) {
        const { shape } = current
        if (shape.text !== sign.text) {
            shape.setText(sign.text)
            shape.color = sign.color
        }
        return true
    }
    hide(player.id)
    const { x, y, z } = nest.seat
    const shape = new TextPrimitive({ x, y: y + FLOAT_HEIGHT, z }, sign.text)
    shape.visibleTo = [player]
    shape.color = sign.color
    shape.backgroundColorOverride = NO_BACKGROUND
    world.primitiveShapesManager.addText(shape, dimension)
    floating.set(player.id, { nestKey, shape })
    return true
}

export const showNestSigns = (tick: number, knownNests: number): void => {
    if (tick % REFRESH_TICKS !== 0 || (knownNests === 0 && floating.size === 0)) return
    const looking = new Set(
        world
            .getAllPlayers()
            .filter((player) => {
                const block = player.getBlockFromViewDirection({ maxDistance: REACH })?.block
                const nest = block && Nest.at(block)
                return nest !== undefined && showNestSign(player, nest)
            })
            .map(({ id }) => id),
    )
    const gone = [...floating.keys()].filter((id) => !looking.has(id))
    gone.forEach(hide)
}
