import type { Dimension, Player, Vector3 } from '@minecraft/server'

interface BasketMoment {
    readonly dimension: Dimension
    readonly location: Vector3
    readonly baby: boolean
}

const SOUNDS = { cluck: 'mob.chicken.say', pop: 'random.pop', caught: 'oc.basket.close', freed: 'oc.basket.open' } as const

export const playCatch = (player: Player, { dimension, location, baby }: BasketMoment): void => {
    dimension.playSound(SOUNDS.cluck, location, { pitch: baby ? 1.9 : 1.35 })
    dimension.playSound(SOUNDS.caught, player.location)
}

export const playRelease = ({ dimension, location, baby }: BasketMoment): void => {
    dimension.playSound(SOUNDS.freed, location)
    dimension.playSound(SOUNDS.pop, location, { pitch: 0.8 })
    dimension.playSound(SOUNDS.cluck, location, { pitch: baby ? 1.7 : 1.1 })
}
