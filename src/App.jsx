import { useState, useMemo, useEffect, useRef } from 'react';
import { 
  LayoutDashboard, 
  ListTodo, 
  LineChart as ChartIcon, 
  Zap,
  Loader2,
  AlertTriangle,
  Database,
  Eye,
  EyeOff,
  Bitcoin,
  Coins,
} from 'lucide-react';
import { calculateDailyPortfolio, calculateHoldingsPerformance, summarizeHoldings } from './utils/calculations';
import { fetchYahooFinanceData } from './utils/yahooFinance';
import { fetchGoldMarketData } from './utils/goldMarket';
import { fetchExchangeRate } from './utils/currency';
import { DOT_URL, fetchDotRecord, toPortfolioTransaction } from './utils/dotRecord';
import Dashboard from './components/Dashboard';
import DotRecord from './components/DotRecord';
import Performance from './components/Performance';
import Allocation from './components/Allocation';
import AssetPortfolio, { AssetReturnCards, PortfolioCostSummary, PortfolioReturnSummary } from './components/AssetPortfolio';
import PortfolioPlanner from './components/PortfolioPlanner';
import { ASSET_SHEET_URL, assetPortfolios, assetQuoteSymbols, fetchAssetPortfolios, goldSpotComparison, toAssetTransaction } from './utils/assetPortfolios';
import ManualNav from './components/ManualNav';
import { applyManualNav, NAV_KEY } from './utils/manualNav';
import { calculateUsdPricePerformance, tlworldSubscriptionAtCost } from './utils/usdPricePerformance';
import { fetchFundNav, getFundNavSource } from './utils/wealthxNav';
import { cacheQuote, readCachedQuote } from './utils/marketQuoteCache';
import { periodReturn } from './utils/periodReturns';
import { calculateFxBreakdown, summarizeFxReturns } from './utils/fxBreakdown';

const assetKeys = Object.keys(assetPortfolios);
const categories = ['ทั้งหมด', 'หุ้น', 'กองทุน / ETF', ...assetKeys.map(asset => assetPortfolios[asset].label)];
const portfolioGroups = {
  stocks: { label: 'หุ้น', classes: ['หุ้น'] },
  funds: { label: 'กองทุน / ETF', classes: ['กองทุน', 'ETF'] },
  ...Object.fromEntries(assetKeys.map(asset => [asset, { label: assetPortfolios[asset].label, classes: [assetPortfolios[asset].label] }])),
};
const assetInCategory = (asset, category) => ['หุ้น', 'กองทุน', 'ETF'].includes(asset) &&
  (category === 'ทั้งหมด' || (category === 'กองทุน / ETF' ? ['กองทุน', 'ETF'].includes(asset) : asset === category));

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  function navigate(tab) {
    if (tab === activeTab) return;
    setActiveTab(tab);
    window.scrollTo(0, 0);
  }
  const [masked, setMasked] = useState(() => localStorage.getItem('portfolio_hide_values') === 'true');
  function toggleMask() {
    const next = !masked;
    setMasked(next);
    localStorage.setItem('portfolio_hide_values', String(next));
  }
  const [manualNav, setManualNav] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(NAV_KEY));
      return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    }
    catch { return {}; }
  });
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' }).format(new Date());
  
  // 1. Core State
  // State for live market prices of holdings and benchmarks.
  const [customAssets, setCustomAssets] = useState({});
  const [pendingFetches, setPendingFetches] = useState([]);
  const requestedQuotes = useRef(new Set());

  // Currency conversion state
  const [currency, setCurrency] = useState('THB');
  const [liveThbRate, setLiveThbRate] = useState(null);
  const thbRate = liveThbRate ?? 36.50;

  const [snapshot, setSnapshot] = useState(null);
  const [assetSnapshot, setAssetSnapshot] = useState(null);
  const [assetSheetBusy, setAssetSheetBusy] = useState(true);
  const [assetSheetError, setAssetSheetError] = useState('');
  const [category, setCategory] = useState('ทั้งหมด');
  const selectedAsset = assetKeys.find(asset => assetPortfolios[asset].label === category);
  const showAssets = Boolean(selectedAsset) || category === 'ทั้งหมด';
  const viewReady = selectedAsset ? Boolean(assetSnapshot) : Boolean(snapshot);
  const [lastSynced, setLastSynced] = useState('');
  const [isSheetSyncing, setIsSheetSyncing] = useState(true);
  const [sheetSyncError, setSheetSyncError] = useState('');
  const [refreshCount, setRefreshCount] = useState(0);
  const connectedSheetUrl = DOT_URL;

  // Benchmarks list
  const [benchmarksList, setBenchmarksList] = useState([
    { symbol: 'SPY', name: 'S&P 500 ETF (SPY)', desc: 'US Large Cap Stocks' },
    { symbol: 'QQQ', name: 'Nasdaq 100 ETF (QQQ)', desc: 'Tech-heavy Growth Stocks' },
    { symbol: 'SPMO', name: 'Invesco S&P 500 Momentum ETF (SPMO)', desc: 'US Large Cap Momentum' }
  ]);

  function syncGoogleSheet() {
    setSheetSyncError('');
    setIsSheetSyncing(true);
    setAssetSheetError('');
    setAssetSheetBusy(true);
    setCustomAssets(previous => {
      const next = { ...previous };
      delete next[assetPortfolios.gold.symbol];
      for (const [symbol, quote] of Object.entries(next)) {
        if (getFundNavSource(symbol) || quote.failed || quote.fromCache) delete next[symbol];
      }
      return next;
    });
    setRefreshCount(count => count + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchDotRecord({ signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setSnapshot(data);
      setLastSynced(new Date().toLocaleString('th-TH'));
    }).catch(error => {
      if (!controller.signal.aborted) setSheetSyncError(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) setIsSheetSyncing(false);
    });
    return () => controller.abort();
  }, [refreshCount]);

  useEffect(() => {
    const controller = new AbortController();
    fetchAssetPortfolios(controller.signal).then(data => {
      if (!controller.signal.aborted) setAssetSnapshot(data);
    }).catch(error => {
      if (!controller.signal.aborted) {
        setAssetSheetError(error.name === 'TimeoutError' ? 'โหลด BTC_GOLD เกินเวลาที่กำหนด' : error.message);
      }
    }).finally(() => {
      if (!controller.signal.aborted) setAssetSheetBusy(false);
    });
    return () => controller.abort();
  }, [refreshCount]);

  useEffect(() => {
    let active = true;
    fetchExchangeRate({ fallback: null }).then(rate => { if (active) setLiveThbRate(rate); });
    return () => { active = false; };
  }, []);

  const fxByDate = useMemo(() => {
    const points = Object.entries(customAssets['THB=X']?.prices ?? {}).filter(([, rate]) => rate > 0).sort(([a], [b]) => a.localeCompare(b));
    return (date, maxAgeDays = Infinity) => {
      const point = points.findLast(([day]) => day <= date);
      return point && Date.parse(date) - Date.parse(point[0]) <= maxAgeDays * 86400000 ? point[1] : undefined;
    };
  }, [customAssets]);
  const allDotTransactions = useMemo(() => (snapshot?.trades ?? [])
    .filter(trade => assetInCategory(trade.assetClass, 'ทั้งหมด'))
    .map(trade => {
      const historicalRate = fxByDate(trade.date, 7);
      return toPortfolioTransaction(trade, historicalRate ?? thbRate, historicalRate ?? null);
    })
    .filter(Boolean), [snapshot, thbRate, fxByDate]);
  const assetTransactions = useMemo(() => Object.fromEntries(assetKeys.map(asset => [
    asset, (assetSnapshot?.[asset].trades ?? []).map(trade => toAssetTransaction(asset, trade, fxByDate)).filter(Boolean),
  ])), [assetSnapshot, fxByDate]);
  const allTransactions = useMemo(() => [...allDotTransactions, ...assetKeys.flatMap(asset => assetTransactions[asset])], [allDotTransactions, assetTransactions]);
  const transactions = useMemo(() => {
    if (activeTab === 'transactions') return allDotTransactions;
    if (selectedAsset) return assetTransactions[selectedAsset];
    if (category === 'ทั้งหมด') return allTransactions;
    return allDotTransactions.filter(trade => assetInCategory(trade.assetClass, category));
  }, [activeTab, allDotTransactions, allTransactions, assetTransactions, category, selectedAsset]);

  // 4. Identify and fetch custom symbols from transactions
  const quoteTransactions = activeTab === 'dashboard' ? allTransactions : transactions;
  const uniqueSymbols = useMemo(() => {
    return [...new Set(quoteTransactions.map(t => t.symbol).filter(s => s && s !== '-'))];
  }, [quoteTransactions]);
  const fundSymbols = useMemo(() => new Set(quoteTransactions.filter(trade => trade.assetClass === 'กองทุน').map(trade => trade.symbol)), [quoteTransactions]);

  const requiredQuoteSymbols = useMemo(() => [...new Set([
    'THB=X', ...benchmarksList.map(benchmark => benchmark.symbol), ...uniqueSymbols,
  ])], [benchmarksList, uniqueSymbols]);

  useEffect(() => {
    const requested = requestedQuotes.current;
    const toFetch = requiredQuoteSymbols.filter(sym => !customAssets[sym] && !requested.has(sym));
    if (toFetch.length > 0) {
      for (const sym of toFetch) requested.add(sym);
      void Promise.resolve().then(async () => {
        setPendingFetches(prev => [...prev, ...toFetch]);

        const queue = [...toFetch];
        const worker = async () => {
          while (queue.length > 0) {
            const sym = queue.shift();
            if (!sym) return;
            const navSource = getFundNavSource(sym);
            try {
              const data = await (navSource ? fetchFundNav(sym) :
                sym === assetPortfolios.gold.symbol ? fetchGoldMarketData() : fetchYahooFinanceData(sym));
              cacheQuote(sym, data);
              setCustomAssets(prev => ({ ...prev, [sym]: data }));
            } catch (err) {
              console.error(`Failed to fetch market data for ${sym}:`, err);
              const fallback = readCachedQuote(sym);
              setCustomAssets(prev => ({
                ...prev,
                [sym]: fallback ?? { name: sym, prices: {}, latestPrice: 0, failed: true }
              }));
            } finally {
              requested.delete(sym);
              setPendingFetches(prev => prev.filter(s => s !== sym));
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
      });
    }
  }, [requiredQuoteSymbols, customAssets]);

  // Merge market and cached price series before applying manually entered NAVs.
  const showPerformance = activeTab === 'benchmark';
  const tlworldSubscription = useMemo(() => showPerformance
    ? tlworldSubscriptionAtCost(transactions, customAssets['TLWORLD-X']?.prices)
    : null, [showPerformance, transactions, customAssets]);
  const mergedPrices = useMemo(() => {
    const merged = {};

    // Merge fetched asset prices
    Object.entries(customAssets).forEach(([symbol, assetData]) => {
      if (symbol === 'THB=X' || assetData.failed || !['USD', 'THB'].includes(assetData.currency)) return;
      if (assetData.fromCache && fundSymbols.has(symbol) && manualNav[symbol]) return;
      const isAssetQuote = assetQuoteSymbols.has(symbol);
      if (isAssetQuote && !uniqueSymbols.includes(symbol) && !benchmarksList.some(benchmark => benchmark.symbol === symbol)) return;
      Object.entries(assetData.prices).forEach(([date, price]) => {
        const isLatestGoldSpot = symbol === assetPortfolios.gold.symbol && date === today;
        const rate = assetData.currency === 'THB' ? 1 :
          (isLatestGoldSpot && !showPerformance ? liveThbRate : null) ?? fxByDate(date, showPerformance ? 7 : Infinity) ?? (isAssetQuote || showPerformance ? null : thbRate);
        if (rate === null) return;
        if (!merged[date]) {
          merged[date] = {};
        }
        merged[date][symbol] = price * rate;
      });
    });

    applyManualNav(merged, manualNav, fundSymbols);
    if (tlworldSubscription) {
      const { date, costPerUnit } = tlworldSubscription;
      (merged[date] ??= {})['TLWORLD-X'] ??= costPerUnit;
    }
    if (showPerformance) return merged;
    // Clean up missing dates (forward-fill) to ensure mathematical calculation integrity
    const allDates = Object.keys(merged).sort();
    const lastKnownPrices = {};
    const allSymbols = [
      'SPY', 'QQQ', 'SPMO',
      ...Object.keys(customAssets)
    ];

    allDates.forEach(date => {
      const dayPrices = merged[date];
      allSymbols.forEach(sym => {
        if (dayPrices[sym] !== undefined) {
          lastKnownPrices[sym] = dayPrices[sym];
        } else if (lastKnownPrices[sym] !== undefined) {
          dayPrices[sym] = lastKnownPrices[sym];
        }
      });
    });

    return merged;
  }, [customAssets, thbRate, liveThbRate, today, fxByDate, manualNav, fundSymbols, uniqueSymbols, benchmarksList, showPerformance, tlworldSubscription]);

  // Benchmarks model dividend reinvestment with adjusted close; never use adjusted
  // close for actual holdings, whose dividends belong in the transaction ledger.
  const mergedBenchmarkPrices = useMemo(() => {
    const merged = {};
    for (const { symbol } of benchmarksList) {
      const quote = customAssets[symbol];
      if (!quote || quote.failed || !['USD', 'THB'].includes(quote.currency)) continue;
      for (const [date, price] of Object.entries(quote.adjustedPrices ?? {})) {
        const rate = quote.currency === 'THB' ? 1 : fxByDate(date, 7);
        if (price > 0 && rate > 0) (merged[date] ??= {})[symbol] = price * rate;
      }
    }
    return merged;
  }, [customAssets, benchmarksList, fxByDate]);

  // 6. Calculate Portfolio snapshot on merged prices
  const portfolioData = useMemo(() => {
    return calculateDailyPortfolio(transactions, mergedPrices, benchmarksList.map(b => b.symbol), mergedBenchmarkPrices,
      showPerformance ? { maxPriceAgeDays: 7 } : undefined);
  }, [transactions, mergedPrices, benchmarksList, mergedBenchmarkPrices, showPerformance]);
  const usdPriceData = useMemo(() => showPerformance
    ? calculateUsdPricePerformance(transactions, customAssets, benchmarksList.map(b => b.symbol), mergedPrices, fxByDate)
    : null, [showPerformance, transactions, customAssets, benchmarksList, mergedPrices, fxByDate]);
  const assetsInView = selectedAsset ? [selectedAsset] : showAssets ? assetKeys : [];
  const assetsWithMissingAmounts = assetsInView.filter(asset =>
    (assetSnapshot?.[asset].trades.length ?? 0) > assetTransactions[asset].length);
  const goldQuote = customAssets[assetPortfolios.gold.symbol];
  const latestPrices = portfolioData.history.at(-1)?.resolvedPrices;
  const latestValuationDate = portfolioData.history.at(-1)?.date;
  const transactionsByGroup = useMemo(() => Object.fromEntries(Object.entries(portfolioGroups).map(([group, { classes }]) => [
    group, transactions.filter(trade => classes.includes(trade.assetClass)),
  ])), [transactions]);
  const holdingsByGroup = useMemo(() => Object.fromEntries(Object.entries(transactionsByGroup).map(([group, trades]) => [
    group, calculateHoldingsPerformance(trades, latestPrices ?? {}, { includeClosed: true }),
  ])), [transactionsByGroup, latestPrices]);
  const fundingByGroup = useMemo(() => {
    if (category !== 'ทั้งหมด' || activeTab !== 'dashboard') return {};
    return Object.fromEntries(Object.entries(transactionsByGroup).map(([group, trades]) => {
      const { currentInvested, currentCash } = calculateDailyPortfolio(trades, {}, []);
      return [group, { currentInvested, currentCash }];
    }));
  }, [activeTab, category, transactionsByGroup]);
  const portfolioTotals = summarizeHoldings(Object.values(holdingsByGroup).flat());
  const fxRowsByGroup = useMemo(() => activeTab === 'dashboard' ? Object.fromEntries(
    Object.entries(holdingsByGroup).map(([id, holdings]) => [id, calculateFxBreakdown(
      transactionsByGroup[id], holdings.filter(holding => holding.sharesOwned > 0), customAssets, latestValuationDate,
    )]),
  ) : {}, [activeTab, holdingsByGroup, transactionsByGroup, customAssets, latestValuationDate]);
  const totalFxReturns = summarizeFxReturns(Object.values(fxRowsByGroup).flat());
  const activeGroup = Object.keys(portfolioGroups).find(id => portfolioGroups[id].label === category);
  const fullDashboardCash = useMemo(() => activeTab === 'dashboard' && activeGroup
    ? calculateDailyPortfolio(allTransactions, {}, []).currentCash : null, [activeTab, activeGroup, allTransactions]);
  const scopedAllocationBase = useMemo(() => {
    if (fullDashboardCash === null || !snapshot || !assetSnapshot) return null;
    const allHoldings = summarizeHoldings(calculateHoldingsPerformance(allTransactions, latestPrices ?? {}));
    return allHoldings.missingPrices === 0 ? allHoldings.currentValue + fullDashboardCash : null;
  }, [allTransactions, assetSnapshot, fullDashboardCash, latestPrices, snapshot]);
  const groupValuations = Object.fromEntries(Object.entries(holdingsByGroup).map(([id, holdings]) => {
    const isAlternative = assetKeys.includes(id);
    const incomplete = isAlternative && (assetsWithMissingAmounts.includes(id) || Boolean(assetSnapshot?.[id].skipped));
    const { currentInvested, currentCash } = fundingByGroup[id] ?? portfolioData;
    return [id, {
      ...summarizeHoldings(holdings),
      currentInvested,
      currentCash,
      label: portfolioGroups[id].label,
      available: isAlternative ? Boolean(assetSnapshot) : Boolean(snapshot),
      incomplete,
      fxReturns: summarizeFxReturns(fxRowsByGroup[id] ?? []),
      ...(id === 'gold' ? {
        ...goldSpotComparison(assetSnapshot?.gold.trades ?? [], goldQuote?.latestPrice || null),
        spotSource: goldQuote?.spotSource,
        spotUpdatedAt: goldQuote?.spotUpdatedAt,
      } : {}),
    }];
  }));
  const navFunds = Object.keys(portfolioData.holdings).filter(symbol =>
    fundSymbols.has(symbol) && (customAssets[symbol]?.fromCache ||
      !Object.values(customAssets[symbol]?.prices ?? {}).some(price => price > 0)));

  function updateNav(symbol, entry) {
    const next = { ...manualNav };
    if (entry) next[symbol] = entry;
    else delete next[symbol];
    setManualNav(next);
    localStorage.setItem(NAV_KEY, JSON.stringify(next));
  }

  // Compounded returns
  const twr = useMemo(() => {
    const history = portfolioData.history;
    return periodReturn(history, portfolioData.cashFlows, history[0]?.date, history.at(-1)?.date, 'TWR');
  }, [portfolioData]);

  const mwr = useMemo(() => {
    const history = portfolioData.history;
    return periodReturn(history, portfolioData.cashFlows, history[0]?.date, history.at(-1)?.date, 'MWR');
  }, [portfolioData]);

  // Custom benchmark adder
  const handleAddBenchmark = async (symbol) => {
    const cleanSym = symbol.trim().toUpperCase();
    if (!cleanSym) return;

    if (benchmarksList.some(b => b.symbol === cleanSym)) {
      throw new Error(`Benchmark "${cleanSym}" is already in the list.`);
    }

    const data = await fetchYahooFinanceData(cleanSym);
    setCustomAssets(prev => ({ ...prev, [cleanSym]: data }));

    setBenchmarksList(prev => [
      ...prev,
      { symbol: cleanSym, name: data.name, desc: 'User Custom ETF / Stock' }
    ]);
  };

  const isSyncing = pendingFetches.length > 0 || isSheetSyncing;
  const cachedQuotes = requiredQuoteSymbols.filter(symbol => customAssets[symbol]?.fromCache).length;
  const unavailableQuotes = requiredQuoteSymbols.filter(symbol => customAssets[symbol]?.failed).length;
  const quoteStatus = [
    cachedQuotes > 0 && `ใช้ราคาที่บันทึกไว้ ${cachedQuotes} รายการ`,
    unavailableQuotes > 0 && `ดึงราคาตลาดไม่ได้ ${unavailableQuotes} รายการ`,
  ].filter(Boolean).join(' · ');
  const sourceRows = (snapshot?.trades ?? []).filter(row => assetInCategory(row.assetClass, category));
  const extraRows = assetsInView.flatMap(asset => assetSnapshot?.[asset].trades ?? []);
  const skippedAssetRows = assetsInView.reduce((total, asset) => total + (assetSnapshot?.[asset].skipped ?? 0), 0);
  const extraBuys = assetsInView.flatMap(asset => assetTransactions[asset]).filter(trade => trade.type === 'BUY');
  const missingGoldBuys = assetsInView.includes('gold')
    ? (assetSnapshot?.gold.trades ?? []).filter(trade => trade.side === 'buy').length -
      assetTransactions.gold.filter(trade => trade.type === 'BUY').length
    : 0;
  const sourceBuys = sourceRows.filter(row => row.side === 'ซื้อ');
  const sourceAmounts = sourceBuys.map(row =>
    row.netThb ?? (row.currency === 'THB' && row.confirmedNet !== null ? Math.abs(row.confirmedNet) : null));
  const missingBuyAmounts = sourceAmounts.filter(amount => amount === null).length +
    extraRows.filter(trade => trade.side === 'buy').length - extraBuys.length;
  const assetStatus = assetSheetError
    ? `${assetSheetError}${assetSnapshot ? ' · ใช้ข้อมูลจากการซิงก์ครั้งล่าสุด' : ' · ยอดรวมยังไม่รวมทองและ BTC'}`
    : assetSheetBusy && !assetSnapshot ? 'กำลังโหลด BTC_GOLD…' : '';
  const viewError = selectedAsset ? assetSheetError : sheetSyncError;
  const costSummary = <PortfolioCostSummary currentInvested={portfolioData.currentInvested} buys={portfolioTotals.buyCost} masked={masked}
    scope={activeTab === 'transactions' ? 'Dot record' : category} />;

  return (
    <div className={`app-container ${masked ? 'portfolio-masked' : ''}`}>
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div>
          {/* Brand Logo */}
          <div className="brand">
            <div className="brand-icon">ฮ</div>
            <span className="brand-name">ไฮโซนันต์888</span>
          </div>

          {/* Syncing status */}
          {isSyncing && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderRadius: '8px', backgroundColor: 'rgba(6, 182, 212, 0.08)', border: '1px solid rgba(6, 182, 212, 0.15)', marginBottom: '20px', fontSize: '12px', color: 'var(--color-accent)' }}>
              <Loader2 size={14} className="animate-spin" style={{ animation: 'spin 1.5s linear infinite' }} />
              {isSheetSyncing ? 'Syncing Google Sheet...' : `Syncing stock prices (${pendingFetches.length})...`}
            </div>
          )}

          {quoteStatus && (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '8px 12px', borderRadius: '8px', backgroundColor: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.15)', marginBottom: '20px', fontSize: '11px', color: 'var(--color-error)' }}>
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>{quoteStatus}</div>
            </div>
          )}

          {connectedSheetUrl && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderRadius: '8px', backgroundColor: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.15)', marginBottom: '20px', fontSize: '12px', color: 'var(--color-success)' }}>
              <Database size={14} />
              For Track · Dot record
            </div>
          )}

          {/* Nav Links */}
          <nav className="nav-links" aria-label="เมนูพอร์ต">
            <button 
              type="button"
              aria-current={activeTab === 'dashboard' && !selectedAsset ? 'page' : undefined}
              className={`nav-item ${activeTab === 'dashboard' && !selectedAsset ? 'active' : ''}`}
              onClick={() => { if (selectedAsset) setCategory('ทั้งหมด'); navigate('dashboard'); }}
            >
              <LayoutDashboard size={18} />
              Home
            </button>
            <button 
              type="button"
              aria-current={activeTab === 'transactions' ? 'page' : undefined}
              className={`nav-item ${activeTab === 'transactions' ? 'active' : ''}`}
              onClick={() => navigate('transactions')}
            >
              <ListTodo size={18} />
              Transactions
            </button>
            <button type="button" aria-current={activeTab === 'allocation' ? 'page' : undefined} className={`nav-item ${activeTab === 'allocation' ? 'active' : ''}`} onClick={() => navigate('allocation')}>
              <ChartIcon size={18} />
              Allocation
            </button>
            <button 
              type="button"
              aria-current={activeTab === 'benchmark' ? 'page' : undefined}
              className={`nav-item ${activeTab === 'benchmark' ? 'active' : ''}`}
              onClick={() => navigate('benchmark')}
            >
              <ChartIcon size={18} />
              Performance
            </button>
            {[
              { id: 'gold', label: 'พอร์ตทอง', Icon: Coins },
              { id: 'btc', label: 'พอร์ต BTC', Icon: Bitcoin },
            ].map(({ id, label, Icon }) => (
              <button type="button" key={id} aria-current={activeTab === 'dashboard' && selectedAsset === id ? 'page' : undefined}
                className={`nav-item ${activeTab === 'dashboard' && selectedAsset === id ? 'active' : ''}`}
                onClick={() => { setCategory(assetPortfolios[id].label); navigate('dashboard'); }}>
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>
        </div>

        {/* Sidebar Footer info */}
        <div className="sidebar-footer" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '8px 16px', borderTop: '1px solid var(--border-color)', paddingTop: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
            <Zap size={14} style={{ color: 'var(--color-accent)' }} />
            Powered by React 19
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            ไฮโซนันต์888 v1.2.0 (FX Convert)
          </span>
        </div>
      </aside>

      {/* Main Content Pane */}
      <main className="main-content">
        {(activeTab !== 'dashboard' || !viewReady) && <div className="portfolio-privacy-controls">
          <button type="button" className="btn btn-secondary" aria-pressed={masked} onClick={toggleMask}>
            {masked ? <EyeOff size={16} /> : <Eye size={16} />} {masked ? 'แสดงตัวเลขพอร์ต' : 'ซ่อนตัวเลขพอร์ต'}
          </button>
        </div>}
        {activeTab !== 'transactions' && (
          <div className="gmail-import-controls" role="group" aria-label="ประเภทสินทรัพย์">
            {categories.map(name => (
              <button type="button" key={name} className={`btn ${category === name ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>
            ))}
          </div>
        )}
        {showAssets && activeTab !== 'transactions' && assetStatus && <p className="card-subtitle" role="status">{assetStatus}</p>}
        {missingGoldBuys > 0 && activeTab !== 'transactions' &&
          <p className="card-subtitle" role="status">ยอดรวมยังไม่รวมรายการซื้อทอง {missingGoldBuys} รายการที่ขาดยอดเงินบาทในคอลัมน์ F</p>}
        {assetsWithMissingAmounts.includes('gold') &&
          (assetSnapshot?.gold.trades.length ?? 0) - assetTransactions.gold.length > missingGoldBuys &&
          activeTab !== 'transactions' &&
          <p className="card-subtitle" role="status">ยอดรวมยังไม่รวมรายการขายทองที่ขาดเรต USD/THB ณ วันขาย</p>}
        {skippedAssetRows > 0 && !selectedAsset && activeTab !== 'transactions' &&
          <p className="card-subtitle" role="status">ยอดรวมข้าม {skippedAssetRows} รายการใน BTC_GOLD ที่ข้อมูลไม่ครบหรือไม่ถูกต้อง</p>}
        {activeTab === 'dashboard' && !viewReady && <section className="glass-card">
          <p role="status">{viewError || `กำลังโหลด ${selectedAsset ? 'BTC_GOLD' : 'Dot record'}…`}</p>
          <button type="button" className="btn btn-secondary" onClick={syncGoogleSheet} disabled={selectedAsset ? assetSheetBusy : isSheetSyncing}>รีเฟรชจากชีท</button>
        </section>}
        {activeTab === 'dashboard' && viewReady && (
          <>
          <p className="card-subtitle" style={{ margin: '8px 0 16px' }}>
            {selectedAsset ? 'BTC_GOLD' : assetSnapshot && showAssets ? 'Dot record + BTC_GOLD' : 'Dot record'} · {sourceRows.length + extraRows.length} รายการ
            {missingBuyAmounts > 0 && ` · ขาดยอดเงินบาท ${missingBuyAmounts} รายการ`}
          </p>
          <Dashboard 
            masked={masked}
            onToggleMask={toggleMask}
            portfolioData={portfolioData}
            transactions={transactions}
            dividendTransactions={allDotTransactions}
            mwr={mwr}
            twr={twr}
            currency={currency}
            setCurrency={setCurrency}
            thbRate={thbRate}
            liveThbRate={liveThbRate}
            connectedSheetUrl={selectedAsset ? ASSET_SHEET_URL : connectedSheetUrl}
            syncGoogleSheet={syncGoogleSheet}
            fixedSheet
            category={category}
            marketQuotes={customAssets}
            isSheetSyncing={selectedAsset ? assetSheetBusy : isSheetSyncing || (showAssets && assetSheetBusy)}
            sheetSyncError={viewError}
            lastSynced={lastSynced}
            benchmarksList={benchmarksList}
            onAddBenchmark={handleAddBenchmark}
            manualNav={Object.fromEntries(navFunds.filter(symbol => manualNav[symbol]).map(symbol => [symbol, manualNav[symbol]]))}
            renderNavEditor={!masked && category === 'กองทุน / ETF' ? symbol => navFunds.includes(symbol) && (
              <ManualNav symbol={symbol} entry={manualNav[symbol]} today={today} onSave={updateNav} onRemove={symbol => updateNav(symbol, null)} />
            ) : undefined}
            portfolioSummary={category === 'ทั้งหมด' && (
              <PortfolioReturnSummary totals={portfolioTotals} portfolio={portfolioData} masked={masked}
                valuations={groupValuations} currency={currency} thbRate={thbRate} fxReturns={totalFxReturns}
                onSelectAsset={id => setCategory(portfolioGroups[id].label)}
                hasMissingTrades={missingBuyAmounts > 0} />
            )}
            portfolioPlanner={category === 'ทั้งหมด' && <PortfolioPlanner valuations={groupValuations} masked={masked} />}
            assetSummary={activeGroup && <AssetReturnCards valuations={{ [activeGroup]: groupValuations[activeGroup] }}
              masked={masked} currency={currency} thbRate={thbRate} allocationBase={scopedAllocationBase}
              showGoldQuote={activeGroup === 'gold'} />}
          />
          {selectedAsset && <AssetPortfolio asset={selectedAsset} portfolio={assetSnapshot[selectedAsset]}
            transactions={assetTransactions[selectedAsset]} masked={masked} />}
          </>
        )}

        {activeTab === 'transactions' && (
          <DotRecord masked={masked} snapshot={snapshot} busy={isSheetSyncing} error={sheetSyncError}
            onRefresh={syncGoogleSheet} costSummary={costSummary} />
        )}
        {activeTab === 'allocation' && (viewReady
          ? <Allocation masked={masked} portfolioData={portfolioData} transactions={transactions} costSummary={costSummary} />
          : <p className="glass-card" role="status">{viewError || 'กำลังโหลดข้อมูลพอร์ต…'}</p>)}

        {activeTab === 'benchmark' && !viewReady && (
          <p className="glass-card" role="status">{viewError || 'กำลังโหลดข้อมูลพอร์ต…'}</p>
        )}
        {activeTab === 'benchmark' && viewReady && (
          <Performance
            masked={masked}
            portfolioData={portfolioData}
            usdPriceData={usdPriceData}
            scope={category}
            today={today}
            tlworldSubscription={tlworldSubscription}
            isLoading={isSyncing || (showAssets && assetSheetBusy) || requiredQuoteSymbols.some(symbol => !customAssets[symbol])}
            sourceErrors={[sheetSyncError, showAssets && assetSheetError].filter(Boolean)}
            transactions={transactions}
            costSummary={costSummary}
            benchmarksList={benchmarksList}
            onAddBenchmark={handleAddBenchmark}
          />
        )}
      </main>

      {/* Add spin animation style helper */}
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
