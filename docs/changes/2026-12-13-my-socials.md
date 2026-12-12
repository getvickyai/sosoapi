# My Socials for local agents

The optional sosoapi-setup skill gives a person and their coding agents one local account directory. The agent can record identities seen in the browser or import a chosen SosoAPI workspace. The page groups by brand, platform, Chrome profile or status. A person can open the recorded profile for sign-in, adjust writing and task preferences, or pause and restore an account. The publishing skill consults the directory for saved brands.

All 55 repository tests passed with synthetic inputs, including browser layout, local persistence, workspace separation, stale updates and profile routing. Separate Codex and Claude Code project installs reused a fictional account. Native sign-in, real account checks, provider writes and live agent behavior were not tested. This change ships a local skill. It does not change the hosted service, CLI package or authorization.

# 本機版 My Socials

用戶可以安裝 sosoapi-setup，交俾 agent 記錄喺瀏覽器見到嘅身份，或者匯入指定 SosoAPI 工作區嘅帳號。頁面可以按品牌、平台、Chrome profile 同狀態分組，亦可以開啟指定 profile 登入、調整寫作同委派偏好、停管同恢復帳號。發文 Skill 遇到已儲存嘅品牌會先查本機記錄。

55 個測試全部通過，使用模擬資料檢查版面、跨 session 設定、工作區分隔、同時修改同 profile 選擇。Codex 同 Claude Code 分開安裝後都讀到同一個虛構帳號。未測試真實登入、社交帳號、發文或 agent 實際決策。今次只交付本機 Skill，雲端服務、CLI 套件同授權維持原狀。
