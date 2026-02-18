# DuckDB Query R2

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/casperm/duckdb-query-r2)

A browser-based SQL query interface that runs **DuckDB WebAssembly** to query data stored in **Cloudflare R2 buckets** using the **Apache Iceberg** table format.

[繁體中文 (Traditional Chinese)](/README_zh-Hant.md) | [简体中文 (Simplified Chinese)](/README_zh-Hans.md)

## Features

- **In-Browser Analytics**: Execute SQL queries entirely in the browser using DuckDB WASM.
- **Zero Egress Fees**: Leverage Cloudflare R2's zero egress fee model for cost-effective data access.
- **Apache Iceberg Support**: Query tables managed with full Iceberg v2 metadata.
- **R2 Proxy Architecture**: Seamlessly handle CORS and Range requests via a lightweight Cloudflare Worker proxy.
- **Data Visualization**: Instantly visualize query results with integrated **Plotly.js** charts.
- **Code Editor**: robust SQL editing experience with **CodeMirror**, featuring syntax highlighting and autocomplete.

## Screenshots

### SQL Query Interface

Execute complex SQL queries with ease.
![SQL Query Result](./public/screenshot-sql-result.png)

### Data Visualization

Visualize your data directly within the application.
![Plotly Visualization](./public/screenshot-plotly.png)

## Architecture & Cost

### Why Cloudflare R2?

This application interacts with data stored in Cloudflare R2. The primary benefit is **zero egress fees**, allowing you to query massive datasets without incurring the bandwidth costs associated with traditional cloud providers.

### R2 Proxy Pattern

Browser-based query engines like DuckDB WASM require Cross-Origin Resource Sharing (CORS) and HTTP Range request support to efficiently read Parquet files.

- **Direct R2 Access Issues**: Standard R2 presigned URLs do not always provide the necessary CORS headers for complex browser-based interactions.
- **The Solution**: We use a lightweight Cloudflare Worker proxy (`/api/r2/object`) to wrap R2 requests. This proxy adds the required CORS headers and fully supports `Range` requests, enabling DuckDB to fetch only the byte ranges it needs (e.g., file footers, specific row groups) rather than downloading entire files.

### Cost Estimation

- **Storage**: low cost R2 storage.
- **Compute (Workers)**: The proxy runs on Cloudflare Workers. Since it streams data and handles lightweight metadata requests, the CPU usage is minimal. You can comfortably run this on the Workers Free or Paid plans with high limits.
- **Egress**: $0 (Zero).

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [Cloudflare Account](https://dash.cloudflare.com/sign-up)

### Installation

1.  Clone the repository:

    ```bash
    git clone https://github.com/your-username/duckdb-query-r2.git
    cd duckdb-query-r2
    ```

2.  Install dependencies:

    ```bash
    npm install
    ```

## Configuration

The application relies on specific environment variables to authenticate with Cloudflare R2. These should be set in your `.dev.vars` (for local dev) or Cloudflare Workers secrets.

| Variable               | Description                                 |
| :--------------------- | :------------------------------------------ |
| `CLOUDFLARE_API_TOKEN` | API Token with R2 permissions (Read/Write). |
| `R2_ACCESS_KEY_ID`     | S3 Access Key ID for your R2 bucket.        |
| `R2_ACCOUNT_ID`        | Your Cloudflare Account ID.                 |

### How to get these values?

1.  **Account ID**: Found in the Cloudflare Dashboard URL or sidebar.
2.  **API Token**: Create a token in the Cloudflare Dashboard > My Profile > API Tokens. Use the "Edit Cloudflare Workers" template or create a custom one with R2 permissions.
3.  **Access Keys**: Go to R2 > Manage R2 API Tokens > Create API Token.

## Deployment

Deploying involves two steps: uploading the static WASM assets and deploying the application worker.

### 1. Deploy WASM Assets

DuckDB WASM files are large and need to be served from an R2 bucket (`ASSET_BUCKET`) to avoid worker bundle size limits.

```bash
npm run upload-assets
```

- **Why?** This script uploads `duckdb-mvp.wasm` and `duckdb-eh.wasm` to your configured `duck-db-asset` bucket. The application loads them from there.

### 2. Deploy Application

Deploy the Next.js application to Cloudflare Workers using OpenNext.

```bash
npm run deploy
```

- This builds the application and pushes it to your Cloudflare Worker zone.

## The Refined Prompt

Below is the refined prompt design used to generate the core logic and structure of this application:

> **Role**: Expert Web Developer & Data Architect
>
> **Task**: Build a browser-based SQL query interface using Next.js, DuckDB WASM, and Cloudflare R2.
>
> **Key Requirements**:
>
> 1.  **Storage & Format**: Use Cloudflare R2 to store data in **Apache Iceberg v2** format, ensuring full metadata compliance.
> 2.  **Query Engine**: Implement DuckDB WASM to run SQL queries directly in the client browser.
> 3.  **Proxy Layer**: Create a Next.js API route (`/api/r2/object`) deployed on Cloudflare Workers to proxy R2 requests (GET, HEAD, PUT). This MUST handle `OPTIONS` (CORS) and `RANGE` requests to allow DuckDB to read partial Parquet files efficiently.
> 4.  **Data Generation**: Implement a TPC-DS data generation pipeline that generates data locally, exports to Parquet, and automates Iceberg metadata creation.
> 5.  **Security**: Support **Temporary S3 Credentials** via Cloudflare Worker bindings for secure, session-based R2 access.
> 6.  **Visualization**: Integrate Plotly.js to render interactive charts from query results (e.g., Bar, Line, Scatter).
> 7.  **UI/UX**:
>     - CodeMirror for a rich SQL editing experience with syntax highlighting.
>     - Sidebar for exploring R2 buckets and Iceberg table structures.
>     - Tabbed results panel for Data Tables and Plotly Charts.
> 8.  **Performance**: Serve DuckDB WASM binaries from an R2 asset bucket (via proxy) to keep the initial application bundle size low.
> 9.  **Deployment**: Configure for seamless deployment via OpenNext to Cloudflare Workers.

---

This project and its documentation were produced with ❤️ using **Google Antigravity**.
