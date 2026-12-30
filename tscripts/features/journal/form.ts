import type { Player } from '@minecraft/server'
import { ActionFormData, FormCancelationReason } from '@minecraft/server-ui'
import { drawnButton } from './drawnIcons'
import type { BookScreen, Choice } from './types'

export const presentForm = async (player: Player, { title, body, buttons }: BookScreen): Promise<Choice> => {
    const form = new ActionFormData().title(title)
    if (body) form.body(body)
    buttons.map(drawnButton).forEach(({ text, icon }) => form.button(text, icon))
    const { selection, cancelationReason } = await form.show(player)
    if (selection !== undefined) return selection
    return cancelationReason === FormCancelationReason.UserBusy ? 'busy' : 'closed'
}
