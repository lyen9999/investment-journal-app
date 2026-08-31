# Nuxt Minimal Starter

Look at the [Nuxt documentation](https://nuxt.com/docs/getting-started/introduction) to learn more.

## Setup

Make sure to install dependencies:

```bash
# npm
npm install

# pnpm
pnpm install

# yarn
yarn install

# bun
bun install
```

## 行情來源

行情由 server 端依序嘗試，不把金鑰送到瀏覽器：

- 台股：Fugle → FinMind → Yahoo Finance（yfinance）→ 臺灣證交所 OpenAPI
- 美股：Yahoo Finance（yfinance）→ Alpha Vantage → FRED

Yahoo Finance 不需要金鑰；Fugle、Alpha Vantage、FRED 使用 `.env` 中的 API 金鑰，FinMind token 可選。FRED 是經濟／指數序列，不能替代任意個股或 ETF 報價，目前只支援 `SP500`、`NASDAQCOM`、`DJIA`、`VIXCLS` 這些序列代號。

行情 API 目前依 client IP 每 60 秒最多接受 30 次請求；這是單一 server process 的 MVP 保護，正式多機部署前應改用共享儲存的限流機制。

## Development Server

Start the development server on `http://localhost:3000`:

```bash
# npm
npm run dev

# pnpm
pnpm dev

# yarn
yarn dev

# bun
bun run dev
```

## Production

Build the application for production:

```bash
# npm
npm run build

# pnpm
pnpm build

# yarn
yarn build

# bun
bun run build
```

Locally preview production build:

```bash
# npm
npm run preview

# pnpm
pnpm preview

# yarn
yarn preview

# bun
bun run preview
```

Check out the [deployment documentation](https://nuxt.com/docs/getting-started/deployment) for more information.
