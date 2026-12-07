import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BrandLockup } from '../../components/layout/BrandMark';
import { Badge, Button, Card, ErrorBanner, Field, Input, PageHeader } from '../../components/ui';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import type { AppSettings } from '../../lib/types';
import { errMsg } from '../../lib/useAsync';

export default function BrandingPage() {
  const { settings, reload } = useTheme();
  const toast = useToast();
  const [form, setForm] = useState<AppSettings>(settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setForm(settings), [settings]);

  const dirty = JSON.stringify(form) !== JSON.stringify(settings);
  const save = async () => {
    if (!form.company_name.trim()) return setError('Enter the app name, for example BCS GRIT.');
    setBusy(true);
    setError(null);
    try {
      await api.saveSettings({ ...form, company_name: form.company_name.trim() });
      await reload();
      toast('Settings saved for everyone');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Administration" title="Branding" subtitle="The name used in page titles and emails, and where emails come from." />
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <Card title="App name">
            <Field label="Name" required hint="The app name, shown in page titles and emails. Keep BCS at the front."><Input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} /></Field>
          </Card>
          <Card title="Emails">
            <p className="mb-3 text-sm text-steel-600">Actions, investigation reviews and workflow notifications are emailed as well as shown in the app.</p>
            <Field label="Send emails from" hint="An address on a domain verified with the email service, e.g. BCS Safety <safety@byrnecontracting.com.au>">
              <Input value={form.email_from ?? ''} onChange={(e) => setForm({ ...form, email_from: e.target.value || null })} placeholder="BCS Safety <safety@byrnecontracting.com.au>" />
            </Field>
            <Field label="App address (for links in emails)">
              <Input value={form.app_url ?? ''} onChange={(e) => setForm({ ...form, app_url: e.target.value || null })} placeholder="https://…" />
            </Field>
          </Card>
          <Card title="Brand">
            <p className="text-sm text-steel-700">
              The app uses the BCS brand kit: the BCS logo, Graphite and Signal Orange, Archivo fonts and square corners.
              These are fixed so every screen, email and printed tag looks the same. To change them, update the brand kit first.
            </p>
          </Card>
        </div>
        <div className="space-y-3 lg:sticky lg:top-24 lg:self-start">
          <p className="text-xs font-bold uppercase tracking-wider text-steel-500">Preview</p>
          <div className="bg-steel-900 p-4"><BrandLockup /></div>
          <div className="border border-steel-200 bg-white p-4"><BrandLockup dark={false} /></div>
          <div className="card space-y-3 p-4">
            <div className="flex flex-wrap gap-2"><Button size="sm">Primary</Button><Button size="sm" variant="secondary">Secondary</Button><Button size="sm" variant="accent">Accent</Button></div>
            <div className="flex flex-wrap gap-2"><Badge color="blue">Submitted</Badge><Badge color="green">Approved</Badge><Badge color="red">Defect</Badge></div>
          </div>
          <Button block size="lg" icon={<Save className="h-5 w-5" />} disabled={!dirty} loading={busy} onClick={save}>Save settings</Button>
          
        </div>
      </div>
    </div>
  );
}
