import { GuideBook, MARKS, presentForm } from '../journal'
import type { SelfTestSuite } from './types'

export const fitSuite: SelfTestSuite = {
    name: 'fit',
    run: async ({ player, report }) => {
        report.observe('fit: 12 numbered boxes', 'take a screenshot of the whole window, then close it')
        await new GuideBook((reader) => presentForm(reader, { title: { text: MARKS.probe }, buttons: [] })).open(player)
    },
}
