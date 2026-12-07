import { useState, useMemo, useEffect } from 'react';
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
} from 'lucide-react';
import { calculateDailyPortfolio } from './utils/calculations';
import { fetchYahooFinanceData } from './utils/yahooFinance';
import { fetchExchangeRate } from './utils/currency';
import { DOT_URL, fetchDotRecord, toPortfolioTransaction } from './utils/dotRecord';
import Dashboard from './components/Dashboard';
import DotRecord from './components/DotRecord';
import Performance from './components/Performance';
import Allocation from './components/Allocation';
import ManualNav from './components/ManualNav';
import { applyManualNav, NAV_KEY } from './utils/manualNav';
import { periodReturn } from './utils/periodReturns';

const categories = ['ทั้งหมด', 'หุ้น', 'กองทุน / ETF'];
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
  const [fetchError, setFetchError] = useState('');

  // Currency conversion state
  const [currency, setCurrency] = useState('THB');
  const [thbRate, setThbRate] = useState(36.50);

  const [snapshot, setSnapshot] = useState(null);
  const [category, setCategory] = useState('ทั้งหมด');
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
    let active = true;
    fetchExchangeRate().then(rate => { if (active) setThbRate(rate); });
    return () => { active = false; };
  }, []);

  const fxByDate = useMemo(() => {
    const points = Object.entries(customAssets['THB=X']?.prices ?? {}).filter(([, rate]) => rate > 0).sort(([a], [b]) => a.localeCompare(b));
    return date => points.findLast(([day]) => day <= date)?.[1];
  }, [customAssets]);
  const transactions = useMemo(() => (snapshot?.trades ?? [])
    .filter(trade => assetInCategory(trade.assetClass, category))
    .map(trade => toPortfolioTransaction(trade, fxByDate(trade.date) ?? thbRate))
    .filter(Boolean), [snapshot, category, thbRate, fxByDate]);

  // 4. Identify and fetch custom symbols from transactions
  const uniqueSymbols = useMemo(() => {
    return [...new Set(transactions.map(t => t.symbol).filter(s => s && s !== '-' && s !== ''))];
  }, [transactions]);
  const fundSymbols = useMemo(() => new Set(transactions.filter(trade => trade.assetClass === 'กองทุน').map(trade => trade.symbol)), [transactions]);

  // Dynamic fetcher for custom holdings & benchmarks
  useEffect(() => {
    const benchmarkSymbols = benchmarksList.map(b => b.symbol);
    const allRequiredSymbols = [...new Set(['THB=X', ...benchmarkSymbols, ...uniqueSymbols])];

    const toFetch = allRequiredSymbols.filter(sym => 
      !customAssets[sym] && 
      !pendingFetches.includes(sym)
    );

    if (toFetch.length > 0) {
      void Promise.resolve().then(async () => {
        setPendingFetches(prev => [...prev, ...toFetch]);
        setFetchError('');

        const queue = [...toFetch];
        const worker = async () => {
          while (queue.length > 0) {
            const sym = queue.shift();
            if (!sym) return;
            try {
              const data = await fetchYahooFinanceData(sym);
              setCustomAssets(prev => ({ ...prev, [sym]: data }));
            } catch (err) {
              console.error(`Failed to fetch market data for ${sym}:`, err);
              setCustomAssets(prev => ({
                ...prev,
                [sym]: { name: `${sym} (Failed)`, prices: {}, latestPrice: 0, failed: true }
              }));
              setFetchError(`Could not resolve market data for "${sym}". Please verify the symbol is correct.`);
            } finally {
              setPendingFetches(prev => prev.filter(s => s !== sym));
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
      });
    }
  }, [uniqueSymbols, benchmarksList, customAssets, pendingFetches]);

  // 5. Merge only live price series. If a feed fails, do not fall back to a
  // simulated quote; the UI should remain honest about unavailable market data.
  const mergedPrices = useMemo(() => {
    const merged = {};

    // Merge fetched asset prices
    Object.entries(customAssets).forEach(([symbol, assetData]) => {
      if (symbol === 'THB=X' || assetData.failed || !['USD', 'THB'].includes(assetData.currency)) return;
      Object.entries(assetData.prices).forEach(([date, price]) => {
        if (!merged[date]) {
          merged[date] = {};
        }
        merged[date][symbol] = assetData.currency === 'THB' ? price : price * (fxByDate(date) ?? thbRate);
      });
    });

    applyManualNav(merged, manualNav, fundSymbols);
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
  }, [customAssets, thbRate, fxByDate, manualNav, fundSymbols]);

  // 6. Calculate Portfolio snapshot on merged prices
  const portfolioData = useMemo(() => {
    return calculateDailyPortfolio(transactions, mergedPrices, benchmarksList.map(b => b.symbol));
  }, [transactions, mergedPrices, benchmarksList]);
  const navFunds = Object.keys(portfolioData.holdings).filter(symbol =>
    fundSymbols.has(symbol) && !Object.values(customAssets[symbol]?.prices ?? {}).some(price => price > 0));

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
  const sourceRows = (snapshot?.trades ?? []).filter(row => assetInCategory(row.assetClass, category));
  const sourceBuys = sourceRows.filter(row => row.side === 'ซื้อ');
  const sourceAmounts = sourceBuys.map(row =>
    row.netThb ?? (row.currency === 'THB' && row.confirmedNet !== null ? Math.abs(row.confirmedNet) : null));
  const sourceTotal = sourceAmounts.reduce((total, amount) => total + Math.round((amount ?? 0) * 100), 0) / 100;
  const missingBuyAmounts = sourceAmounts.filter(amount => amount === null).length;

  return (
    <div className={`app-container ${masked ? 'portfolio-masked' : ''}`}>
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div>
          {/* Brand Logo */}
          <div className="brand">
            <div className="brand-icon">ห</div>
            <span className="brand-name">หุ้นล้านเด้ง</span>
          </div>

          {/* Syncing status */}
          {isSyncing && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderRadius: '8px', backgroundColor: 'rgba(6, 182, 212, 0.08)', border: '1px solid rgba(6, 182, 212, 0.15)', marginBottom: '20px', fontSize: '12px', color: 'var(--color-accent)' }}>
              <Loader2 size={14} className="animate-spin" style={{ animation: 'spin 1.5s linear infinite' }} />
              {isSheetSyncing ? 'Syncing Google Sheet...' : `Syncing stock prices (${pendingFetches.length})...`}
            </div>
          )}

          {fetchError && (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '8px 12px', borderRadius: '8px', backgroundColor: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.15)', marginBottom: '20px', fontSize: '11px', color: 'var(--color-error)' }}>
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>{fetchError}</div>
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
              aria-current={activeTab === 'dashboard' ? 'page' : undefined}
              className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => navigate('dashboard')}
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
          </nav>
        </div>

        {/* Sidebar Footer info */}
        <div className="sidebar-footer" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '8px 16px', borderTop: '1px solid var(--border-color)', paddingTop: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
            <Zap size={14} style={{ color: 'var(--color-accent)' }} />
            Powered by React 19
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            หุ้นล้านเด้ง v1.2.0 (FX Convert)
          </span>
        </div>
      </aside>

      {/* Main Content Pane */}
      <main className="main-content">
        <div className="portfolio-privacy-controls">
          <button type="button" className="btn btn-secondary" aria-pressed={masked} onClick={toggleMask}>
            {masked ? <EyeOff size={16} /> : <Eye size={16} />} {masked ? 'แสดงตัวเลขพอร์ต' : 'ซ่อนตัวเลขพอร์ต'}
          </button>
        </div>
        {activeTab !== 'transactions' && (
          <div className="gmail-import-controls" role="group" aria-label="ประเภทสินทรัพย์">
            {categories.map(name => (
              <button type="button" key={name} className={`btn ${category === name ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>
            ))}
          </div>
        )}
        {activeTab === 'dashboard' && !snapshot && <section className="glass-card">
          <p role="status">{sheetSyncError || 'กำลังโหลด Dot record…'}</p>
          <button type="button" className="btn btn-secondary" onClick={syncGoogleSheet} disabled={isSheetSyncing}>รีเฟรชจากชีท</button>
        </section>}
        {activeTab === 'dashboard' && snapshot && (
          <>
          <p className="card-subtitle" style={{ margin: '8px 0 16px' }}>
            Dot record · {sourceRows.length} รายการ · ยอดซื้อสะสม {masked ? '••••••' : sourceAmounts.some(amount => amount !== null) ? new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(sourceTotal) : '—'}
            {missingBuyAmounts > 0 && ` · ขาดยอดเงินบาท ${missingBuyAmounts} รายการ`}
          </p>
          <Dashboard 
            masked={masked}
            onToggleMask={toggleMask}
            portfolioData={portfolioData}
            transactions={transactions}
            mwr={mwr}
            twr={twr}
            currency={currency}
            setCurrency={setCurrency}
            thbRate={thbRate}
            connectedSheetUrl={connectedSheetUrl}
            syncGoogleSheet={syncGoogleSheet}
            fixedSheet
            category={category}
            marketQuotes={customAssets}
            isSheetSyncing={isSheetSyncing}
            sheetSyncError={sheetSyncError}
            lastSynced={lastSynced}
            benchmarksList={benchmarksList}
            onAddBenchmark={handleAddBenchmark}
            manualNav={Object.fromEntries(navFunds.filter(symbol => manualNav[symbol]).map(symbol => [symbol, manualNav[symbol]]))}
            renderNavEditor={!masked && category === 'กองทุน / ETF' ? symbol => navFunds.includes(symbol) && (
              <ManualNav symbol={symbol} entry={manualNav[symbol]} today={today} onSave={updateNav} onRemove={symbol => updateNav(symbol, null)} />
            ) : undefined}
          />
          </>
        )}

        {activeTab === 'transactions' && (
          <DotRecord masked={masked} snapshot={snapshot} busy={isSheetSyncing} error={sheetSyncError} onRefresh={syncGoogleSheet} />
        )}
        {activeTab === 'allocation' && (snapshot
          ? <Allocation masked={masked} portfolioData={portfolioData} transactions={transactions} />
          : <p className="glass-card" role="status">{sheetSyncError || 'กำลังโหลด Dot record…'}</p>)}

        {activeTab === 'benchmark' && !snapshot && (
          <p className="glass-card" role="status">{sheetSyncError || 'กำลังโหลด Dot record…'}</p>
        )}
        {activeTab === 'benchmark' && snapshot && (
          <Performance
            masked={masked}
            portfolioData={portfolioData}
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
