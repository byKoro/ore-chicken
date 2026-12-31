const RENAMED: Readonly<Record<string, string>> = {
    book: 'book_normal',
    clock: 'clock_item',
    lapis_lazuli: 'dye_powder_blue',
    redstone: 'redstone_dust',
    slime_ball: 'slimeball',
    wheat_seeds: 'seeds_wheat',
    wooden_door: 'door_wood',
}

export const vanillaItemPicture = (name: string): string => `textures/items/${RENAMED[name] ?? name}`
