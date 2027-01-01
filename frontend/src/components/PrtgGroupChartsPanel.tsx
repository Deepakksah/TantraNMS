import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceDot,
} from 'recharts';
import { Check, AlertTriangle, XCircle, Activity, Download, Server, FileText } from 'lucide-react';
import type { Device } from '../types';
import { exportToCSV, exportVisualChartsToPDF } from '../utils/exportData';

export type PrtgTimeRange = '1h' | '6h' | '24h' | '7d' | '1m' | '3m' | '6m' | '1y';

const TIME_RANGE_OPTIONS: { id: PrtgTimeRange; label: string; hours: number; resolutionHint: string }[] = [
  { id: '1h', label: '1 Hour', hours: 1, resolutionHint: 'RAW' },
  { id: '6h', label: '6 Hours', hours: 6, resolutionHint: '5M AVG' },
  { id: '24h', label: '24 Hours', hours: 24, resolutionHint: '15M AVG' },
  { id: '7d', label: '7 Days', hours: 24 * 7, resolutionHint: '1H AVG' },
  { id: '1m', label: '1 Month', hours: 24 * 30, resolutionHint: '1H AVG' },
  { id: '3m', label: '3 Months', hours: 24 * 90, resolutionHint: '1D AVG' },
  { id: '6m', label: '6 Months', hours: 24 * 180, resolutionHint: '1D AVG' },
  { id: '1y', label: '1 Year', hours: 24 * 365, resolutionHint: '1D AVG' },
];

interface PrtgGroupChartsPanelProps {
  devices: Device[];
  alerts?: any[];
  isDark?: boolean;
  selectedDeviceId?: number | 'all';
  onSelectDevice?: (dev: Device) => void;
  focusMode?: 'all' | 'traffic' | 'cpu' | 'memory' | 'latency';
}

interface ChannelDef {
  key: string;
  label: string;
  unit: string;
  color: string;
}

const MASTER_CHANNELS: ChannelDef[] = [
  { key: 'alarms', label: 'Alarms', unit: '#', color: '#dc2626' },
  { key: 'pingMs', label: 'Ping Latency', unit: 'ms', color: '#1e3a8a' },
  { key: 'cpuPct', label: 'CPU Load', unit: '%', color: '#0d9488' },
  { key: 'memPct', label: 'Memory Used', unit: '%', color: '#db2777' },
  { key: 'diskPct', label: 'Disk Used', unit: '%', color: '#7c3aed' },
  { key: 'trafficInMbps', label: 'Traffic In', unit: 'Mbps', color: '#0284c7' },
];

interface MetricPoint {
  val_1: number;
  val_2: number;
  recorded_at: string;
}

export const PrtgGroupChartsPanel: React.FC<PrtgGroupChartsPanelProps> = ({
  devices,
  alerts = [],
  isDark = false,
  selectedDeviceId: initialSelectedId = 'all',
  onSelectDevice,
  focusMode = 'all',
}) => {
  const [range, setRange] = useState<PrtgTimeRange>('24h');
  const [targetDeviceId, setTargetDeviceId] = useState<number | 'all'>(initialSelectedId);
  const [loadingReal, setLoadingReal] = useState<boolean>(false);
  const [resolutionLabel, setResolutionLabel] = useState<string>('15m');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const chartsCaptureRef = useRef<HTMLDivElement>(null);

  const [realSeries, setRealSeries] = useState<{
    ping: MetricPoint[];
    cpu: MetricPoint[];
    memory: MetricPoint[];
    disk: MetricPoint[];
    net_traffic: MetricPoint[];
    http: MetricPoint[];
    https: MetricPoint[];
    ssl: MetricPoint[];
    dns: MetricPoint[];
    app_health: MetricPoint[];
  }>({
    ping: [], cpu: [], memory: [], disk: [], net_traffic: [],
    http: [], https: [], ssl: [], dns: [], app_health: [],
  });
  const [devicePorts, setDevicePorts] = useState<any[]>([]);

  const [masterEnabled, setMasterEnabled] = useState<Record<string, boolean>>(() => {
    if (focusMode === 'traffic') {
      return { alarms: true, pingMs: true, cpuPct: false, memPct: false, diskPct: false, trafficInMbps: true };
    }
    if (focusMode === 'cpu') {
      return { alarms: true, pingMs: true, cpuPct: true, memPct: false, diskPct: false, trafficInMbps: false };
    }
    if (focusMode === 'memory') {
      return { alarms: true, pingMs: false, cpuPct: false, memPct: true, diskPct: true, trafficInMbps: false };
    }
    if (focusMode === 'latency') {
      return { alarms: true, pingMs: true, cpuPct: false, memPct: false, diskPct: false, trafficInMbps: false };
    }
    return { alarms: true, pingMs: true, cpuPct: true, memPct: true, diskPct: true, trafficInMbps: true };
  });

  const [disabledChannels, setDisabledChannels] = useState<Record<string, boolean>>({});

  const activeDevice = useMemo(() => {
    if (targetDeviceId !== 'all') {
      return devices.find(d => d.id === targetDeviceId) || devices[0] || null;
    }
    return devices.find(d => d.status && (d.device_type || '').toLowerCase() === 'server')
      || devices.find(d => d.status)
      || devices[0]
      || null;
  }, [devices, targetDeviceId]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => setRefreshTick(t => t + 1), 30000);
    return () => clearInterval(id);
  }, [autoRefresh]);

  useEffect(() => {
    if (!activeDevice?.id) return;
    let cancelled = false;
    setLoadingReal(true);
    const sortChronological = (arr: MetricPoint[]) =>
      [...arr].sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());

    let resolvedRes = '';
    const fetchType = (type: string) =>
      axios.get(`/api/v1/devices/${activeDevice.id}/metrics?type=${type}&range=${range}`)
        .then(r => {
          if (r.data?.resolution && !resolvedRes) resolvedRes = r.data.resolution;
          return r.data?.metrics || [];
        })
        .catch(() => []);

    Promise.all([
      fetchType('ping'),
      fetchType('cpu'),
      fetchType('memory'),
      fetchType('disk'),
      fetchType('net_traffic'),
      fetchType('http'),
      fetchType('https'),
      fetchType('ssl'),
      fetchType('dns'),
      fetchType('app_health'),
      axios.get(`/api/v1/devices/${activeDevice.id}/ports`).then(r => r.data?.ports || r.data || []).catch(() => []),
    ]).then(([ping, cpu, memory, disk, net_traffic, http, https, ssl, dns, app_health, ports]) => {
      if (cancelled) return;
      setResolutionLabel(resolvedRes || range);
      setRealSeries({
        ping: sortChronological(ping),
        cpu: sortChronological(cpu),
        memory: sortChronological(memory),
        disk: sortChronological(disk),
        net_traffic: sortChronological(net_traffic),
        http: sortChronological(http),
        https: sortChronological(https),
        ssl: sortChronological(ssl),
        dns: sortChronological(dns),
        app_health: sortChronological(app_health),
      });
      setDevicePorts(Array.isArray(ports) ? ports : []);
    }).finally(() => {
      if (!cancelled) setLoadingReal(false);
    });

    return () => {
      cancelled = true;
    };
  }, [activeDevice?.id, range, refreshTick]);

  const liveSummary = useMemo(() => {
    const scopeDevices = targetDeviceId === 'all' ? devices : (activeDevice ? [activeDevice] : []);
    const upDevs = scopeDevices.filter(d => d.status);
    const downCount = scopeDevices.length - upDevs.length;
    const avgCpu = upDevs.length > 0
      ? Number((upDevs.reduce((acc, d) => acc + (Number(d.cpu_percent) || 0), 0) / upDevs.length).toFixed(1))
      : 0;
    const avgMem = upDevs.length > 0
      ? Number((upDevs.reduce((acc, d) => acc + (Number(d.memory_percent) || 0), 0) / upDevs.length).toFixed(1))
      : 0;
    const avgDisk = upDevs.length > 0
      ? Number((upDevs.reduce((acc, d) => acc + (Number(d.disk_percent) || 0), 0) / upDevs.length).toFixed(1))
      : 0;
    const avgPing = upDevs.length > 0
      ? Number((upDevs.reduce((acc, d) => acc + (Number(d.last_ping_ms) || 0), 0) / upDevs.length).toFixed(2))
      : 0;

    const scopedAlerts = targetDeviceId === 'all'
      ? alerts.length
      : alerts.filter(a => a.device_id === activeDevice?.id).length;
    const activeAlarms = Math.max(scopedAlerts, downCount);
    const uptimePct = scopeDevices.length > 0
      ? Number(((upDevs.length / scopeDevices.length) * 100).toFixed(1))
      : 100;

    return { avgCpu, avgMem, avgDisk, avgPing, activeAlarms, downCount, uptimePct, total: scopeDevices.length };
  }, [devices, alerts, targetDeviceId, activeDevice]);

  const timeSeriesData = useMemo(() => {
    const maxLen = Math.max(
      realSeries.ping.length,
      realSeries.cpu.length,
      realSeries.memory.length,
      realSeries.disk.length,
      realSeries.http.length,
      realSeries.dns.length
    );

    if (maxLen === 0) {
      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      return [{
        time: nowStr,
        rawDate: new Date().toLocaleString(),
        alarms: liveSummary.activeAlarms,
        pingMs: liveSummary.avgPing,
        cpuPct: liveSummary.avgCpu,
        memPct: liveSummary.avgMem,
        memFreePct: Number(Math.max(0, 100 - liveSummary.avgMem).toFixed(1)),
        diskPct: liveSummary.avgDisk,
        diskFreePct: Number(Math.max(0, 100 - liveSummary.avgDisk).toFixed(1)),
        trafficInMbps: 0,
        trafficOutMbps: 0,
        httpMs: 0,
        httpCode: 0,
        httpsMs: 0,
        httpsCode: 0,
        sslDays: 0,
        tlsScore: 0,
        dnsMs: 0,
        dnsRecords: 0,
        heapMB: 0,
        goroutines: 0,
        downtimePct: liveSummary.downCount > 0 ? Number((100 - liveSummary.uptimePct).toFixed(1)) : 0,
        uptimePct: liveSummary.uptimePct,
      }];
    }

    const baseSeries = realSeries.ping.length >= realSeries.cpu.length ? realSeries.ping : realSeries.cpu;
    const pick = (arr: MetricPoint[], idx: number) => arr[idx] || arr[arr.length - 1];
    const rows: Record<string, any>[] = [];

    for (let i = 0; i < maxLen; i++) {
      const pPt = pick(realSeries.ping, i);
      const cPt = pick(realSeries.cpu, i);
      const mPt = pick(realSeries.memory, i);
      const dPt = pick(realSeries.disk, i);
      const tPt = pick(realSeries.net_traffic, i);
      const hPt = pick(realSeries.http, i);
      const hsPt = pick(realSeries.https, i);
      const sPt = pick(realSeries.ssl, i);
      const dnsPt = pick(realSeries.dns, i);
      const appPt = pick(realSeries.app_health, i);
      const tsSource = baseSeries[i]?.recorded_at || pPt?.recorded_at || cPt?.recorded_at;

      const dt = tsSource ? new Date(tsSource) : new Date();
      let label = `#${i + 1}`;
      if (!isNaN(dt.getTime())) {
        if (range === '3m' || range === '6m' || range === '1y') {
          label = dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
        } else if (range === '7d' || range === '1m') {
          label = `${dt.getMonth() + 1}/${dt.getDate()} ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        } else {
          label = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
      }

      const pingMs = pPt ? Number(Number(pPt.val_1 || 0).toFixed(2)) : liveSummary.avgPing;
      const cpuPct = cPt ? Number(Number(cPt.val_1 || 0).toFixed(1)) : liveSummary.avgCpu;
      const memPct = mPt ? Number(Number(mPt.val_1 || 0).toFixed(1)) : liveSummary.avgMem;
      const diskPct = dPt ? Number(Number(dPt.val_1 || 0).toFixed(1)) : liveSummary.avgDisk;

      rows.push({
        time: label,
        rawDate: dt.toLocaleString(),
        alarms: liveSummary.activeAlarms,
        pingMs,
        cpuPct,
        memPct,
        memFreePct: Number(Math.max(0, 100 - memPct).toFixed(1)),
        diskPct,
        diskFreePct: Number(Math.max(0, 100 - diskPct).toFixed(1)),
        trafficInMbps: tPt ? Number(Number(tPt.val_1 || 0).toFixed(2)) : 0,
        trafficOutMbps: tPt ? Number(Number(tPt.val_2 || 0).toFixed(2)) : 0,
        httpMs: hPt ? Number(Number(hPt.val_1 || 0).toFixed(2)) : 0,
        httpCode: hPt ? Number(Number(hPt.val_2 || 0).toFixed(0)) : 0,
        httpsMs: hsPt ? Number(Number(hsPt.val_1 || 0).toFixed(2)) : 0,
        httpsCode: hsPt ? Number(Number(hsPt.val_2 || 0).toFixed(0)) : 0,
        sslDays: sPt ? Number(Number(sPt.val_1 || 0).toFixed(0)) : 0,
        tlsScore: sPt ? Number(Number(sPt.val_2 || 0).toFixed(0)) : 0,
        dnsMs: dnsPt ? Number(Number(dnsPt.val_1 || 0).toFixed(2)) : 0,
        dnsRecords: dnsPt ? Number(Number(dnsPt.val_2 || 0).toFixed(0)) : 0,
        heapMB: appPt ? Number(Number(appPt.val_1 || 0).toFixed(1)) : 0,
        goroutines: appPt ? Number(Number(appPt.val_2 || 0).toFixed(0)) : 0,
        downtimePct: pingMs <= 0 && targetDeviceId !== 'all' && !activeDevice?.status ? 100 : (liveSummary.downCount > 0 ? Number((100 - liveSummary.uptimePct).toFixed(1)) : 0),
        uptimePct: liveSummary.uptimePct,
      });
    }
    return rows;
  }, [realSeries, liveSummary, targetDeviceId, activeDevice, range]);

  const latestRow = timeSeriesData[timeSeriesData.length - 1] || {};

  const averagesRow = useMemo(() => {
    const n = timeSeriesData.length || 1;
    const avg = (k: string) => Number((timeSeriesData.reduce((acc, r) => acc + (Number(r[k]) || 0), 0) / n).toFixed(2));
    return {
      count: timeSeriesData.length,
      pingMs: avg('pingMs'),
      cpuPct: avg('cpuPct'),
      memPct: avg('memPct'),
      diskPct: avg('diskPct'),
      trafficInMbps: avg('trafficInMbps'),
      httpMs: avg('httpMs'),
      dnsMs: avg('dnsMs'),
      alarms: liveSummary.activeAlarms,
      uptimePct: liveSummary.uptimePct,
    };
  }, [timeSeriesData, liveSummary]);

  const masterMinMax = useMemo(() => {
    if (!timeSeriesData.length) return { maxPoint: null };
    let maxPoint = timeSeriesData[0];
    for (const pt of timeSeriesData) {
      if (pt.cpuPct > maxPoint.cpuPct) maxPoint = pt;
    }
    return { maxPoint };
  }, [timeSeriesData]);

  const toggleMasterChannel = (key: string) => setMasterEnabled(prev => ({ ...prev, [key]: !prev[key] }));
  const toggleAllMaster = (val: boolean) => {
    const next: Record<string, boolean> = {};
    for (const ch of MASTER_CHANNELS) next[ch.key] = val;
    setMasterEnabled(next);
  };
  const toggleCardChannel = (cardId: string, key: string) => {
    const id = `${cardId}:${key}`;
    setDisabledChannels(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const sensorCards = useMemo(() => {
    const hasHttp = (latestRow.httpCode || 0) > 0;
    const hasHttps = (latestRow.httpsCode || 0) > 0;
    const hasSsl = (latestRow.tlsScore || 0) > 0;
    const hasDns = (latestRow.dnsRecords || 0) > 0;

    const allCards = [
      {
        id: 'core_health',
        title: 'Core Health (Autonomous)',
        status: 'up',
        channels: [
          { key: 'uptimePct', label: 'Health', unit: '%', color: '#1e3a8a' },
          { key: 'heapMB', label: 'Heap Memory', unit: 'MB', color: '#16a34a' },
          { key: 'goroutines', label: 'Goroutines', unit: '#', color: '#0d9488' },
          { key: 'downtimePct', label: 'Downtime', unit: '%', color: '#dc2626' },
        ],
      },
      {
        id: 'system_health',
        title: 'System Health',
        status: liveSummary.avgCpu > 85 ? 'warning' : 'up',
        channels: [
          { key: 'cpuPct', label: 'System CPU Load', unit: '%', color: '#0d9488' },
          { key: 'memPct', label: 'Memory Used', unit: '%', color: '#db2777' },
          { key: 'memFreePct', label: 'Free Memory', unit: '%', color: '#1e3a8a' },
          { key: 'downtimePct', label: 'Downtime', unit: '%', color: '#dc2626' },
        ],
      },
      {
        id: 'disk_free',
        title: 'Disk Free',
        status: liveSummary.avgDisk > 85 ? 'warning' : 'up',
        channels: [
          { key: 'diskFreePct', label: 'Free Space', unit: '%', color: '#16a34a' },
          { key: 'diskPct', label: 'Used Space', unit: '%', color: '#0284c7' },
          { key: 'downtimePct', label: 'Downtime', unit: '%', color: '#dc2626' },
        ],
      },
      {
        id: 'net_traffic',
        title: 'Network Interface Traffic',
        status: 'up',
        channels: [
          { key: 'trafficInMbps', label: 'Traffic In', unit: 'Mbps', color: '#0284c7' },
          { key: 'trafficOutMbps', label: 'Traffic Out', unit: 'Mbps', color: '#db2777' },
          { key: 'downtimePct', label: 'Downtime', unit: '%', color: '#dc2626' },
        ],
      },
      {
        id: 'ping_v2',
        title: 'Ping v2',
        status: liveSummary.downCount > 0 && targetDeviceId !== 'all' ? 'down' : 'up',
        channels: [
          { key: 'pingMs', label: 'Response Time', unit: 'ms', color: '#1e3a8a' },
          { key: 'downtimePct', label: 'Downtime', unit: '%', color: '#dc2626' },
        ],
      },
      {
        id: 'ssl_cert',
        title: 'SSL Certificate Sensor (Port 443)',
        status: hasSsl ? ((latestRow.sslDays || 0) < 15 ? 'warning' : 'up') : 'warning',
        channels: [
          { key: 'sslDays', label: 'Days to Expiration', unit: '#', color: '#1e3a8a' },
          { key: 'downtimePct', label: 'Downtime', unit: '%', color: '#dc2626' },
        ],
      },
      {
        id: 'ssl_sec',
        title: 'SSL Security Check (Port 443)',
        status: hasSsl ? ((latestRow.tlsScore || 0) >= 120 ? 'up' : 'warning') : 'warning',
        channels: [
          { key: 'tlsScore', label: 'TLS Version Score', unit: '#', color: '#0d9488' },
          { key: 'downtimePct', label: 'Downtime', unit: '%', color: '#dc2626' },
        ],
      },
      {
        id: 'http_v2',
        title: 'HTTP v2',
        status: hasHttp ? 'up' : 'down',
        channels: [
          { key: 'httpMs', label: 'Loading Time', unit: 'ms', color: '#1e3a8a' },
          { key: 'httpCode', label: 'Response Code', unit: '#', color: '#0d9488' },
        ],
      },
      {
        id: 'https_v2',
        title: 'HTTPS v2',
        status: hasHttps ? 'up' : 'warning',
        channels: [
          { key: 'httpsMs', label: 'Loading Time', unit: 'ms', color: '#1e3a8a' },
          { key: 'httpsCode', label: 'Response Code', unit: '#', color: '#db2777' },
        ],
      },
      {
        id: 'dns_v2',
        title: 'DNS v2',
        status: hasDns ? 'up' : 'warning',
        channels: [
          { key: 'dnsMs', label: 'Response Time', unit: 'ms', color: '#0d9488' },
          { key: 'dnsRecords', label: 'Records Resolved', unit: '#', color: '#1e3a8a' },
        ],
      },
      {
        id: 'app_health',
        title: 'Application Server Health (Autonomous)',
        status: 'up',
        channels: [
          { key: 'heapMB', label: 'Process Memory', unit: 'MB', color: '#16a34a' },
          { key: 'goroutines', label: 'Active Routines', unit: '#', color: '#7c3aed' },
          { key: 'cpuPct', label: 'CPU Utilization', unit: '%', color: '#0d9488' },
        ],
      },
      {
        id: 'alarms_sla',
        title: 'Alarms & Uptime SLA',
        status: liveSummary.activeAlarms > 0 ? 'warning' : 'up',
        channels: [
          { key: 'uptimePct', label: 'Uptime SLA', unit: '%', color: '#65a30d' },
          { key: 'alarms', label: 'Active Alarms', unit: '#', color: '#dc2626' },
        ],
      },
    ];
    if (focusMode === 'traffic') {
      return allCards.filter(c => ['net_traffic', 'ping_v2', 'http_v2', 'https_v2', 'dns_v2', 'alarms_sla'].includes(c.id));
    }
    if (focusMode === 'cpu') {
      return allCards.filter(c => ['system_health', 'core_health', 'app_health', 'alarms_sla'].includes(c.id));
    }
    if (focusMode === 'memory') {
      return allCards.filter(c => ['system_health', 'core_health', 'app_health', 'disk_free'].includes(c.id));
    }
    if (focusMode === 'latency') {
      return allCards.filter(c => ['ping_v2', 'http_v2', 'https_v2', 'dns_v2', 'alarms_sla'].includes(c.id));
    }
    return allCards;
  }, [liveSummary, targetDeviceId, latestRow, focusMode]);

  const bgPanel = isDark ? '#0f172a' : '#ffffff';
  const bgSubtle = isDark ? '#1e293b' : '#f8fafc';
  const borderCol = isDark ? '#475569' : '#cbd5e1';
  const textPrimary = isDark ? '#f8fafc' : '#0f172a';
  const textMuted = isDark ? '#cbd5e1' : '#475569';
  const gridCol = isDark ? '#334155' : '#e2e8f0';

  return (
    <div
      style={{
        background: bgPanel,
        border: `1px solid ${borderCol}`,
        borderRadius: '10px',
        overflow: 'hidden',
        boxShadow: isDark ? '0 4px 20px rgba(0,0,0,0.35)' : '0 2px 10px rgba(15,23,42,0.06)',
      }}
    >
      {/* Top Bar: Group / Machine Selector + 7 Timeframe Tabs */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          padding: '0 14px',
          background: bgSubtle,
          borderBottom: `1px solid ${borderCol}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingRight: '10px', borderRight: `1px solid ${borderCol}` }}>
            <Activity size={14} color="#0284c7" />
            <span style={{ fontSize: '0.80rem', fontWeight: 700, color: textPrimary }}>
              Real Multi-Sensor Graphs
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Server size={13} color={textMuted} />
            <select
              value={targetDeviceId === 'all' ? 'all' : String(targetDeviceId)}
              onChange={(e) => {
                const v = e.target.value;
                setTargetDeviceId(v === 'all' ? 'all' : Number(v));
              }}
              style={{
                padding: '3px 7px',
                fontSize: '0.73rem',
                fontWeight: 600,
                borderRadius: '5px',
                border: `1px solid ${borderCol}`,
                background: bgPanel,
                color: textPrimary,
                cursor: 'pointer',
              }}
            >
              <option value="all">Group Root (All {devices.length} Nodes)</option>
              {devices.map(d => (
                <option key={d.id} value={String(d.id)}>
                  {d.hostname || d.ip_address} ({d.ip_address}) {d.status ? '● UP' : '● DOWN'}
                </option>
              ))}
            </select>
          </div>

          {TIME_RANGE_OPTIONS.map(tab => {
            const active = range === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setRange(tab.id)}
                style={{
                  padding: '8px 8px',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: active ? '2px solid #0284c7' : '2px solid transparent',
                  color: active ? (isDark ? '#38bdf8' : '#0284c7') : textMuted,
                  fontWeight: active ? 700 : 500,
                  fontSize: '0.74rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '5px 0' }}>
          <span
            title="Actual PostgreSQL aggregation bucket resolution"
            style={{
              fontSize: '0.66rem',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '4px',
              background: isDark ? 'rgba(56, 189, 248, 0.14)' : '#e0f2fe',
              color: isDark ? '#38bdf8' : '#0369a1',
              border: `1px solid ${isDark ? 'rgba(56, 189, 248, 0.35)' : '#bae6fd'}`,
              letterSpacing: '0.03em',
            }}
          >
            {resolutionLabel.toUpperCase()}
          </span>
          <button
            onClick={() => setAutoRefresh(v => !v)}
            title="Toggle 30-second live auto-refresh"
            style={{
              padding: '3px 8px',
              fontSize: '0.68rem',
              fontWeight: 700,
              borderRadius: '5px',
              border: `1px solid ${autoRefresh ? '#16a34a' : borderCol}`,
              background: autoRefresh ? 'rgba(22,163,74,0.12)' : 'transparent',
              color: autoRefresh ? '#16a34a' : textMuted,
              cursor: 'pointer',
            }}
          >
            {loadingReal ? 'Updating...' : autoRefresh ? `● Live 30s (${timeSeriesData.length} pts)` : `○ Paused (${timeSeriesData.length} pts)`}
          </button>
          {activeDevice && onSelectDevice && (
            <button
              onClick={() => onSelectDevice(activeDevice)}
              style={{
                padding: '3px 8px',
                fontSize: '0.70rem',
                fontWeight: 600,
                background: '#0284c7',
                border: 'none',
                color: '#ffffff',
                borderRadius: '5px',
                cursor: 'pointer',
              }}
            >
              Inspect Machine
            </button>
          )}
          <button
            disabled={exportingPdf}
            onClick={async () => {
              setExportingPdf(true);
              try {
                await exportVisualChartsToPDF(
                  chartsCaptureRef.current,
                  `tantranms_charts_report_${activeDevice?.hostname || 'group'}_${range}`,
                  {
                    title: activeDevice
                      ? `TantraNMS Server Telemetry & Sensor Report — ${activeDevice.hostname} (${activeDevice.ip_address})`
                      : `TantraNMS Group Root Telemetry & Sensor Report (${devices.length} Nodes)`,
                    subtitle: `Timeframe: ${range.toUpperCase()}`,
                    isDark,
                    details: activeDevice ? [
                      { label: 'Hostname', value: activeDevice.hostname || '-' },
                      { label: 'IP Address', value: activeDevice.ip_address || '-' },
                      { label: 'OS / Platform', value: activeDevice.os || '-' },
                      { label: 'Hardware / Vendor', value: activeDevice.hardware || activeDevice.vendor || '-' },
                      { label: 'Status', value: activeDevice.status ? 'ONLINE (UP)' : 'OFFLINE (DOWN)' },
                      { label: 'Avg Ping Latency', value: `${averagesRow.pingMs} ms` },
                      { label: 'Avg CPU / RAM', value: `${averagesRow.cpuPct}% / ${averagesRow.memPct}%` },
                      { label: 'Disk / Uptime SLA', value: `${averagesRow.diskPct}% / ${averagesRow.uptimePct}%` },
                    ] : [
                      { label: 'Scope', value: `Group Root (${devices.length} Devices)` },
                      { label: 'Online / Offline', value: `${devices.length - liveSummary.downCount} / ${liveSummary.downCount}` },
                      { label: 'Avg CPU / RAM', value: `${liveSummary.avgCpu}% / ${liveSummary.avgMem}%` },
                      { label: 'Active Alarms', value: `${liveSummary.activeAlarms}` },
                    ],
                  }
                );
              } finally {
                setExportingPdf(false);
              }
            }}
            title="Download full server details & all visual charts as PDF"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 8px',
              fontSize: '0.70rem',
              fontWeight: 700,
              background: '#dc2626',
              border: 'none',
              color: '#ffffff',
              borderRadius: '5px',
              cursor: exportingPdf ? 'wait' : 'pointer',
              opacity: exportingPdf ? 0.7 : 1,
            }}
          >
            <FileText size={11} />
            <span>{exportingPdf ? 'Generating...' : 'PDF'}</span>
          </button>
          <button
            onClick={() => exportToCSV(timeSeriesData, `tantranms_real_telemetry_${activeDevice?.hostname || 'group'}_${range}`)}
            title="Download telemetry CSV"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 8px',
              fontSize: '0.70rem',
              fontWeight: 600,
              background: isDark ? 'rgba(56,189,248,0.12)' : '#ffffff',
              border: `1px solid ${borderCol}`,
              color: isDark ? '#38bdf8' : '#334155',
              borderRadius: '5px',
              cursor: 'pointer',
            }}
          >
            <Download size={11} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Visual Charts & Sensor Cards Capture Container for PDF */}
      <div ref={chartsCaptureRef}>
      {/* Master Multi-Axis Time-Series Graph */}
      <div data-pdf-master="true" style={{ padding: '12px 16px 10px 16px', borderBottom: `1px solid ${borderCol}` }}>
        <div style={{ width: '100%', height: '220px' }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={timeSeriesData} margin={{ top: 14, right: 20, left: 4, bottom: 6 }}>
              <CartesianGrid stroke={gridCol} strokeDasharray="3 3" />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: textMuted }} minTickGap={28} axisLine={{ stroke: borderCol }} />
              <YAxis yAxisId="left" domain={[0, 'auto']} tick={{ fontSize: 10, fill: textMuted }} axisLine={{ stroke: borderCol }} />
              <YAxis yAxisId="right" orientation="right" domain={[0, 'dataMax + 2']} tick={{ fontSize: 10, fill: '#dc2626' }} axisLine={{ stroke: '#dc2626' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#0f172a' : '#ffffff',
                  border: `1px solid ${borderCol}`,
                  borderRadius: '6px',
                  fontSize: '0.74rem',
                  color: textPrimary,
                }}
              />
              {masterEnabled.alarms && <Line yAxisId="right" type="stepAfter" dataKey="alarms" name="Alarms (#)" stroke="#dc2626" strokeWidth={1.6} dot={false} isAnimationActive={false} />}
              {masterEnabled.pingMs && <Line yAxisId="left" type="monotone" dataKey="pingMs" name="Ping Latency (ms)" stroke="#1e3a8a" strokeWidth={1.7} dot={false} isAnimationActive={false} />}
              {masterEnabled.cpuPct && <Line yAxisId="left" type="monotone" dataKey="cpuPct" name="CPU Load (%)" stroke="#0d9488" strokeWidth={1.6} dot={false} isAnimationActive={false} />}
              {masterEnabled.memPct && <Line yAxisId="left" type="monotone" dataKey="memPct" name="Memory Used (%)" stroke="#db2777" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
              {masterEnabled.diskPct && <Line yAxisId="left" type="monotone" dataKey="diskPct" name="Disk Used (%)" stroke="#7c3aed" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
              {masterEnabled.trafficInMbps && <Line yAxisId="left" type="monotone" dataKey="trafficInMbps" name="Traffic In (Mbps)" stroke="#0284c7" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
              {masterEnabled.cpuPct && masterMinMax.maxPoint && (
                <ReferenceDot
                  yAxisId="left"
                  x={masterMinMax.maxPoint.time}
                  y={masterMinMax.maxPoint.cpuPct}
                  r={3.5}
                  fill="#0d9488"
                  stroke="#ffffff"
                  label={{ value: `Max CPU: ${masterMinMax.maxPoint.cpuPct}%`, position: 'top', fill: textPrimary, fontSize: 10, fontWeight: 700 }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Master Legend Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginTop: '6px',
            paddingTop: '6px',
            borderTop: `1px dashed ${gridCol}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
            {MASTER_CHANNELS.map(ch => {
              const checked = masterEnabled[ch.key];
              return (
                <label
                  key={ch.key}
                  onClick={() => toggleMasterChannel(ch.key)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.73rem', color: checked ? textPrimary : textMuted, cursor: 'pointer', userSelect: 'none' }}
                >
                  <span style={{ width: '11px', height: '11px', borderRadius: '2px', background: checked ? ch.color : 'transparent', border: `2px solid ${ch.color}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                    {checked && <Check size={8} color="#ffffff" strokeWidth={3} />}
                  </span>
                  <span style={{ fontWeight: 600 }}>{ch.label}</span>
                  <span style={{ color: textMuted, fontSize: '0.68rem' }}>({ch.unit})</span>
                </label>
              );
            })}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.72rem' }}>
            <button onClick={() => toggleAllMaster(true)} style={{ background: 'none', border: 'none', color: '#0284c7', fontWeight: 600, cursor: 'pointer', padding: 0 }}>Show all</button>
            <button onClick={() => toggleAllMaster(false)} style={{ background: 'none', border: 'none', color: '#0284c7', fontWeight: 600, cursor: 'pointer', padding: 0 }}>Hide all</button>
          </div>
        </div>
      </div>

      {/* Multi-Column Full-Fledged Sensor Cards Grid (12 Real Sensors + Physical Port Cards) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(235px, 1fr))',
          gap: '10px',
          padding: '12px 14px',
          background: bgSubtle,
        }}
      >
        {sensorCards.map(card => {
          const stripeColor = card.status === 'down' ? '#dc2626' : card.status === 'warning' ? '#eab308' : '#84cc16';

          return (
            <div
              key={card.id}
              data-pdf-card="true"
              onClick={() => activeDevice && onSelectDevice && onSelectDevice(activeDevice)}
              style={{
                background: bgPanel,
                border: `1px solid ${borderCol}`,
                borderLeft: `5px solid ${stripeColor}`,
                borderRadius: '4px',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                cursor: onSelectDevice ? 'pointer' : 'default',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 9px 3px 9px' }}>
                <span style={{ width: '15px', height: '15px', borderRadius: '2px', background: stripeColor, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {card.status === 'down' ? <XCircle size={10} color="#fff" /> : card.status === 'warning' ? <AlertTriangle size={10} color="#fff" /> : <Check size={10} color="#fff" strokeWidth={3} />}
                </span>
                <span style={{ fontSize: '0.76rem', fontWeight: 700, color: textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {card.title}
                </span>
              </div>

              <div style={{ width: '100%', height: '122px', padding: '2px 4px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={timeSeriesData} margin={{ top: 6, right: 8, left: -18, bottom: 2 }}>
                    <CartesianGrid stroke={gridCol} strokeDasharray="2 2" />
                    <XAxis dataKey="time" tick={{ fontSize: 8.5, fill: textMuted }} minTickGap={34} axisLine={{ stroke: borderCol }} />
                    <YAxis domain={[0, 'auto']} tick={{ fontSize: 8.5, fill: textMuted }} axisLine={{ stroke: borderCol }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        border: `1px solid ${borderCol}`,
                        borderRadius: '5px',
                        fontSize: '0.68rem',
                        color: textPrimary,
                      }}
                    />
                    {card.channels.map(ch =>
                      !disabledChannels[`${card.id}:${ch.key}`] ? (
                        <Line key={ch.key} type="monotone" dataKey={ch.key} name={`${ch.label} (${ch.unit})`} stroke={ch.color} strokeWidth={1.4} dot={false} isAnimationActive={false} />
                      ) : null
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div
                onClick={e => e.stopPropagation()}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '4px 6px',
                  padding: '6px 8px 8px 8px',
                  borderTop: `1px solid ${gridCol}`,
                  background: isDark ? 'rgba(15,23,42,0.4)' : '#fafafa',
                }}
              >
                {card.channels.map(ch => {
                  const checked = !disabledChannels[`${card.id}:${ch.key}`];
                  return (
                    <label
                      key={ch.key}
                      onClick={() => toggleCardChannel(card.id, ch.key)}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '3px', fontSize: '0.65rem', color: checked ? textPrimary : textMuted, cursor: 'pointer', userSelect: 'none' }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', minWidth: 0 }}>
                        <span style={{ width: '9px', height: '9px', flexShrink: 0, borderRadius: '2px', background: checked ? ch.color : 'transparent', border: `1.5px solid ${ch.color}` }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.label}</span>
                      </span>
                      <span style={{ color: textMuted, fontSize: '0.60rem', flexShrink: 0 }}>({ch.unit})</span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Physical SNMP Port / Interface Cards */}
        {devicePorts.slice(0, 4).map((port: any, idx: number) => {
          const isUp = (port.oper_status || '').toLowerCase() === 'up' || port.status === true;
          const stripeColor = isUp ? '#84cc16' : '#dc2626';
          return (
            <div
              key={port.id || idx}
              data-pdf-card="true"
              style={{
                background: bgPanel,
                border: `1px solid ${borderCol}`,
                borderLeft: `5px solid ${stripeColor}`,
                borderRadius: '4px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '9px',
                gap: '5px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  <span style={{ width: '15px', height: '15px', borderRadius: '2px', background: stripeColor, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {isUp ? <Check size={10} color="#fff" strokeWidth={3} /> : <XCircle size={10} color="#fff" />}
                  </span>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {port.if_name || port.name || `Port ${port.if_index || idx + 1}`}
                  </span>
                </div>
                <span style={{ fontSize: '0.66rem', fontWeight: 700, color: isUp ? '#16a34a' : '#dc2626' }}>
                  {isUp ? 'UP' : 'DOWN'}
                </span>
              </div>
              <div style={{ fontSize: '0.68rem', color: textMuted, display: 'flex', justifyContent: 'space-between' }}>
                <span>Speed: {port.speed_mbps ? `${port.speed_mbps} Mbps` : '1000 Mbps'}</span>
                <span>In/Out: {Number(port.in_bps || 0).toFixed(0)} / {Number(port.out_bps || 0).toFixed(0)} bps</span>
              </div>
            </div>
          );
        })}
      </div>
      </div>

      {/* Bottom Data Summary Table (Just like PRTG's Data Table) */}
      <div style={{ padding: '10px 14px 14px 14px', borderTop: `1px solid ${borderCol}`, background: bgPanel }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: textPrimary, marginBottom: '6px' }}>
          Data
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.70rem', color: textPrimary }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${borderCol}`, color: textMuted, textAlign: 'left' }}>
                <th style={{ padding: '5px 8px' }}>Date Time</th>
                <th style={{ padding: '5px 8px' }}>Ping Latency</th>
                <th style={{ padding: '5px 8px' }}>CPU Load</th>
                <th style={{ padding: '5px 8px' }}>Memory Used</th>
                <th style={{ padding: '5px 8px' }}>Disk Used</th>
                <th style={{ padding: '5px 8px' }}>Traffic In</th>
                <th style={{ padding: '5px 8px' }}>HTTP</th>
                <th style={{ padding: '5px 8px' }}>DNS</th>
                <th style={{ padding: '5px 8px' }}>Alarms</th>
                <th style={{ padding: '5px 8px' }}>Coverage</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: `1px solid ${gridCol}`, fontWeight: 700, background: bgSubtle }}>
                <td style={{ padding: '5px 8px' }}>Averages (of {averagesRow.count} values)</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.pingMs} ms</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.cpuPct} %</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.memPct} %</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.diskPct} %</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.trafficInMbps} Mbps</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.httpMs} ms</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.dnsMs} ms</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.alarms} #</td>
                <td style={{ padding: '5px 8px' }}>{averagesRow.uptimePct} %</td>
              </tr>
              {timeSeriesData.slice(-5).reverse().map((row, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${gridCol}` }}>
                  <td style={{ padding: '4px 8px', color: textMuted }}>{row.rawDate}</td>
                  <td style={{ padding: '4px 8px' }}>{row.pingMs} ms</td>
                  <td style={{ padding: '4px 8px' }}>{row.cpuPct} %</td>
                  <td style={{ padding: '4px 8px' }}>{row.memPct} %</td>
                  <td style={{ padding: '4px 8px' }}>{row.diskPct} %</td>
                  <td style={{ padding: '4px 8px' }}>{row.trafficInMbps} Mbps</td>
                  <td style={{ padding: '4px 8px' }}>{row.httpMs} ms</td>
                  <td style={{ padding: '4px 8px' }}>{row.dnsMs} ms</td>
                  <td style={{ padding: '4px 8px' }}>{row.alarms} #</td>
                  <td style={{ padding: '4px 8px' }}>{row.uptimePct} %</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
