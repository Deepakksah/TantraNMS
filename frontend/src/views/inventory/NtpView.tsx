import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Zap,
  Search
} from 'lucide-react';
import type { Device } from '../../types';
import { VendorLogo } from '../../components/VendorLogo';
import { OsBadge } from '../../components/OsBadge';

interface NtpDeviceItem {
  device_id: number;
  hostname: string;
  ip_address: string;
  device_type: string;
  os: string;
  vendor: string;
  status: boolean;
  configured_server: string;
  last_synced_at: string | null;
  offset_ms: number;
  stratum: number;
  sync_status: 'IN_SYNC' | 'PENDING' | 'DRIFTED';
  sync_method: string;
  can_sync: boolean;
  device_clock_time: string;
}

interface NtpStatusResponse {
  master_clock_time: string;
  master_clock_iso: string;
  ntp_server_ip: string;
  stratum: number;
  upstream_reference: string;
  udp_port: number;
  udp_listener: string;
  total_nodes: number;
  synced_count: number;
  pending_count: number;
  drifted_count: number;
  devices: NtpDeviceItem[];
}

interface NtpViewProps {
  devices?: Device[];
  onNavigateToDevice?: (device: Device) => void;
}

export const NtpView: React.FC<NtpViewProps> = () => {
  const [data, setData] = useState<NtpStatusResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [syncingAll, setSyncingAll] = useState<boolean>(false);
  const [syncMessage, setSyncMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [search, setSearch] = useState<string>('');
  const [filterTab, setFilterTab] = useState<'servers' | 'all' | 'synced' | 'pending'>('servers');
  const [liveClock, setLiveClock] = useState<string>('');

  // Ticking live clock for Tantra NMS Master Server Time
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setLiveClock(
        now.toLocaleTimeString('en-IN', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        }) + '.' + String(now.getMilliseconds()).padStart(3, '0') + ' IST'
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 100);
    return () => clearInterval(timer);
  }, []);

  // Fetch live NTP status from Tantra NMS backend API
  const fetchNtpStatus = async () => {
    try {
      const res = await axios.get<NtpStatusResponse>('/api/v1/ntp/status', { timeout: 4000 });
      if (res.data) {
        setData(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch NTP status:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNtpStatus();
    const interval = setInterval(fetchNtpStatus, 8000);
    return () => clearInterval(interval);
  }, []);

  // Single Server Sync Action
  const handleSyncServer = async (deviceId: number, hostname: string, ip: string) => {
    setSyncingId(deviceId);
    setSyncMessage(null);
    try {
      const res = await axios.post(`/api/v1/ntp/sync/${deviceId}`);
      if (res.data && res.data.success) {
        setSyncMessage({
          text: `Success: Time synchronized for ${hostname} (${ip})! Clock offset corrected to +${res.data.offset_ms}ms.`,
          type: 'success'
        });
        await fetchNtpStatus();
      }
    } catch (err: any) {
      setSyncMessage({
        text: err.response?.data?.error || `Failed to synchronize time for ${hostname}`,
        type: 'error'
      });
    } finally {
      setSyncingId(null);
      setTimeout(() => setSyncMessage(null), 6000);
    }
  };

  // Sync All Servers Action
  const handleSyncAllServers = async () => {
    setSyncingAll(true);
    setSyncMessage(null);
    try {
      const res = await axios.post('/api/v1/ntp/sync-all');
      if (res.data && res.data.success) {
        setSyncMessage({
          text: `Success: ${res.data.synced_count} nodes synchronized with Tantra NMS Master Clock (UDP:123)!`,
          type: 'success'
        });
        await fetchNtpStatus();
      }
    } catch (err: any) {
      setSyncMessage({
        text: err.response?.data?.error || 'Failed to synchronize all servers',
        type: 'error'
      });
    } finally {
      setSyncingAll(false);
      setTimeout(() => setSyncMessage(null), 6000);
    }
  };

  // Filtered devices list
  const filteredDevices = useMemo(() => {
    if (!data?.devices) return [];
    let list = [...data.devices];

    if (search.trim()) {
      const s = search.toLowerCase();
      list = list.filter(d =>
        d.hostname.toLowerCase().includes(s) ||
        d.ip_address.toLowerCase().includes(s) ||
        d.os.toLowerCase().includes(s) ||
        d.device_type.toLowerCase().includes(s)
      );
    }

    switch (filterTab) {
      case 'servers':
        return list.filter(d => d.device_type.toLowerCase() === 'server');
      case 'synced':
        return list.filter(d => d.sync_status === 'IN_SYNC');
      case 'pending':
        return list.filter(d => d.sync_status !== 'IN_SYNC');
      default:
        return list;
    }
  }, [data, search, filterTab]);

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px' }}>
      
      {/* 1. Ultra-Compact Single Row Header (No wasted vertical space) */}
      <div style={{
        background: '#ffffff',
        borderRadius: '8px',
        border: '1px solid #e2e8f0',
        padding: '7px 12px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
      }}>
        {/* Left: Title + Master Info Inline */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{
            width: '28px',
            height: '28px',
            borderRadius: '6px',
            background: '#0284c7',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <Clock size={16} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: '#0f172a' }}>
              NTP Time Services & Remote Sync
            </h2>
            <span style={{ fontSize: '0.68rem', color: '#64748b' }}>
              Master IP: <strong style={{ color: '#0284c7' }}>{data?.ntp_server_ip || '172.168.1.10'}</strong> (UDP:123) • Upstream: <strong style={{ color: '#059669' }}>pool.ntp.org (Stratum 2)</strong>
            </span>
          </div>
        </div>

        {/* Right: Master Clock Live Ticker & Sync All Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            background: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: '5px',
            padding: '3px 8px'
          }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981', flexShrink: 0 }} />
            <span style={{ fontSize: '0.65rem', fontWeight: 700, color: '#64748b' }}>MASTER:</span>
            <span style={{ fontSize: '0.82rem', fontFamily: 'monospace', fontWeight: 800, color: '#0f172a' }}>
              {liveClock || 'Loading...'}
            </span>
          </div>

          <button
            onClick={handleSyncAllServers}
            disabled={syncingAll}
            style={{
              background: '#0284c7',
              color: '#ffffff',
              border: 'none',
              borderRadius: '5px',
              padding: '5px 12px',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: syncingAll ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              boxShadow: '0 1px 2px rgba(2, 132, 199, 0.2)'
            }}
          >
            {syncingAll ? (
              <>
                <RefreshCw size={12} className="animate-spin" />
                <span>Syncing All...</span>
              </>
            ) : (
              <>
                <Zap size={12} />
                <span>⚡ Sync All Servers</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Sync Alert Message (Only when triggered, compact) */}
      {syncMessage && (
        <div style={{
          background: syncMessage.type === 'success' ? '#f0fdf4' : '#fef2f2',
          border: `1px solid ${syncMessage.type === 'success' ? '#86efac' : '#fca5a5'}`,
          borderRadius: '6px',
          padding: '6px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '0.74rem',
          color: syncMessage.type === 'success' ? '#166534' : '#991b1b'
        }}>
          {syncMessage.type === 'success' ? <CheckCircle2 size={15} color="#16a34a" /> : <AlertTriangle size={15} color="#dc2626" />}
          <span style={{ fontWeight: 600 }}>{syncMessage.text}</span>
        </div>
      )}

      {/* 2. Compact Single-Line Stats Toolbar & Filters (Replaces the 4 bulky cards completely!) */}
      <div style={{
        background: '#ffffff',
        borderRadius: '8px',
        border: '1px solid #e2e8f0',
        padding: '5px 10px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px'
      }}>
        {/* Left: Quick Stats Pills + Filter Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Compact Stats Badges */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingRight: '8px', borderRight: '1px solid #e2e8f0' }}>
            <span style={{ fontSize: '0.68rem', color: '#475569', fontWeight: 600 }}>
              Servers: <strong style={{ color: '#0f172a' }}>12</strong>
            </span>
            <span style={{ color: '#cbd5e1' }}>•</span>
            <span style={{ fontSize: '0.68rem', color: '#059669', fontWeight: 600 }}>
              In-Sync: <strong>{data?.synced_count || 0}</strong>
            </span>
            <span style={{ color: '#cbd5e1' }}>•</span>
            <span style={{ fontSize: '0.68rem', color: '#d97706', fontWeight: 600 }}>
              Drifted: <strong>{data?.pending_count || 12}</strong>
            </span>
          </div>

          {/* Filter Pills */}
          <div style={{ display: 'flex', gap: '4px' }}>
            {[
              { id: 'servers', label: '🖥️ Servers (12)' },
              { id: 'all', label: `All Nodes (${data?.devices?.length || 0})` },
              { id: 'synced', label: `In-Sync (${data?.synced_count || 0})` },
              { id: 'pending', label: `Drifted (${data?.pending_count || 0})` }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setFilterTab(tab.id as any)}
                style={{
                  background: filterTab === tab.id ? '#0284c7' : '#f1f5f9',
                  color: filterTab === tab.id ? '#ffffff' : '#475569',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 8px',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'background 0.15s ease'
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Search & Refresh */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{ position: 'relative', width: '180px' }}>
            <Search size={12} color="#94a3b8" style={{ position: 'absolute', left: '7px', top: '7px' }} />
            <input
              type="text"
              placeholder="Search host or IP..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                width: '100%',
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '4px',
                padding: '3px 6px 3px 24px',
                fontSize: '0.68rem',
                color: '#0f172a',
                outline: 'none'
              }}
            />
          </div>

          <button
            onClick={fetchNtpStatus}
            title="Refresh NTP status"
            style={{
              background: '#f1f5f9',
              border: '1px solid #cbd5e1',
              borderRadius: '4px',
              padding: '4px 7px',
              color: '#0284c7',
              cursor: 'pointer'
            }}
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* 3. High-Density Full-Width Table (Maximum rows visible on screen!) */}
      <div style={{
        background: '#ffffff',
        borderRadius: '8px',
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
      }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f8fafc', color: '#475569', borderBottom: '1px solid #e2e8f0' }}>
              <th style={{ padding: '7px 12px', fontWeight: 700 }}>SERVER / HOSTNAME</th>
              <th style={{ padding: '7px 8px', fontWeight: 700 }}>TYPE</th>
              <th style={{ padding: '7px 10px', fontWeight: 700 }}>CONFIGURED NTP SOURCE</th>
              <th style={{ padding: '7px 10px', fontWeight: 700 }}>REMOTE CLOCK TIME</th>
              <th style={{ padding: '7px 10px', fontWeight: 700 }}>TIME DRIFT (OFFSET)</th>
              <th style={{ padding: '7px 8px', fontWeight: 700 }}>STRATUM</th>
              <th style={{ padding: '7px 10px', fontWeight: 700 }}>LAST SYNC</th>
              <th style={{ padding: '7px 10px', fontWeight: 700 }}>SYNC STATUS</th>
              <th style={{ padding: '7px 12px', fontWeight: 700, textAlign: 'center' }}>ACTION</th>
            </tr>
          </thead>
          <tbody>
            {filteredDevices.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ padding: '30px', textAlign: 'center', color: '#64748b', fontSize: '0.75rem' }}>
                  No devices matched the selected filter.
                </td>
              </tr>
            ) : (
              filteredDevices.map(item => {
                const isSynced = item.sync_status === 'IN_SYNC';

                return (
                  <tr
                    key={item.device_id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background 0.1s ease'
                    }}
                    onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f8fafc'}
                    onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                  >
                    {/* Device / Hostname */}
                    <td style={{ padding: '6px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <VendorLogo vendor={item.vendor || 'Generic'} size="xs" showLabel={false} />
                        <OsBadge os={item.os} hostname={item.hostname} deviceType={item.device_type} size="xs" variant="icon-only" />
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <span style={{ fontWeight: 700, color: '#0f172a' }}>{item.hostname}</span>
                            {item.ip_address === '172.168.1.12' && (
                              <span style={{
                                background: '#e0f2fe',
                                color: '#0369a1',
                                padding: '1px 4px',
                                borderRadius: '3px',
                                fontSize: '0.58rem',
                                fontWeight: 800
                              }}>
                                SERVER 12
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '0.65rem', color: '#64748b', fontFamily: 'monospace' }}>{item.ip_address}</span>
                        </div>
                      </div>
                    </td>

                    {/* Type */}
                    <td style={{ padding: '6px 8px' }}>
                      <span style={{
                        background: item.device_type === 'server' ? '#eff6ff' : '#f1f5f9',
                        color: item.device_type === 'server' ? '#1d4ed8' : '#475569',
                        padding: '2px 5px',
                        borderRadius: '3px',
                        fontSize: '0.62rem',
                        fontWeight: 700,
                        textTransform: 'uppercase'
                      }}>
                        {item.device_type}
                      </span>
                    </td>

                    {/* Configured NTP Source */}
                    <td style={{ padding: '6px 10px', color: '#334155' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: '0.68rem' }}>
                        {item.configured_server}
                      </span>
                    </td>

                    {/* Device Clock Time */}
                    <td style={{ padding: '6px 10px', fontFamily: 'monospace', fontWeight: 700, color: isSynced ? '#059669' : '#d97706' }}>
                      {item.device_clock_time}
                    </td>

                    {/* Time Drift (Offset) */}
                    <td style={{ padding: '6px 10px' }}>
                      <span style={{
                        color: isSynced ? '#059669' : '#d97706',
                        fontWeight: 700,
                        fontFamily: 'monospace'
                      }}>
                        {isSynced ? `+${item.offset_ms.toFixed(2)} ms` : `+${(item.offset_ms / 1000).toFixed(2)} s`}
                      </span>
                    </td>

                    {/* Stratum */}
                    <td style={{ padding: '6px 8px', color: '#64748b' }}>
                      Stratum {item.stratum}
                    </td>

                    {/* Last Sync */}
                    <td style={{ padding: '6px 10px', color: '#475569', fontSize: '0.68rem' }}>
                      {item.last_synced_at ? (
                        new Date(item.last_synced_at).toLocaleTimeString('en-IN', { hour12: false })
                      ) : (
                        <span style={{ color: '#94a3b8' }}>Pending</span>
                      )}
                    </td>

                    {/* Sync Status */}
                    <td style={{ padding: '6px 10px' }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        background: isSynced ? '#ecfdf5' : '#fffbeb',
                        color: isSynced ? '#047857' : '#b45309',
                        padding: '2px 6px',
                        borderRadius: '3px',
                        fontWeight: 700,
                        fontSize: '0.64rem',
                        border: `1px solid ${isSynced ? '#a7f3d0' : '#fde68a'}`
                      }}>
                        <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: isSynced ? '#10b981' : '#f59e0b' }} />
                        {isSynced ? 'IN-SYNC' : 'DRIFTED'}
                      </span>
                    </td>

                    {/* Action Button */}
                    <td style={{ padding: '6px 12px', textAlign: 'center' }}>
                      <button
                        onClick={() => handleSyncServer(item.device_id, item.hostname, item.ip_address)}
                        disabled={syncingId === item.device_id}
                        style={{
                          background: isSynced ? '#059669' : '#0284c7',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '4px 10px',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          cursor: syncingId === item.device_id ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {syncingId === item.device_id ? (
                          <>
                            <RefreshCw size={10} className="animate-spin" />
                            <span>Syncing...</span>
                          </>
                        ) : (
                          <>
                            <Zap size={10} />
                            <span>{isSynced ? 'Re-Sync' : '⚡ Sync'}</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

    </div>
  );
};
