/* global process */
/**
 * Server-side GPT assistant for portfolio questions and stock news.
 * The OpenAI key stays in Vercel Environment Variables.
 */
export default async function handler(req, res) {
  return answerPortfolioQuestion(req, res, process.env.OPENAI_API_KEY);
}

export async function answerPortfolioQuestion(req, res, apiKey) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (!apiKey) {
    res.status(500).json({ error: 'OPENAI_API_KEY is not configured' });
    return;
  }

  const { message, portfolio } = req.body || {};
  if (!message || typeof message !== 'string') {
    res.status(400).json({ error: 'Message is required' });
    return;
  }

  const portfolioContext = JSON.stringify(portfolio || {}, null, 2);
  const instructions = [
    'คุณเป็นผู้ช่วยวิเคราะห์พอร์ตลงทุนส่วนตัว ตอบเป็นภาษาไทย กระชับแต่มีเหตุผล',
    'ใช้ข้อมูลพอร์ตที่ให้มาเป็นข้อมูลหลัก ห้ามแต่งตัวเลขหรือราคาที่ไม่มีในข้อมูล',
    'ถ้าผู้ใช้ถามข่าว หุ้น เหตุการณ์ล่าสุด หรือแนวโน้มปัจจุบัน ให้ใช้ web search ค้นจากหลายแหล่งและสรุปพร้อมระบุชื่อแหล่งข่าวกับวันที่',
    'แยกให้ชัดเจนระหว่างข้อเท็จจริงจากข่าวกับมุมมองเชิงวิเคราะห์ และย้ำว่านี่ไม่ใช่คำแนะนำการลงทุนส่วนบุคคล',
    `ข้อมูลพอร์ตปัจจุบัน:\n${portfolioContext}`
  ].join('\n\n');

  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-5',
        tools: [{ type: 'web_search' }],
        input: [
          { role: 'system', content: instructions },
          { role: 'user', content: message }
        ],
        max_output_tokens: 1200
      })
    });

    const data = await response.json();
    if (!response.ok) {
      res.status(response.status).json({ error: data?.error?.message || 'OpenAI request failed' });
      return;
    }

    res.status(200).json({ answer: data.output_text || extractOutputText(data.output) });
  } catch {
    res.status(502).json({ error: 'Unable to reach OpenAI' });
  }
}

function extractOutputText(output = []) {
  return output
    .flatMap(item => item.content || [])
    .map(item => item.text || '')
    .filter(Boolean)
    .join('\n') || 'ยังไม่มีคำตอบจาก AI';
}
