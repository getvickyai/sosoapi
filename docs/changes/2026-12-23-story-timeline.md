# Story Timeline and Multi-Platform Preview Studio

The `sosoapi-timeline` skill adds a local-only Story Timeline and multi-platform preview studio styled with the SosoAPI paper and forest-dark theme. A person can inspect multi-timezone waves on a horizontal mini-timeline scrubber with a live dual-timezone `NOW` marker, group related platform adaptations on a chronological spine (`By Story` or `By Date`), and review all platforms in a selected Story Drop side-by-side in a flat grid (`Feed`, `390px`, `Folded` / `Full Copy`) with authentic X, Threads, and LinkedIn mockups plus `HTTP 206` byte-range streaming for local video files.

All automated tests passed, including timeline JSON validation, `HTTP 206` / `416` byte-range streaming, path-traversal and symlink-escape protection, strict `Host`/`Origin`/CSP/Bearer enforcement, and real Chromium layout and interaction checks across Light, Dark, and `390px` mobile viewports. This change ships a read-only local review studio and never publishes or schedules posts.

# Story Timeline 多平台排程預覽工作室

`sosoapi-timeline` 為本機新增 SosoAPI 風格（紙白淺色／森林深色）嘅 Story Timeline 同多平台預覽工作室。用戶可以透過頂部多日時間軸同即時雙時區 `NOW` 標記檢視全局，喺左側嚴格按時間順序嘅垂直時間軸以「按故事（By Story）」或「按日期（By Date）」分組並查看時段原因及冷卻間距，並於右側平鋪預覽同一組 Story Drop 嘅全部 X、Threads 同 LinkedIn 真實介面，支援 `Feed`／`390px`／`Fold` 切換、一鍵批核整組及本機影片 `HTTP 206` 分段串流播放。

所有自動化測試全部通過，涵蓋 JSON 驗證、`HTTP 206`/`416` 分段串流、路徑穿越同 symlink 攔截、`Host`/`Origin`/CSP/Bearer 安全檢查，以及真實瀏覽器喺淺色、深色同 `390px` 手機版面嘅零溢出互動驗證。此功能僅屬本機唯讀預覽，唔會自動發佈或排程任何帖文。
