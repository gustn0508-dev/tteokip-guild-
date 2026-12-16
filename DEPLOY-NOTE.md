# 배포 보류 메모 (2026-12-16)

사용자가 **지금은 배포하지 않고 보류**하기로 했습니다. 나중에 "닉네임 작업하자"고 할 때 이어서 진행하면 됩니다.
사이트는 완성돼 있고 로컬에서 6종 게임·명단·기록까지 전부 동작 확인을 마친 상태입니다.

## 남은 일 (배포할 때)

1. 빈 Public 저장소 만들기 — 이름 `tteokip-guild`, README/라이선스 체크 해제
   - Pickle의 GitHub 연결은 **설치 토큰**이라 저장소 생성 권한이 없습니다(`Resource not accessible by integration`). 저장소는 사용자가 만들거나, 앱을 "All repositories"로 설치해야 합니다.
2. 이 폴더에서 push

```bash
cd tteokip-guild
git remote add origin https://github.com/gustn0508-dev/tteokip-guild.git
git push -u origin main
```

3. GitHub Pages 켜기

```bash
gh api -X POST repos/gustn0508-dev/tteokip-guild/pages \
  -f 'source[branch]=main' -f 'source[path]=/' 
gh api repos/gustn0508-dev/tteokip-guild/pages --jq '{status,html_url}'
```

4. 라이브 URL 확인: `https://gustn0508-dev.github.io/tteokip-guild/`
   - 확인 항목: JS 오류 0건 / 부캐 20칸 + [+ 부캐 추가] / 미니게임 1종 이상 실행 / 스크린샷

## 데이터

- Supabase `maple_guild_event` **id=200**: 길드원 명단 (`state.members[]`)
- Supabase `maple_guild_event` **id=201**: 이벤트 결과 기록 (`state.items[]`)
- 기존 게임이 쓰는 id(1, 2, 90~99, 196~198)와 겹치지 않는 것을 실제 조회로 확인함
- 2026-12-16 테스트 후 두 행 모두 빈 배열로 정리해 둠

## 대안 (새 저장소가 어려울 때)

경로가 모두 상대경로라서 `Bangbum-maple` 저장소의 하위 폴더(예: `tteokip/`)에 그대로 올리면
`https://gustn0508-dev.github.io/Bangbum-maple/tteokip/` 로 바로 동작합니다.
