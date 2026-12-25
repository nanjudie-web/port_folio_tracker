import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { cwd, env } from 'node:process'
import { answerPortfolioQuestion } from './api/ai.js'
import goldSpot from './api/gold-spot.js'
import fundNav from './api/fund-nav.js'
import stockFilings from './api/stock-filings.js'
import dividendHistory from './api/dividend-history.js'

const localGoldSpot = {
  name: 'local-gold-spot',
  configureServer(server) { server.middlewares.use('/api/gold-spot', goldSpot) },
  configurePreviewServer(server) { server.middlewares.use('/api/gold-spot', goldSpot) },
}

function useFundNav(server) {
  server.middlewares.use('/api/fund-nav', (req, res) => {
    if (env.PORTFOLIO_OFFLINE_NAV !== '1') return fundNav(req, res)
    res.statusCode = 503
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: 'WealthX NAV is disabled for this local session' }))
  })
}

const localFundNav = {
  name: 'local-fund-nav',
  configureServer: useFundNav,
  configurePreviewServer: useFundNav,
}

function useStockFilings(server) {
  server.middlewares.use('/api/stock-filings', stockFilings)
}

const localStockFilings = {
  name: 'local-stock-filings',
  configureServer: useStockFilings,
  configurePreviewServer: useStockFilings,
}

function useDividendHistory(server) {
  server.middlewares.use('/api/dividend-history', dividendHistory)
}

const localDividendHistory = {
  name: 'local-dividend-history',
  configureServer: useDividendHistory,
  configurePreviewServer: useDividendHistory,
}

function localPortfolioAi(apiKey) {
  return {
    name: 'local-portfolio-ai',
    configureServer(server) {
      server.middlewares.use('/api/ai', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        const response = {
          status(code) { res.statusCode = code; return response },
          json(body) { res.end(JSON.stringify(body)) },
        }
        if (req.method !== 'POST') return response.status(405).json({ error: 'Method not allowed' })
        if (!apiKey) return response.status(503).json({ error: 'ตั้งค่า OPENAI_API_KEY ใน .env.local และรีสตาร์ตเว็บตัวอย่างเพื่อเปิดแชต AI' })
        try {
          let body = ''
          for await (const chunk of req) {
            body += chunk
            if (body.length > 65536) return response.status(413).json({ error: 'คำขอใหญ่เกินไป' })
          }
          req.body = JSON.parse(body)
        } catch {
          return response.status(400).json({ error: 'อ่านคำถามไม่สำเร็จ' })
        }
        await answerPortfolioQuestion(req, response, apiKey)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  cacheDir: 'node_modules/.vite-portfolio',
  plugins: [react(), localGoldSpot, localFundNav, localStockFilings, localDividendHistory, localPortfolioAi(loadEnv(mode, cwd(), 'OPENAI_').OPENAI_API_KEY)],
  server: {
    proxy: {
      '/api/yahoo': {
        target: 'https://query1.finance.yahoo.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/yahoo/, ''),
      },
    },
  },
}))
