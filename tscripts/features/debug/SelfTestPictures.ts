import { system } from '@minecraft/server'
import type { Player } from '@minecraft/server'
import { BUSY_ATTEMPTS, customBlocks, MARKS, presentForm } from '../journal'
import type { BookScreen, Choice } from '../journal'
import { backwards } from '../journal/ownBlocks'
import { SCAN, SCAN_SIZE } from './pictureProbe'
import type { SelfTestSuite } from './types'

const BUSY_TICKS = 5

const show = async (player: Player, screen: BookScreen): Promise<Choice> => {
    for (let attempt = 0; attempt < BUSY_ATTEMPTS; attempt++) {
        const choice = await presentForm(player, screen)
        if (choice !== 'busy') return choice
        await system.waitTicks(BUSY_TICKS)
    }
    return 'busy'
}

export const picturesSuite: SelfTestSuite = {
    name: 'book_pictures',
    run: async ({ player, report }) => {
        const names = backwards(customBlocks())
        report.info('book pictures: custom blocks', String(names.length))
        report.info('book pictures: expected order', names.join(' '))
        for (const page of SCAN.pages.slice(0, Math.ceil(names.length / SCAN_SIZE))) await show(player, { title: { text: MARKS[`pictures_scan_${page}`] }, buttons: [] })
    },
}
