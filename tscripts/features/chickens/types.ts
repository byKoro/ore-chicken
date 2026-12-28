export type ChickenKind =
    | 'amethyst'
    | 'clay'
    | 'coal'
    | 'copper'
    | 'diamond'
    | 'emerald'
    | 'end'
    | 'experience'
    | 'glowstone'
    | 'gold'
    | 'gunpowder'
    | 'ice'
    | 'iron'
    | 'lapis'
    | 'magma'
    | 'netherite'
    | 'obsidian'
    | 'quartz'
    | 'redstone'
    | 'sand'
    | 'slime'
    | 'stone'
    | 'wood'

export interface Conversion {
    readonly source: string
    readonly item: string
    readonly sound: string
}

export interface ChickenState {
    readonly baby: boolean
    readonly nameTag: string
    readonly oxidation: number
    readonly waxed: boolean
}

export interface ChickenProduct {
    readonly item: string
    readonly amount: number
}

export interface OreChicken {
    readonly kind: ChickenKind
    readonly product: ChickenProduct
    readonly hatchChance: number
    readonly favouriteBlocks: readonly string[]
    readonly lineage: number
    readonly feedItems: readonly string[]
    readonly temptItems?: readonly string[]
    readonly conversion?: Conversion
    readonly sterile?: true
    readonly fireImmune?: true
    readonly oxidizes?: true
    readonly movementSpeed?: number
    readonly adultGroup?: string
    readonly sounds?: { readonly hurt: string; readonly step: string }
    readonly glows?: true
    readonly teleports?: true
    readonly seeThrough?: true
    readonly bottled?: true
    readonly molten?: true
}
