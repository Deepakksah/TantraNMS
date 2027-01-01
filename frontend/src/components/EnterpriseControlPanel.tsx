import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  Webhook,
  Bell,
  Globe,
  GitCompare,
  KeyRound,
  Plus,
  Trash2,
  Send,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';

interface WebhookConfig {
  enabled: boolean;
  discord_url: string;
  slack_url: string;
  telegram_bot_token: string;
  telegram_chat_id: string;
  generic_webhook_url: string;
}

interface CustomAlertRule {
  id: number;
  name: string;
  device_id: number | null;
  metric: string;
  operator: string;
  threshold: number;
  severity: string;
  enabled: boolean;
}

interface HTTPMonitor {
  id: number;
  name: string;
  url: string;
  method: string;
  expected_status: number;
  keyword: string;
  last_status: string;
  last_http_code: number;
  last_latency_ms: number;
  last_error: string;
  last_checked_at?: string;
}

interface APIKeyRecord {
  id: number;
  name: string;
  key_prefix: string;
  scopes: string;
  created_at: string;
}

interface ConfigBackup {
  id: number;
  device_id: number;
  label: string;
  sha256: string;
  created_at: string;
}

interface DiffLine {
  type: 'same' | 'added' | 'removed';
  line: string;
}

interface DeviceOpt {
  id: number;
  hostname: string;
  ip_address: string;
}

export const EnterpriseControlPanel: React.FC = () => {
  const [devices, setDevices] = useState<DeviceOpt[]>([]);
  const [webhook, setWebhook] = useState<WebhookConfig>({
    enabled: false,
    discord_url: '',
    slack_url: '',
    telegram_bot_token: '',
    telegram_chat_id: '',
    generic_webhook_url: '',
  });
  const [webhookMsg, setWebhookMsg] = useState<string>('');

  // Custom Alert Rules
  const [rules, setRules] = useState<CustomAlertRule[]>([]);
  const [newRule, setNewRule] = useState({ name: '', metric: 'cpu', operator: '>', threshold: 85, severity: 'warning' });

  // HTTP / REST API Monitors
  const [monitors, setMonitors] = useState<HTTPMonitor[]>([]);
  const [newMonitor, setNewMonitor] = useState({ name: '', url: 'https://', expected_status: 200, keyword: '' });

  // API Keys
  const [apiKeys, setApiKeys] = useState<APIKeyRecord[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [createdToken, setCreatedToken] = useState<string>('');
  const [copiedToken, setCopiedToken] = useState(false);

  // Config Backups & Diff
  const [backups, setBackups] = useState<ConfigBackup[]>([]);
  const [backupDeviceId, setBackupDeviceId] = useState<number>(1);
  const [backupLabel, setBackupLabel] = useState('');
  const [backupContent, setBackupContent] = useState('');
  const [diffFrom, setDiffFrom] = useState<string>('');
  const [diffTo, setDiffTo] = useState<string>('');
  const [diffResult, setDiffResult] = useState<{ added: number; removed: number; diff: DiffLine[] } | null>(null);

  const loadAll = async () => {
    const [dRes, wRes, rRes, mRes, kRes, bRes] = await Promise.allSettled([
      axios.get('/api/v1/devices'),
      axios.get('/api/v1/settings/webhooks'),
      axios.get('/api/v1/alert-rules'),
      axios.get('/api/v1/http-monitors'),
      axios.get('/api/v1/api-keys'),
      axios.get('/api/v1/configs/backups'),
    ]);
    if (dRes.status === 'fulfilled') {
      const list = dRes.value.data?.devices || dRes.value.data || [];
      if (Array.isArray(list)) {
        setDevices(list);
        if (list.length > 0) setBackupDeviceId(list[0].id);
      }
    }
    if (wRes.status === 'fulfilled' && wRes.value.data?.webhook) setWebhook(wRes.value.data.webhook);
    if (rRes.status === 'fulfilled') setRules(rRes.value.data?.rules || []);
    if (mRes.status === 'fulfilled') setMonitors(mRes.value.data?.monitors || []);
    if (kRes.status === 'fulfilled') setApiKeys(kRes.value.data?.api_keys || []);
    if (bRes.status === 'fulfilled') setBackups(bRes.value.data?.backups || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveWebhooks = async () => {
    setWebhookMsg('Saving...');
    try {
      await axios.post('/api/v1/settings/webhooks', webhook);
      setWebhookMsg('Saved successfully.');
    } catch (e: any) {
      setWebhookMsg('Error: ' + (e.response?.data?.error || e.message));
    }
  };

  const testWebhook = async (provider: string, url: string, chatId = '') => {
    if (!url.trim()) {
      setWebhookMsg(`Enter a ${provider} URL/token first.`);
      return;
    }
    setWebhookMsg(`Sending test to ${provider}...`);
    try {
      await axios.post('/api/v1/notifications/webhook/test', { provider, webhook_url: url, chat_id: chatId });
      setWebhookMsg(`Test alert delivered to ${provider}!`);
    } catch (e: any) {
      setWebhookMsg(`Test failed: ${e.response?.data?.error || e.message}`);
    }
  };

  const addRule = async () => {
    if (!newRule.name.trim()) return;
    await axios.post('/api/v1/alert-rules', { ...newRule, device_id: null, enabled: true });
    setNewRule({ name: '', metric: 'cpu', operator: '>', threshold: 85, severity: 'warning' });
    loadAll();
  };

  const deleteRule = async (id: number) => {
    await axios.delete(`/api/v1/alert-rules/${id}`);
    loadAll();
  };

  const addMonitor = async () => {
    if (!newMonitor.name.trim() || !newMonitor.url.startsWith('http')) return;
    await axios.post('/api/v1/http-monitors', { ...newMonitor, method: 'GET' });
    setNewMonitor({ name: '', url: 'https://', expected_status: 200, keyword: '' });
    loadAll();
  };

  const checkMonitor = async (id: number) => {
    await axios.post(`/api/v1/http-monitors/${id}/check`);
    loadAll();
  };

  const deleteMonitor = async (id: number) => {
    await axios.delete(`/api/v1/http-monitors/${id}`);
    loadAll();
  };

  const createKey = async () => {
    if (!newKeyName.trim()) return;
    const res = await axios.post('/api/v1/api-keys', { name: newKeyName, scopes: 'read' });
    setCreatedToken(res.data?.token || '');
    setNewKeyName('');
    loadAll();
  };

  const deleteKey = async (id: number) => {
    await axios.delete(`/api/v1/api-keys/${id}`);
    loadAll();
  };

  const saveBackup = async () => {
    if (!backupContent.trim()) return;
    await axios.post('/api/v1/configs/backups', {
      device_id: backupDeviceId,
      label: backupLabel || 'manual-snapshot',
      content: backupContent,
    });
    setBackupLabel('');
    setBackupContent('');
    loadAll();
  };

  const runDiff = async () => {
    if (!diffFrom || !diffTo) return;
    const res = await axios.get(`/api/v1/configs/diff?from=${diffFrom}&to=${diffTo}`);
    setDiffResult(res.data);
  };

  const inputStyle: React.CSSProperties = {
    padding: '7px 10px',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    fontSize: '0.8rem',
    color: '#0f172a',
    background: '#ffffff',
  };

  const cardStyle: React.CSSProperties = {
    padding: '20px',
    backgroundColor: '#ffffff',
    borderRadius: '10px',
    border: '1px solid #e2e8f0',
    marginBottom: '18px',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {/* 1. DevOps Endpoints Quick Bar */}
      <div style={{ ...cardStyle, background: '#f8fafc' }}>
        <h3 style={{ margin: '0 0 10px 0', fontSize: '0.92rem', fontWeight: 800, color: '#0f172a' }}>
          Cloud, DevOps &amp; Observability Endpoints
        </h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {[
            { label: 'Public Status Page (/status)', href: '/status' },
            { label: 'Prometheus Metrics (/metrics)', href: '/metrics' },
            { label: 'OpenAPI 3.0 Spec', href: '/api/v1/openapi.json' },
            { label: 'K8s Liveness (/livez)', href: '/livez' },
            { label: 'K8s Readiness (/readyz)', href: '/readyz' },
            { label: 'Version Check API', href: '/api/v1/system/version' },
          ].map(link => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 11px',
                borderRadius: '6px',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                color: '#0369a1',
                fontSize: '0.76rem',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              <span>{link.label}</span>
              <ExternalLink size={12} />
            </a>
          ))}
        </div>
      </div>

      {/* 2. Webhooks (Discord / Slack / Telegram) */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Webhook size={17} color="#0284c7" />
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
              Discord / Slack / Telegram Webhooks
            </h3>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
            <input type="checkbox" checked={webhook.enabled} onChange={e => setWebhook({ ...webhook, enabled: e.target.checked })} />
            Enabled
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', marginBottom: '8px' }}>
          <input style={inputStyle} placeholder="Discord Webhook URL (https://discord.com/api/webhooks/...)" value={webhook.discord_url} onChange={e => setWebhook({ ...webhook, discord_url: e.target.value })} />
          <button onClick={() => testWebhook('discord', webhook.discord_url)} style={{ ...inputStyle, background: '#f8fafc', cursor: 'pointer', fontWeight: 700 }}><Send size={12} style={{ verticalAlign: 'middle' }} /> Test</button>
          <input style={inputStyle} placeholder="Slack Webhook URL (https://hooks.slack.com/services/...)" value={webhook.slack_url} onChange={e => setWebhook({ ...webhook, slack_url: e.target.value })} />
          <button onClick={() => testWebhook('slack', webhook.slack_url)} style={{ ...inputStyle, background: '#f8fafc', cursor: 'pointer', fontWeight: 700 }}><Send size={12} style={{ verticalAlign: 'middle' }} /> Test</button>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 180px', gap: '8px' }}>
            <input style={inputStyle} placeholder="Telegram Bot Token" value={webhook.telegram_bot_token} onChange={e => setWebhook({ ...webhook, telegram_bot_token: e.target.value })} />
            <input style={inputStyle} placeholder="Telegram Chat ID" value={webhook.telegram_chat_id} onChange={e => setWebhook({ ...webhook, telegram_chat_id: e.target.value })} />
          </div>
          <button onClick={() => testWebhook('telegram', webhook.telegram_bot_token, webhook.telegram_chat_id)} style={{ ...inputStyle, background: '#f8fafc', cursor: 'pointer', fontWeight: 700 }}><Send size={12} style={{ verticalAlign: 'middle' }} /> Test</button>
          <input style={inputStyle} placeholder="Generic JSON Webhook URL" value={webhook.generic_webhook_url} onChange={e => setWebhook({ ...webhook, generic_webhook_url: e.target.value })} />
          <button onClick={() => testWebhook('generic', webhook.generic_webhook_url)} style={{ ...inputStyle, background: '#f8fafc', cursor: 'pointer', fontWeight: 700 }}><Send size={12} style={{ verticalAlign: 'middle' }} /> Test</button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '10px' }}>
          <button onClick={saveWebhooks} style={{ padding: '7px 14px', borderRadius: '6px', background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
            Save Webhook Settings
          </button>
          {webhookMsg && <span style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 600 }}>{webhookMsg}</span>}
        </div>
      </div>

      {/* 3. External REST API / Synthetic Monitors */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <Globe size={17} color="#0d9488" />
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            External REST API &amp; Synthetic HTTP Monitors
          </h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr 90px 140px auto', gap: '8px', marginBottom: '12px' }}>
          <input style={inputStyle} placeholder="Name (e.g. Auth API)" value={newMonitor.name} onChange={e => setNewMonitor({ ...newMonitor, name: e.target.value })} />
          <input style={inputStyle} placeholder="https://api.example.com/health" value={newMonitor.url} onChange={e => setNewMonitor({ ...newMonitor, url: e.target.value })} />
          <input style={inputStyle} type="number" placeholder="200" value={newMonitor.expected_status} onChange={e => setNewMonitor({ ...newMonitor, expected_status: Number(e.target.value) })} />
          <input style={inputStyle} placeholder="Keyword (optional)" value={newMonitor.keyword} onChange={e => setNewMonitor({ ...newMonitor, keyword: e.target.value })} />
          <button onClick={addMonitor} style={{ padding: '7px 12px', borderRadius: '6px', background: '#0d9488', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Plus size={14} /> Add
          </button>
        </div>
        {monitors.length === 0 ? (
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>No REST API monitors yet. Add an endpoint above to run live checks.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                <th style={{ padding: '6px' }}>STATUS</th>
                <th style={{ padding: '6px' }}>NAME</th>
                <th style={{ padding: '6px' }}>URL</th>
                <th style={{ padding: '6px' }}>CODE</th>
                <th style={{ padding: '6px' }}>LATENCY</th>
                <th style={{ padding: '6px', textAlign: 'right' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {monitors.map(m => (
                <tr key={m.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '6px' }}>
                    <span style={{ padding: '2px 7px', borderRadius: '999px', fontWeight: 700, background: m.last_status === 'up' ? '#dcfce7' : '#fee2e2', color: m.last_status === 'up' ? '#15803d' : '#b91c1c' }}>
                      {m.last_status.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ padding: '6px', fontWeight: 700 }}>{m.name}</td>
                  <td style={{ padding: '6px', fontFamily: 'monospace', color: '#0369a1' }}>{m.url}</td>
                  <td style={{ padding: '6px' }}>{m.last_http_code || '--'}</td>
                  <td style={{ padding: '6px' }}>{m.last_latency_ms ? `${m.last_latency_ms.toFixed(1)} ms` : '--'}</td>
                  <td style={{ padding: '6px', textAlign: 'right' }}>
                    <button onClick={() => checkMonitor(m.id)} style={{ ...inputStyle, padding: '3px 7px', marginRight: '4px', cursor: 'pointer' }}><RefreshCw size={12} /></button>
                    <button onClick={() => deleteMonitor(m.id)} style={{ ...inputStyle, padding: '3px 7px', color: '#dc2626', cursor: 'pointer' }}><Trash2 size={12} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* 4. Custom Alert Rules Builder */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <Bell size={17} color="#d97706" />
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            Custom Alert Rules
          </h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px 80px 100px 120px auto', gap: '8px', marginBottom: '12px' }}>
          <input style={inputStyle} placeholder="Rule name (e.g. High CPU > 85%)" value={newRule.name} onChange={e => setNewRule({ ...newRule, name: e.target.value })} />
          <select style={inputStyle} value={newRule.metric} onChange={e => setNewRule({ ...newRule, metric: e.target.value })}>
            <option value="cpu">cpu</option>
            <option value="memory">memory</option>
            <option value="disk">disk</option>
            <option value="ping">ping</option>
            <option value="uptime">uptime</option>
          </select>
          <select style={inputStyle} value={newRule.operator} onChange={e => setNewRule({ ...newRule, operator: e.target.value })}>
            <option value=">">&gt;</option>
            <option value=">=">&gt;=</option>
            <option value="<">&lt;</option>
            <option value="<=">&lt;=</option>
          </select>
          <input style={inputStyle} type="number" value={newRule.threshold} onChange={e => setNewRule({ ...newRule, threshold: Number(e.target.value) })} />
          <select style={inputStyle} value={newRule.severity} onChange={e => setNewRule({ ...newRule, severity: e.target.value })}>
            <option value="warning">warning</option>
            <option value="critical">critical</option>
          </select>
          <button onClick={addRule} style={{ padding: '7px 12px', borderRadius: '6px', background: '#d97706', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
            + Rule
          </button>
        </div>
        {rules.length === 0 ? (
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>No custom rules defined yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {rules.map(r => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.78rem' }}>
                <div>
                  <strong>{r.name}</strong> — <code>{r.metric} {r.operator} {r.threshold}</code> ({r.severity.toUpperCase()})
                </div>
                <button onClick={() => deleteRule(r.id)} style={{ ...inputStyle, padding: '3px 7px', color: '#dc2626', cursor: 'pointer' }}><Trash2 size={12} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Config Backup & Diff Viewer */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <GitCompare size={17} color="#7c3aed" />
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            Network Config Backup &amp; Line Diff
          </h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr auto', gap: '8px', marginBottom: '8px' }}>
          <select style={inputStyle} value={backupDeviceId} onChange={e => setBackupDeviceId(Number(e.target.value))}>
            {devices.map(d => <option key={d.id} value={d.id}>{d.hostname} ({d.ip_address})</option>)}
          </select>
          <input style={inputStyle} placeholder="Snapshot label (e.g. before-vlan-change)" value={backupLabel} onChange={e => setBackupLabel(e.target.value)} />
          <button onClick={saveBackup} style={{ padding: '7px 14px', borderRadius: '6px', background: '#7c3aed', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
            Save Snapshot
          </button>
        </div>
        <textarea rows={3} style={{ ...inputStyle, width: '100%', fontFamily: 'monospace', marginBottom: '10px' }} placeholder="Paste running-config snapshot here..." value={backupContent} onChange={e => setBackupContent(e.target.value)} />

        {backups.length >= 2 && (
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '10px' }}>
            <select style={inputStyle} value={diffFrom} onChange={e => setDiffFrom(e.target.value)}>
              <option value="">From snapshot...</option>
              {backups.map(b => <option key={b.id} value={String(b.id)}>#{b.id} {b.label} ({b.sha256.slice(0, 8)})</option>)}
            </select>
            <select style={inputStyle} value={diffTo} onChange={e => setDiffTo(e.target.value)}>
              <option value="">To snapshot...</option>
              {backups.map(b => <option key={b.id} value={String(b.id)}>#{b.id} {b.label} ({b.sha256.slice(0, 8)})</option>)}
            </select>
            <button onClick={runDiff} style={{ padding: '7px 12px', borderRadius: '6px', background: '#0f172a', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
              Compare Diff
            </button>
          </div>
        )}

        {diffResult && (
          <div style={{ background: '#0f172a', color: '#e2e8f0', borderRadius: '8px', padding: '10px 12px', fontFamily: 'monospace', fontSize: '0.75rem', maxHeight: '220px', overflow: 'auto' }}>
            <div style={{ marginBottom: '6px', color: '#94a3b8' }}>+{diffResult.added} added / -{diffResult.removed} removed</div>
            {diffResult.diff.map((d, i) => (
              <div key={i} style={{ background: d.type === 'added' ? 'rgba(34,197,94,0.18)' : d.type === 'removed' ? 'rgba(239,68,68,0.18)' : 'transparent', color: d.type === 'added' ? '#86efac' : d.type === 'removed' ? '#fca5a5' : '#cbd5e1', padding: '1px 6px' }}>
                {d.type === 'added' ? '+ ' : d.type === 'removed' ? '- ' : '  '}{d.line}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 6. Scoped API Keys */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <KeyRound size={17} color="#15803d" />
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            Scoped API Keys (CI/CD, Terraform, Ansible)
          </h3>
        </div>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
          <input style={{ ...inputStyle, flex: 1 }} placeholder="Key name (e.g. GitHub Actions Deploy)" value={newKeyName} onChange={e => setNewKeyName(e.target.value)} />
          <button onClick={createKey} style={{ padding: '7px 14px', borderRadius: '6px', background: '#15803d', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
            Generate API Key
          </button>
        </div>
        {createdToken && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#dcfce7', border: '1px solid #86efac', borderRadius: '6px', padding: '8px 12px', marginBottom: '10px', fontSize: '0.76rem' }}>
            <code style={{ flex: 1, color: '#14532d', fontWeight: 700 }}>{createdToken}</code>
            <button onClick={() => { navigator.clipboard.writeText(createdToken); setCopiedToken(true); setTimeout(() => setCopiedToken(false), 1500); }} style={{ ...inputStyle, padding: '3px 8px', cursor: 'pointer' }}>
              {copiedToken ? <Check size={12} /> : <Copy size={12} />}
            </button>
          </div>
        )}
        {apiKeys.length === 0 ? (
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>No API keys created yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {apiKeys.map(k => (
              <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 12px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.78rem' }}>
                <div><strong>{k.name}</strong> — <code>{k.key_prefix}</code> ({k.scopes})</div>
                <button onClick={() => deleteKey(k.id)} style={{ ...inputStyle, padding: '3px 7px', color: '#dc2626', cursor: 'pointer' }}><Trash2 size={12} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

