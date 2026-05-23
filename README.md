# Cover Stream

로컬 `music` 폴더에 넣은 MP3/WAV 파일을 브라우저에서 스트리밍하는 작은 웹 플레이어입니다.

## 기능

- MP3/WAV 파일 스트리밍
- 곡 반복재생
- 플레이리스트 생성과 곡 추가/제거
- 곡별 표시 이름, 태그, 작업 메모 편집
- 태그/폴더/곡명 검색

## 사용법

1. 이 폴더 안의 `music` 폴더에 `.mp3` 또는 `.wav` 파일을 넣습니다.
2. 서버를 실행합니다.

```powershell
.\start-server.ps1
```

3. 브라우저에서 `http://localhost:4173`을 엽니다.

파일을 추가하거나 삭제한 뒤에는 웹 화면의 새로고침 버튼을 누르면 목록이 다시 갱신됩니다.

편집 페이지는 `http://localhost:4173/edit.html`에서 열 수 있습니다.

곡 태그와 플레이리스트 정보는 `data/library.json`에 저장됩니다. 실제 MP3/WAV 파일과 이 JSON 데이터는 GitHub에 올라가지 않도록 제외되어 있습니다.

## Docker로 실행

`music` 폴더는 컨테이너 안의 `/app/music`으로 연결됩니다.
`data` 폴더는 컨테이너 안의 `/app/data`로 연결되어 플레이리스트와 태그가 유지됩니다.

```powershell
docker compose up --build
```

백그라운드로 실행하려면:

```powershell
docker compose up --build -d
```

중지하려면:

```powershell
docker compose down
```
