import { PlatformType, system, type ItemUseAfterEvent, type Player } from '@minecraft/server'
import { ITEM_IDS } from '../../shared/identifiers'
import { bookFacts } from './facts'
import { presentForm } from './form'
import { Journal } from './Journal'
import { screenFor } from './screens'
import { reachFromInventory } from './stepItems'
import { openedSteps, reachedSteps } from './StepRecord'
import type { BookScreen, Choice, PageSize, Target } from './types'

export const BUSY_ATTEMPTS = 10
const BUSY_WAIT_TICKS = 10

const PAGE_SIZES: Readonly<Record<PlatformType, PageSize>> = {
    [PlatformType.Mobile]: 'small',
    [PlatformType.Console]: 'medium',
    [PlatformType.Desktop]: 'large',
}

export class GuideBook {
    private readonly readers = new Map<string, Player>()

    constructor(public present: (player: Player, screen: BookScreen) => Promise<Choice>) {}

    use({ source, itemStack }: ItemUseAfterEvent): void {
        if (itemStack.typeId === ITEM_IDS.journal) void this.open(source)
    }

    async open(player: Player, first: Target = { screen: 'map' }): Promise<void> {
        if (this.readers.get(player.id)?.isValid) return
        this.readers.set(player.id, player)
        try {
            await this.read(player, first)
        } catch (error) {
            if (player.isValid) throw error
        } finally {
            if (this.readers.get(player.id) === player) this.readers.delete(player.id)
        }
    }

    private async read(player: Player, first: Target): Promise<void> {
        reachFromInventory(player)
        let target: Target | undefined = first
        while (target && player.isValid) {
            const opened = openedSteps(player)
            if (target.screen === 'step') opened.add([target.id])
            const known = new Journal(player).known()
            const progress = { reached: new Set([...reachedSteps(player).all(), ...known]), opened: opened.all(), pageSize: PAGE_SIZES[player.clientSystemInfo.platformType] }
            const screen: BookScreen = screenFor(bookFacts, target, progress)
            const choice = await this.show(player, screen)
            target = choice === undefined ? undefined : screen.buttons[choice]?.target
        }
    }

    private async show(player: Player, screen: BookScreen): Promise<number | undefined> {
        for (let attempt = 0; attempt < BUSY_ATTEMPTS && player.isValid; attempt++) {
            const choice = await this.present(player, screen)
            if (choice !== 'busy') return choice === 'closed' ? undefined : choice
            await system.waitTicks(BUSY_WAIT_TICKS)
        }
        return undefined
    }
}

export const guideBook = new GuideBook(presentForm)
