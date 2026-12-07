import { useState } from 'react';

export default function ManualNav({ symbol, entry, today, onSave, onRemove }) {
  const [open, setOpen] = useState(false);
  const [nav, setNav] = useState(entry?.nav ?? '');
  const [date, setDate] = useState(entry?.date ?? today);
  if (!open) return <button type="button" className="btn btn-secondary nav-edit-button"
    aria-label={`${entry ? 'แก้ NAV' : 'ใส่ NAV'} ${symbol}`}
    onClick={() => setOpen(true)}>{entry ? 'แก้ NAV' : 'ใส่ NAV'}</button>;

  return <form className="nav-entry" aria-label={`NAV ${symbol}`} onSubmit={event => {
    event.preventDefault();
    const price = Number(nav);
    if (Number.isFinite(price) && price > 0 && date && date <= today) {
      onSave(symbol, { nav: price, date });
      setOpen(false);
    }
  }}>
    <label>บาทต่อหน่วย<input className="input-field" type="number" step="any" min="0.00000001" required value={nav} onChange={event => setNav(event.target.value)} /></label>
    <label>วันที่ NAV<input className="input-field" type="date" max={today} required value={date} onChange={event => setDate(event.target.value)} /></label>
    <button type="submit" className="btn btn-primary">บันทึก</button>
    <button type="button" className="btn btn-secondary" onClick={() => { setNav(entry?.nav ?? ''); setDate(entry?.date ?? today); setOpen(false); }}>ยกเลิก</button>
    {entry && <button type="button" className="btn btn-secondary" onClick={() => { onRemove(symbol); setNav(''); setDate(today); setOpen(false); }}>ลบ NAV</button>}
  </form>;
}
