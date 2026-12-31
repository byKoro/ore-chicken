import { world } from '@minecraft/server'

export interface Odds {
    readonly chance: number
    readonly guarantee: number
}

export interface GuaranteedDraw {
    readonly misses: number
    readonly fate: number
}

type Random = () => number

export const SURE_DRAW: GuaranteedDraw = { misses: 0, fate: 0 }

export const isHit = ({ misses, fate }: GuaranteedDraw, { chance, guarantee }: Odds): boolean => misses >= guarantee - 1 || fate < chance

export const missesAfter = (draw: GuaranteedDraw, odds: Odds): number => (isHit(draw, odds) ? 0 : draw.misses + 1)

export const nextDraw = (draw: GuaranteedDraw, odds: Odds, random: Random = Math.random): GuaranteedDraw => ({ misses: missesAfter(draw, odds), fate: random() })

const decode = (saved: unknown): GuaranteedDraw | undefined => {
    if (typeof saved !== 'string') return undefined
    const [misses, fate] = saved.split(' ').map(Number)
    return Number.isInteger(misses) && misses >= 0 && fate >= 0 && fate < 1 ? { misses, fate } : undefined
}

export const saveDraw = (propertyId: string, { misses, fate }: GuaranteedDraw): void => world.setDynamicProperty(propertyId, `${misses} ${fate}`)

export const loadDraw = (propertyId: string): GuaranteedDraw => {
    const saved = decode(world.getDynamicProperty(propertyId))
    if (saved) return saved
    const draw = { misses: 0, fate: Math.random() }
    saveDraw(propertyId, draw)
    return draw
}
