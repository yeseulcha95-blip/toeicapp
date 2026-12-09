// LC (Part 1~4) 공통 도우미
import type { Question, QKind } from './types'

export const LC_KINDS: QKind[] = ['lc1', 'lc2', 'lc3', 'lc4']
export const isLc = (k: string) => k.startsWith('lc')
/** Part 1·2: 보기가 소리로만 나와요 */
export const spokenChoices = (k: string) => k === 'lc1' || k === 'lc2'
/** Part 3·4: 음원 하나에 문항 3개 */
export const isSetKind = (k: string) => k === 'lc3' || k === 'lc4'

export const LC_INFO: Record<string, { label: string; title: string; howTo: string; choices: number }> = {
  lc1: { label: 'Part 1', title: '사진 묘사', howTo: '사진을 가장 잘 묘사한 것을 고르세요', choices: 4 },
  lc2: { label: 'Part 2', title: '질의 응답', howTo: '질문에 가장 알맞은 응답을 고르세요', choices: 3 },
  lc3: { label: 'Part 3', title: '짧은 대화', howTo: '대화를 듣고 질문에 답하세요', choices: 4 },
  lc4: { label: 'Part 4', title: '짧은 담화', howTo: '담화를 듣고 질문에 답하세요', choices: 4 },
}

/** 학생에게 보낼 보기 (Part 1·2는 글을 숨김) */
export const studentChoices = (q: Pick<Question, 'kind' | 'choices'>) => (spokenChoices(q.kind) ? q.choices.map(() => '') : q.choices)

/** 음원이 없을 때만 브라우저 음성으로 읽을 글 */
export const ttsText = (q: Pick<Question, 'kind' | 'audio_url' | 'script'>) => (isLc(q.kind) && !q.audio_url ? q.script ?? '' : null)

/** Part 1·2 스크립트를 질문·보기로 만들기 */
export function composeScript(kind: string, question: string, choices: string[]) {
  const lines = choices.map((c, i) => `(${'ABCD'[i]}) ${c.trim()}`)
  return kind === 'lc2' && question.trim() ? [question.trim(), ...lines].join('\n') : lines.join('\n')
}

/** 세트(Part 3·4)는 같은 세트끼리 붙여서 순서대로 */
export function groupSets<T extends { set_id?: string | null; set_pos?: number | null }>(list: T[]): T[][] {
  const groups: T[][] = []
  const bySet = new Map<string, T[]>()
  for (const q of list) {
    if (q.set_id) {
      const g = bySet.get(q.set_id)
      if (g) {
        g.push(q)
        continue
      }
      const ng = [q]
      bySet.set(q.set_id, ng)
      groups.push(ng)
    } else groups.push([q])
  }
  for (const g of groups) g.sort((a, b) => (a.set_pos ?? 0) - (b.set_pos ?? 0))
  return groups
}
