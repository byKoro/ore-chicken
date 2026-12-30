const BLOCK_FACES = {
    amethyst_block: 'amethyst_block',
    ancient_debris: 'ancient_debris_side',
    bookshelf: 'bookshelf',
    chest: 'chest_front',
    clay: 'clay',
    coal_ore: 'coal_ore',
    cobblestone: 'cobblestone',
    copper_ore: 'copper_ore',
    diamond_ore: 'diamond_ore',
    emerald_ore: 'emerald_ore',
    end_stone: 'end_stone',
    furnace: 'furnace_front_off',
    glowstone: 'glowstone',
    gold_ore: 'gold_ore',
    hay_block: 'hay_block_side',
    ice: 'ice',
    iron_ore: 'iron_ore',
    lapis_ore: 'lapis_ore',
    magma: 'magma',
    mud: 'mud',
    oak_log: 'log_oak',
    obsidian: 'obsidian',
    planks: 'planks_oak',
    quartz_ore: 'quartz_ore',
    redstone_ore: 'redstone_ore',
    sand: 'sand',
    snow: 'snow',
    stone: 'stone',
    tnt: 'tnt_side',
} as const

export type PicturedBlock = keyof typeof BLOCK_FACES

export const isPicturedBlock = (name: string): name is PicturedBlock => name in BLOCK_FACES

export const blockPicture = (name: PicturedBlock): string => `textures/blocks/${BLOCK_FACES[name]}`
