# 차력토익 (1단계 프로토타입)

토익 단어를 카드로 익히는 모바일 웹앱입니다. 1단계에서는 아래 두 가지를 만들었습니다.

- **선생님**: 반 만들기, 초대 코드·링크로 학생 받기(승인/거절), 이름·휴대폰으로 직접 추가, 퇴원·재등록, "이전 수강생" 표시
- **학생**: 아이디로 가입, 초대 코드로 반 가입 요청, Day 1~20 단어장, 암기카드(뜻·품사·예문·US/UK/AU 발음, 알아요/몰라요, 별표, 자동 넘김)

## 지금 바로 써 보기 (체험 모드)

Supabase를 연결하지 않으면 앱은 **체험 모드**로 동작합니다. 가짜 반과 학생이 들어 있고, 데이터는 그 기기(브라우저)에만 저장됩니다. 로그인 화면의 "선생님으로 / 학생으로" 버튼으로 둘러볼 수 있습니다. 체험 모드에는 Day 1(예문 포함)만 들어 있습니다.

```bash
npm install
npm run dev      # http://localhost:5173
```

## 실제 서버(Supabase) 연결하기

1. [supabase.com](https://supabase.com) 에서 무료 계정을 만들고 **New project** 를 만듭니다. (Region: Northeast Asia (Seoul))
2. 왼쪽 메뉴 **SQL Editor** 에서 [`supabase/schema.sql`](supabase/schema.sql) 전체를 붙여 넣고 **Run**.
3. 같은 곳에서 `seed.sql`(단어장 1,612개, 저장소가 아니라 프로젝트 파일로 따로 전달)을 붙여 넣고 **Run**.
4. **Authentication → Sign In / Providers → Email** 에서 **Confirm email** 을 끕니다. (학생은 이메일 대신 아이디로 가입하기 때문)
5. **Project Settings → API Keys** 에서 **Project URL** 과 **Publishable key** 를 복사해 `.env` 파일(`.env.example` 참고)에 넣습니다. 이 두 값은 앱에 공개되어도 괜찮은 값입니다. **secret key 는 절대 넣지 마세요.**
6. 앱에서 선생님 본인 계정으로 회원가입한 뒤, SQL Editor 에서 아래 한 줄로 선생님 권한을 줍니다.

   ```sql
   update public.profiles set role = 'teacher' where username = '내아이디';
   ```

## 폴더 구성

| 경로 | 내용 |
| --- | --- |
| `supabase/schema.sql` | 데이터베이스 표, 보안 규칙(누가 무엇을 볼 수 있는지), 가입·승인·퇴원 기능 |
| `scripts/build-seed.py` | 단어장 엑셀 → `seed.sql` 변환 (예문 tsv 합치기) |
| `data/examples_day1.tsv` | Day 1 예문 초안 80개 (AI가 새로 쓴 문장, 선생님 검수 필요) |
| `src/lib/supabaseApi.ts` | 실제 서버와 주고받는 코드 |
| `src/lib/demoApi.ts` | 체험 모드용 가짜 서버 |
| `src/lib/speech.ts` | 발음 재생 (1단계: 기기 내장 음성, 무료) |
| `src/pages/` | 화면들 |

## 알아 둘 점

- **발음**: 지금은 휴대폰·PC에 내장된 음성(Web Speech)을 써서 비용이 없습니다. 기기에 따라 영국·호주 음성이 없으면 비슷한 영어 음성으로 나옵니다. 아이폰·안드로이드에는 대부분 세 억양이 다 있습니다. 나중에 고품질 음성 파일(뉴럴 TTS)로 바꿀 때는 `speech.ts` 만 고치면 됩니다.
- **예문**: 엑셀에 예문이 없어 Day 1만 초안을 넣었습니다. 나머지 Day는 검수 방식이 정해지면 같은 형식(tsv)으로 추가합니다.
- **초대 문자 자동 발송**: 비용이 들어서 1단계에서는 뺐습니다. 선생님이 "초대 메시지 복사"로 카카오톡에 붙여 보내면 됩니다.
- **퇴원**: 반에서 빠지고 단어장 접근이 막히며, 다른 반에 재원 중이 아니면 학습 기록이 삭제됩니다. 수강 이력은 남아 재등록 시 "이전 수강생"으로 표시됩니다.
