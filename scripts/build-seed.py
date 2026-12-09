"""단어장 엑셀(Day1~Day20 시트)을 supabase/seed.sql 과 src/data/demo-words.json(Day 1 체험용) 으로 바꿉니다.
사용법: python3 scripts/build-seed.py 단어장.xlsx [예문.tsv ...]
예문 tsv 파일 이름은 examples_dayN.tsv, 한 줄에 '번호<TAB>예문<TAB>해석' 입니다."""
import json, re, sys, os
import openpyxl

def parse(path):
    wb = openpyxl.load_workbook(path, read_only=True)
    out = []
    for ws in wb.worksheets:
        m = re.search(r'(\d+)', ws.title)
        if not m:
            continue
        day = int(m.group(1))
        for r in list(ws.iter_rows(values_only=True))[1:]:
            r = list(r)
            i = 0
            while i < len(r):
                if isinstance(r[i], (int, float)) and i + 3 < len(r) and isinstance(r[i + 1], str):
                    s = lambda k: r[k].strip() if k < len(r) and isinstance(r[k], str) else ''
                    out.append(dict(day=day, no=int(r[i]), word=s(i + 1), pos=s(i + 2), meaning=s(i + 3),
                                    pos2=s(i + 4), meaning2=s(i + 5), example='', example_ko=''))
                    i += 6
                else:
                    i += 1
    return out

def main():
    words = parse(sys.argv[1])
    for tsv in sys.argv[2:]:
        day = int(re.search(r'day(\d+)', os.path.basename(tsv)).group(1))
        ex = {}
        for line in open(tsv, encoding='utf-8'):
            parts = line.rstrip('\n').split('\t')
            if len(parts) >= 3:
                ex[int(parts[0])] = (parts[1].strip(), parts[2].strip())
        for w in words:
            if w['day'] == day and w['no'] in ex:
                w['example'], w['example_ko'] = ex[w['no']]
    words.sort(key=lambda w: (w['day'], w['no']))
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    q = lambda v: "'" + str(v).replace("'", "''") + "'"
    lines = ['-- 단어장 Day 1~20 (scripts/build-seed.py 로 자동 생성). schema.sql 다음에 실행하세요.',
             'insert into public.words (day, no, word, pos, meaning, pos2, meaning2, example, example_ko) values']
    vals = [f"({w['day']}, {w['no']}, {q(w['word'])}, {q(w['pos'])}, {q(w['meaning'])}, {q(w['pos2'])}, "
            f"{q(w['meaning2'])}, {q(w['example'])}, {q(w['example_ko'])})" for w in words]
    lines.append(',\n'.join(vals))
    lines.append('on conflict (day, no) do update set word = excluded.word, pos = excluded.pos, meaning = excluded.meaning,')
    lines.append('  pos2 = excluded.pos2, meaning2 = excluded.meaning2, example = excluded.example, example_ko = excluded.example_ko;')
    open(os.path.join(root, 'supabase', 'seed.sql'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    os.makedirs(os.path.join(root, 'src', 'data'), exist_ok=True)
    # 체험 모드에는 Day 1만 넣습니다 (전체 단어장은 공개 저장소에 올리지 않음)
    demo = [dict(id=i + 1, **w) for i, w in enumerate(words) if w['day'] == 1]
    json.dump(demo, open(os.path.join(root, 'src', 'data', 'demo-words.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=0)
    print(len(words), 'words,', sum(1 for w in words if w['example']), 'with examples')

main()
