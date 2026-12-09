// 체험판 LC 예시 문제 (새로 쓴 문장, 검수 전). 음원이 없어서 브라우저 음성으로 읽어요.
import type { Question } from '../lib/types'

const desk = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 300">
<rect width="480" height="300" fill="#e9edf5"/>
<rect x="300" y="30" width="140" height="120" fill="#cfe3f5" stroke="#8aa3c0" stroke-width="6"/>
<line x1="370" y1="30" x2="370" y2="150" stroke="#8aa3c0" stroke-width="4"/>
<rect x="0" y="200" width="480" height="100" fill="#b98a5e"/>
<rect x="30" y="190" width="420" height="16" rx="4" fill="#9c6f45"/>
<rect x="120" y="105" width="150" height="88" rx="6" fill="#2f3648"/>
<rect x="128" y="112" width="134" height="72" rx="3" fill="#7fa7d9"/>
<path d="M100 192 h190 l-12 -6 h-166z" fill="#5b6378"/>
<rect x="310" y="160" width="30" height="32" rx="5" fill="#ffffff" stroke="#c96a3a" stroke-width="4"/>
<path d="M340 168 q14 8 0 18" fill="none" stroke="#c96a3a" stroke-width="4"/>
<rect x="385" y="160" width="34" height="32" rx="4" fill="#d07a4f"/>
<path d="M402 160 q-20 -40 -2 -60 q6 30 2 60 q10 -35 26 -44 q-6 30 -26 44" fill="#4f9a5a"/>
</svg>`

const IMG = `data:image/svg+xml;utf8,${encodeURIComponent(desk)}`
const base = { owner_id: null, day: null, word_id: null, reviewed: false, difficulty: 3, source: '체험판 예시', created_at: '2026-12-09T00:00:00Z', explanation: '', audio_url: null }

export const demoLc: Question[] = [
  {
    ...base, id: 'demo-lc1-1', kind: 'lc1', prompt: '', image_url: IMG, set_id: null, set_pos: null, answer: 0,
    choices: ['A laptop has been placed on a desk.', 'A woman is watering a plant.', 'Some chairs are stacked in a corner.', 'A window is being cleaned.'],
    script: '(A) A laptop has been placed on a desk.\n(B) A woman is watering a plant.\n(C) Some chairs are stacked in a corner.\n(D) A window is being cleaned.',
    script_ko: '(A) 노트북 한 대가 책상 위에 놓여 있다.\n(B) 여자가 화분에 물을 주고 있다.\n(C) 의자 몇 개가 구석에 쌓여 있다.\n(D) 창문이 닦이고 있다.',
    explanation: '사진에 사람이 없으니 사람 동작(B)과 진행 중인 동작(D)은 오답이에요.',
  },
  {
    ...base, id: 'demo-lc2-1', kind: 'lc2', prompt: '', image_url: null, set_id: null, set_pos: null, answer: 1,
    choices: ['In the conference room.', 'By Thursday afternoon.', 'Yes, I reported it.'],
    script: 'When is the budget report due?\n(A) In the conference room.\n(B) By Thursday afternoon.\n(C) Yes, I reported it.',
    script_ko: '예산 보고서는 언제까지 내야 하나요?\n(A) 회의실에서요.\n(B) 목요일 오후까지요.\n(C) 네, 제가 보고했어요.',
    explanation: 'When 의문문에는 시점(By Thursday afternoon)으로 답해요. 의문사 의문문에 Yes로 답한 (C)는 오답.',
  },
  {
    ...base, id: 'demo-lc2-2', kind: 'lc2', prompt: '', image_url: null, set_id: null, set_pos: null, answer: 0,
    choices: ["No thanks, I'll take the subway.", 'A booking reference.', "She's in the lobby."],
    script: "Would you like me to book a taxi for you?\n(A) No thanks, I'll take the subway.\n(B) A booking reference.\n(C) She's in the lobby.",
    script_ko: '택시를 예약해 드릴까요?\n(A) 괜찮아요, 지하철을 탈게요.\n(B) 예약 번호요.\n(C) 그녀는 로비에 있어요.',
    explanation: '제안(Would you like me to ~?)에 거절하며 다른 방법을 말한 (A)가 자연스러워요. (B)는 book과 비슷한 booking을 이용한 함정.',
  },
  ...(() => {
    const script =
      "M: Hi, I'm calling about the printer I ordered last week. It was supposed to arrive on Monday, but I still haven't received it.\n" +
      "W: I'm sorry about that. Let me check your order. It looks like the shipment was delayed because of the storm. It should arrive tomorrow morning.\n" +
      'M: That\'s a relief. We have a big presentation on Thursday, and we need to print the handouts.\n' +
      "W: I understand. I'll also add a free box of paper to your order for the inconvenience."
    const ko =
      '남: 안녕하세요, 지난주에 주문한 프린터 때문에 전화했어요. 월요일에 도착하기로 했는데 아직 받지 못했어요.\n' +
      '여: 죄송합니다. 주문을 확인해 볼게요. 폭풍 때문에 배송이 늦어진 것 같네요. 내일 오전에 도착할 거예요.\n' +
      '남: 다행이네요. 목요일에 큰 발표가 있어서 유인물을 인쇄해야 하거든요.\n' +
      '여: 이해합니다. 불편을 드려서 주문에 용지 한 상자를 무료로 추가해 드릴게요.'
    const set = { ...base, kind: 'lc3' as const, image_url: null, set_id: 'demo-lc3-set', script, script_ko: ko }
    return [
      { ...set, id: 'demo-lc3-1', set_pos: 1, prompt: 'Why is the man calling?', choices: ['To cancel a meeting', 'To ask about a late delivery', 'To request a refund', 'To change an address'], answer: 1, explanation: '첫 말에서 지난주 주문한 프린터를 아직 못 받았다고 해요.' },
      { ...set, id: 'demo-lc3-2', set_pos: 2, prompt: 'What caused the delay?', choices: ['A storm', 'A wrong address', 'A missing payment', 'A staff shortage'], answer: 0, explanation: 'delayed because of the storm' },
      { ...set, id: 'demo-lc3-3', set_pos: 3, prompt: 'What will the woman give the man?', choices: ['A discount coupon', 'Free shipping', 'A box of paper', 'A new printer'], answer: 2, explanation: 'add a free box of paper → 용지 한 상자' },
    ]
  })(),
]
