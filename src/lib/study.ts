// 학습 화면들이 같이 쓰는 도우미: 덱 만들기, 4지선다 보기 만들기
import type { NewQuestion, Progress, Word } from './types'

/** 주소의 :day 값. 숫자면 Day, 'wrong' 이면 오답노트 */
export type DayKey = number | 'wrong'

export function parseDayKey(v: string | undefined): DayKey {
  return v === 'wrong' ? 'wrong' : Number(v)
}

export function dayTitle(d: DayKey) {
  return d === 'wrong' ? '오답노트' : `Day ${d}`
}

export function dayHome(d: DayKey) {
  return d === 'wrong' ? '/s/wrong' : `/s/day/${d}`
}

/** 세션 기록용 day 번호 (오답노트는 0) */
export function dayNumber(d: DayKey) {
  return d === 'wrong' ? 0 : d
}

export function buildDeck(words: Word[], prog: Map<number, Progress>, d: DayKey, mode: string | null): Word[] {
  let list = d === 'wrong' ? words.filter((w) => prog.get(w.id)?.in_wrong_note) : words.filter((w) => w.day === d)
  if (mode === 'unknown') list = list.filter((w) => prog.get(w.id)?.status === 'unknown')
  if (mode === 'starred') list = list.filter((w) => prog.get(w.id)?.starred)
  if (mode === 'wrongnote') list = list.filter((w) => prog.get(w.id)?.in_wrong_note)
  return list
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 뜻 보기에 쓸 짧은 뜻: 괄호 설명을 빼고 앞쪽 2개 뜻까지 */
export function shortMeaning(w: Word) {
  const parts = w.meaning
    .split(/[;,]/)
    .map((x) => x.replace(/\([^)]*\)/g, '').trim())
    .filter(Boolean)
  return parts.slice(0, 2).join(', ') || w.meaning
}

/** 정답 + 오답 3개. 오답은 가능하면 같은 품사·같은 Day에서, 뜻이 겹치지 않게 뽑음 */
export function makeChoices(answer: Word, pool: Word[]): Word[] {
  const ans = shortMeaning(answer)
  const ok = (w: Word) => w.id !== answer.id && shortMeaning(w) !== ans && !shortMeaning(w).includes(ans) && !ans.includes(shortMeaning(w))
  const tiers = [
    pool.filter((w) => ok(w) && w.pos === answer.pos && w.day === answer.day),
    pool.filter((w) => ok(w) && w.pos === answer.pos),
    pool.filter((w) => ok(w)),
  ]
  const picked: Word[] = []
  const seen = new Set([ans])
  for (const tier of tiers) {
    for (const w of shuffle(tier)) {
      if (picked.length >= 3) break
      const m = shortMeaning(w)
      if (seen.has(m)) continue
      seen.add(m)
      picked.push(w)
    }
  }
  return shuffle([answer, ...picked])
}

export function formatSeconds(s: number) {
  const m = Math.floor(s / 60)
  const r = s % 60
  return m ? `${m}분 ${r}초` : `${r}초`
}


/** 단어 하나로 '뜻 고르기' 문항 만들기 */
export function makeMeaningQuestion(w: Word, pool: Word[]): NewQuestion {
  const cs = makeChoices(w, pool)
  return {
    day: w.day,
    word_id: w.id,
    kind: 'meaning',
    prompt: w.word,
    choices: cs.map(shortMeaning),
    answer: cs.findIndex((c) => c.id === w.id),
    explanation: `${w.word}: ${w.meaning}`,
    reviewed: true,
    difficulty: null,
    source: '',
  }
}

export const KIND_LABEL: Record<string, string> = {
  meaning: '뜻 고르기', vocab: 'Part 5 어휘', pos: 'Part 5 품사',
  lc1: 'Part 1 사진', lc2: 'Part 2 응답', lc3: 'Part 3 대화', lc4: 'Part 4 담화',
}
