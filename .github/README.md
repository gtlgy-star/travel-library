# 여행 서재

여행 사진책을 넘겨 보는 개인용 웹 서재입니다 (React + Vite, 책장 넘김: StPageFlip).

- 이 저장소에는 **웹사이트 코드만** 있습니다. 사진·사진책·여행 기록·인증 정보는 올리지 않습니다.
- 사진책은 소유자의 Google Drive `Travel Library` 폴더에 있고, 서재는 방문자가 **Google 계정으로 로그인한 뒤
  그 사람의 브라우저가 Drive 에서 직접** 불러옵니다. 로그인하지 않으면, 또는 폴더 소유자가 아니면 아무것도 보이지 않습니다.
- 권한은 `drive.file` (이 앱이 만든 파일만)으로, Drive 의 다른 파일에는 접근하지 않습니다.
- `main` 브랜치에 `web/` 이 바뀌면 GitHub Actions 가 빌드해 GitHub Pages 에 배포합니다
  (저장소 변수 `GOOGLE_CLIENT_ID` 필요).

개발: `cd web && npm ci && npm run dev`
