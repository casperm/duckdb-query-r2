# DuckDB Query R2

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/casperm/duckdb-query-r2)

这是一个基于浏览器的 SQL 查询界面，使用 **DuckDB WebAssembly** 来查询存储在 **Cloudflare R2 bucket** 中，使用 **Apache Iceberg** 表格式的数据。

## 功能特点

- **浏览器内分析**：使用 DuckDB WASM 完全在浏览器中执行 SQL 查询。
- **零出口费用**：利用 Cloudflare R2 的零出口费用模式，实现低成本的数据存取。
- **Apache Iceberg 支持**：查询具有完整 Iceberg v2 元数据管理的表格。
- **R2 代理架构**：通过轻量级的 Cloudflare Worker 代理，无缝处理 CORS 和 Range 请求。
- **数据可视化**：使用整合的 **Plotly.js** 图表即时可视化查询结果。
- **代码编辑器**：使用 **CodeMirror** 提供强大的 SQL 编辑体验，具备语法高亮和自动完成功能。

## 截图

### SQL 查询界面

轻松执行复杂的 SQL 查询。
![SQL 查询结果](./public/screenshot-sql-result.png)

### 数据可视化

直接在应用程序中可视化您的数据。
![Plotly 可视化](./public/screenshot-plotly.png)

## 架构与成本

### 为什么选择 Cloudflare R2？

本应用程序与存储在 Cloudflare R2 中的数据进行交互。主要优势是 **零出口费用**，让您可以查询大量数据集，而无需承担传统云服务提供商的带宽成本。

### R2 代理模式

像 DuckDB WASM 这样的浏览器端查询引擎需要跨来源资源共享 (CORS) 和 HTTP Range 请求支持，以便有效地读取 Parquet 文件。

- **直接 R2 存取的问题**：标准的 R2 预签名 URL 并不总是提供复杂浏览器交互所需的 CORS 标头。
- **解决方案**：我们使用轻量级的 Cloudflare Worker 代理 (`/api/r2/object`) 来包装 R2 请求。此代理添加了所需的 CORS 标头并完全支持 `Range` 请求，使 DuckDB 能够仅获取其需要的字节范围（例如，文件页尾、特定行组），而不是下载整个文件。

### 成本估算

- **存储**：低成本的 R2 存储。
- **计算 (Workers)**：代理运行在 Cloudflare Workers 上。由于它流式传输数据并处理轻量级元数据请求，CPU 使用率极低。您可以放心地在 Workers 免费版或付费版计划上运行此应用程序，并享有高限制。
- **出口费用**：$0 (零)。

## 快速入门

### 先决条件

- [Node.js](https://nodejs.org/) (v18+)
- [Cloudflare 帐户](https://dash.cloudflare.com/sign-up)

### 安装

1.  克隆存储库：

    ```bash
    git clone https://github.com/your-username/duckdb-query-r2.git
    cd duckdb-query-r2
    ```

2.  安装依赖项：

    ```bash
    npm install
    ```

## 配置

应用程序依赖特定的环境变量来验证 Cloudflare R2。这些应该设置在您的 `.dev.vars`（用于本地开发）或 Cloudflare Workers secrets 中。

| 变量                   | 描述                                 |
| :--------------------- | :----------------------------------- |
| `CLOUDFLARE_API_TOKEN` | 具有 R2 权限（读/写）的 API 令牌。   |
| `R2_ACCESS_KEY_ID`     | 您的 R2 bucket 的 S3 Access Key ID。 |
| `R2_ACCOUNT_ID`        | 您的 Cloudflare 帐户 ID。            |

### 如何获取这些值？

1.  **帐户 ID (Account ID)**：在 Cloudflare 仪表板 URL 或侧边栏中找到。
2.  **API 令牌 (API Token)**：在 Cloudflare 仪表板 > 我的个人资料 > API 令牌中创建令牌。使用“编辑 Cloudflare Workers”模板或创建一个具有 R2 权限的自定义模板。
3.  **访问密钥 (Access Keys)**：前往 R2 > 管理 R2 API 令牌 > 创建 API 令牌。

## 部署

部署涉及两个步骤：上传静态 WASM 资产和部署应用程序 Worker。

### 1. 部署 WASM 资产

DuckDB WASM 文件很大，需要从 R2 bucket (`ASSET_BUCKET`) 提供服务，以避免 Worker bundle 大小限制。

```bash
npm run upload-assets
```

- **为什么？** 此脚本将 `duckdb-mvp.wasm` 和 `duckdb-eh.wasm` 上传到您配置的 `duck-db-asset` bucket。应用程序会从那里加载它们。

### 2. 部署应用程序

使用 OpenNext 将 Next.js 应用程序部署到 Cloudflare Workers。

```bash
npm run deploy
```

- 这将构建应用程序并将它推送到您的 Cloudflare Worker 区域。

## 优化后的 Prompt

以下是用于生成此应用程序核心逻辑和结构的精炼 Prompt 设计：

> **角色**：专家级 Web 开发人员和数据架构师
>
> **任务**：使用 Next.js、DuckDB WASM 和 Cloudflare R2 构建一个基于浏览器的 SQL 查询界面。
>
> **关键需求**：
>
> 1.  **存储与格式**：使用 Cloudflare R2 以 **Apache Iceberg v2** 格式存储数据，确保完整的元数据合规性。
> 2.  **查询引擎**：实现 DuckDB WASM 以直接在客户端浏览器中执行 SQL 查询。
> 3.  **代理层**：创建一个部署在 Cloudflare Workers 上的 Next.js API 路由 (`/api/r2/object`) 来代理 R2 请求 (GET, HEAD, PUT)。这必须处理 `OPTIONS` (CORS) 和 `RANGE` 请求，以允许 DuckDB 有效地读取部分 Parquet 文件。
> 4.  **数据生成**：实现 TPC-DS 数据生成流水线，在本地生成数据，导出为 Parquet，并自动创建 Iceberg 元数据。
> 5.  **安全性**：通过 Cloudflare Worker 绑定支持 **临时 S3 凭据**，实现安全的基于会话的 R2 访问。
> 6.  **可视化**：整合 Plotly.js 以根据查询结果渲染交互式图表（如柱状图、折线图、散点图）。
> 7.  **UI/UX**：
>     - 使用 CodeMirror 获得具备语法高亮的丰富 SQL 编辑体验。
>     - 用于探索 R2 buckets 和 Iceberg 表结构的侧边栏。
>     - 包含数据表格和图表选项卡的结果面板。
> 8.  **性能**：从 R2 资产存储桶（通过代理）加载 DuckDB WASM 二进制文件，以保持初始应用程序包大小较小。
> 9.  **部署**：配置为通过 OpenNext 无缝部署到 Cloudflare Workers。

---

本项目及其文档是由 **Google Antigravity** 倾情制作 ❤️。
