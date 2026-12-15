# CLAUDE.md

這份文件給在這個 repo 工作的 Claude 閱讀。內容整理自專案規劃時的討論，修改重要決定時請一併更新。

## 專案背景

- CobrasOB（新北）是一支約 30 人的 OB 棒球隊，成員多為 40～50 歲的爸爸，因小孩參加社區少棒而聚在一起，棒球程度落差大。
- 維護者是隊長本人，前端工程師，熟悉 React 與 Firebase，**偏好 JavaScript，不使用 TypeScript**。
- 使用者幾乎都從 LINE 群組點連結、在 LINE 內建瀏覽器裡打開。手機優先，桌機只是附帶。

## 技術決策（以及為什麼）

- **Vite + React 18 + react-router-dom 6，JavaScript（.jsx）**。不要引入 TypeScript。
- **Firebase Spark 免費方案**：只用 Auth 與 Firestore。不用 Cloud Functions（需要 Blaze 付費方案）。
- **LINE 登入用 custom token**：LIFF 取得 LINE ID token → Netlify Function `line-auth` 向 LINE verify API 驗證 → 查 `lineBindings` → firebase-admin 發 custom token（claims：`playerId`、`admin`）→ 前端 `signInWithCustomToken`。不用 Firebase OIDC provider（需付費升級，且在 LINE 內體驗較差）。
- **Netlify** 放網頁與 Function。SPA 由 `netlify.toml` 的 redirect 處理。
- 狀態管理只用 React context + Firestore `onSnapshot`（`src/hooks/useFirestore.js`），不另外引入狀態管理套件。
- **圖片不用 Firebase Storage**（需升級 Blaze 並綁信用卡，且免費額度只限 us-central1／us-east1／us-west1 的 bucket）。球具照片在瀏覽器縮成 JPEG 資料網址（`src/lib/image.js`，約 25 萬字元以內），存在 Firestore 的 `bagPhotos`。之後若真的需要更多、更大的照片，再改成 Storage 存網址。球員頭像同樣做法（`imageToAvatarDataUrl`：裁成正方形、縮成 160px），存在 `playerPhotos`。
- **選完照片會先開裁切視窗**（`CropSheet.jsx`，用 `react-easy-crop`，釘死 6.2.4）：拖曳移動、兩指／滑桿／滾輪縮放；頭像是圓形框 1:1、球具照片是 4:3（跟列表上顯示的比例一致）。視窗只回傳原圖像素的裁切範圍 `{x, y, width, height}`，實際裁切與縮小仍在 `image.js`（兩個函式第二個參數 `area`，沒給就退回整張／中間裁正方形）。裁切視窗疊在編輯視窗上，所以 `Sheet` 有 `closeOnBackdrop={false}`：滑鼠拖曳到框外放開不能被當成點背景而誤關。
- **Firestore 快取**（`src/lib/firebase.js`）：用 `persistentLocalCache`（IndexedDB，多分頁版）。每次重新打開 app 都是一次完整的頁面載入，原本要等連線建好、整批資料下載完，計分板才有數字；有快取後，球員、活動、出席人數先用上次的資料立刻顯示，伺服器的最新資料回來後自動更新（所以最多短暫看到上次的數字，不會是空的）。IndexedDB 用不了時 SDK 會退回記憶體快取，`createDb` 另外 catch 了「已初始化」（Vite 熱更新重跑這個檔）的情況。本機 Emulator 也一樣會快取：重新 seed 後，若分頁是關著的，再打開會先看到舊資料一瞬間，連上後就會被伺服器的資料蓋掉。**新開的監聽只要快取裡有任何一筆符合的文件，Firestore 就會立刻交出一份「部分」結果、不等伺服器**（例如別的 query 先載入的「我自己的出席紀錄」，計分板就曾在實機顯示 `0 / 0 / 1 / 37` 長達約 15 秒）。所以 `useQuery` 會回傳 `fromCache`（用 `includeMetadataChanges`），**數字必須正確的地方（計分板）要等 `fromCache` 變 false 才顯示，之前顯示「–」**；只看 `loading` 擋不住。活動視窗的出席名單／人數還沒套用這個處理。實機那約 15 秒的根本原因還沒查出來（SDK 預設已開 `experimentalAutoDetectLongPolling`；SDK 在伺服器 10 秒沒回應時會把狀態轉成離線）。2026-12-15 另有一筆線索：手機連公司 Wi-Fi 時即時連線會卡住、改用電信網路就正常（見尾牙抽獎那段），不確定跟這個是不是同一個原因。**LINE 內建瀏覽器的 IndexedDB 是否跨次開啟保留也還沒實機確認**；若沒保留，行為等同沒有快取，不會壞。
- **新版本提示**：LINE 內建瀏覽器常把頁面留在背景好幾天，部署後使用者還在跑舊版。做法是 build 時（`vite.config.js` 的 `versionFile` plugin）產生一個編號（建置時間，不用 commit hash：只改 Netlify 環境變數重新部署時 commit 不變、但 `VITE_*` 會被烤進程式碼），同時寫進程式碼（`__BUILD_ID__`）和 `dist/version.json`；`useAppUpdate` 在載入、回到前景／取得焦點（30 秒內只查一次）、停在前景時每 10 分鐘，用 `no-store` 抓 `/version.json` 比對，不同就在頁籤列上方浮出 `UpdateBanner`（「有新版本，點一下更新」→ `location.reload()`）。`UpdateBanner` 掛在 `App` 最外層（登入中、綁定、邀請碼、錯誤畫面也收得到；開著視窗時會被視窗蓋住，關掉才看得到）。**一般只提示、不自動重整**（使用者可能正在填表單或裁切照片）；**唯一會自動重新載入的情況**：離開畫面超過 30 分鐘（`AWAY_RELOAD`）再回來、發現新版、而且畫面閒置（沒有 `.overlay` 視窗開著、沒有填到一半的文字欄位，見 `isIdle`），這是為了讓「iOS 桌面 app 一直沒關、不會點提示條」的人也能更新。重載後的頁面沒有離開紀錄，不會連環重載。離開／回來用 `visibilitychange` 加 `pagehide`／`pageshow` 判斷（iOS bfcache 還原頁面不一定發 visibilitychange）；這幾個 iOS 事件的實機行為還沒確認。**提示條上線（2026-11-13 23:34）之前就載入、之後一直沒重開的頁面沒有偵測功能，無法遠端通知，只能等使用者自己重開**；本機 `npm run dev` 不檢查；讀不到版本檔（離線、不存在）一律當沒有新版。`netlify.toml` 對 `/version.json` 設 `no-store`。不用 service worker（快取行為複雜、LINE 內建瀏覽器支援不穩）。這只是提示、不是強制更新：若哪天有舊版不能再用的重大變更（例如資料結構遷移），要另外加「最低版本」機制。**已在 LINE 實機驗證（2026-11-14）**：部署後，開著舊頁面的 LINE 回到前景會跳出提示，按「更新」後 `location.reload()` 確實抓到新頁面、提示條消失，不需要 `location.replace` 加版本參數的退路。
- 不做主動推播（LINE Messaging API 推播到群組依人數計費）。公告用管理頁「複製文字」或 `liff.shareTargetPicker()`。

## 環境

| 環境 | 資料 | 登入 |
|---|---|---|
| 本機 `npm run dev` | Firebase Emulator（專案 `demo-cobras`）+ seed 假資料 | 從名單選人（`src/lib/devAuth.js` 產生未簽章 token） |
| Netlify branch / preview | Firebase dev 專案 | 真的 LINE（測試用 LIFF app） |
| Netlify production | Firebase prod 專案 | 真的 LINE（正式 LIFF app） |

- `.env.development` 只含 Emulator 設定，可以 commit。正式值放 Netlify 環境變數。
- **原則：本機永遠不要寫入 prod 專案。** 需要看正式資料請用 Firebase Console。
- seed 腳本寫入雲端時必須輸入專案 ID 確認，這一步由人本人輸入，不要用管線代填。
- Firebase 專案：dev＝`cobras-ob-dev`、prod＝`cobras-ob-prod`（Firestore 都在 `asia-east1`）。服務帳戶金鑰放專案根目錄、已被 gitignore：`service-account.json`（dev）、`service-account-prod.json`（prod）。
- **現況（2026-11-12）**：Netlify Production 已連 prod，LINE 登入與綁定在正式環境驗證通過；真實名單已匯入 prod。branch / preview 的環境變數是 dev 值，但還沒有對應的測試用 LIFF（見待辦）。
- Netlify 的 Secrets scanning 會因為「變數值出現在 repo 檔案」讓 build 失敗（例如 README 裡寫了專案 ID）。公開的 `VITE_*` 值已用 `SECRETS_SCAN_OMIT_KEYS` 排除；不要關掉整個掃描，那會連服務帳戶金鑰與 `INVITE_CODE` 的保護一起關掉。
- 改 `firestore.rules` 或索引之後，要分別部署到兩個專案：`firebase deploy --only firestore --project cobras-ob-prod`（dev 同理）。

## 資料結構（Firestore）

```
players/{playerId}            name, nick, number, isAdmin, role, positions[], batsThrows,
                              relation, experience, skill, job, favoriteTeam, bound, pictureUrl
events/{eventId}              date('YYYY-MM-DD'), dateKey(20261115), start, end,
                              type(practice|hardball|rubberball|softball|party), title, place, opponent, jersey, note,
                              status(on|rain), seriesId
events/{eventId}/attendance/{playerId}
                              playerId, eventId, rsvp(yes|late|no|null), updatedAt
bags/{bagId}                  name, items[{name,qty}], requiredFor[]（必帶場合：practice|hardball|rubberball|softball，沒有這欄位＝不必帶）, holderId
bagPhotos/{bagId}             dataUrl, updatedAt   （球具照片，文件 ID 同 bagId；另放一個集合，只有球具頁與管理頁訂閱）
playerPhotos/{playerId}       dataUrl, updatedAt   （球員自己上傳的頭像，文件 ID 同 playerId；160px 方形 JPEG，約 5～10KB）
handoffs/{handoffId}          bagId, bagName, fromId, toId, byId, missing, createdAt   （保管紀錄，建立後不可改）
draws/{drawId}                title, oncePerPerson, open, prizes[{id,name,qty}], pool[playerId], phase(idle|spinning|revealed),
                              prizeId, winnerEntryId, winners[{id,prizeId,playerId,at,byId,voided?}]   （尾牙抽獎，一場一份文件）
lineBindings/{lineUserId}     playerId, lineName, boundAt   （只有 Function 寫入，管理者可讀、可刪）
```

- 守備位置 `positions[]` 只有投手、捕手、一壘手、內野手、外野手（`POSITIONS`），可複選；點將錄的「內野」篩選包含一壘手與內野手。
- 管理職 `role` 只有隊長、副隊長、總務、教練、卸任管理（`ADMIN_ROLES`）或空字串；有管理職就是管理者（`isAdmin` 跟著設成 true），沒有就是一般隊員。各管理職的權限完全相同、沒有分級，差別只在標示身分；卸任管理是已卸任但仍保有管理權限的人。每個職務可以有多人，一人只有一個職務。管理頁用下拉選單設定（`setPlayerRole`），球員自己改不了。
- 出席紀錄的文件 ID 就是 playerId，一人一場一筆。人數統計在前端算，不維護計數器。
- 出席回覆有「會到」`yes`、「會遲到」`late`、「不會到」`no` 三種，**不做「未定」**（模稜兩可、統計也不好用）；還沒回覆的人算「尚未回覆」。舊資料裡殘留的 `maybe` 也當成尚未回覆。按鈕與名單分組的順序就是 `RSVP_LABEL` 的 key 順序。
- **不做當日簽到**：實務上出席全憑自由心證，簽到只會多一道手續。出席統計一律以回覆為準，**會到算 1、會遲到算 0.5**（權重在 `constants.js` 的 `ATTEND_WEIGHT`），是「出席加權次數／已舉辦活動數」（會遲到出現小數，例如 `2.5/4`），已舉辦＝日期已過且沒有因雨取消（`heldEvents`）。出席統計的查詢是 `rsvp in ['yes','late']`（`useAllAttended`、`usePlayerAttended`），沿用原本的 collection group 索引。**活動當天的人數（計分板、活動視窗、公告）算人頭、不加權**：會遲到的人也算會來，「會到 N 人」＝會到＋會遲到，另外標出遲到幾人；投手、捕手缺口也把會遲到的人算進去。**唯一的例外是活動視窗的「會到 N 人，還差 M 人才夠開賽」：只算會到、不算會遲到**（開賽人數見 `minPlayers`：壘球 10、其他 9；遲到的人還沒到場，不能算進開賽人數），遲到的另外標在後面「（另有 N 人會遲到）」。管理頁的出席排行標題右邊有年份下拉單，預設今年（也可選有活動的其他年份或「全部年份」）；球員卡的出席欄依年度分行列出（`2026 2/4 (50%)`，年份由小到大，`attendanceByYear`）。
- 職業 `job`、支持球隊 `favoriteTeam` 是選填的自由文字，由球員本人在「編輯我的球員卡」填寫。
- 週末月曆不顯示已經過去的週（週日早於今天）；過去的活動在清單的「已結束的活動」裡看。
- 重複練球展開成多筆活動文件（`seriesId` 串起來），不存 RRULE。
- 管理頁可以編輯單場活動（`updateEvent`，欄位與新增活動共用 `EventFields`）：**只改那一場**，不連動同系列；狀態（雨天取消）另用 `setEventStatus`；出席回覆存在活動底下，改日期也不受影響。目前只能編輯「即將舉行」的活動；刪除活動會連出席回覆一起刪除。
- 日期一律以**台北時間**為準（`src/lib/dates.js`）。
- 球衣 `jersey` 的選項在 `JERSEYS`（條紋衣、練習衣、隨意穿；新增活動預設練習衣，`DEFAULT_JERSEY`）。活動備註 `note` 是選填的自由文字（可多行），管理者在新增／編輯活動時填；有填才會顯示在活動視窗（「備註」）與公告文字（📝）。重複練球建出的每一場都會帶同一份備註。
- 集合名稱與狀態值從 `src/lib/constants.js` 引用，不要在各處手打字串。
- 所有 Firestore 寫入集中在 `src/lib/actions.js`。

## 權限（firestore.rules）

- 已通過 LINE 驗證但尚未綁定的人只能讀 `players`（用來選自己）。
- 球員只能改自己的出席紀錄（只有 `rsvp`，值為 `yes`／`late`／`no`）、自己的球員卡（不能改 `isAdmin`、`bound`、`pictureUrl`）。
- `pictureUrl`（LINE 頭像網址）只有 `line-auth` Function 在登入時寫入，來源是 LINE ID token 的 `picture`；解除綁定時清掉。已綁定的人每次打開 app 都會在背景重新換 token，所以在 LINE 換頭像後重新打開就會更新（不是即時）。
- 球員也可以在「編輯我的球員卡」自己上傳頭像（`playerPhotos`，只有本人能寫、`dataUrl` 不超過 8 萬字元；本人或管理者能刪）。Avatar 的優先順序：自己上傳的 → LINE 頭像 → 姓氏，其中一個載入失敗就換下一個。LINE 沒有開放 API 讓第三方改使用者的 LINE 頭像，所以**無法把自訂頭像同步回 LINE**；「改回用 LINE 頭像」鈕做的是刪掉自己上傳的那張，並呼叫一次 `exchange({ silent: true })` 讓 `line-auth` 把最新的 LINE 頭像寫回。`playerPhotos` 由 `TeamDataProvider` 訂閱一次（全隊約 30 張、各約 10KB），**不算進 loading／error**（頭像只是裝飾）。解除綁定、刪除球員時要一併刪掉 `playerPhotos`，免得換人綁同一個位子時還看到前一個人的照片。
- 球具保管一步完成、沒有輪值：任何成員都能接手（只能把 `holderId` 改成自己，不需原保管人同意）；指定別人保管只有管理者。每次換手寫一筆 `handoffs`（`byId` 不等於 `toId` 代表是管理者指定）。
- 球具新增、編輯（名稱、品項、必帶場合、照片）、刪除只有管理者，在「管理」頁的「球具管理」。`bagPhotos` 成員可讀、管理者可寫，rules 限制只有 `dataUrl`、`updatedAt` 兩個欄位且 `dataUrl` 不超過 40 萬字元。刪除球具時 `handoffs` 保留（上面記有當時的球具名稱）。
- 尾牙抽獎 `draws`：成員可讀、只有管理者可寫（開抽、揭曉都在管理者的瀏覽器裡執行）。驗證 rules 時要直接對 Firestore 寫入（`setDoc`／`updateDoc`），不能只呼叫 `actions.js`：那裡的交易會先用自己的檢查擋掉（例如「已經抽完了」），根本沒送出寫入，看起來像被 rules 擋住其實不是。
- 改 rules 時請在 Emulator 實際操作驗證。

## 設計規範

- 配色取自隊徽：黑（標題列、計分板）、橘（主色）、米白。token 在 `src/styles/tokens.css`。
- **外觀預設深色，標題列右上角有三段切換**（淺色／自動／深色，`src/components/ThemeToggle.jsx`，樣式抄自 riversidesoftballclub.netlify.app 的做法）。偏好存在 localStorage（`cobras:theme`，`src/lib/theme.js`），套用方式是設定 `<html data-theme="light|auto|dark">`；`index.html` 有一小段內嵌 script 在畫面出現前先套用，避免閃一下，key 與預設值要跟 `theme.js` 一致。**沒選過就是深色、不是自動**：LINE 內建瀏覽器是否跟著系統外觀不確定，預設跟隨的話手機是淺色時會讓全隊突然看到淺色畫面。「自動」才跟手機（`prefers-color-scheme`）。調配色時，`tokens.css` 裡 `@media (prefers-color-scheme: dark)` 區塊與 `:root[data-theme="dark"]` 兩處的值要一起改。若發現在球場陽光下反光難讀，淺色模式隨時可以自己切。
- 切換鈕在標題列（永遠黑底），所以它的顏色寫死、不跟著主題變；本機的「切換身分」按鈕放在「本機測試資料」那條，才不會擠到標題列。
- 分頁圖示：賽程＝月曆、點將錄＝名片、球具＝交叉球棒加棒球、管理＝齒輪（`TabBar.jsx`）。球棒的線稿取自 IconOven（MIT）。目前頁籤上方的橘色標示條整列只有一條（`.tabbar .bar`，位置由 `--i`、`--n` 算），換頁時用 `left` 轉場滑到目標那格，不是各頁籤自己的 `::before`；做法跟外觀切換的圓點相同，`prefers-reduced-motion` 時不滑動。
- 首頁主角是「計分板」：黑底、橘色發光數字，顯示下一場日期、是否照常、出席人數；整塊可以點，直接開該場的活動視窗。**挑哪一場**：現在正在進行的這場，結束時間過了就換成之後最近的一場（`hasEnded`，台北時間，到結束時間就算結束）。同一天有好幾場時不能只拿「今天最早的」（那場可能早就打完了）。`SchedulePage` 用 `useMinuteTick` 每分鐘和回到畫面時重新計算，所以不操作也會自己換場。注意 `isPastEvent` 仍只看日期：今天已經結束的活動還是留在清單的「即將舉行」，要到隔天才進「已結束的活動」，出席統計的「已舉辦」也是一樣（`heldEvents`）。其他元件保持安靜。
- 大字（基準 17px）、大按鈕（最小約 48px 高），使用者是中年爸爸、常在戶外陽光下操作。
- 管理頁的列表（活動、球具、球員）每列只放一顆「更多」（`RowMenu`），所有動作在點開的底部視窗裡；危險動作（刪除）放最後、用紅色，刪除前仍有確認。不要在列裡並排多顆按鈕或下拉單，手機放不下會掉行。需要在列上看到的狀態（例如雨天取消）用標籤顯示。
- **管理頁分成四組（活動／球具／球員／排行），頁頂分段切換、一次只顯示一組**，不然一整串太長（`AdminPage.jsx` 的 `TABS`，樣式 `.seg.full`）；所有分段切換（`.seg`，賽程頁的清單／週末月曆也是）的橘色底塊整列只有一個（`<span className="thumb">`，位置由 `--i`、`--n` 算），換格時用 `left` 轉場滑過去，做法同下方頁籤的標示條，`prefers-reduced-motion` 時不滑動；新增分段時要放 `.thumb` 並設 `--n`、`--i`（不要用 `.pill` 當 class 名，已被出席標籤佔用）。最常用的活動（活動狀態、LINE 公告）放第一組。選到哪一組記在 `sessionStorage`（`cobras:admin-tab`）：切到別的頁籤再回來、重新載入都停在原本那組，重開 app 回到第一組。「新增活動」「新增球員」「新增球具」都是區塊標題右邊的按鈕（`.sec-row` 加 `.btn.small`）、點了開底部視窗（`EventCreateSheet`、`PlayerAddSheet`、`BagSheet`），不要把表單直接攤在頁面上。新增活動送出後，同一次停留在管理頁時再開視窗會帶回上次的欄位（連續建聯賽賽程只要改日期與對手）。球員列表有搜尋（姓名、綽號、背號）與「全部／尚未綁定／管理者」篩選，30 人不做分頁。
- 搜尋框用 `SearchBox.jsx`：有字才出現自己畫的清除鈕（點擊範圍 44px，清除後**不聚焦**輸入框，手機鍵盤才不會跳出來），並用 CSS 關掉瀏覽器內建的 ×（藍色、很小、各家長得不一樣）。
- 字體：Alfa Slab One（隊名）、Barlow Condensed（數字）、Noto Sans TC（內文）。
- 介面文字用台灣繁體中文，口語、直接。

## 產品原則

- 降低門檻優先：打開就自動登入，不要求填寫不必要的資料。
- 上線前只需要基本名單（姓名、綽號、背號、管理職），其餘由本人在「編輯我的球員卡」補。
- 「與眼鏡蛇的關係」（`relation`）是選填的自由文字，例如「小孩五年級」「少棒校友」「朋友介紹」，由本人在「編輯我的球員卡」填寫；提示「只有隊員看得到、有小孩不必寫全名」。原本欄位叫 `kid`（小孩），但不是每個人都因小孩而來，所以改名；prod 還沒匯入名單時改最省事，之後再改就要寫遷移。球員視窗的標籤較長，所以 `.kv` 加 `wide` 變體放寬標籤欄。
- 點將錄不放能力評分，避免程度落差造成尷尬。
- **必帶球具**：球具袋有「必帶場合」（`requiredFor`，練球／硬式／軟式／壘球可複選，聚會沒有；顯示順序固定，由 `BAG_EVENT_TYPES` 決定、與勾選先後和存的順序無關；常數 `BAG_EVENT_TYPES`、`BAG_TYPE_LABEL`），管理者在球具編輯視窗勾選。活動視窗（即將舉行、沒有雨天取消）的「必帶球具（n 項）」區塊（`BagNeeds.jsx`，判斷在 `src/lib/bags.js`）列出這種活動要帶的袋子。**球具不另外簽到，到不到看「保管人」對這場的回覆**（保管人已經回覆過一次，不要讓人多按一次；換保管人後自動換成新保管人的狀態）：會到＝綠框、會遲到＝黃框（沿用會遲到的 `--maybe`）、不會到或沒有保管人＝紅框、還沒回覆＝灰色虛線框。**「尚未回覆」刻意不用紅色**：活動剛建立時全隊都沒回覆，會變成一整排紅框、失去警示力，要等保管人真的按「不會到」才轉紅。每種狀態除了框色還有 ✓△✕？ 符號與文字（有人紅綠色盲、又常在陽光下看手機）。綠色 token `--ok`／`--ok-soft` 只用在這個區塊（「會到」按鈕仍是橘色），三處主題都要有。紅框附「我來保管」（直接開接手視窗，會到的人當場接手）；管理者另有「指定保管人」。已結束的活動不顯示（保管人會換，顯示的是現在的保管人、不是當時的）。LINE 公告多一行 `🎒 必帶球具`，保管人不會到的另加 ⚠️ 提醒先轉交。保管人只有一個人，轉交後所有未來場次都換成新保管人（沒有「只有這場換人帶」）。**舊球具沒有 `requiredFor`＝不必帶、不會有提醒，上線後要由管理者到球具管理逐一勾選**。保管人按「不會到」的當下就提醒他轉交，還沒做。
- 位置缺口（沒有投手、捕手、會到的人不足開賽人數）要明顯提示；人數不足的寫法是「還差 N 人才夠開賽」，不要寫「不到 9 人」（會被讀成 9 人不會到）。**壘球不看投手、捕手，開賽人數是 10 人**（其他 9 人）：`constants.js` 的 `minPlayers(type)`（`MIN_PLAYERS_BY_TYPE`）、`BATTERY_CHECK_TYPES`（練球、硬式、軟式才提醒還缺投手捕手）；活動視窗與 LINE 公告文字都照這個，壘球的活動視窗只剩「會到 N 人，還差 M 人才夠開賽」一個標籤。聚會不提醒任何缺口。
- 活動視窗（即將舉行的活動）的「出席名單」標題旁，**管理者**有「全螢幕名單」按鈕（`LineupSheet.jsx`）：蓋滿整個畫面，分「會到／會遲到／不會到／尚未回覆」四區，每區兩欄（依背號由左到右、由上到下）列出背號、全名、守位，全名後面空一格接綽號（現場都叫綽號，對得上人）。背號用等寬字體，個位數改成全形數字（２），並放在固定寬度（兩個字寬）的格子裡置中，個位數和兩位數的中心線才對得齊（不另外載入 CJK 等寬字型）。用途是隊長到場後對照著填紙本的先發名單，所以字大、不放能力；一般隊員看不到這顆按鈕。`Sheet` 有 `full` 屬性可做全螢幕版，疊兩層視窗時 Esc 只關最上面那層。
- **活動視窗可以切換場次**（`EventSheet` 的 `onNavigate`，只有賽程頁有傳）：照時間順序（`events` 已排序）切到前一場／下一場，已結束的活動也在這個順序裡，不分「即將舉行」與「已結束」。手機左右滑動（往左滑＝下一場）、桌機按標題列的 ‹ › 或鍵盤左右鍵；兩顆箭頭手機也看得到（當作滑動的提示），沒有前／後一場時變淡且不能按，`aria-label`／`title` 寫著目標場次。通用的部分在 `Sheet` 的 `nav` 屬性（`{ onPrev, onNext, prevLabel, nextLabel }`），別的視窗要切換也能用；**沒給 `nav` 時完全不綁觸控事件**（裁切照片的視窗要拖曳，不能被當成滑動）。滑動要橫向至少 60px 且橫向位移大於縱向的 1.5 倍，不然會跟上下捲動打架。portal 的事件會沿 React 樹往上冒，所以 `Sheet` 用 `currentTarget.contains(target)` 擋掉疊在上面的全螢幕名單的滑動；方向鍵與 Esc 一樣只有最上層視窗處理，在輸入框裡不處理。`EventSheet` 外層管切換、內層 `EventBody` 以活動 id 當 `key`：換場時出席資料的訂閱整個重來，**不會短暫顯示上一場的名單**（`useQuery` 換 query 時舊資料會留著，直接換 id 會看到上一場）；出席名單第一批資料還沒到時顯示「讀取出席名單中…」，不畫成「全部尚未回覆」；「你會出席嗎？」的按鈕用首頁就載好的 `myAttendance`，換場時馬上是對的。內容換場時從滑動的方向滑進來（`.slide-next`／`.slide-prev`，`prefers-reduced-motion` 時不動）。**手機滑動在 LINE 內建瀏覽器的實機行為還沒確認**（本機只用合成觸控事件測過）。
- **首頁同一天有兩場以上時，回覆區改成「整天一起回覆」**（`DayRsvp.jsx`，一天只有一場就是原本的單場回覆，不動）。`SchedulePage` 算出計分板那天還沒結束的所有場次（`dayEvents`，同日期且 `!hasEnded`，所以第一場打完後剩一場就退回單場畫面）；上面一排「全部會到／會遲到／不會到」一次回覆整天（`setRsvpMany`，一個 `writeBatch`，全部成功或全部失敗），再按一次同一顆就取消；每一場都是同一個回覆那顆才亮，各場不一樣時三顆都不亮。下面每場各一排（`RsvpButtons` 的 `small`），可以個別調整，標題列點下去開該場的活動視窗（在視窗裡可以左右滑到別場）。雨天取消的場次也列出但不能回覆，批次回覆跳過它。標題寫「今天」或「12/9（週三）」（計分板挑的不一定是今天）。計分板本身仍只顯示 `next` 那一場的數字。
- **比賽要提醒「提前 1 小時集合」，但只有「當天、同一個場地的第一場比賽」**：後面的場次人早就在球場了（聯賽常常一個場地連打兩場），練球與聚會不提醒。判斷在 `src/lib/gather.js` 的 `gatherTime`，**不存任何欄位、從活動資料算出來**（時間是開賽前 `GATHER_MINUTES`＝60 分鐘，常數在 `constants.js`；比賽類型是 `GAME_TYPES`）；元件從 `useTeamData().gatherOf(event)` 取，回傳 `'09:45'` 或 `null`。細節：場地比對去掉前後空白與結尾的場號（聯賽寫成「重新-A」「重新-B」，算同一個球場）；雨天取消的場次不算（第一場取消、第二場照打，第二場就變第一場）；同一天不同場地各自的第一場都提醒；只有單場比賽也算第一場、要提醒；同場地當天若有練球排在比賽前面，練球不算，比賽仍是第一場比賽（沒有特別處理）；沒有「兩場間隔太久就不算同一批人」的判斷。顯示在六個地方：首頁計分板的橘底整條（`.board-gather`，「（時鐘圖示）09:45 集合　開賽前 1 小時」，黑底上最醒目）、賽程清單每列的實心橘標籤（`.chip.gather`「09:45 集合」）、週末月曆活動格裡的實心橘小標籤（`.cell-gather`，跟清單標籤同一套語言；`.cell-ev.has-gather` 用 `flex-wrap`：**同一行放得下就接在「09:00 硬式比賽」後面，放不下才整顆換到下一行**，沒有集合的格子高度不變。實測要格子約 200px 以上才放得下（視窗約 480px 起），所以手機直立（375～430px）一定會換行、平板與桌機同一行；不用 `:has()`，舊的 LINE 內建瀏覽器可能不支援）、同一天多場回覆卡的那一場標題旁、活動視窗「時間」下一列「集合」、LINE 公告文字（`announcement.js` 的 `buildAnnouncement` 最後一個參數 `gather`，在 📅 日期時間下一行寫「⏰ 09:45 集合（開賽前 1 小時）」，管理頁 `AnnouncementCard` 用 `gatherOf` 算好傳進去）；已結束的活動不顯示。
- 活動視窗（即將舉行、沒有雨天取消的活動）有「加到手機行事曆」：Google 行事曆連結與 .ics 下載（`src/lib/calendar.js`）。**單場、純前端、存進去是一份複本**，之後活動改時間或雨天取消不會同步，視窗裡有寫提示；已結束或雨天取消的活動不顯示。時間轉成 UTC 字串（台北固定 UTC+8），.ics 的 UID 是 `{eventId}@cobras-ob`，同一場重複匯入不會重複。在 LINE 內建瀏覽器裡 Google 連結用 `openExternal`（`liff.openWindow` 開系統瀏覽器）；.ics 是 blob 下載，**LINE iOS 內建瀏覽器可能下載不了，需用實機測**，不行的話改走 Netlify Function 提供 .ics 網址（用查詢參數帶活動資料就不必驗證）。「訂閱整隊行事曆」（Function 輸出 ICS、網址帶祕密 token）還沒做，Google 重新抓訂閱的頻率是幾小時到一天，雨天取消不會即時。

- **尾牙抽獎**（`/draw`，管理頁第五組「抽獎」設定，`draws` 集合，規則在 `src/lib/draw.js`、動作在 `actions.js` 的「尾牙抽獎」區）。**大家的手機同步**靠 Firestore `onSnapshot` 看同一份文件，不用新服務。**每一輪只寫兩次，不靠時間戳記對齊**：主持人按「開抽」→ `phase: 'spinning'`（這時文件裡還沒有得主，沒有劇透，各手機在本機自己讓輪盤轉，動畫不跨手機同步）；按「停」→ 在 transaction 裡才抽出得主、寫入 `winners`、`phase: 'revealed'`，所有手機同時停在同一個人（約差一兩秒，看網路）。同步的是結果，不是動畫逐格。開抽、停、換獎項、作廢、取消都用 transaction 讀最新文件再寫（兩位管理者同時按只會有一個成功，已在 Emulator 驗證）。**亂數在管理者的瀏覽器裡跑**（`crypto.getRandomValues`，避開取餘數的偏差；200 次抽樣的分佈檢定正常）：伺服器端抽要 Cloud Functions（Blaze 付費），不用；每個得主都留有紀錄（誰抽的、何時），對隊內的尾牙夠了。
  - **流程與規則**：獎項有數量，數量大於 1 一位一位抽；「一人限中一次」預設開（`oncePerPerson`）。**現場名單 `pool`**：建立時預設從尾牙（聚會）活動回覆「會到」「會遲到」的人帶入（不做當日簽到，見上，所以人到沒到靠開抽前在「編輯現場名單」勾掉沒來的人，抽獎頁上也能直接開）；沒有聚會活動就用全部球員。得主不在場 →「作廢重抽」：該筆標 `voided`（留著當紀錄、不算數）並把他**移出現場名單**，獎項回到可再抽；要加回去到名單視窗勾。獎項有自己的 `id`，改名不影響已抽的紀錄；有得主的獎項不能刪、數量不能少於已抽的。「停」鈕在開抽後 1.5 秒內不能按（同一個位置從「開抽」變成「停」，手滑連按會直接停掉）；卡住時有「取消這一輪」。可以建很多份抽獎（一年一份），**最新建立的那份就是目前的抽獎**，只有它會出現在 `/draw` 與首頁。
  - **進入點**：管理者在抽獎頁按「開始抽獎」（`open: true`）後，首頁最上面出現橘色的「抽獎進行中」入口（`DrawBanner`，抽獎中會寫「正在抽『iPad』」），「結束抽獎」就消失；`/draw` 在沒開放時仍可看得獎名單。大螢幕模式（`DrawScreen`，抽獎頁的「大螢幕」鈕，任何人都能開）是全螢幕只放舞台、字用 vmin 放大，接投影機用；`Sheet` 為此多了 `className` 屬性。
  - **輪盤（賭場輪盤，2026-12-15 做）**：舞台中間是一個輪盤（`RouletteWheel.jsx`，運動計算在 `src/lib/roulette.js`，純函式、用隨機狀態跑過數值測試），一人一格，輪盤順時針轉、一顆球逆時針繞外圈，按「停」之後球落進得主那一格。**沒有指針，球落在哪一格、那格的人就是得主**（一開始做過指針、後來決定拿掉：指針已經能標出結果，球就只是裝飾；改成球才是結果，球才有存在的理由）。舞台下方的大字是「球現在落在（經過）誰那一格」（每支手機各自算、不同步；轉很快時最多約 70 毫秒換一次），停下來就是得主。格子顏色是橘、黑、米白（取自隊徽）三色依序輪流（第 i 格用 `i % 3`，一人一格，轉起來三色分明、沒有哪一格特別顯眼）；格數除以 3 餘 1 時最後一格會跟第一格同色，那一格改用黑色（驗過 2～60 格相鄰都不同色）。**人太少時**：2～3 人輪盤只有兩三大塊、不像輪盤，所以把名單照 A B C A B C 的順序重複排進去、湊到至少 8 格（`spreadPockets`，相鄰格不會是同一個人、每人格數一樣多）；得主有好幾格時，由得獎紀錄代號雜湊挑一格（`winnerPocket`，每支手機挑到同一格），球落在那一格、只有那一格浮起。**只剩 1 人不拆格，整個輪盤就是他的一整圈**（字放大到 17，不寫八次同一個名字；2026-12-15 實機回報只剩一人時畫面怪怪的，原因是原本把單格畫成「填色的圓」、看起來是比外框小的橘色甜甜圈加一個小字，後來先改成拆八格，使用者看過覺得一個人就該是一整圈，改回來並把環畫滿 38～88 的格子範圍；環用兩個圓加 `evenodd` 挖洞，因為弧線起點等於終點畫不出整圈）。實測 1、2、3 人各抽幾輪，球所在格＝挑中的格＝得主的名字。格子上寫綽號（最多 4 字，超過 36 人不寫字）。**停好之後得主那格會從輪盤中心往外浮起放大 10%**（`.pop`，外緣約 97、還在外框 99 裡）、不管原本什麼顏色都換成最亮的橘加金色邊與光暈，字放大也更好讀，其他格變暗；為了不被鄰格蓋住，得主那格在 SVG 裡放到最上層。舊瀏覽器若不支援 SVG 元素的 CSS 動畫，就只是不放大。偏好減少動畫時直接放大、不播動畫。球是輪盤寬度 6.5% 的白球。顏色寫死、不跟主題變。
  - **輪盤怎麼同步**（沿用「同步的是結果、不是動畫」）：轉動中輪盤與球各自勻速轉，角度不必一樣；收到得主（`phase: revealed` 且有 `winnerEntryId`）就從「現在的角度與速度」開始減速，曲線是 `1-(1-s)^2.6`，時間 = 2.6 × 總角度 ÷ 現在的速度，所以轉動與減速的速度接得起來。輪盤的總角度取「離理想值最近、且剛好讓得主那格停在球的位置」的值，所以每支手機減速的時間不同（約 3.2～6 秒）、最後的畫面一樣：**球停在桌面上的哪個角度（整圈都有可能，像真的輪盤）與在格子裡偏離中心多遠（±0.25 格），都由得獎紀錄代號雜湊決定**，不是各手機自己亂數。球在減速進行到 42% 之後被格子「接住」（修正量 ≤180 度、平滑加入）並從外圈落進格子，輪盤停下時球正好在得主那格裡（所以球的落點是算出來導向得主的，不是物理模擬）。實測：連抽三輪，球所在的格、亮起的格、下方的名字三者一致；數值測試 2 萬組隨機狀態球都落在得主那格、輪盤不倒退、球相對輪盤不倒轉。
  - **不能提早劇透**：得主在資料裡出現的瞬間，輪盤還在轉。所以得主的名字、彩帶、「恭喜…」、得獎名單、「已抽 N/M」都要等輪盤停下才出現：`DrawStage` 在輪盤停好時呼叫 `onSettled(得獎紀錄代號)`，`DrawPage` 記下（`settledId`），沒停好的那一筆先從得獎名單與數字裡拿掉；主持人的主按鈕這段時間寫「輪盤轉動中…」、作廢鈕也先不出現。**萬一一直沒通知，9 秒後直接放行。** 晚進來（打開頁面時已經是揭曉狀態）、輪盤上找不到得主（人已被移出名單）、偏好減少動畫的人，都不播動畫、立刻停在結果。**輪盤上的人 = 現場名單裡還抽得到的人，再補回剛抽出的得主**：一人限中一次時得主已不在「抽得到」裡，不補的話開抽與揭曉的格數不一樣、停的位置就對不上（所以揭曉後輪盤比下一輪多一格）。
  - **效能與省電**：輪盤本體（SVG）與球各一層，`requestAnimationFrame` 直接改 `transform`、不經過 React 重畫；不動的時候（停好、沒開抽）停掉迴圈。開著大螢幕時，頁面上那個舞台先收起來（不然兩個輪盤同時轉）。分頁切到背景時 rAF 會停，回來時減速已經過了時間就直接跳到終點。**偏好減少動畫**（系統的「減少動態效果」）時輪盤不轉，只每 0.7 秒換一次名字，按「停」直接停在結果（這就是原本說的簡易模式，沒有另外做手動開關）。
  - **主按鈕固定在分頁列上方**：輪盤把舞台撐高（手機約 440px），不固定的話在 812px 高的手機上「開抽」會被分頁列蓋住、要捲下去按，捲下去又看不到輪盤。所以 `DrawControls` 把主按鈕（開抽／停／換下一個獎項）拆成獨立的 `.draw-dock`（`position: sticky`），獎項選擇與其他設定留在下面的卡片，錯誤訊息也放在這條裡。代價是固定條會蓋住舞台最下面那行「準備抽獎…」小字。
  - **大螢幕版面**：直的畫面（手機）輪盤在上、名字在下；橫的畫面（投影機、電視）輪盤在左、名字在右（`@media (orientation: landscape)`，輪盤直徑 = 畫面高度 − 300px 與寬度 46% 取小，至少 220px）。
  - **名字不折行、放不下就縮字**（2026-12-15 實機回報得主名字被折成「Pete／r」「林智／偉」）：原本頭像、名字、全名＋背號三個東西排成一列，名字只分到剩下的寬度，又設了 `overflow-wrap: anywhere`，所以從字中間硬折。現在頭像在左、右邊一欄上面是名字、下面是「全名　#背號」（`.draw-who`）；名字 `white-space: nowrap`，由 `FitText.jsx` 在畫面出現前量一次（`clientWidth` 對 `scrollWidth`），放不下就依比例縮字，最小縮到原本的 40%，再長就不縮了（舞台會裁掉超出的部分）；視窗大小改變（手機轉向）與網頁字型載入完成時會重量。**綽號與全名相同（沒填綽號）時不重複寫全名**，只剩背號。「球現在在誰那格」跳動的名字（`.draw-spin`）也走同一個元件，背號放在名字下面、不跟著縮。名字外層一路要能被限制寬度才量得出放不下：`.draw-info` 的欄寬用 `minmax(0, 1fr)`、`.draw-win` 寬度 100%、`.draw-who` `min-width: 0`，少了任何一個，長名字會把欄撐大、永遠量不出超出。手機（375px）實測 2～9 個字的名字都是一行（9 個字縮到約 25px）、投影機橫向 1280×720 一行、跳動時 560 次取樣都沒有折行或超出。
  - **輪盤還沒確認**：LINE 內建瀏覽器與舊手機上的流暢度（本機只在桌面 Chromium 量到 60fps）；LINE 的 `requestAnimationFrame` 在鎖螢幕、切背景時的行為；餐廳投影機的實際畫面。**尾牙前要用真的 LINE 與投影機演練一次。** 沒做：音效與震動、手動切回「名字跳動」、球落進格子時的彈跳。
  - **`fromCache` 與斷線**（沿用計分板的教訓）：抽獎頁要伺服器確認過至少一次才顯示內容（`DrawPage` 的 `synced`），之前只顯示「同步中…」，超過 8 秒補一行「網路好像不太穩」與重新整理鈕，不然會先看到快取裡上一輪的舊結果。確認過之後若斷線，**保留最後的畫面**、標題下的徽章改成「○ 連線中斷，畫面可能不是最新的」（符號加文字，不只靠顏色），恢復連線後自動補上（已用 `disableNetwork`／`enableNetwork` 驗證）。首頁入口同樣要等 `fromCache` 變 false 才顯示。
  - **`draws` 在 `TeamDataProvider` 的邊界補預設值**（`prizes`／`pool`／`winners` 缺的補空陣列）：被 rules 拒絕的寫入在退回前會先以本機暫存文件出現（沒有 `prizes`），曾讓整個 app 白屏；這個 app 沒有 error boundary，外來資料要在邊界先整理好。
  - **「按了沒反應」與手機網路（2026-12-15 管理者實機回報）**：手機（安裝到桌面）連公司 Wi-Fi 時，抽獎頁按「抽下一位」「停！揭曉得主」有時候沒反應，桌機同帳號看得到操作成功；改用電信網路就正常。判斷是**這支手機的即時連線（`onSnapshot` 的 Listen）卡住，但操作（transaction 走獨立的 XHR：`batchGet`、`commit`）有送出去**；公司網路的代理／防火牆擋或緩衝串流連線是嫌疑，**根因沒有在實機確認**。處理方式（本機用「只卡住 `/Listen/channel`、其他請求照常」的模擬驗證過，真實網路沒驗證）：① `mutateDraw` 每次寫入把 `rev` 加 1、並回傳寫入後的完整文件；主持人的畫面（`DrawPage` 的 `mine`）在自己的 `rev` 比監聽到的新時先用自己的，**不等即時連線**，這時標示「剛才的操作已送出，正在跟伺服器重新對齊…」，3 秒後開始每 6 秒呼叫 `resyncFirestore()`（`disableNetwork` 再 `enableNetwork`，強迫重建連線）；② 回到畫面（`visibilitychange`、`pageshow`、`online`）時也重連一次（`useResyncOnResume`）；③ 抽獎開放中用 Screen Wake Lock 讓螢幕不鎖（`useWakeLock`，盡力而為，不支援就略過；iOS 桌面 app 與 LINE 內建瀏覽器是否有效沒確認）；④ 按鈕送出超過 10 秒沒回應就放開，並在按鈕下方留紅字（不是 2.4 秒就消失的提示）；**超時不代表失敗**，之後若成功，結果照樣套用、紅字收掉；⑤ 目前獎項抽完後，主按鈕直接變成「換下一個獎項：○○」（原本是一顆灰掉的「抽下一位」，會被讀成沒反應）。編輯獎項（`DrawSheet` 的 `onSaved`）同樣套用 ①；`setDrawPool` 用 `updateDoc`（本機立即生效，不需要 ①）但也會把 `rev` 加 1。**觀眾的手機也會遇到同樣的卡住，而且 app 偵測不到**（SDK 仍認為在線上，畫面就是不更新）。2026-12-15 管理者再回報：電腦按「停」，連公司 Wi-Fi 的手機（觀眾）要很久才反應，就是這一種。對策是**整個 app 一律強制長輪詢**（`firebase.js` 的 `experimentalForceLongPolling: true`，沒有開關；SDK 會自動關掉預設的 `experimentalAutoDetectLongPolling`，兩個不會衝突）。長輪詢專門對付會緩衝串流連線的代理（每個請求都會結束），代價是請求變多、速度稍慢（Firestore 讀取額度是按文件數算，不受影響）。驗證過程：先做了抽獎頁底部的「相容模式」開關加「重新連線」鈕（localStorage 的 `cobras:longpoll`，commit `df8965f`，已推上 `main`），管理者在公司 Wi-Fi 的手機上開了之後確認有效（電腦按「停」手機就能跟上）；本機驗證 Listen 請求從 `CI=0`（串流）變成 `CI=1`（長輪詢），延遲仍約 60～80ms。之後因為只有管理者的手機開過抽獎頁、沒有別人的舊設定要相容，就把開關與那塊 UI 拿掉（`NetTools.jsx`、`lib/netmode.js` 刪除），改成一律開；舊的 `cobras:longpoll` 設定即使還留在某支手機上也不會再有作用。**只靠公司 Wi-Fi 一個案例決定**：LINE 內建瀏覽器與一般網路下會不會變慢沒驗證；若實機發現變慢，改回去只要拿掉 `firebase.js` 那一行（要保留選擇就救回 `df8965f` 的開關）。順便觀察：上面 Firestore 快取那段實機曾約 15 秒才拿到伺服器資料，改成長輪詢後 LINE 裡有沒有消失。走不通的方向：每秒輪詢（Spark 每日讀取額度 5 萬次，30 支手機撐不住）、`getDocFromServer`（也走即時連線，卡住時一樣不通）。尾牙現場請以大螢幕或主持人畫面為主；主持人的手機建議用自己的電信網路、不要連公司或餐廳的 Wi-Fi。
  - **還沒確認**：LINE 內建瀏覽器實機上的同步速度（見上面 Firestore 快取那段，實機曾約 15 秒才拿到伺服器資料、根因未查出；餐廳裡 30 支手機同時連更要小心）。**正式使用前要拿 LINE 在實機演練一次**，現場請用大螢幕或主持人的畫面當主畫面，手機同步當加分、不要當唯一依靠。**改了 `firestore.rules` 要分別部署到兩個專案才有效**（`firebase deploy --only firestore --project cobras-ob-dev`／`cobras-ob-prod`），沒部署的專案上抽獎頁讀不到資料。沒做：加權抽獎（出席越多越容易中）、動畫逐格同步、推播。Emulator 的 seed 會建一場尾牙聚餐與一份含 4 個獎項的抽獎（`d001`）供測試。

## 開發指令

```bash
npm run emulators   # 啟動 Emulator
npm run seed        # 清空並匯入假資料（Emulator）
npm run dev         # 前端
npm run build       # 正式建置
```

## 待辦（依優先順序）

1. 上線：LINE channel 切成 Published、在管理頁建立真實活動與球具、在群組公告連結與邀請碼
2. Netlify branch deploy 接 dev 專案，並建立測試用 LIFF（endpoint 填 branch 網址），讓新功能可以在雲端用真的 LINE 測試
3. 分享到 LINE 改用 Flex Message 卡片（隊徽 + 回覆出席按鈕）
4. 尾牙功能：抽獎已做（見產品原則）；還沒做：年度出席統計頁、全勤等獎項名單
5. 比賽紀錄（比數、MVP）、照片連結
