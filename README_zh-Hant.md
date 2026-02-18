# DuckDB Query R2

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/casperm/duckdb-query-r2)

這是一個基於瀏覽器的 SQL 查詢介面，使用 **DuckDB WebAssembly** 來查詢儲存在 **Cloudflare R2 bucket** 中，使用 **Apache Iceberg** 表格式的數據。

## 功能特點

- **瀏覽器內分析**：使用 DuckDB WASM 完全在瀏覽器中執行 SQL 查詢。
- **零出口費用**：利用 Cloudflare R2 的零出口費用模式，實現低成本的數據存取。
- **Apache Iceberg 支援**：查詢具有完整 Iceberg v2 元數據管理的表格。
- **R2 代理架構**：透過輕量級的 Cloudflare Worker 代理，無縫處理 CORS 和 Range 請求。
- **數據視覺化**：使用整合的 **Plotly.js** 圖表即時視覺化查詢結果。
- **程式碼編輯器**：使用 **CodeMirror** 提供強大的 SQL 編輯體驗，具備語法高亮和自動完成功能。

## 截圖

### SQL 查詢介面

輕鬆執行複雜的 SQL 查詢。
![SQL 查詢結果](./public/screenshot-sql-result.png)

### 數據視覺化

直接在應用程式中視覺化您的數據。
![Plotly 視覺化](./public/screenshot-plotly.png)

## 架構與成本

### 為什麼選擇 Cloudflare R2？

本應用程式與儲存在 Cloudflare R2 中的數據進行互動。主要優勢是 **零出口費用**，讓您可以查詢大量數據集，而無需承擔傳統雲端供應商的頻寬成本。

### R2 代理模式

像 DuckDB WASM 這樣的瀏覽器端查詢引擎需要跨來源資源共享 (CORS) 和 HTTP Range 請求支援，以便有效地讀取 Parquet 檔案。

- **直接 R2 存取的​​問題**：標準的 R2 預簽名 URL 並不總是提供複雜瀏覽器互動所需的 CORS 標頭。
- **解決方案**：我們使用輕量級的 Cloudflare Worker 代理 (`/api/r2/object`) 來包裝 R2 請求。此代理添加了所需的 CORS 標頭並完全支援 `Range` 請求，使 DuckDB 能夠僅獲取其需要的位元組範圍（例如，檔案頁尾、特定行組），而不是下載整個檔案。

### 成本估算

- **儲存**：低成本的 R2 儲存。
- **運算 (Workers)**：代理運行在 Cloudflare Workers 上。由於它串流傳輸數據並處理輕量級元數據請求，CPU 使用率極低。您可以放心地在 Workers 免費版或付費版計劃上運行此應用程式，並享有高限制。
- **出口費用**：$0 (零)。

## 快速入門

### 先決條件

- [Node.js](https://nodejs.org/) (v18+)
- [Cloudflare 帳戶](https://dash.cloudflare.com/sign-up)

### 安裝

1.  複製存儲庫：

    ```bash
    git clone https://github.com/your-username/duckdb-query-r2.git
    cd duckdb-query-r2
    ```

2.  安裝相依套件：

    ```bash
    npm install
    ```

## 配置

應用程式依賴特定的環境變數來驗證 Cloudflare R2。這些應該設定在您的 `.dev.vars`（用於本地開發）或 Cloudflare Workers secrets 中。

| 變數                   | 描述                                 |
| :--------------------- | :----------------------------------- |
| `CLOUDFLARE_API_TOKEN` | 具有 R2 權限（讀/寫）的 API 代幣。   |
| `R2_ACCESS_KEY_ID`     | 您的 R2 bucket 的 S3 Access Key ID。 |
| `R2_ACCOUNT_ID`        | 您的 Cloudflare 帳戶 ID。            |

### 如何獲取這些值？

1.  **帳戶 ID (Account ID)**：在 Cloudflare 儀表板 URL 或側邊欄中找到。
2.  **API 代幣 (API Token)**：在 Cloudflare 儀表板 > 我的個人資料 > API 代幣中創建代幣。使用「編輯 Cloudflare Workers」範本或建立一個具有 R2 權限的自訂範本。
3.  **存取金鑰 (Access Keys)**：前往 R2 > 管理 R2 API 代幣 > 建立 API Token。

## 部署

部署涉及兩個步驟：上傳靜態 WASM 資產和部署應用程式 Worker。

### 1. 部署 WASM 資產

DuckDB WASM 檔案很大，需要從 R2 bucket (`ASSET_BUCKET`) 提供服務，以避免 Worker bundle 大小限制。

```bash
npm run upload-assets
```

- **為什麼？** 此腳本將 `duckdb-mvp.wasm` 和 `duckdb-eh.wasm` 上傳到您配置的 `duck-db-asset` bucket。應用程式會從那裡加載它們。

### 2. 部署應用程式

使用 OpenNext 將 Next.js 應用程式部署到 Cloudflare Workers。

```bash
npm run deploy
```

- 這將建置應用程式並將其推送到您的 Cloudflare Worker 區域。

## 優化後的 Prompt

以下是用於生成此應用程式核心邏輯和結構的精煉 Prompt 設計：

> **角色**：專家級 Web 開發人員和數據架構師
>
> **任務**：使用 Next.js、DuckDB WASM 和 Cloudflare R2 構建一個基於瀏覽器的 SQL 查詢介面。
>
> **關鍵需求**：
>
> 1.  **儲存與格式**：使用 Cloudflare R2 以 **Apache Iceberg v2** 格式儲存數據，確保完整的元數據合規性。
> 2.  **查詢引擎**：實作 DuckDB WASM 以直接在客戶端瀏覽器中執行 SQL 查詢。
> 3.  **代理層**：創建一個部署在 Cloudflare Workers 上的 Next.js API 路由 (`/api/r2/object`) 來代理 R2 請求 (GET, HEAD, PUT)。這必須處理 `OPTIONS` (CORS) 和 `RANGE` 請求，以允許 DuckDB 有效地讀取部分 Parquet 檔案。
> 4.  **數據生成**：實作 TPC-DS 數據生成流水線，在本地生成數據，導出為 Parquet，並自動創建 Iceberg 元數據。
> 5.  **安全性**：透過 Cloudflare Worker 綁定支援 **臨時 S3 憑證**，實現安全的基於工作階段的 R2 存取。
> 6.  **視覺化**：整合 Plotly.js 以根據查詢結果渲染互動式圖表（如長條圖、折線圖、散佈圖）。
> 7.  **UI/UX**：
>     - 使用 CodeMirror 獲得具備語法高亮的豐富 SQL 編輯體驗。
>     - 用於探索 R2 buckets 和 Iceberg 表結構的側邊欄。
>     - 包含數據表格和圖表標籤頁的結果面板。
> 8.  **效能**：從 R2 資產儲存桶（透過代理）加載 DuckDB WASM 二進位檔案，以保持初始應用程式包大小較小。
> 9.  **部署**：配置為透過 OpenNext 無縫部署到 Cloudflare Workers。

---

本項目及其文檔是由 **Google Antigravity** 傾情製作 ❤️。
