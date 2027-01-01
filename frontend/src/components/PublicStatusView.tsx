import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw, Activity, Clock } from 'lucide-react';

interface PublicNode {
  name: string;
  type: string;
  status: 'up' | 'down';
  latency_ms: number;
  uptime_seconds: number;
}

interface PublicStatusPayload {
  system: string;
  overall_state: 'operational' | 'degraded' | 'major_outage';
  uptime_pct: number;
  total_nodes: number;
  online_nodes: number;
  offline_nodes: number;
  updated_at: string;
  nodes: PublicNode[];
}

const formatUptime = (sec: number): string => {
  if (!sec || sec <= 0) return '--';
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
};

export const PublicStatusView: React.FC = () => {
  const [data, setData] = useState<PublicStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = () => {
    setLoading(true);
    axios.get<PublicStatusPayload>('/api/v1/public/status')
      .then(res => {
        setData(res.data);
        setError(null);
      })
      .catch(() => setError('Unable to load live status right now.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadStatus();
    const timer = setInterval(loadStatus, 30000);
    return () => clearInterval(timer);
  }, []);

  const bannerCfg = data?.overall_state === 'operational'
    ? { bg: '#15803d', label: 'All Systems Operational', Icon: CheckCircle2 }
    : data?.overall_state === 'degraded'
      ? { bg: '#b45309', label: 'Partial Service Degradation', Icon: AlertTriangle }
      : { bg: '#b91c1c', label: 'Major Service Outage', Icon: XCircle };

  return (
    <div style={{ minHeight: '100vh', background: '#0f172a', color: '#f8fafc', padding: '36px 20px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <div style={{ maxWidth: '880px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, #0284c7, #06b6d4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Activity size={22} color="#fff" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800 }}>TantraNMS Status</h1>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#94a3b8' }}>Live Infrastructure Health &amp; Availability</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              onClick={loadStatus}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
            </button>
            <a
              href="/"
              style={{ background: '#0284c7', color: '#fff', textDecoration: 'none', padding: '8px 14px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 700 }}
            >
              Dashboard Login
            </a>
          </div>
        </div>

        {error && (
          <div style={{ background: '#7f1d1d', border: '1px solid #ef4444', borderRadius: '10px', padding: '14px 18px', marginBottom: '18px', fontSize: '0.9rem' }}>
            {error}
          </div>
        )}

        {data && (
          <>
            <div style={{ background: bannerCfg.bg, borderRadius: '12px', padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', boxShadow: '0 10px 30px rgba(0,0,0,0.3)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <bannerCfg.Icon size={28} color="#fff" />
                <div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{bannerCfg.label}</div>
                  <div style={{ fontSize: '0.82rem', opacity: 0.9 }}>
                    {data.online_nodes} / {data.total_nodes} nodes reachable ({data.uptime_pct.toFixed(1)}%)
                  </div>
                </div>
              </div>
              <div style={{ fontSize: '0.75rem', opacity: 0.85, textAlign: 'right' }}>
                <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Updated {new Date(data.updated_at).toLocaleTimeString()}
              </div>
            </div>

            <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '12px', overflow: 'hidden' }}>
              {data.nodes.map((node, i) => (
                <div
                  key={`${node.name}-${i}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto auto auto',
                    gap: '16px',
                    alignItems: 'center',
                    padding: '13px 20px',
                    borderBottom: i === data.nodes.length - 1 ? 'none' : '1px solid #334155',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{node.name}</div>
                    <div style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase' }}>{node.type || 'node'}</div>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#cbd5e1', fontFamily: 'monospace' }}>
                    {node.status === 'up' ? `${node.latency_ms.toFixed(1)} ms` : '—'}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontFamily: 'monospace', minWidth: '64px', textAlign: 'right' }}>
                    {node.status === 'up' ? formatUptime(node.uptime_seconds) : 'DOWN'}
                  </div>
                  <span
                    style={{
                      padding: '3px 10px',
                      borderRadius: '999px',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      background: node.status === 'up' ? 'rgba(34,197,94,0.16)' : 'rgba(239,68,68,0.16)',
                      color: node.status === 'up' ? '#4ade80' : '#f87171',
                      border: `1px solid ${node.status === 'up' ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
                    }}
                  >
                    {node.status === 'up' ? 'UP' : 'DOWN'}
                  </span>
                </div>
              ))}
              {data.nodes.length === 0 && (
                <div style={{ padding: '32px', textAlign: 'center', color: '#94a3b8' }}>No monitored nodes registered yet.</div>
              )}
            </div>
          </>
        )}

        <div style={{ textAlign: 'center', marginTop: '24px', fontSize: '0.76rem', color: '#64748b' }}>
          Powered by <a href="https://github.com/Deepakksah/TantraNMS" style={{ color: '#38bdf8', textDecoration: 'none' }}>TantraNMS</a> (MIT Open-Source)
        </div>
      </div>
    </div>
  );
};

