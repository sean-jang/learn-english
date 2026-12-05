# 영어 노트 웹앱

아이폰 Safari에서 열고 홈 화면에 추가해 쓰는 웹앱(PWA)입니다. 예전 iOS 앱(`ios/`)과
같은 기능을 하며, 설치·재서명이 필요 없습니다. Google Sheets를 직접 읽고, 복습 결과와
"잘못된 교정" 숨김만 시트에 씁니다. 별도 서버는 없고 GitHub Pages에서 정적 파일로 돌아갑니다.

## 구성

| 파일 | 역할 | 예전 iOS 파일 |
|---|---|---|
| `index.html`, `css/style.css` | 화면 틀, 두 탭(오늘의 학습·복습), 라이트·다크 색 | `App/`, `Views/Palette.swift` |
| `js/app.js` | 화면과 상태, 복습 결과·숨김 기록, 새 수업 알림 | `Views/*`, `Data/AppModel.swift` |
| `js/learning-rules.js` | `english_learning/learning_rules.py` 이식 | `Logic/LearningRules.swift` |
| `js/word-diff.js` | 말한 문장과 정답 단어 비교, 평가 제안 | `Logic/WordDiff.swift` |
| `js/sheets.js` | Sheets v4 REST, 헤더 이름으로 읽기·쓰기 | `Data/SheetsClient.swift` |
| `js/auth.js` | Google 로그인(리디렉트 방식, 비밀값 없음) | `Data/GoogleAuth.swift` |
| `js/speech.js` | 음성 인식(stop 버튼으로만 종료), 정답 읽어주기 | `Speech/SpeechRecognizer.swift` |
| `js/config.js` | Google 클라이언트 ID, 복습 알림 시각 | `Data/AppConfig.swift` |
| `sw.js`, `manifest.webmanifest`, `icons/` | 홈 화면 앱, 오프라인 시 화면 캐시 | |

## 처음 설정

1. Google Cloud Console(Mac 배치와 같은 프로젝트) > API 및 서비스 > 사용자 인증 정보 >
   OAuth 클라이언트 ID 만들기 > 유형 **웹 애플리케이션**.
   - 승인된 JavaScript 원본: `https://<github 아이디>.github.io`
   - 승인된 리디렉션 URI: 앱 주소 그대로(끝의 `/` 포함), 예 `https://<github 아이디>.github.io/learn-english-web/`
2. 만든 클라이언트 ID를 `js/config.js`의 `googleClientId`에 넣고 배포합니다.
3. 아이폰 Safari로 앱 주소를 열고 공유 > **홈 화면에 추가**.
4. 홈 화면 아이콘으로 연 뒤 ⚙︎ 설정에서 스프레드시트 ID를 저장하고 Google로 로그인합니다.
   홈 화면 앱은 Safari와 로그인 정보를 따로 쓰므로 여기서 한 번 로그인해야 합니다.
5. 설정 > "매일 20시 복습 알림을 캘린더에 추가"로 반복 일정을 넣습니다.

## 알아둘 점

- 로그인 토큰은 1시간짜리입니다. 만료되면 앱이 Google로 잠깐 다녀와 자동으로 갱신합니다
  (화면이 한 번 깜빡임). Google 세션까지 끝났으면 로그인 버튼을 다시 누릅니다.
  refresh 토큰을 쓰지 않아 OAuth 동의 화면이 "테스트" 상태여도 7일 만료 문제는 없습니다.
- 웹앱은 서버 없이 정해진 시각에 푸시를 보낼 수 없습니다. 매일 복습 알림은 캘린더 반복 일정으로,
  새 수업 알림은 앱을 열었을 때 화면 상단 안내(알림 권한을 켜면 시스템 알림도)로 받습니다.
  복습 카드 수는 알림 권한을 켜면 홈 화면 아이콘 배지로 보입니다.
- 음성 인식은 Safari의 Web Speech API(Apple 음성 인식)를 씁니다. iOS 앱과 달리 온디바이스
  전용을 강제할 수 없습니다. 인식이 안 되는 환경에서는 입력란이 나오고 키보드 🎤로 받아쓰기를 할 수 있습니다.
- 단어 비교는 저장된 정답과의 비교라 다르지만 맞는 문장도 "다름"으로 보입니다. 최종 평가는 직접 고릅니다.
- 녹음은 저장하지 않습니다. 폰에는 스프레드시트 ID, 로그인 토큰, 본 수업 날짜 목록만 남습니다.

## 테스트

- `node --test tests/*.test.mjs` : 학습 규칙·단어 비교·시트 쓰기 범위 (Node 18 이상)
- 상위 폴더에서 `python3 -m unittest tests.test_web_parity` : 무작위 행 300건을
  `learning_rules.py`와 이 웹앱 규칙에 넣어 결과가 같은지 확인 (Node 없으면 건너뜀)

## 로컬에서 보기

`python3 -m http.server 8000` 후 `http://localhost:8000`. Google 로그인은 OAuth 클라이언트에
`http://localhost:8000`을 원본·리디렉션 URI로 추가해야 됩니다.
