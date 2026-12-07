import { useMemo, useState } from 'react';
import { Bot, Send, Sparkles, X } from 'lucide-react';

export default function AIChatPanel({ portfolioData, holdings = [], currency = 'THB', initiallyOpen = false }) {
  const [isOpen, setIsOpen] = useState(initiallyOpen);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const portfolio = useMemo(() => ({
    currency,
    currentValue: portfolioData?.currentValue || 0,
    currentCash: portfolioData?.currentCash || 0,
    totalDeposits: portfolioData?.totalDeposits || 0,
    totalWithdrawals: portfolioData?.totalWithdrawals || 0,
    holdings: holdings.map(item => ({
      symbol: item.symbol,
      shares: item.sharesOwned,
      currentPrice: item.currentPrice,
      marketValue: item.currentValue,
      unrealizedGain: item.unrealizedGain,
      unrealizedGainPct: item.unrealizedGainPct,
      totalGain: item.totalGain,
      totalGainPct: item.totalGainPct
    }))
  }), [currency, holdings, portfolioData]);

  const ask = async (event) => {
    event?.preventDefault();
    const message = input.trim();
    if (!message || isLoading) return;
    setInput('');
    setError('');
    setMessages(prev => [...prev, { role: 'user', text: message }]);
    setIsLoading(true);
    try {
      const response = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, portfolio })
      });
      if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error('เว็บตัวอย่างยังไม่ได้เปิด API สำหรับ Portfolio AI');
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'AI request failed');
      setMessages(prev => [...prev, { role: 'assistant', text: data.answer }]);
    } catch (requestError) {
      setError(requestError.message || 'เชื่อมต่อ AI ไม่สำเร็จ');
    } finally {
      setIsLoading(false);
    }
  };

  const quickAsk = (question) => {
    setInput(question);
  };

  return (
    <section className={`ai-assistant ${isOpen ? 'is-open' : ''}`}>
      <div className="ai-assistant-header">
        <div className="ai-assistant-title"><span className="ai-assistant-icon"><Sparkles size={15} /></span><span>Portfolio AI</span></div>
        <button type="button" className="ai-toggle" onClick={() => setIsOpen(value => !value)} aria-expanded={isOpen}>
          {isOpen ? <><X size={15} /> ปิด</> : <><Bot size={15} /> ถาม AI</>}
        </button>
      </div>
      {!isOpen && <p className="ai-assistant-hint">ถามภาพรวมพอร์ต วิเคราะห์หุ้น หรือค้นข่าวล่าสุดจากหลายแหล่ง</p>}
      {isOpen && (
        <>
          <div className="ai-quick-prompts">
            {['สรุปพอร์ตของฉันตอนนี้', 'หุ้นไหนเสี่ยงที่สุดในพอร์ต', 'หาข่าวล่าสุดของหุ้นในพอร์ต'].map(question => (
              <button key={question} type="button" onClick={() => quickAsk(question)}>{question}</button>
            ))}
          </div>
          <div className="ai-messages" aria-live="polite">
            {messages.length === 0 && <div className="ai-empty">เริ่มถามได้เลย เช่น “สรุปข่าว NVDA วันนี้”</div>}
            {messages.map((item, index) => <div key={`${item.role}-${index}`} className={`ai-message ${item.role}`}><span>{item.text}</span></div>)}
            {isLoading && <div className="ai-message assistant"><span>กำลังวิเคราะห์และค้นข้อมูล…</span></div>}
          </div>
          {error && <div className="ai-error">{error}</div>}
          <form className="ai-input-row" onSubmit={ask}>
            <input value={input} onChange={event => setInput(event.target.value)} placeholder="ถามเรื่องพอร์ตหรือข่าวหุ้น…" aria-label="ถาม Portfolio AI" />
            <button type="submit" disabled={isLoading || !input.trim()} aria-label="ส่งคำถาม"><Send size={16} /></button>
          </form>
        </>
      )}
    </section>
  );
}
