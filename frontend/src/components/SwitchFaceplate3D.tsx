import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Network, CheckCircle2, XCircle, RefreshCw, Activity } from 'lucide-react';
import type { Device } from '../types';

interface SwitchFaceplate3DProps {
  devices: Device[];
  selectedSwitchId?: number;
  onPollSwitch?: (id: number) => void;
}

interface RealPortRow {
  id: number;
  device_id: number;
  if_index: number;
  if_name: string;
  if_descr: string;
  if_alias: string;
  if_type: string;
  if_speed: number;
  if_oper_status: string;
  if_admin_status: string;
  if_in_rate_bps: number;
  if_out_rate_bps: number;
  if_in_errors: number;
  if_out_errors: number;
  last_polled_at?: string;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return '-';
  if (bps >= 1_000_000_000) return `${(bps / 1_000_000_000).toFixed(0)} Gbps`;
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(0)} Mbps`;
  return `${bps} bps`;
}

function formatRate(bps: number): string {
  if (!bps || bps <= 0) return '0 bps';
  if (bps >= 1_000_000_000) return `${(bps / 1_000_000_000).toFixed(2)} Gbps`;
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  if (bps >= 1_000) return `${(bps / 1_000).toFixed(1)} Kbps`;
  return `${bps} bps`;
}

export const SwitchFaceplate3D: React.FC<SwitchFaceplate3DProps> = ({
  devices,
  selectedSwitchId: initialSwitchId,
  onPollSwitch,
}) => {
  const switches = useMemo(
    () => devices.filter(d => (d.device_type || '').toLowerCase() === 'switch'),
    [devices]
  );

  const [activeSwitchId, setActiveSwitchId] = useState<number | null>(() => {
    if (initialSwitchId) return initialSwitchId;
    return switches[0]?.id || devices[0]?.id || null;
  });

  useEffect(() => {
    if (initialSwitchId) {
      setActiveSwitchId(initialSwitchId);
    } else if (!activeSwitchId && switches.length > 0) {
      setActiveSwitchId(switches[0].id);
    }
  }, [initialSwitchId, switches, activeSwitchId]);

  const activeSwitch = useMemo(
    () => switches.find(s => s.id === activeSwitchId) || devices.find(d => d.id === activeSwitchId) || switches[0] || null,
    [switches, devices, activeSwitchId]
  );

  const [realPorts, setRealPorts] = useState<RealPortRow[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [polling, setPolling] = useState<boolean>(false);
  const [selectedPortIdx, setSelectedPortIdx] = useState<number | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'used' | 'free'>('all');

  const fetchRealPorts = (swId: number) => {
    setLoading(true);
    axios.get(`/api/v1/devices/${swId}/ports`)
      .then(res => {
        const list = res.data?.ports || res.data || [];
        const sorted = Array.isArray(list)
          ? [...list].sort((a, b) => (a.if_index || 0) - (b.if_index || 0))
          : [];
        setRealPorts(sorted);
        if (sorted.length > 0) {
          setSelectedPortIdx(prev => (prev !== null && sorted.some(p => p.if_index === prev) ? prev : sorted[0].if_index));
        } else {
          setSelectedPortIdx(null);
        }
      })
      .catch(() => setRealPorts([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (activeSwitch?.id) {
      fetchRealPorts(activeSwitch.id);
    }
  }, [activeSwitch?.id]);

  const handlePollNow = () => {
    if (!activeSwitch?.id) return;
    setPolling(true);
    if (onPollSwitch) {
      onPollSwitch(activeSwitch.id);
    }
    axios.post(`/api/v1/devices/${activeSwitch.id}/poll`)
      .catch(() => { })
      .finally(() => {
        setTimeout(() => {
          fetchRealPorts(activeSwitch.id);
          setPolling(false);
        }, 1200);
      });
  };

  const physicalPorts = useMemo(() => {
    const phys = realPorts.filter(p => {
      const d = (p.if_descr || p.if_name || '').toLowerCase();
      return p.if_index < 1000 && !d.includes('802.1q') && d !== 'system' && !d.includes('loopback');
    });
    return phys.length > 0 ? phys : realPorts;
  }, [realPorts]);

  const stats = useMemo(() => {
    const total = physicalPorts.length;
    const up = physicalPorts.filter(p => (p.if_oper_status || '').toLowerCase() === 'up').length;
    const down = total - up;
    const usedPct = total > 0 ? Math.round((up / total) * 100) : 0;
    return { total, up, down, usedPct };
  }, [physicalPorts]);

  const activePort = useMemo(
    () => physicalPorts.find(p => p.if_index === selectedPortIdx) || physicalPorts[0] || null,
    [physicalPorts, selectedPortIdx]
  );

  // Split real physical ports into 2 rows (odd indices top, even indices bottom) like a real switch faceplate
  const oddRow = physicalPorts.filter((_, idx) => idx % 2 === 0);
  const evenRow = physicalPorts.filter((_, idx) => idx % 2 === 1);

  if (!activeSwitch) {
    return null;
  }

  const renderPortButton = (p: RealPortRow) => {
    const isUp = (p.if_oper_status || '').toLowerCase() === 'up';
    const isSelected = activePort?.if_index === p.if_index;
    const dimmed =
      (filterMode === 'used' && !isUp) ||
      (filterMode === 'free' && isUp);

    const bg = isUp ? '#16a34a' : '#0f172a';
    const border = isUp ? '#4ade80' : '#475569';
    const glow = isUp ? '0 0 8px rgba(74, 222, 128, 0.7)' : 'none';

    return (
      <button
        key={p.id || p.if_index}
        onClick={() => setSelectedPortIdx(p.if_index)}
        title={`${p.if_name || `Port ${p.if_index}`} • ${isUp ? 'UP (In Use)' : 'DOWN (Free)'} • ${formatSpeed(p.if_speed)}`}
        style={{
          minWidth: '34px',
          height: '28px',
          padding: '0 4px',
          borderRadius: '3px',
          background: bg,
          border: isSelected ? '2px solid #facc15' : `1.5px solid ${border}`,
          boxShadow: isSelected ? '0 0 10px rgba(250, 204, 21, 0.85)' : glow,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          opacity: dimmed ? 0.25 : 1,
          transition: 'all 0.15s ease',
        }}
      >
        <span style={{ fontSize: '0.56rem', fontWeight: 800, color: '#ffffff', lineHeight: 1 }}>
          {p.if_index}
        </span>
        <span
          style={{
            width: '12px',
            height: '3px',
            borderRadius: '1px',
            marginTop: '2px',
            background: isUp ? '#fef08a' : '#334155',
          }}
        />
      </button>
    );
  };

  return (
    <div
      style={{
        background: 'linear-gradient(160deg, #0f172a 0%, #1e293b 55%, #0f172a 100%)',
        border: '1px solid #334155',
        borderRadius: '12px',
        padding: '14px 16px',
        color: '#f8fafc',
        boxShadow: '0 10px 26px rgba(2, 6, 23, 0.45)',
      }}
    >
      <style>{`
        @keyframes tantranmsLedBlink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.35; }
        }
      `}</style>

      {/* Header + Switch Selector + Real Port Counts */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(56,189,248,0.15)', border: '1px solid rgba(56,189,248,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Network size={16} color="#38bdf8" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.88rem', fontWeight: 800, color: '#f8fafc' }}>
                Live Switch Port Faceplate
              </span>
              {switches.length > 1 ? (
                <select
                  value={activeSwitch.id}
                  onChange={e => setActiveSwitchId(Number(e.target.value))}
                  style={{
                    padding: '3px 8px',
                    borderRadius: '5px',
                    border: '1px solid #475569',
                    background: '#0f172a',
                    color: '#38bdf8',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {switches.map(sw => (
                    <option key={sw.id} value={sw.id}>
                      {sw.hostname} ({sw.ip_address})
                    </option>
                  ))}
                </select>
              ) : (
                <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                  {activeSwitch.hostname} ({activeSwitch.ip_address})
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.70rem', color: '#94a3b8' }}>
              {activeSwitch.sys_descr || activeSwitch.hardware || 'Managed Switch'} • Real SNMP Ports from PostgreSQL
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <button
            onClick={() => setFilterMode('all')}
            style={{
              padding: '3px 9px',
              borderRadius: '5px',
              border: `1px solid ${filterMode === 'all' ? '#38bdf8' : '#475569'}`,
              background: filterMode === 'all' ? 'rgba(56,189,248,0.2)' : 'rgba(15,23,42,0.6)',
              color: '#f8fafc',
              fontSize: '0.70rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Total Ports: {stats.total}
          </button>
          <button
            onClick={() => setFilterMode('used')}
            style={{
              padding: '3px 9px',
              borderRadius: '5px',
              border: `1px solid ${filterMode === 'used' ? '#22c55e' : '#475569'}`,
              background: filterMode === 'used' ? 'rgba(34,197,94,0.2)' : 'rgba(15,23,42,0.6)',
              color: '#4ade80',
              fontSize: '0.70rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ● Up / In Use: {stats.up} ({stats.usedPct}%)
          </button>
          <button
            onClick={() => setFilterMode('free')}
            style={{
              padding: '3px 9px',
              borderRadius: '5px',
              border: `1px solid ${filterMode === 'free' ? '#94a3b8' : '#475569'}`,
              background: filterMode === 'free' ? 'rgba(148,163,184,0.2)' : 'rgba(15,23,42,0.6)',
              color: '#cbd5e1',
              fontSize: '0.70rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ○ Down / Free: {stats.down}
          </button>
          <button
            onClick={handlePollNow}
            disabled={polling}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 9px',
              borderRadius: '5px',
              border: '1px solid #0284c7',
              background: '#0284c7',
              color: '#ffffff',
              fontSize: '0.70rem',
              fontWeight: 700,
              cursor: polling ? 'wait' : 'pointer',
            }}
          >
            <RefreshCw size={11} className={polling ? 'animate-spin' : ''} />
            <span>{polling ? 'Polling...' : 'Poll Ports'}</span>
          </button>
        </div>
      </div>

      {/* 3D Physical Switch Chassis with Real Polled Ports */}
      <div
        style={{
          background: 'linear-gradient(180deg, #334155 0%, #1e293b 12%, #0f172a 88%, #020617 100%)',
          border: '2px solid #475569',
          borderRadius: '10px',
          padding: '12px 14px',
          boxShadow: '0 12px 24px rgba(0,0,0,0.55), inset 0 2px 3px rgba(255,255,255,0.18)',
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          overflowX: 'auto',
        }}
      >
        {/* Left LED Diagnostic Panel */}
        <div
          style={{
            minWidth: '124px',
            background: '#020617',
            border: '1px solid #334155',
            borderRadius: '6px',
            padding: '8px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
          }}
        >
          <div style={{ fontSize: '0.62rem', fontWeight: 800, color: '#38bdf8', letterSpacing: '0.05em' }}>
            {activeSwitch.sys_descr ? activeSwitch.sys_descr.slice(0, 16) : 'MANAGED SWITCH'}
          </div>
          {[
            { label: 'PWR', color: activeSwitch.status ? '#22c55e' : '#ef4444', blink: false },
            { label: 'LNK/ACT', color: stats.up > 0 ? '#4ade80' : '#475569', blink: stats.up > 0 },
            { label: 'SNMP', color: realPorts.length > 0 ? '#38bdf8' : '#eab308', blink: false },
          ].map(led => (
            <div key={led.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.60rem', color: '#94a3b8', fontWeight: 700 }}>
              <span>{led.label}</span>
              <span
                style={{
                  width: '18px',
                  height: '5px',
                  borderRadius: '2px',
                  background: led.color,
                  boxShadow: `0 0 6px ${led.color}`,
                  animation: led.blink ? 'tantranmsLedBlink 1.2s ease-in-out infinite' : 'none',
                }}
              />
            </div>
          ))}
        </div>

        {/* Real Polled Ports Grid */}
        {loading ? (
          <div style={{ fontSize: '0.76rem', color: '#94a3b8', padding: '12px' }}>
            Loading real SNMP ports from PostgreSQL...
          </div>
        ) : realPorts.length === 0 ? (
          <div style={{ fontSize: '0.76rem', color: '#fbbf24', padding: '12px' }}>
            No SNMP IF-MIB ports recorded yet for {activeSwitch.hostname}. Enable SNMP v2c on the switch and click "Poll Ports".
          </div>
        ) : (
          <div
            style={{
              background: 'linear-gradient(180deg, #e2e8f0 0%, #94a3b8 100%)',
              border: '2px solid #64748b',
              borderRadius: '6px',
              padding: '6px 8px',
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', gap: '4px' }}>
              {oddRow.map(p => renderPortButton(p))}
            </div>
            {evenRow.length > 0 && (
              <div style={{ display: 'flex', gap: '4px' }}>
                {evenRow.map(p => renderPortButton(p))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Selected Real Port Inspector */}
      {activePort && (
        <div
          style={{
            marginTop: '12px',
            padding: '10px 14px',
            background: 'rgba(2, 6, 23, 0.72)',
            border: '1px solid #334155',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {(activePort.if_oper_status || '').toLowerCase() === 'up' ? (
              <CheckCircle2 size={16} color="#22c55e" />
            ) : (
              <XCircle size={16} color="#94a3b8" />
            )}
            <span style={{ fontSize: '0.80rem', fontWeight: 800, color: '#facc15' }}>
              #{activePort.if_index} {activePort.if_name || `Port ${activePort.if_index}`}
            </span>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: (activePort.if_oper_status || '').toLowerCase() === 'up' ? '#4ade80' : '#94a3b8' }}>
              {(activePort.if_oper_status || 'down').toUpperCase()}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap', fontSize: '0.73rem' }}>
            <span>Descr: <strong style={{ color: '#e2e8f0' }}>{activePort.if_descr || '-'}</strong></span>
            <span>Speed: <strong style={{ color: '#38bdf8' }}>{formatSpeed(activePort.if_speed)}</strong></span>
            <span>Rx: <strong style={{ color: '#4ade80' }}>{formatRate(activePort.if_in_rate_bps)}</strong></span>
            <span>Tx: <strong style={{ color: '#818cf8' }}>{formatRate(activePort.if_out_rate_bps)}</strong></span>
            <span>Errors (In/Out): <strong style={{ color: (activePort.if_in_errors + activePort.if_out_errors) > 0 ? '#f87171' : '#4ade80' }}>{activePort.if_in_errors || 0} / {activePort.if_out_errors || 0}</strong></span>
          </div>
        </div>
      )}

      {realPorts.length > 0 && realPorts.length <= 5 && (
        <div style={{ marginTop: '8px', fontSize: '0.68rem', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Activity size={12} color="#38bdf8" />
          <span>
            Note: Currently {realPorts.length} real interfaces/listeners are stored in DB for {activeSwitch.ip_address}. Once SNMP v2c IF-MIB responds on {activeSwitch.ip_address}, all physical switch ports (e.g. 10 / 24 / 48) will appear automatically here.
          </span>
        </div>
      )}
    </div>
  );
};
