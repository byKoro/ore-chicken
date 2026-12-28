import { MAX_OXIDATION } from './catalog'
import type { ChickenState } from './types'

const VERSION = 1

export const DEFAULT_CHICKEN_STATE: ChickenState = { baby: false, nameTag: '', oxidation: 0, waxed: false }

interface StoredChicken {
    readonly version: number
    readonly baby: boolean
    readonly nameTag: string
    readonly oxidation: number
    readonly waxed: boolean
}

const isIntegerIn = (value: unknown, min: number, max: number): boolean =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

const isStoredChicken = (value: unknown): value is StoredChicken => {
    if (typeof value !== 'object' || value === null) return false
    const { version, baby, nameTag, oxidation, waxed } = value as Partial<Record<keyof StoredChicken, unknown>>
    return (
        version === VERSION &&
        typeof baby === 'boolean' &&
        typeof nameTag === 'string' &&
        isIntegerIn(oxidation, 0, MAX_OXIDATION) &&
        typeof waxed === 'boolean'
    )
}

const parseJson = (text: string): unknown => {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

export const encodeChickenState = ({ baby, nameTag, oxidation, waxed }: ChickenState): string =>
    JSON.stringify({ version: VERSION, baby, nameTag, oxidation, waxed } satisfies StoredChicken)

export const decodeChickenState = (value: unknown): ChickenState => {
    const stored = typeof value === 'string' ? parseJson(value) : undefined
    if (!isStoredChicken(stored)) return DEFAULT_CHICKEN_STATE
    const { baby, nameTag, oxidation, waxed } = stored
    return { baby, nameTag, oxidation, waxed }
}
