import { useEffect, useState, useMemo } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  Award, 
  RefreshCw, 
  Database, 
  Trash2, 
  ExternalLink,
  Plus,
  Info,
  ArrowRight
  ,Filter, Eye, EyeOff
} from 'lucide-react';
import LineChart from './LineChart';
import AIChatPanel from './AIChatPanel';
import HoldingHighlights from './HoldingHighlights';
import PortfolioOverview from './PortfolioOverview';
import DashboardInsights from './DashboardInsights';
import { useDividendEstimates } from '../utils/useDividendEstimates';
import StockValuation, { StockMarketPrice } from './StockValuation';
import { calculateFxBreakdown, heldReturnLabels, heldUsdScope, summarizeFxReturns } from '../utils/fxBreakdown';
import { calculateHoldingsPerformance } from '../utils/calculations';
import { periodReturn } from '../utils/periodReturns';
import { assetPortfolios, assetQuoteSymbols } from '../utils/assetPortfolios';

const assetNameBySymbol = Object.fromEntries(Object.values(assetPortfolios).map(asset => [asset.symbol, asset.label]));
const standardShares = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });
const fractionalShares = new Intl.NumberFormat(undefined, { maximumFractionDigits: 12 });
const allocationPercent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });
const allocationTargetKey = 'portfolio_target_allocations_v1';
const formatAllocation = weight => Number.isFinite(weight) ? allocationPercent.format(weight) : '—';
const emptyShares = standardShares.format(0);
const ledgerFields = [
  ['symbol', 'Ticker'], ['shares', 'Shares'],
  ['avgCost', 'Avg Cost', true], ['price', 'Last Price', true], ['value', 'Market Value', true],
  ['oneDayPct', '1D Gain %'], ['unrealizedPct', 'Unr. Gain %'],
  ['oneDayGain', '1D Gain', true], ['unrealizedGain', 'Unr. Gain', true],
  ['totalGainPct', 'Total Return %'], ['allocation', 'Allocation %'],
];

function AllocationBar({ weight, color = 'var(--color-primary)' }) {
  const known = Number.isFinite(weight);
  return <div className="ledger-allocation">
    <div className="ledger-allocation-track" aria-hidden="true">
      {known && <div style={{ backgroundColor: color, width: `${weight * 100}%` }} />}
    </div>
    <span>{formatAllocation(weight)}</span>
  </div>;
}

export default function Dashboard({ 
  masked = false,
  onToggleMask,
  portfolioData, 
  transactions,
  dividendTransactions = transactions,
  mwr, 
  twr,
  currency,
  setCurrency,
  thbRate,
  liveThbRate,
  connectedSheetUrl,
  syncGoogleSheet,
  disconnectGoogleSheet,
  fixedSheet = false,
  renderNavEditor,
  category = 'ทั้งหมด',
  marketQuotes,
  manualNav = {},
  isSheetSyncing,
  sheetSyncError,
  lastSynced,
  portfolioSummary,
  portfolioPlanner,
  assetSummary,
  benchmarksList = [],
  onAddBenchmark
}) {
  const { history, cashFlows, currentValue, currentInvested, currentCash } = portfolioData;
  const dividendEstimate = useDividendEstimates(dividendTransactions, transactions, liveThbRate);
  const [sheetInput, setSheetInput] = useState('');
  
  // Interactive Options States
  const [calcMethod, setCalcMethod] = useState('TWR'); // TWR, MWR, SR
  const [timeRange, setTimeRange] = useState('ALL');
  const [selectedBenchmark, setSelectedBenchmark] = useState('SPY');
  const [newBenchmarkSymbol, setNewBenchmarkSymbol] = useState('');
  const [benchmarkAddStatus, setBenchmarkAddStatus] = useState('');


  // Sorting State for table
  const [sortCol, setSortCol] = useState('VALUE'); // SYMBOL, VALUE, 1D_GAIN, GAIN, TOTAL_GAIN
  const [sortAsc, setSortAsc] = useState(false);
  const [ledgerView, setLedgerView] = useState('Overview');
  const [showLedgerFilters, setShowLedgerFilters] = useState(false);
  const [ledgerFilters, setLedgerFilters] = useState({});
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(25);
  const [stockGroups, setStockGroups] = useState(() => {
    try {
      const groups = JSON.parse(localStorage.getItem('portfolio_stock_groups_v1'));
      return Array.isArray(groups) ? groups.filter(group => typeof group.name === 'string' && Array.isArray(group.symbols)) : [];
    } catch { return []; }
  });
  const [activeStockGroup, setActiveStockGroup] = useState('');
  const [editingStockGroup, setEditingStockGroup] = useState(null);
  const [groupName, setGroupName] = useState('');
  const [groupSymbols, setGroupSymbols] = useState([]);
  useEffect(() => {
    try { localStorage.setItem('portfolio_stock_groups_v1', JSON.stringify(stockGroups)); } catch { /* session-only */ }
  }, [stockGroups]);
  function openStockGroup(group = null) {
    setEditingStockGroup(group?.id ?? '');
    setGroupName(group?.name ?? '');
    setGroupSymbols(group?.symbols ?? []);
  }
  function saveStockGroup(event) {
    event.preventDefault();
    const name = groupName.trim();
    if (!name || stockGroups.some(group => group.id !== editingStockGroup && group.name.toLowerCase() === name.toLowerCase())) return;
    const id = editingStockGroup || crypto.randomUUID();
    setStockGroups(prev => [...prev.filter(group => group.id !== id).map(group => ({
      ...group, symbols: group.symbols.filter(symbol => !groupSymbols.includes(symbol)),
    })), { id, name, symbols: groupSymbols }]);
    setActiveStockGroup(id);
    setLedgerPage(1);
    setEditingStockGroup(null);
  }
  const [allocationTargets, setAllocationTargets] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(allocationTargetKey));
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(allocationTargetKey, JSON.stringify(allocationTargets));
    } catch {
      // Target editing remains available for this session when storage is disabled.
    }
  }, [allocationTargets]);

  const totalGain = currentValue - currentInvested;
  
  const totalGainPct = currentInvested > 0 ? totalGain / currentInvested : null;
    
  const isGainPositive = totalGain >= 0;



  // Currency conversion scaling
  const thbScale = fixedSheet ? (currency === 'THB' ? 1 : 1 / thbRate) : (currency === 'THB' ? thbRate : 1);

  // Formatting helpers
  const isFundCategory = category === 'กองทุน / ETF';
  const showStockValuation = category === 'หุ้น';
  const isStockOrFund = showStockValuation || isFundCategory;
  const holdingsColumnCount = 9 + 2 * Number(showStockValuation) + Number(isStockOrFund);
  const editAllocationTarget = (symbol, label = symbol) => {
    const targetKey = `${isFundCategory ? 'fund' : 'stock'}:${symbol}`;
    const value = allocationTargets[targetKey] ?? '';
    return <label className="ledger-target">
      <input
        type="text"
        inputMode="decimal"
        className="input-field"
        aria-label={`Target Allocation (%) · ${label}`}
        value={value}
        placeholder="—"
        onChange={event => {
          const next = event.target.value.replace(',', '.');
          if (!/^\d{0,3}(?:\.\d{0,2})?$/.test(next) || Number(next) > 100) return;
          setAllocationTargets(previous => ({ ...previous, [targetKey]: next }));
        }}
        onBlur={() => {
          if (value === '' || !Number.isFinite(Number(value))) {
            setAllocationTargets(previous => {
              if (!Object.hasOwn(previous, targetKey)) return previous;
              const next = { ...previous };
              delete next[targetKey];
              return next;
            });
          } else if (value !== String(Number(value))) {
            setAllocationTargets(previous => ({ ...previous, [targetKey]: String(Number(value)) }));
          }
        }}
      />
      <span aria-hidden="true">%</span>
    </label>;
  };
  const unitCostLabel = isFundCategory ? 'NAV ต้นทุน' : 'Avg Cost';
  const currencyFormatter = useMemo(() => new Intl.NumberFormat('en-US', {
    style: 'currency', currency, maximumFractionDigits: 0,
  }), [currency]);
  const preciseMoney = useMemo(() => new Intl.NumberFormat('en-US', {
    style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  }), [currency]);
  const formatCur = (val, formatter = currencyFormatter) => masked ? '••••••' : formatter.format(val * thbScale);
  const formatFunding = val => formatCur(val, category === assetPortfolios.gold.label ? preciseMoney : currencyFormatter);

  const formatPct = (val) => {
    if (!Number.isFinite(val)) return '—';
    const sign = val >= 0 ? '+' : '';
    return sign + (val * 100).toFixed(2) + '%';
  };

  // 1. Calculate 1D Gain/Loss
  const latestSnap = history[history.length - 1];
  const valuationIncomplete = fixedSheet && Boolean(latestSnap?.hasUnpricedHoldings);
  const yesterdaySnap = history.length > 1 ? history[history.length - 2] : null;
  
  const { oneDGain, oneDGainPct, isOneDGainPositive } = useMemo(() => {
    if (!latestSnap || !yesterdaySnap) {
      return { oneDGain: 0, oneDGainPct: 0, isOneDGainPositive: true };
    }
    // Cash flow change today (deposits - withdrawals)
    const todayNetCF = latestSnap.totalInvested - yesterdaySnap.totalInvested;
    
    // 1D Gain = Today Value - Net Cash Flow Today - Yesterday Value
    const gainVal = latestSnap.totalValue - todayNetCF - yesterdaySnap.totalValue;
    const denominator = yesterdaySnap.totalValue + (todayNetCF > 0 ? todayNetCF : 0);
    const gainPct = denominator > 0 ? gainVal / denominator : 0;
    
    return {
      oneDGain: gainVal,
      oneDGainPct: gainPct,
      isOneDGainPositive: gainVal >= 0
    };
  }, [latestSnap, yesterdaySnap]);

  // 2. Calculate individual stock performance breakdown
  const currentPrices = useMemo(() => {
    const pricesObj = {};
    if (latestSnap) {
      latestSnap.holdingsBreakdown.forEach(h => {
        pricesObj[h.symbol] = h.price;
      });
    }
    return pricesObj;
  }, [latestSnap]);

  const allHoldingsPerformance = useMemo(() => calculateHoldingsPerformance(transactions, currentPrices), [transactions, currentPrices]);
  const holdingsPerformance = useMemo(() => {
    const perf = allHoldingsPerformance.filter(holding => holding.sharesOwned > 0);
    if (!latestSnap) return perf;
    
    return perf.map(hold => {
      const symbol = hold.symbol;
      const valueToday = hold.currentValue;
      
      const yesterdayHold = yesterdaySnap 
        ? yesterdaySnap.holdingsBreakdown.find(h => h.symbol === symbol) 
        : null;
      const priceYesterday = yesterdayHold ? yesterdayHold.price : hold.currentPrice;
      const sharesYesterday = yesterdayHold ? yesterdayHold.shares : 0;
      const valueYesterday = sharesYesterday * priceYesterday;
      
      const todayTx = transactions.filter(t => t.date === latestSnap.date && t.symbol === symbol);
      const buyAmt = todayTx.filter(t => t.type === 'BUY').reduce((sum, t) => sum + t.amount, 0);
      const sellAmt = todayTx.filter(t => t.type === 'SELL').reduce((sum, t) => sum + t.amount, 0);
      const netBuyToday = buyAmt - sellAmt;
      
      const stock1DGain = valueToday - valueYesterday - netBuyToday;
      const denom = valueYesterday + (netBuyToday > 0 ? netBuyToday : 0);
      const stock1DGainPct = denom > 0 ? stock1DGain / denom : 0;
      
      return {
        ...hold,
        oneDGain: stock1DGain,
        oneDGainPct: stock1DGainPct
      };
    });
  }, [transactions, allHoldingsPerformance, latestSnap, yesterdaySnap]);

  const pricedHoldings = holdingsPerformance.filter(holding => holding.currentPrice > 0);
  const realizedGain = allHoldingsPerformance.reduce((total, holding) => total + holding.realizedGain + holding.dividends, 0);
  const pricedUnrealizedGain = pricedHoldings.reduce((total, holding) => total + holding.unrealizedGain, 0);
  const hasValuation = pricedHoldings.length > 0 || currentCash > 0;
  const hasManualNav = pricedHoldings.some(holding => manualNav[holding.symbol]);
  const fxBreakdown = useMemo(() => calculateFxBreakdown(transactions, holdingsPerformance, marketQuotes ?? {}, latestSnap?.date),
    [transactions, holdingsPerformance, marketQuotes, latestSnap]);
  const fxReturns = useMemo(() => summarizeFxReturns(fxBreakdown), [fxBreakdown]);

  // Calculate portfolio-level Unrealized Gain / Loss
  const { portfolioUnrealizedGain, portfolioUnrealizedGainPct, isUnrealizedGainPositive } = useMemo(() => {
    const priced = holdingsPerformance.filter(holding => holding.currentPrice > 0);
    const unrealized = priced.reduce((sum, h) => sum + h.unrealizedGain, 0);
    const costBasis = priced.reduce((sum, h) => sum + h.costBasis, 0);
    const missingAllPrices = holdingsPerformance.length > 0 && priced.length === 0;
    return {
      portfolioUnrealizedGain: missingAllPrices ? null : unrealized,
      portfolioUnrealizedGainPct: costBasis > 0 ? unrealized / costBasis : null,
      isUnrealizedGainPositive: unrealized >= 0
    };
  }, [holdingsPerformance]);

  const isBtcCategory = category === assetPortfolios.btc.label;
  const [priceOnlyLabel, withFxLabel] = isStockOrFund ? heldReturnLabels(category) : [
    category === assetPortfolios.gold.label
      ? 'กำไร/ขาดทุนจากราคาทองอย่างเดียว · ไม่รวมค่าเงิน (USD)'
      : isBtcCategory ? 'กำไร/ขาดทุนจากราคา BTC อย่างเดียว · ไม่รวมค่าเงิน (USD)'
        : 'กำไร/ขาดทุนจากราคาอย่างเดียว · ไม่รวมค่าเงิน (USD)',
    category === assetPortfolios.gold.label
      ? 'กำไร/ขาดทุนจากทองรวมค่าเงินแล้ว (THB)'
      : isBtcCategory ? 'กำไร/ขาดทุน BTC ที่ยังถือ (THB)'
        : 'กำไร/ขาดทุนรวมค่าเงินแล้ว (THB)',
  ];
  const fxCards = [
    [priceOnlyLabel, fxReturns.priceReturn, isBtcCategory ? 'ต้นทุนในชีทบันทึกเป็นเงินบาท' : heldUsdScope],
    [withFxLabel, isBtcCategory && !valuationIncomplete ? portfolioUnrealizedGainPct : fxReturns.returnWithFx,
      isBtcCategory ? 'เทียบต้นทุน BTC ที่ยังถือในเงินบาท' : heldUsdScope],
  ];

  // Handle clickable column header sorting
  const handleSort = (col) => {
    if (sortCol === col) {
      setSortAsc(!sortAsc);
    } else {
      setSortCol(col);
      setSortAsc(false); // default desc
    }
  };

  const sortedHoldings = useMemo(() => {
    const sorted = isFundCategory
      ? holdingsPerformance.filter(holding => standardShares.format(holding.sharesOwned) !== emptyShares)
      : [...holdingsPerformance];
    sorted.sort((a, b) => {
      let valA = 0;
      let valB = 0;
      if (sortCol === 'SYMBOL') {
        valA = a.symbol;
        valB = b.symbol;
        return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
      } else if (sortCol === 'VALUE') {
        valA = a.currentValue;
        valB = b.currentValue;
      } else if (sortCol === 'SHARES') {
        valA = a.sharesOwned;
        valB = b.sharesOwned;
      } else if (sortCol === 'AVG_COST') {
        valA = a.avgCost;
        valB = b.avgCost;
      } else if (sortCol === 'PRICE') {
        valA = a.currentPrice;
        valB = b.currentPrice;
      } else if (sortCol === '1D_GAIN') {
        valA = a.oneDGain || 0;
        valB = b.oneDGain || 0;
      } else if (sortCol === 'GAIN') {
        valA = a.unrealizedGain;
        valB = b.unrealizedGain;
      } else if (sortCol === 'TOTAL_GAIN') {
        valA = a.totalGain;
        valB = b.totalGain;
      }
      return sortAsc ? valA - valB : valB - valA;
    });
    return sorted;
  }, [isFundCategory, holdingsPerformance, sortCol, sortAsc]);

  const filteredHoldings = useMemo(() => {
    const numericMatches = (value, query) => {
      const input = (query || '').trim().replace(/,/g, '');
      if (!input) return true;
      if (!Number.isFinite(value)) return false;
      const comparison = input.match(/^(<=|>=|<|>)\s*(-?\d*\.?\d+)$/);
      if (comparison) {
        const number = Number(comparison[2]);
        return comparison[1] === '>' ? value > number : comparison[1] === '>=' ? value >= number : comparison[1] === '<' ? value < number : value <= number;
      }
      const range = input.match(/^(-?\d*\.?\d+)\s*-\s*(-?\d*\.?\d+)$/);
      if (range) return value >= Number(range[1]) && value <= Number(range[2]);
      return String(value).toLowerCase().includes(input.toLowerCase());
    };

    return sortedHoldings.filter(hold => {
      const allocation = currentValue > 0 && hold.currentPrice > 0 ? (hold.currentValue / currentValue) * 100 : null;
      const groupMatch = !showStockValuation || !activeStockGroup || (activeStockGroup === 'ungrouped'
        ? !stockGroups.some(group => group.symbols.includes(hold.symbol))
        : stockGroups.some(group => group.id === activeStockGroup && group.symbols.includes(hold.symbol)));
      return groupMatch && (!ledgerFilters.symbol || hold.symbol.toLowerCase().includes(ledgerFilters.symbol.toLowerCase()))
        && numericMatches(hold.sharesOwned, ledgerFilters.shares)
        && numericMatches(hold.avgCost, ledgerFilters.avgCost)
        && numericMatches(hold.currentPrice, ledgerFilters.price)
        && numericMatches(hold.currentValue, ledgerFilters.value)
        && numericMatches(hold.oneDGainPct * 100, ledgerFilters.oneDayPct)
        && numericMatches(hold.unrealizedGainPct * 100, ledgerFilters.unrealizedPct)
        && numericMatches(hold.oneDGain, ledgerFilters.oneDayGain)
        && numericMatches(hold.unrealizedGain, ledgerFilters.unrealizedGain)
        && numericMatches(hold.totalGainPct * 100, ledgerFilters.totalGainPct)
        && numericMatches(allocation, ledgerFilters.allocation);
    });
  }, [sortedHoldings, ledgerFilters, currentValue, showStockValuation, activeStockGroup, stockGroups]);

  const setLedgerFilter = (key, value) => {
    setLedgerPage(1);
    setLedgerFilters(prev => ({ ...prev, [key]: value }));
  };
  const selectLedgerView = (view) => {
    setLedgerView(view);
    const sortByView = { Overview: 'VALUE', Cost: 'AVG_COST', Gain: 'GAIN', Price: 'PRICE' };
    setSortCol(sortByView[view]);
    setSortAsc(false);
    setLedgerPage(1);
  };

  const ledgerPageCount = Math.max(1, Math.ceil(filteredHoldings.length / ledgerPageSize));
  const visibleHoldings = useMemo(() => {
    const safePage = Math.min(ledgerPage, ledgerPageCount);
    const start = (safePage - 1) * ledgerPageSize;
    return filteredHoldings.slice(start, start + ledgerPageSize);
  }, [filteredHoldings, ledgerPage, ledgerPageCount, ledgerPageSize]);

  // Use the same period calculation as the Performance page.
  const visibleChartData = useMemo(() => {
    const end = history.at(-1)?.date;
    if (!end) return [];
    const cutoff = new Date(end);
    if (timeRange !== 'ALL') {
      cutoff.setUTCDate(cutoff.getUTCDate() - { '1M': 31, '3M': 92, '6M': 183, '1Y': 365 }[timeRange]);
    }
    const start = timeRange === 'ALL' ? history[0].date : cutoff.toISOString().slice(0, 10);
    return history.filter(point => point.date >= start).map(({ date }) => ({
      date,
      portfolioReturn: periodReturn(history, cashFlows, start, date, calcMethod),
      benchmarkReturn: periodReturn(history, cashFlows, start, date, calcMethod, selectedBenchmark),
    }));
  }, [history, cashFlows, calcMethod, selectedBenchmark, timeRange]);

  const hasChartData = visibleChartData.some(point =>
    Number.isFinite(point.portfolioReturn) || Number.isFinite(point.benchmarkReturn));

  // 5. Add custom benchmark handler
  const handleAddCustomBenchmark = async (e) => {
    e.preventDefault();
    const sym = newBenchmarkSymbol.trim().toUpperCase();
    if (!sym) return;

    setBenchmarkAddStatus('Syncing ETF data...');
    try {
      await onAddBenchmark(sym);
      setNewBenchmarkSymbol('');
      setSelectedBenchmark(sym);
      setBenchmarkAddStatus('Added!');
      setTimeout(() => setBenchmarkAddStatus(''), 3000);
    } catch (err) {
      setBenchmarkAddStatus(`Error: ${err.message || 'Not found'}`);
    }
  };

  const handleConnectSheet = (e) => {
    e.preventDefault();
    if (sheetInput.trim()) {
      syncGoogleSheet(sheetInput.trim());
      setSheetInput('');
    }
  };


  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
      
      {/* Top Header & Currency Toggle */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '20px', borderBottom: '1px solid var(--border-color)', paddingBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '32px', fontWeight: '800', fontFamily: 'var(--font-heading)', letterSpacing: '-0.03em' }}>
            ไฮโซนันต์888 Dashboard
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '4px' }}>
            Multi-currency tracking, MWR & TWR metrics, and Google Sheets integration.
          </p>
        </div>

        <div className="dashboard-display-controls">
        {/* Currency Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', backgroundColor: 'rgba(255,255,255,0.02)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
          <button 
            type="button" aria-pressed={currency === 'USD'}
            onClick={() => setCurrency('USD')}
            className={`btn`}
            style={{ 
              padding: '6px 16px', 
              fontSize: '13px', 
              borderRadius: '8px', 
              backgroundColor: currency === 'USD' ? 'var(--color-primary)' : 'transparent',
              color: currency === 'USD' ? '#fff' : 'var(--text-secondary)',
              boxShadow: currency === 'USD' ? '0 2px 8px rgba(99, 102, 241, 0.3)' : 'none'
            }}
          >
            $ USD
          </button>
          <button 
            type="button" aria-pressed={currency === 'THB'}
            onClick={() => setCurrency('THB')}
            className={`btn`}
            style={{ 
              padding: '6px 16px', 
              fontSize: '13px', 
              borderRadius: '8px', 
              backgroundColor: currency === 'THB' ? 'var(--color-primary)' : 'transparent',
              color: currency === 'THB' ? '#fff' : 'var(--text-secondary)',
              boxShadow: currency === 'THB' ? '0 2px 8px rgba(99, 102, 241, 0.3)' : 'none'
            }}
          >
            ฿ THB
          </button>
        </div>
        <button type="button" className="btn btn-secondary" aria-pressed={masked} onClick={onToggleMask}>
          {masked ? <EyeOff size={16} /> : <Eye size={16} />} {masked ? 'แสดงตัวเลขพอร์ต' : 'ซ่อนตัวเลขพอร์ต'}
        </button>
        </div>
      </div>

      {portfolioSummary}
      <div className="metrics-grid dashboard-summary-metrics">
      {!portfolioSummary && !valuationIncomplete && <>
        {/* Net Portfolio Value */}
        <div className="glass-card metric-card primary">
          <span className="metric-label">Net Value</span>
          <span className="metric-value">{formatCur(currentValue)}</span>
          <div style={{ display: 'flex', gap: '10px', fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            <span>Cash: {formatCur(currentCash)}</span>
          </div>
        </div>

      </>}
        {fixedSheet && fxCards.map(([label, rate, scope]) => <article className="glass-card metric-card" key={label}>
          <span className="metric-label">{label}</span>
          <strong className={`metric-value ${rate > 0 ? 'change-up' : rate < 0 ? 'change-down' : ''}`}>{formatPct(rate)}</strong>
          <small className="asset-return-note">{rate === null && !isBtcCategory ? 'ข้อมูลราคาและต้นทุน USD ยังไม่ครบ · ' : ''}{scope}</small>
        </article>)}
      {!portfolioSummary && !valuationIncomplete && <>
        {/* 1D Gain / Loss */}
        <div className={`glass-card metric-card ${isOneDGainPositive ? 'success' : 'loss'}`}>
          <span className="metric-label">1D Gain / Loss</span>
          <span className="metric-value" style={{ color: isOneDGainPositive ? 'var(--color-success)' : 'var(--color-error)' }}>
            {hasManualNav ? '—' : formatCur(oneDGain)}
          </span>
          {!hasManualNav && <div className="metric-change" style={{ marginTop: '2px' }}>
            <span className={isOneDGainPositive ? "change-up" : "change-down"} style={{ display: 'flex', alignItems: 'center', gap: '2px', fontSize: '13px' }}>
              {isOneDGainPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />} 
              {formatPct(oneDGainPct)}
            </span>
          </div>}
        </div>

        {/* Unrealized Gain / Loss */}
        <div className={`glass-card metric-card ${isUnrealizedGainPositive ? 'success' : 'loss'}`}>
          <span className="metric-label">Unrealized Gain / Loss</span>
          <span className="metric-value" style={{ color: isUnrealizedGainPositive ? 'var(--color-success)' : 'var(--color-error)' }}>
            {portfolioUnrealizedGain === null ? '—' : formatCur(portfolioUnrealizedGain)}
          </span>
          <div className="metric-change" style={{ marginTop: '2px' }}>
            <span className={isUnrealizedGainPositive ? "change-up" : "change-down"} style={{ display: 'flex', alignItems: 'center', gap: '2px', fontSize: '13px' }}>
              {isUnrealizedGainPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />} 
              {portfolioUnrealizedGainPct === null ? '—' : formatPct(portfolioUnrealizedGainPct)}
            </span>
          </div>
        </div>

        {/* Total Gain / Loss */}
        {!(fixedSheet && isStockOrFund) && <div className={`glass-card metric-card ${isGainPositive ? 'success' : 'loss'}`}>
          <span className="metric-label">ผลตอบแทนเทียบเงินลงทุนสุทธิ</span>
          <span className="metric-value" style={{ color: isGainPositive ? 'var(--color-success)' : 'var(--color-error)' }}>
            {formatPct(totalGainPct)}
          </span>
          <div className="metric-change" style={{ marginTop: '2px' }}>
            <span className={isGainPositive ? "change-up" : "change-down"} style={{ display: 'flex', alignItems: 'center', gap: '2px', fontSize: '13px' }}>
              {isGainPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />} 
              {formatCur(totalGain)}
            </span>
          </div>
        </div>}

        {/* Time-Weighted Return */}
        <div className="glass-card metric-card accent">
          <span className="metric-label">TWR Return</span>
          <span className="metric-value" style={{ color: twr >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
            {formatPct(twr)}
          </span>
        </div>

        {/* Money-Weighted Return */}
        <div className="glass-card metric-card benchmark">
          <span className="metric-label">MWR Return</span>
          <span className="metric-value" style={{ color: mwr >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
            {formatPct(mwr)}
          </span>
        </div>
      </>}
      </div>

      {assetSummary}

      {fixedSheet && <PortfolioOverview masked={masked} portfolio={portfolioData} formatMoney={formatCur} formatFunding={formatFunding} lastSynced={lastSynced}
        category={category} missing={holdingsPerformance.length - pricedHoldings.length} hasManualNav={hasManualNav}
        realized={realizedGain} unrealized={pricedUnrealizedGain} twr={twr} mwr={mwr} holdingsCount={holdingsPerformance.length}
        fxBreakdown={fxBreakdown} showCashBenchmark={!isStockOrFund} />}

      {portfolioPlanner}
      {portfolioSummary && <DashboardInsights transactions={transactions} holdings={allHoldingsPerformance}
        fxRows={fxBreakdown} quotes={marketQuotes} manualNav={manualNav} asOf={latestSnap?.date}
        formatMoney={formatCur} netGain={!valuationIncomplete ? totalGain : null} masked={masked} dividendEstimate={dividendEstimate} />}

      {fixedSheet && !portfolioSummary && !isStockOrFund && <div className="allocation-summary portfolio-overview-metrics">
        <div className="glass-card metric-card">
          <span className="metric-label">{valuationIncomplete ? 'มูลค่ารวมที่ประเมินได้' : 'มูลค่าพอร์ตรวม'}</span>
          <span className="metric-value">{hasValuation || !valuationIncomplete ? formatCur(currentValue) : '—'}</span>
          <span>รวมเงินสด {formatCur(currentCash)}{valuationIncomplete && ` · ขาดราคา ${holdingsPerformance.length - pricedHoldings.length} สินทรัพย์`}</span>
        </div>
        <div className="glass-card metric-card">
          <span className="metric-label">กำไร/ขาดทุนเทียบเงินลงทุนสุทธิ</span>
          <span className={`metric-value ${isGainPositive ? 'change-up' : 'change-down'}`}>{valuationIncomplete ? '—' : formatCur(totalGain)}</span>
        </div>
        <div className="glass-card metric-card overview-fx-only">
          <span className="metric-label" title="ผลจากอัตราแลกเปลี่ยนของหุ้นและ ETF สกุล USD ที่ยังถือ">ผลจากค่าเงินของที่ยังถือ</span>
          <span className={`metric-value ${fxReturns.fxGain > 0 ? 'change-up' : fxReturns.fxGain < 0 ? 'change-down' : ''}`}>
            {fxReturns.fxGain === null ? '—' : formatCur(fxReturns.fxGain)}
          </span>
          {fxReturns.fxReturn !== null && <span className="metric-change" title="เทียบกับต้นทุนบาทของสินทรัพย์ชุดเดียวกัน">{formatPct(fxReturns.fxReturn)}</span>}
        </div>
      </div>}


      {/* Google Sheets Sync Integration Manager */}
      <div className="glass-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {connectedSheetUrl ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-success)', flexShrink: 0 }}>
                <Database size={20} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h4 style={{ fontSize: '15px', fontWeight: '600' }}>{fixedSheet ? 'For Track · Dot record' : 'Google Sheet Connected'}</h4>
                  <a href={connectedSheetUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)', display: 'inline-flex', alignItems: 'center' }} title="Open Google Sheet">
                    <ExternalLink size={12} />
                  </a>
                </div>
                <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}>
                  Last synced: {lastSynced || 'Just now'} | Exchange Rate: 1 USD = {masked ? '••••••' : thbRate.toFixed(2)} THB
                </p>
              </div>
            </div>
            
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              {sheetSyncError && (
                <span style={{ fontSize: '12px', color: 'var(--color-error)' }}>{sheetSyncError}</span>
              )}
              <button 
                onClick={() => syncGoogleSheet(connectedSheetUrl)}
                className={`btn btn-secondary`}
                disabled={isSheetSyncing}
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px', fontSize: '13px' }}
              >
                <RefreshCw size={14} className={isSheetSyncing ? 'animate-spin' : ''} style={isSheetSyncing ? { animation: 'spin 1.5s linear infinite' } : {}} />
                {isSheetSyncing ? 'Syncing...' : 'Sync Now'}
              </button>
              {!fixedSheet && <button
                onClick={disconnectGoogleSheet}
                className="btn btn-secondary"
                style={{ padding: '8px 12px', color: 'var(--color-error)', borderColor: 'rgba(239, 68, 68, 0.2)' }}
                title="Disconnect Google Sheet"
              >
                <Trash2 size={14} />
              </button>}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '24px' }}>
            <div style={{ flex: '1', minWidth: '280px' }}>
              <h4 style={{ fontSize: '15px', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Database size={16} style={{ color: 'var(--text-muted)' }} />
                Sync with your Google Sheet
              </h4>
              <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '4px', lineHeight: '1.4' }}>
                Paste your Google Sheets sharing link below to load your real portfolio transactions directly. Share settings must be: <strong>"Anyone with the link can view"</strong>.
              </p>
            </div>

            <form onSubmit={handleConnectSheet} style={{ display: 'flex', gap: '12px', flex: '1', minWidth: '320px' }}>
              <input 
                type="text" 
                placeholder="Paste Google Sheets sharing URL..."
                value={sheetInput}
                onChange={(e) => setSheetInput(e.target.value)}
                className="input-field"
                style={{ height: '40px', fontSize: '13px' }}
                required
              />
              <button 
                type="submit" 
                className="btn btn-primary"
                style={{ height: '40px', padding: '0 20px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', flexShrink: 0 }}
                disabled={isSheetSyncing}
              >
                {isSheetSyncing ? 'Loading...' : 'Connect'}
                <ArrowRight size={14} />
              </button>
            </form>
          </div>
        )}
      </div>

      {fixedSheet && <div className="info-banner">
        <Info size={16} />
        <span>
          {valuationIncomplete && 'มูลค่าและผลตอบแทนยังไม่พร้อม เนื่องจากบางสินทรัพย์ไม่มีราคาตลาด '}
          พอร์ตใช้ต้นทุนและหน่วยหลังแตกพาร์จากชีท คำนวณผลตอบแทนเป็น THB และใช้ FX ในชีทเมื่อมี
        </span>
      </div>}

      {!valuationIncomplete && <>
      {!isStockOrFund && !masked && <AIChatPanel portfolioData={portfolioData} holdings={holdingsPerformance} currency={currency} />}

      </>}
      {isStockOrFund && <HoldingHighlights key={category} holdings={holdingsPerformance} history={history}
        transactions={transactions} cashFlows={cashFlows} masked={masked} totalLabel={showStockValuation ? 'จำนวนหุ้นทั้งหมด' : 'จำนวนกองทุนทั้งหมด'} />}
      {/* Middle Section: Integrated Performance TIMELINE COMPARISON CHART */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        
        {/* Performance Chart Header Controls */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '16px' }}>
          
          {/* Left: TWR / MWR / SR calculation selectors */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Performance Calculation
            </span>
            <div style={{ display: 'flex', backgroundColor: 'rgba(255, 255, 255, 0.02)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-color)', width: 'fit-content' }}>
              <button 
                onClick={() => setCalcMethod('TWR')}
                className="btn"
                style={{ padding: '6px 12px', fontSize: '12px', borderRadius: '6px', backgroundColor: calcMethod === 'TWR' ? 'var(--color-primary)' : 'transparent', color: calcMethod === 'TWR' ? '#fff' : 'var(--text-secondary)' }}
              >
                TWR
              </button>
              <button 
                onClick={() => setCalcMethod('MWR')}
                className="btn"
                style={{ padding: '6px 12px', fontSize: '12px', borderRadius: '6px', backgroundColor: calcMethod === 'MWR' ? 'var(--color-primary)' : 'transparent', color: calcMethod === 'MWR' ? '#fff' : 'var(--text-secondary)' }}
                title="Money-Weighted Return (IRR)"
              >
                MWR
              </button>
              <button 
                onClick={() => setCalcMethod('SR')}
                className="btn"
                style={{ padding: '6px 12px', fontSize: '12px', borderRadius: '6px', backgroundColor: calcMethod === 'SR' ? 'var(--color-primary)' : 'transparent', color: calcMethod === 'SR' ? '#fff' : 'var(--text-secondary)' }}
                title="Simple Return"
              >
                SR (Simple)
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Range</span>
            <div className="range-control">
              {['1M', '3M', '6M', '1Y', 'ALL'].map(range => (
                <button key={range} type="button" className={timeRange === range ? 'active' : ''} onClick={() => setTimeRange(range)}>{range}</button>
              ))}
            </div>
          </div>

          {/* Right: Benchmark Selection & Add Ticker */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="benchmark-select" style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase' }}>Compare Benchmark</label>
              <select 
                id="benchmark-select"
                value={selectedBenchmark}
                onChange={(e) => setSelectedBenchmark(e.target.value)}
                className="select-field"
                style={{ height: '36px', padding: '6px 10px', fontSize: '13px', width: '160px', borderRadius: '8px' }}
              >
                {benchmarksList.map(b => (
                  <option key={b.symbol} value={b.symbol}>{b.symbol} - {b.name.substring(0, 15)}...</option>
                ))}
              </select>
            </div>

            <form onSubmit={handleAddCustomBenchmark} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="add-bench-input" style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'uppercase' }}>Add Custom ETF</label>
              <div style={{ display: 'flex', gap: '8px', position: 'relative' }}>
                <input 
                  id="add-bench-input"
                  type="text" 
                  placeholder="e.g. SCHG, SPMO"
                  value={newBenchmarkSymbol}
                  onChange={(e) => setNewBenchmarkSymbol(e.target.value)}
                  className="input-field"
                  style={{ height: '36px', width: '130px', fontSize: '13px', padding: '6px 10px', borderRadius: '8px' }}
                  required
                />
                <button type="submit" className="btn btn-primary" style={{ padding: '0 12px', height: '36px', fontSize: '13px', borderRadius: '8px' }}>
                  <Plus size={14} />
                </button>
                {benchmarkAddStatus && (
                  <span style={{ position: 'absolute', bottom: '-18px', left: '4px', fontSize: '10px', color: benchmarkAddStatus.startsWith('Error') ? 'var(--color-error)' : 'var(--color-success)', whiteSpace: 'nowrap' }}>
                    {benchmarkAddStatus}
                  </span>
                )}
              </div>
            </form>
          </div>

        </div>

        {/* Info Banner on selected Return Method */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', color: 'var(--text-secondary)', backgroundColor: 'rgba(255,255,255,0.01)', padding: '10px 16px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
          <Info size={14} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
          <span>
            {calcMethod === 'TWR' && <strong>Time-Weighted Return (TWR)</strong>}
            {calcMethod === 'MWR' && <strong>Money-Weighted Return (MWR / IRR)</strong>}
            {calcMethod === 'SR' && <strong>Simple Return (SR)</strong>}
            {calcMethod === 'TWR' && " measures compounded portfolio growth completely ignoring cash timing. Benchmark lines represent standard index returns."}
            {calcMethod === 'MWR' && " solves for internal rate of return. Benchmark line simulates investing your exact deposits/withdrawals in the benchmark asset."}
            {calcMethod === 'SR' && " calculates gain/loss relative to total deposits: (Current Value + Withdrawals - Deposits) / Deposits (where dividends are included in the Cash portion of Current Value)."}
          </span>
        </div>

        {/* Performance Chart Render */}
        {!hasChartData ? (
          <div style={{ height: '320px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
            ยังไม่มีราคาครบสำหรับคำนวณผลตอบแทนในช่วงที่เลือก
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', gap: '20px', fontSize: '12px', fontWeight: '600', justifyContent: 'flex-end', marginBottom: '8px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--chart-portfolio)' }} />
                Portfolio Return ({calcMethod})
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--color-benchmark)' }} />
                {selectedBenchmark} Benchmark ({calcMethod})
              </span>
            </div>
            <div className="chart-container">
              <LineChart 
                data={visibleChartData}
                keys={['portfolioReturn', 'benchmarkReturn']}
                colors={{ portfolioReturn: 'var(--chart-portfolio)', benchmarkReturn: 'var(--color-benchmark)' }}
                labels={{ portfolioReturn: 'Portfolio Return', benchmarkReturn: `${selectedBenchmark} Return` }}
                type="percentage"
                currency={currency}
              />
            </div>
          </div>
        )}

      </div>

      {valuationIncomplete && <p role="status">บางสินทรัพย์ยังขาดราคา สัดส่วนคิดจากมูลค่าที่ประเมินได้รวมเงินสด</p>}
      {/* Bottom Section: Holdings Table (Left) & Allocation Widget (Right) */}
      <div className="dashboard-bottom-grid" style={{ gap: '24px', gridTemplateColumns: 'minmax(0, 1fr)' }}>
        
        {/* Left: Holdings Table with clickable Sorting headers */}
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column' }}>
          {showStockValuation && <section style={{ marginBottom: 16 }}>
            <div className="gmail-import-controls">
              <select className="select-field" value={activeStockGroup} aria-label="เลือกพอร์ตหุ้น" onChange={event => { setActiveStockGroup(event.target.value); setLedgerPage(1); }}>
                <option value="">หุ้นทั้งหมด ({holdingsPerformance.length})</option>
                {stockGroups.map(group => <option key={group.id} value={group.id}>{group.name} ({holdingsPerformance.filter(hold => group.symbols.includes(hold.symbol)).length})</option>)}
                <option value="ungrouped">ยังไม่จัดกลุ่ม</option>
              </select>
              <button type="button" className="btn btn-secondary" onClick={() => openStockGroup()}>+ สร้างพอร์ต</button>
              {stockGroups.some(group => group.id === activeStockGroup) && <>
                <button type="button" className="btn btn-secondary" onClick={() => openStockGroup(stockGroups.find(group => group.id === activeStockGroup))}>แก้ไข</button>
                <button type="button" className="btn btn-secondary" onClick={() => { if (window.confirm('ลบกลุ่มนี้? ไม่ได้ลบรายการซื้อขาย')) { setStockGroups(prev => prev.filter(group => group.id !== activeStockGroup)); setActiveStockGroup(''); setLedgerPage(1); } }}>ลบกลุ่ม</button>
              </>}
            </div>
            {editingStockGroup !== null && <form onSubmit={saveStockGroup} style={{ padding: 12, marginTop: 12, border: '1px solid var(--border-color)', borderRadius: 8 }}>
              <label>ชื่อพอร์ต <input className="input-field" required maxLength={60} value={groupName} onChange={event => setGroupName(event.target.value)} placeholder="เช่น หุ้นเติบโต" /></label>
              <p className="asset-return-note">เลือกหุ้นที่มีอยู่จริง หุ้นหนึ่งตัวอยู่ได้หนึ่งกลุ่ม การเลือกหุ้นจากกลุ่มเดิมจะย้ายหุ้นไปยังกลุ่มนี้เท่านั้น</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))', gap: 8, margin: '12px 0' }}>
                {holdingsPerformance.map(hold => <label key={hold.symbol}><input type="checkbox" checked={groupSymbols.includes(hold.symbol)} onChange={event => setGroupSymbols(prev => event.target.checked ? [...prev, hold.symbol] : prev.filter(symbol => symbol !== hold.symbol))} /> {hold.symbol}</label>)}
              </div>
              {stockGroups.some(group => group.id !== editingStockGroup && group.name.toLowerCase() === groupName.trim().toLowerCase()) && <p role="alert">ชื่อพอร์ตซ้ำ</p>}
              <div className="gmail-import-controls"><button type="submit" className="btn btn-primary" disabled={!groupName.trim() || stockGroups.some(group => group.id !== editingStockGroup && group.name.toLowerCase() === groupName.trim().toLowerCase())}>บันทึก ({groupSymbols.length})</button><button type="button" className="btn btn-secondary" onClick={() => setEditingStockGroup(null)}>ยกเลิก</button></div>
            </form>}
            {activeStockGroup && <div className="gmail-import-controls" style={{ marginTop: 10 }}>
              <span>จำนวนหุ้น {filteredHoldings.length} ตัว</span>
              <span>มูลค่าที่ถือ {filteredHoldings.every(hold => hold.currentPrice > 0) ? formatCur(filteredHoldings.reduce((sum, hold) => sum + hold.currentValue, 0)) : '—'}</span>
              <span>กำไร/ขาดทุนที่ยังไม่รับรู้ {filteredHoldings.every(hold => hold.currentPrice > 0) ? formatCur(filteredHoldings.reduce((sum, hold) => sum + hold.unrealizedGain, 0)) : '—'}</span>
            </div>}
            <p className="asset-return-note">จัดกลุ่มเพื่อกรองตารางหุ้น · ไม่เปลี่ยนการถือครองจริง · บันทึกในเบราว์เซอร์นี้</p>
          </section>}
          <div className="ledger-toolbar">
            <div className="ledger-tabs" role="tablist" aria-label="Holdings view">
              {['Overview', 'Cost', 'Gain', 'Price'].map(view => (
                <button key={view} type="button" className={ledgerView === view ? 'active' : ''} onClick={() => selectLedgerView(view)}>{view}</button>
              ))}
            </div>
            <button type="button" className={`ledger-filter-button ${showLedgerFilters ? 'active' : ''}`} onClick={() => setShowLedgerFilters(value => !value)}>
              <Filter size={14} /> Filters {Object.values(ledgerFilters).filter(Boolean).length > 0 && `(${Object.values(ledgerFilters).filter(Boolean).length})`}
            </button>
          </div>
          {showLedgerFilters && (
            <div className="ledger-filter-panel">
              <div className="ledger-filter-heading">
                <span>Filter every column</span>
                <button type="button" onClick={() => setLedgerFilters({})}>Clear all</button>
              </div>
              <p>Numbers accept an exact value, <code>&gt;10</code>, <code>&lt;0</code>, or a range such as <code>5-20</code>. Percentage fields use percent values.</p>
              <div className="ledger-filter-grid">
                {ledgerFields.map(([key, label, money]) => (
                  <label key={key}>{key === 'avgCost' ? unitCostLabel : label}<input type={masked && money ? 'password' : 'text'} autoComplete="off"
                    value={ledgerFilters[key] || ''} onChange={event => setLedgerFilter(key, event.target.value)}
                    placeholder={key === 'symbol' ? 'Search ticker' : 'e.g. >0'} /></label>
                ))}
              </div>
            </div>
          )}
          <div className="table-container">
            <table className="data-table ledger-table">
              <thead>
                <tr>
                  {showStockValuation && <th scope="col">#</th>}
                  <th 
                    onClick={() => handleSort('SYMBOL')} 
                    style={{ cursor: 'pointer', userSelect: 'none', color: sortCol === 'SYMBOL' ? 'var(--color-accent)' : 'var(--text-secondary)' }}
                  >
                    Symbol {sortCol === 'SYMBOL' && (sortAsc ? '▲' : '▼')}
                  </th>
                  <th onClick={() => handleSort('SHARES')} style={{ cursor: 'pointer' }}>Shares</th>
                  <th onClick={() => handleSort('AVG_COST')} style={{ cursor: 'pointer' }}>{unitCostLabel}</th>
                  <th onClick={() => handleSort('PRICE')} style={{ cursor: 'pointer' }}>Last Price</th>
                  <th 
                    onClick={() => handleSort('VALUE')} 
                    style={{ cursor: 'pointer', userSelect: 'none', color: sortCol === 'VALUE' ? 'var(--color-accent)' : 'var(--text-secondary)' }}
                  >
                    Total Value {sortCol === 'VALUE' && (sortAsc ? '▲' : '▼')}
                  </th>
                  <th 
                    onClick={() => handleSort('1D_GAIN')} 
                    style={{ cursor: 'pointer', userSelect: 'none', color: sortCol === '1D_GAIN' ? 'var(--color-accent)' : 'var(--text-secondary)' }}
                  >
                    1D Gain {sortCol === '1D_GAIN' && (sortAsc ? '▲' : '▼')}
                  </th>
                  <th 
                    onClick={() => handleSort('GAIN')} 
                    style={{ cursor: 'pointer', userSelect: 'none', color: sortCol === 'GAIN' ? 'var(--color-accent)' : 'var(--text-secondary)' }}
                  >
                    Unrealized Gain {sortCol === 'GAIN' && (sortAsc ? '▲' : '▼')}
                  </th>
                  <th 
                    onClick={() => handleSort('TOTAL_GAIN')} 
                    style={{ cursor: 'pointer', userSelect: 'none', color: sortCol === 'TOTAL_GAIN' ? 'var(--color-accent)' : 'var(--text-secondary)' }}
                  >
                    Total Gain {sortCol === 'TOTAL_GAIN' && (sortAsc ? '▲' : '▼')}
                  </th>
                  {showStockValuation && <th scope="col">Fair Value</th>}
                  <th scope="col">{isStockOrFund ? 'Allocation %' : 'Alloc'}</th>
                  {isStockOrFund && <th scope="col">Target Allocation</th>}
                </tr>
              </thead>
              <tbody>
                {filteredHoldings.length > 0 ? (
                  visibleHoldings.map((hold, index) => {
                    const isStockGainPositive = hold.unrealizedGain >= 0;
                    const hasPrice = hold.currentPrice > 0;
                    const marketQuote = manualNav[hold.symbol] ? null : marketQuotes?.[hold.symbol];
                    const fundNavDate = marketQuote?.latestNavDate;
                    const alloc = hasPrice && currentValue > 0 ? hold.currentValue / currentValue : null;
                    const shares = assetQuoteSymbols.has(hold.symbol) ? fractionalShares : standardShares;
                    return (
                      <tr key={hold.symbol}>
                        {showStockValuation && <td>{(Math.min(ledgerPage, ledgerPageCount) - 1) * ledgerPageSize + index + 1}</td>}
                        <td style={{ fontWeight: '700', color: 'var(--color-accent)' }}>
                          {assetNameBySymbol[hold.symbol] ?? hold.symbol}
                          {showStockValuation && <div className="stock-symbol-price"><StockMarketPrice symbol={hold.symbol} quote={marketQuote} masked={masked} /></div>}
                        </td>
                        <td>{shares.format(hold.sharesOwned)}</td>
                        <td>{formatCur(hold.avgCost, isFundCategory ? preciseMoney : currencyFormatter)}</td>
                        <td>{masked ? '••••••' : hold.currentPrice > 0 ? new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 4 }).format(hold.currentPrice * thbScale) : '—'}
                          {hasPrice && fundNavDate && <small className="nav-price-hint">
                            {marketQuote.navSource ?? 'WealthX'} NAV · {fundNavDate}
                          </small>}
                          {hasPrice && marketQuote?.fromCache && <small className="nav-price-hint">
                            ราคาที่บันทึกไว้{!fundNavDate && ` · ${marketQuote.latestQuoteDate}`}
                          </small>}
                          {hasPrice && manualNav[hold.symbol] && <small className="nav-price-hint">NAV · {manualNav[hold.symbol].date}</small>}
                          {renderNavEditor?.(hold.symbol)}
                        </td>
                        <td style={{ fontWeight: '600' }}>{hold.currentPrice > 0 ? formatCur(hold.currentValue) : '—'}</td>
                        
                        {/* 1D Gain Column */}
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span style={{ fontWeight: '700', color: hold.oneDGain >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
                              {hold.currentPrice > 0 && !manualNav[hold.symbol] ? formatCur(hold.oneDGain) : '—'}
                            </span>
                            <span style={{ fontSize: '11px', color: hold.oneDGain >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
                              {hold.currentPrice > 0 && !manualNav[hold.symbol] ? formatPct(hold.oneDGainPct) : ''}
                            </span>
                          </div>
                        </td>

                        {/* Unrealized Gain Column */}
                        <td>
                          <span style={{ fontWeight: '700', color: isStockGainPositive ? 'var(--color-success)' : 'var(--color-error)' }}>
                            {hold.sharesOwned === 0 ? formatCur(0) : hasPrice ? formatCur(hold.unrealizedGain) : '—'}
                          </span>
                        </td>

                        {/* Total Gain Column */}
                        <td>
                          <span style={{ fontWeight: '700', color: hold.totalGain >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
                            {hold.currentPrice > 0 || hold.sharesOwned === 0 ? formatPct(hold.totalGainPct) : '—'}
                          </span>
                        </td>

                        {showStockValuation && <td><StockValuation symbol={hold.symbol} masked={masked} quote={marketQuote} /></td>}

                        <td>{isStockOrFund ? <span className="ledger-weight">{formatAllocation(alloc)}</span> : <AllocationBar weight={alloc} />}</td>
                        {isStockOrFund && <td>{editAllocationTarget(hold.symbol)}</td>}
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={holdingsColumnCount} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 0' }}>
                      No holdings found. Connect your Google Sheet or add manual transactions to populate.
                    </td>
                  </tr>
                )}
                {currentCash > 0 && (
                  <tr>
                    {showStockValuation && <td>—</td>}
                    <td style={{ fontWeight: '700', color: 'var(--text-secondary)' }}>Cash ({currency})</td>
                    <td>-</td>
                    <td>-</td>
                    <td>{formatCur(1)}</td>
                    <td style={{ fontWeight: '600' }}>{formatCur(currentCash)}</td>
                    <td>-</td>
                    <td>-</td>
                    <td>-</td>
                    {showStockValuation && <td>—</td>}
                    <td>{isStockOrFund
                      ? <span className="ledger-weight">{formatAllocation(currentValue > 0 ? currentCash / currentValue : null)}</span>
                      : <AllocationBar weight={currentValue > 0 ? currentCash / currentValue : null} color="var(--text-secondary)" />}</td>
                    {isStockOrFund && <td>{editAllocationTarget('cash', 'Cash')}</td>}
                  </tr>
                )}
              </tbody>
            </table>
            <div className="ledger-pagination">
              <span>{filteredHoldings.length === 0 ? '0' : `${(Math.min(ledgerPage, ledgerPageCount) - 1) * ledgerPageSize + 1}-${Math.min(ledgerPage * ledgerPageSize, filteredHoldings.length)}`} of {filteredHoldings.length} holdings</span>
              <label>Rows <select value={ledgerPageSize} onChange={(event) => { setLedgerPageSize(Number(event.target.value)); setLedgerPage(1); }}><option value="10">10</option><option value="25">25</option><option value="50">50</option><option value="100">100</option></select></label>
              <button type="button" disabled={ledgerPage <= 1} onClick={() => setLedgerPage(page => page - 1)}>‹</button>
              <button type="button" disabled={ledgerPage >= ledgerPageCount} onClick={() => setLedgerPage(page => page + 1)}>›</button>
            </div>
          </div>
        </div>

      </div>

      {/* Dividends & Yield Income Card */}
      {dividendEstimate.count > 0 && <div className="glass-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', borderLeft: '4px solid var(--color-success)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', backgroundColor: 'rgba(16, 185, 129, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-success)', flexShrink: 0 }}>
            <Award size={24} />
          </div>
          <div>
            <h4 style={{ fontSize: '15px', fontWeight: '600' }}>Passive Dividend Income</h4>
            <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}>
              ปันผลประมาณการปี {dividendEstimate.year} ก่อนภาษี · แปลงด้วยเรต USD/THB ล่าสุด
            </p>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span style={{ fontSize: '24px', fontWeight: '800', color: 'var(--color-success)', fontFamily: 'var(--font-heading)' }}>
            {dividendEstimate.totalThb === null ? '—' : masked ? '••••••'
              : new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(dividendEstimate.totalThb)}
          </span>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            {dividendEstimate.loading ? 'กำลังโหลดข้อมูล' : dividendEstimate.unavailable.length
              ? 'รวมเฉพาะรายการที่ตรวจได้' : dividendEstimate.usd > 0 && dividendEstimate.rate === null
                ? 'รออัตราแลกเปลี่ยน USD/THB' : null}
            {portfolioSummary && <a href="#dividend-income" onClick={() => {
              const detail = document.getElementById('dividend-income');
              if (detail) detail.open = true;
            }}> ดูรายละเอียดปันผล</a>}

          </div>
        </div>
      </div>}



    </div>
  );
}
