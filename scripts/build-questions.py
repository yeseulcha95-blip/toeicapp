"""Part 5 초안(tsv)을 문제 은행 seed SQL과 체험 모드 json으로 바꿉니다.
사용법: python3 scripts/build-questions.py data/part5_day1.tsv [...]
tsv 한 줄: 유형(vocab|pos)<TAB>표제어<TAB>문장<TAB>정답|오답|오답|오답<TAB>해설[<TAB>난이도<TAB>참고 자료]"""
import hashlib, json, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
demo_words = {w['word']: w for w in json.load(open(os.path.join(root, 'src', 'data', 'demo-words.json'), encoding='utf-8'))}
q = lambda v: "'" + str(v).replace("'", "''") + "'"
rows, demo = [], []
for path in sys.argv[1:]:
    day = int(re.search(r'day(\d+)', os.path.basename(path)).group(1))
    for line in open(path, encoding='utf-8'):
        parts = line.rstrip('\n').split('\t')
        if len(parts) < 5:
            continue
        kind, word, prompt, opts, expl = parts[:5]
        diff = int(parts[5]) if len(parts) > 5 and parts[5].strip().isdigit() else None
        src = parts[6].strip() if len(parts) > 6 else ''
        opts = opts.split('|')
        key = f'day{day}-{kind}-{word}-{prompt}'
        h = hashlib.md5(key.encode()).hexdigest()
        uid = f'{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:32]}'
        # 정답 위치를 문장마다 고정된 무작위 자리로
        ans = int(h[:2], 16) % 4
        choices = opts[1:]
        choices.insert(ans, opts[0])
        arr = 'array[' + ', '.join(q(c) for c in choices) + ']'
        rows.append(f"({q(uid)}::uuid, null, {day}, (select id from public.words where day = {day} and word = {q(word)} limit 1), "
                    f"{q(kind)}, {q(prompt)}, {arr}, {ans}, {q(expl)}, false, {diff if diff else 'null'}, {q(src)})")
        w = demo_words.get(word) if day == 1 else None
        demo.append(dict(id=uid, owner_id=None, day=day, word_id=w['id'] if w else None, kind=kind, prompt=prompt,
                         choices=choices, answer=ans, explanation=expl, reviewed=False, difficulty=diff, source=src, created_at='2026-12-09T00:00:00Z'))
sql = ['-- Part 5 초안 문제 (scripts/build-questions.py 로 생성). migration-3.sql 다음에 실행하세요.',
       'insert into public.questions (id, owner_id, day, word_id, kind, prompt, choices, answer, explanation, reviewed, difficulty, source) values',
       ',\n'.join(rows), 'on conflict (id) do nothing;', '', "select count(*) as part5_questions from public.questions where kind in ('vocab', 'pos');"]
open(os.path.join(root, 'supabase', 'questions-seed.sql'), 'w', encoding='utf-8').write('\n'.join(sql) + '\n')
json.dump(demo, open(os.path.join(root, 'src', 'data', 'demo-questions.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(len(rows), 'questions')
