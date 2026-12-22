# 배포 메모 (2026-12-16 갱신)

- 라이브: https://gustn0508-dev.github.io/tteokip-guild-/ (GitHub Pages, 소스 `main` / 루트)
- 저장소: `gustn0508-dev/tteokip-guild-` (Public)
- 배포는 `main`에 push 하면 Pages가 자동으로 다시 빌드합니다.

## 배포할 때 꼭 같이 할 일 — 캐시 버전 올리기

`index.html` 아래쪽 스크립트/스타일 주소에 붙은 `?v=20261216a` 값을 새 값(예: 날짜+알파벳)으로 바꿔 주세요.
GitHub Pages는 정적 파일을 10분간 캐시하므로, 이 값을 올리지 않으면 길드원 화면에 **옛 JS가 남아** 고친 내용이 안 보입니다.

```bash
python3 - <<'PY'
import pathlib, re
p = pathlib.Path('index.html'); s = p.read_text(encoding='utf-8')
V = '20261216b'   # 새 값
s = re.sub(r'\?v=[0-9a-z]+', '?v=' + V, s)
p.write_text(s, encoding='utf-8')
PY
```

## 데이터

- Supabase `maple_guild_event` **id=200**: 길드원 명단 (`state.members[]`)
- (2026-12-23부터 사이트에서 미니게임·이벤트 기록 탭을 제거함 — 옛 id=201 기록 행은 사이트에서 더 이상 읽거나 쓰지 않음)
- 기존 게임이 쓰는 id(1, 2, 90~99, 196~198)와 겹치지 않는 것을 실제 조회로 확인함

## 권한 (2026-12-16 적용)

- 수정: 등록한 본인 기기(`owned`/`myUid`) 또는 본인이 건 4자리 PIN
- 삭제: 관리자(본캐 닉네임 `야동`)만 — ① 이 기기가 `야동` 항목을 등록/소유, 또는 ② `🔐 관리자` 버튼에서 관리자 PIN 인증(명단의 `야동` PIN 또는 기기에서 처음 한 번 정한 PIN, 세션은 `sessionStorage`)
- 클라이언트만으로 판정하는 구조라, 명단을 직접 고칠 수 있는 사람은 한계가 있습니다(서버 인증 없음).
