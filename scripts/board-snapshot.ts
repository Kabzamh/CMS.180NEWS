import { mkdirSync, writeFileSync } from 'node:fs'
import { readBoard } from '../src/server/boardFetch'

/**
 * Saves a real copy of the latest Lotto results and soccer fixtures to
 * public/board.json. The front page only falls back to it when /api/board
 * cannot be reached, and says when the copy was made.
 */
const data = await readBoard()

console.log(data.lotto.ok ? `ok   Lotto   ${data.lotto.draws.length} draws: ${data.lotto.draws.map((d) => `${d.game} ${d.date}`).join(', ')}` : `FAIL Lotto   ${data.lotto.error ?? ''}`)
console.log(data.soccer.ok ? `ok   Soccer  ${data.soccer.matches.length} matches${data.soccer.error ? ` (one league failed: ${data.soccer.error})` : ''}` : `FAIL Soccer  ${data.soccer.error ?? ''}`)

if (!data.lotto.ok && !data.soccer.ok) {
  console.log('\nNothing could be read; public/board.json is left as it is.')
} else {
  mkdirSync('public', { recursive: true })
  writeFileSync('public/board.json', JSON.stringify(data))
  console.log('\nSaved to public/board.json')
}
