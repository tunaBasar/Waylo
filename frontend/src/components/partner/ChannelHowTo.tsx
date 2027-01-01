'use client';

/** "Nasıl bağlanır" and "Bağlantıyı dene" on the channel page (feedback s6 item 9). The key is never stored by the page. */
import { useState } from 'react';
import { Button, Card, inputClass } from '@/components/partner/ui';
import { CHANNEL_BASE_PATH, CHANNEL_LIMITS, channelExamples, testCallText } from '@/lib/channel-howto';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export function ChannelHowTo() {
  const [key, setKey] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      // plain fetch: only the channel key, no user session headers (the channel API refuses identity headers)
      const res = await fetch(`${API_BASE}${CHANNEL_BASE_PATH}/hotels`, { headers: { 'X-Api-Key': key.trim() }, credentials: 'omit' });
      const body = await res.json().catch(() => null) as { data?: unknown[]; error?: { code?: string } } | null;
      setResult(testCallText(res.status, Array.isArray(body?.data) ? body.data.length : null, body?.error?.code ?? null));
    } catch {
      setResult('Bağlantı kurulamadı. İnternet bağlantınızı kontrol edin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-4 space-y-3 text-sm" data-testid="channel-howto">
      <h2 className="font-semibold text-on-surface">Nasıl bağlanır</h2>
      <p>Adres: <code className="break-all">{API_BASE}{CHANNEL_BASE_PATH}</code></p>
      <ul className="list-disc space-y-1 pl-5">{CHANNEL_LIMITS.map(l => <li key={l}>{l}</li>)}</ul>
      {channelExamples(API_BASE).map(e => (
        <div key={e.title} className="space-y-1">
          <p className="text-xs font-medium text-on-surface-variant">{e.title}</p>
          <pre className="overflow-x-auto rounded-lg bg-surface-container p-2 text-xs"><code>{e.command}</code></pre>
        </div>
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[240px] flex-1 flex-col gap-1">
          <span className="text-xs font-medium text-on-surface-variant">Anahtarınız (kaydedilmez)</span>
          <input className={inputClass} value={key} onChange={e => setKey(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        <Button type="button" variant="secondary" className="min-h-11" disabled={busy || !key.trim()} onClick={() => void test()}>Bağlantıyı dene</Button>
      </div>
      {result && <p role="status">{result}</p>}
    </Card>
  );
}
