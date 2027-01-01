'use client';

import { useCallback, useEffect, useState } from 'react';
import { DataTable, EmptyState, LoadingRows, PageHeader, Section, Button } from '@/components/panel';
import { carReturnApi, type OverdueRental } from '@/lib/car-return-api';
import type { ReturnDetail } from '@/lib/car-return';
import { ReturnForm } from '@/components/partner/car/ReturnForm';
import { ReturnRecordView } from '@/components/car/ReturnRecordView';
import { api } from '@/lib/api';

/**
 * DECISIONS-3112 1.6: "Dönüşü onaylanmayan kiralamalar". A picked up car whose planned return passed 3 hours ago without a
 * return record. Operations can record the return for the company, with a reason. No automatic release.
 */
export default function AdminCarReturnsPage() {
  const [rows, setRows] = useState<OverdueRental[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; detail: ReturnDetail } | null>(null);
  const [done, setDone] = useState<ReturnDetail | null>(null);

  const load = useCallback(() => {
    carReturnApi.overdue().then(r => { setRows(r.data ?? []); setError(null); })
      .catch(e => setError(e instanceof Error ? e.message : 'Yüklenemedi'));
  }, []);
  useEffect(load, [load]);

  const pick = async (id: string) => {
    setDone(null);
    const d = await carReturnApi.adminDetail(id);
    setOpen({ id, detail: d.data });
  };

  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;
  if (!rows) return <LoadingRows />;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Dönüşü onaylanmayan kiralamalar"
        subtitle="Planlanan dönüşten 3 saat sonra hâlâ iade kaydı olmayan teslim edilmiş araçlar. Firmaya her gün hatırlatma gider." />
      {rows.length === 0 ? (
        <EmptyState icon="task_alt" title="Bekleyen kiralama yok" description="Tüm teslim edilen araçların dönüşü kaydedildi." />
      ) : (
        <DataTable<OverdueRental>
          caption="Dönüşü onaylanmayan kiralamalar"
          rows={rows}
          rowKey={r => r.rentalId}
          columns={[
            { key: 'org', header: 'Firma', primary: true, cell: r => <span>{r.organizationName ?? 'Firma adı alınamadı'}</span> },
            { key: 'rental', header: 'Kiralama', cell: r => <span className="num text-sm">{r.rentalId.slice(0, 8).toUpperCase()}</span> },
            { key: 'return', header: 'Planlanan dönüş', cell: r => <span className="num text-sm">{new Date(r.returnAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span> },
            { key: 'reminders', header: 'Hatırlatma', numeric: true, cell: r => <span className="num">{r.remindersSent}/5</span> },
            { key: 'act', header: 'İşlem', cell: r => <Button variant="secondary" onClick={() => void pick(r.rentalId)}>Firma adına kaydet</Button> },
          ]}
        />
      )}
      {done?.current && (
        <Section title="Kaydedildi">
          <ReturnRecordView record={done.current}
            loadPhoto={p => api.getBlob(`/api/admin/car-rentals/${encodeURIComponent(done.facts.rentalId)}/return/photos/${encodeURIComponent(p)}`)} />
        </Section>
      )}
      {open && (
        <Section title={`Firma adına dönüş kaydı (${open.id.slice(0, 8).toUpperCase()})`}>
          <ReturnForm detail={open.detail} withReason
            upload={async f => {
              const fd = new FormData();
              fd.append('file', f);
              return (await api.postForm<{ id: string; fileName: string; contentType: string; sizeBytes: number }>(
                `/api/admin/car-rentals/${encodeURIComponent(open.id)}/return/photos`, fd)).data;
            }}
            submit={async b => (await carReturnApi.adminRecord(open.id, b)).data}
            onSaved={d => { setOpen(null); setDone(d); load(); }} />
        </Section>
      )}
    </div>
  );
}
