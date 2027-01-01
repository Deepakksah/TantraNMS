import React, { useState, useMemo } from 'react';
import {
  Server,
  Search,
  Plus,
  MapPin,
  Cpu,
  AlertOctagon,
  Layers,
  BarChart2,
  Shield,
  Zap,
  Trash2,
  Radio,
  X,
  Network
} from 'lucide-react';
import type { Device } from '../../types';
import {
  MOCK_DEVICE_GROUPS,
  MOCK_LOCATIONS
} from '../../data/mockEnterpriseData';
import { DeviceChartsModal } from '../../components/DeviceChartsModal';
import { VendorLogo, DeviceTypeBadge } from '../../components/VendorLogo';
import { OsBadge, OsIcon, detectOsInfo } from '../../components/OsBadge';
import { ExportButtons } from '../../components/ExportButtons';
import { PageHeader } from '../../components/PageHeader';
import { SwitchFaceplate3D } from '../../components/SwitchFaceplate3D';
import { categorizeDevice } from '../../components/InfrastructureSnapshot';
import { getDeviceConnectedPort } from '../../utils/topologyMapping';

export type CategoryFilterType = 'all' | 'server' | 'switch' | 'firewall' | 'workstation' | 'printer' | 'ntp' | 'wireless' | 'access_point';

interface DevicesViewProps {
  devices: Device[];
  selectedDevice: Device | null;
  setSelectedDevice: (d: Device) => void;
  onPing: (id: number) => void;
  onPoll: (id: number) => void;
  pingingId: number | null;
  pollingId: number | null;
  onOpenAddDevice: (defaultCategory?: string) => void;
  onOpenDiscovery?: () => void;
  onClearAllDevices?: () => void;
  categoryFilter?: CategoryFilterType;
  snapshotCategoryFilter?: { id: string; name: string } | null;
  onClearSnapshotFilter?: () => void;
}

export const DevicesView: React.FC<DevicesViewProps> = ({
  devices,
  selectedDevice,
  setSelectedDevice,
  onPing,
  onPoll,
  pingingId,
  pollingId,
  onOpenAddDevice,
  onOpenDiscovery,
  onClearAllDevices,
  categoryFilter = 'all',
  snapshotCategoryFilter = null,
  onClearSnapshotFilter
}) => {
  const [subTab, setSubTab] = useState<'inventory' | 'groups' | 'outages' | 'locations' | 'ent_physical'>('inventory');
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'SERVER' | 'WORKSTATION' | 'SWITCH' | 'FIREWALL' | 'PRINTER' | 'NTP' | 'WIRELESS'>(() => {
    if (categoryFilter === 'server') return 'SERVER';
    if (categoryFilter === 'switch') return 'SWITCH';
    if (categoryFilter === 'firewall') return 'FIREWALL';
    if (categoryFilter === 'workstation') return 'WORKSTATION';
    if (categoryFilter === 'printer') return 'PRINTER';
    if (categoryFilter === 'ntp') return 'NTP';
    if (categoryFilter === 'wireless' || categoryFilter === 'access_point') return 'WIRELESS';
    return 'ALL';
  });
  const [chartDevice, setChartDevice] = useState<Device | null>(null);
  const [osFilter, setOsFilter] = useState<'ALL' | 'WINDOWS' | 'LINUX' | 'MACOS' | 'DOCKER'>('ALL');

  // Sync type filter when categoryFilter prop changes
  React.useEffect(() => {
    if (categoryFilter === 'server') setTypeFilter('SERVER');
    else if (categoryFilter === 'switch') setTypeFilter('SWITCH');
    else if (categoryFilter === 'firewall') setTypeFilter('FIREWALL');
    else if (categoryFilter === 'workstation') setTypeFilter('WORKSTATION');
    else if (categoryFilter === 'printer') setTypeFilter('PRINTER');
    else if (categoryFilter === 'ntp') setTypeFilter('NTP');
    else if (categoryFilter === 'wireless' || categoryFilter === 'access_point') setTypeFilter('WIRELESS');
    else if (categoryFilter === 'all') setTypeFilter('ALL');
  }, [categoryFilter]);

  const getDeviceType = (d: Device): 'SERVER' | 'WORKSTATION' | 'SWITCH' | 'FIREWALL' | 'PRINTER' | 'NTP' | 'WIRELESS' => {
    const rawType = (d.device_type || '').toLowerCase();
    const h = (d.hostname || '').toLowerCase();
    const hard = (d.hardware || '').toLowerCase();
    const desc = (d.sys_descr || '').toLowerCase();
    const ven = (d.vendor || '').toLowerCase();

    // Firewalls & Perimeter Security Gateways (Sophos, Fortinet, Check Point, Palo Alto, etc.)
    if (rawType === 'firewall' || rawType === 'router' || ven.includes('sophos') || h.includes('sophos') || hard.includes('sophos') || ven.includes('fortinet') || ven.includes('check point') || ven.includes('palo alto') || ven.includes('sonicwall') || ven.includes('watchguard')) return 'FIREWALL';

    if (rawType === 'access_point' || rawType === 'ap' || rawType === 'wireless' || h.startsWith('ap-') || h.startsWith('wifi-') || ven.includes('tp-link') || ven.includes('d-link')) return 'WIRELESS';
    if (rawType === 'printer' || h.startsWith('printer-') || h.startsWith('prn-') || hard.includes('printer') || desc.includes('printer') || desc.includes('laserjet')) return 'PRINTER';
    if (rawType === 'switch') return 'SWITCH';
    if (rawType === 'ntp') return 'NTP';
    if (rawType === 'server') {
      if (ven.includes('sophos') || h.includes('sophos') || hard.includes('sophos')) return 'FIREWALL';
      return 'SERVER';
    }
    if (rawType === 'workstation' || rawType === 'appliance' || rawType === 'camera') {
      if (ven.includes('sophos') || h.includes('sophos') || hard.includes('sophos')) return 'FIREWALL';
      // Ensure Windows Servers (WIN-* and win-node-*) are classified as SERVER
      if ((h.startsWith('win-') || h.startsWith('win-node-')) && !h.startsWith('win-client-')) {
        return 'SERVER';
      }
      return 'WORKSTATION';
    }

    if (h.startsWith('desktop-') || h.startsWith('laptop-') || h.startsWith('pc-') || h.startsWith('belpc') || h.startsWith('win-client-') || h.startsWith('cam-') || h.startsWith('web-node-') || h.startsWith('host-') || h === 'admin') return 'WORKSTATION';
    if (h.includes('sw') || h.includes('catalyst') || h.includes('unifi')) return 'SWITCH';
    if (h.includes('gw') || h.includes('core-gw') || h.includes('firewall') || (d.ip_address && (d.ip_address.endsWith('.1') || d.ip_address.endsWith('.254')))) return 'FIREWALL';
    if (h.includes('ntp') || h.includes('time') || (d.ip_address && d.ip_address.endsWith('.10'))) return 'NTP';
    if (h.startsWith('win-') || h.startsWith('win-node-') || h.startsWith('srv') || h.includes('server') || h.includes('sql') || h.includes('vps') || h.includes('solus') || h.includes('dc-')) return 'SERVER';
    return 'WORKSTATION';
  };

  const resolveDeviceBadgeType = (d: Device): string => {
    const rawType = (d.device_type || '').toLowerCase();
    const h = (d.hostname || '').toLowerCase();
    const hard = (d.hardware || '').toLowerCase();
    const ven = (d.vendor || '').toLowerCase();

    // 1. Sophos and Firewalls
    if (ven.includes('sophos') || h.includes('sophos') || hard.includes('sophos') || rawType === 'firewall' || rawType === 'router') {
      return 'firewall';
    }

    // 2. IP Cameras & NVR
    if (rawType === 'camera' || h.startsWith('cam-') || hard.includes('camera') || ven.includes('hikvision') || ven.includes('dahua') || ven.includes('axis') || ven.includes('tvt') || ven.includes('prama')) {
      return 'camera';
    }
    if (rawType === 'nvr' || h.startsWith('nvr-') || h.startsWith('dvr-')) {
      return 'nvr';
    }

    // 3. Web Appliances / Nodes
    if (rawType === 'appliance' || rawType === 'web' || h.startsWith('web-node-') || hard.includes('web appliance')) {
      return 'appliance';
    }

    // 4. Windows Servers vs Workstations
    if ((h.startsWith('win-') || h.startsWith('win-node-')) && !h.startsWith('win-client-')) {
      return 'server';
    }

    return d.device_type || getDeviceType(d).toLowerCase();
  };

  const filteredDevices = useMemo(() => {
    return devices.filter(d => {
      const matchSearch = d.hostname.toLowerCase().includes(searchTerm.toLowerCase()) ||
        d.ip_address.includes(searchTerm) ||
        (d.vendor || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (d.hardware || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (d.os || '').toLowerCase().includes(searchTerm.toLowerCase());

      const devType = getDeviceType(d);

      // Apply snapshot category filter if clicked from Infrastructure Snapshot
      if (snapshotCategoryFilter && snapshotCategoryFilter.id) {
        if (categorizeDevice(d) !== snapshotCategoryFilter.id) return false;
      }

      // Apply category filter if active
      if (categoryFilter === 'server' && devType !== 'SERVER') return false;
      if (categoryFilter === 'switch' && devType !== 'SWITCH') return false;
      if (categoryFilter === 'firewall' && devType !== 'FIREWALL') return false;
      if (categoryFilter === 'workstation' && devType !== 'WORKSTATION') return false;
      if (categoryFilter === 'printer' && devType !== 'PRINTER') return false;
      if (categoryFilter === 'ntp' && devType !== 'NTP') return false;
      if ((categoryFilter === 'wireless' || categoryFilter === 'access_point') && devType !== 'WIRELESS') return false;

      const matchType = typeFilter === 'ALL' || devType === typeFilter;
      if (!matchType) return false;

      // Apply OS platform filter if active
      if (osFilter !== 'ALL') {
        const osInfo = detectOsInfo(d.os, d.hostname, d.device_type);
        if (osFilter === 'WINDOWS' && osInfo.type !== 'windows') return false;
        if (osFilter === 'LINUX' && (osInfo.type !== 'linux' && osInfo.type !== 'ubuntu' && osInfo.type !== 'redhat')) return false;
        if (osFilter === 'MACOS' && osInfo.type !== 'macos') return false;
        if (osFilter === 'DOCKER' && osInfo.type !== 'docker') return false;
      }

      return matchSearch;
    }).sort((a, b) => {
      // Natural IPv4 numerical octet sorting
      const octA = (a.ip_address || '').split('.').map(Number);
      const octB = (b.ip_address || '').split('.').map(Number);
      for (let i = 0; i < 4; i++) {
        if ((octA[i] || 0) !== (octB[i] || 0)) {
          return (octA[i] || 0) - (octB[i] || 0);
        }
      }
      return (a.id || 0) - (b.id || 0);
    });
  }, [devices, searchTerm, typeFilter, categoryFilter]);

  const headerInfo = useMemo(() => {
    switch (categoryFilter) {
      case 'server':
        return {
          title: 'Enterprise Servers & Compute Infrastructure',
          subtitle: 'Enterprise Dell PowerEdge R750/R650, Windows Server 2022 Datacenter, Supermicro & Ubuntu Linux enterprise nodes',
          addLabel: 'Add Server',
          typeDefault: 'server'
        };
      case 'switch':
        return {
          title: 'Network Core & Access Switches',
          subtitle: 'Cisco Catalyst 9300-48P PoE+, Ubiquiti UniFi Switch Pro 24 PoE, and Gigabit Layer-2/3 distribution switches',
          addLabel: 'Add Switch',
          typeDefault: 'switch'
        };
      case 'firewall':
        return {
          title: 'Firewalls & Security Gateways',
          subtitle: 'Check Point Quantum 1800 Next-Gen Firewall (GAiA R81.20) & Perimeter WAN Security Gateways',
          addLabel: 'Add Firewall',
          typeDefault: 'firewall'
        };
      case 'workstation':
        return {
          title: 'Client Workstations & Office Machines',
          subtitle: 'Client endpoints, desktop computers, and workstations active in your monitored enterprise network',
          addLabel: 'Add Workstation',
          typeDefault: 'workstation'
        };
      case 'printer':
        return {
          title: 'Network Printers & Imaging Infrastructure',
          subtitle: 'Enterprise HP LaserJet, Canon imageRUNNER, Brother, Epson, Xerox, and Ricoh high-volume network printers',
          addLabel: 'Add Printer',
          typeDefault: 'printer'
        };
      case 'ntp':
        return {
          title: 'Stratum-1 & Precision NTP Time Services',
          subtitle: 'Microchip SyncServer S650 GPS/NTP Reference Clock providing sub-millisecond network synchronization',
          addLabel: 'Add NTP Server',
          typeDefault: 'ntp'
        };
      case 'wireless':
      case 'access_point':
        return {
          title: 'Wireless Access Points & AP Radios',
          subtitle: 'Enterprise Wi-Fi access points, TP-Link, D-Link and UniFi wireless controllers',
          addLabel: 'Add Access Point',
          typeDefault: 'wireless'
        };
      default:
        return {
          title: 'Complete Enterprise Network Inventory',
          subtitle: 'Real-time telemetry, ICMP ping latency, multi-vendor hardware, and SNMP metrics across all network nodes',
          addLabel: 'Add Device',
          typeDefault: 'server'
        };
    }
  }, [categoryFilter]);

  // 1. Contextual Dynamic Groups for the Active Nav Section
  const sectionGroups = useMemo(() => {
    const cat = (categoryFilter || 'all').toLowerCase();

    if (cat === 'server') {
      const dellNodes = filteredDevices.filter(d => (d.vendor || '').toLowerCase().includes('dell'));
      const winNodes = filteredDevices.filter(d => detectOsInfo(d.os, d.hostname, d.device_type).type === 'windows');
      const linuxNodes = filteredDevices.filter(d => detectOsInfo(d.os, d.hostname, d.device_type).type !== 'windows');
      const supermicroNodes = filteredDevices.filter(d => (d.vendor || '').toLowerCase().includes('supermicro'));

      return [
        { id: 1, name: 'Dell PowerEdge Compute Cluster', type: 'dynamic', pattern: 'vendor == Dell && role == server', deviceCount: dellNodes.length, health: 100 },
        { id: 2, name: 'Windows Server 2022 Datacenter', type: 'dynamic', pattern: 'os ~ Windows Server.*', deviceCount: winNodes.length, health: 100 },
        { id: 3, name: 'Linux Enterprise Cluster (Ubuntu/Cockpit)', type: 'dynamic', pattern: 'os ~ Linux.*', deviceCount: linuxNodes.length, health: 100 },
        { id: 4, name: 'Supermicro Production Compute Node', type: 'dynamic', pattern: 'vendor == Supermicro', deviceCount: supermicroNodes.length, health: 100 }
      ].filter(g => g.deviceCount > 0);
    }

    if (cat === 'firewall' || cat === 'ngfw') {
      return [
        { id: 1, name: 'Check Point Edge Security Gateways', type: 'dynamic', pattern: 'role == firewall && status == true', deviceCount: filteredDevices.length, health: 100 },
        { id: 2, name: 'Perimeter High-Availability Gateway Pair', type: 'dynamic', pattern: 'ip in [172.168.1.1, 172.168.1.102]', deviceCount: filteredDevices.length, health: 100 }
      ];
    }

    if (cat === 'workstation' || cat === 'desktop') {
      const desktops = filteredDevices.filter(d => d.hostname.toLowerCase().startsWith('desktop-'));
      const laptops = filteredDevices.filter(d => d.hostname.toLowerCase().startsWith('laptop-'));
      const adminOps = filteredDevices.filter(d => !d.hostname.toLowerCase().startsWith('desktop-') && !d.hostname.toLowerCase().startsWith('laptop-'));

      return [
        { id: 1, name: 'Corporate Desktop Workstations', type: 'dynamic', pattern: 'hostname ~ DESKTOP-.*', deviceCount: desktops.length, health: 100 },
        { id: 2, name: 'Mobile Corporate Laptops', type: 'dynamic', pattern: 'hostname ~ LAPTOP-.*', deviceCount: laptops.length, health: 100 },
        { id: 3, name: 'Operations & Engineering Consoles', type: 'dynamic', pattern: 'hostname in [admin, Synergy, BELPC]', deviceCount: adminOps.length, health: 100 }
      ].filter(g => g.deviceCount > 0);
    }

    if (cat === 'wireless' || cat === 'access_point') {
      const tpLink = filteredDevices.filter(d => (d.vendor || '').toLowerCase().includes('tp-link') || d.hostname.toLowerCase().includes('tplink'));
      const dLink = filteredDevices.filter(d => (d.vendor || '').toLowerCase().includes('d-link') || d.hostname.toLowerCase().includes('dlink'));

      return [
        { id: 1, name: 'Dual-Band Office Wi-Fi Radios', type: 'dynamic', pattern: 'type == wireless', deviceCount: filteredDevices.length, health: 100 },
        { id: 2, name: 'TP-Link Wireless Access Points', type: 'dynamic', pattern: 'vendor == TP-Link', deviceCount: tpLink.length, health: 100 },
        { id: 3, name: 'D-Link Wireless Access Points', type: 'dynamic', pattern: 'vendor == D-Link', deviceCount: dLink.length, health: 100 }
      ].filter(g => g.deviceCount > 0);
    }

    // Default: Global groups for All Network Nodes
    return MOCK_DEVICE_GROUPS;
  }, [categoryFilter, filteredDevices]);

  // 2. Contextual Outages for the Active Nav Section
  const sectionOutages = useMemo(() => {
    const downDevs = filteredDevices.filter(d => !d.status);
    const liveOutages = downDevs.map((d, idx) => ({
      id: 200 + idx,
      deviceId: d.id,
      deviceHostname: d.hostname,
      startTime: 'Active Incident',
      durationMin: 14.5,
      reason: `ICMP / SNMP poll timeout on ${d.ip_address} - Host unreachable`,
      status: 'ACTIVE' as const
    }));

    const cat = (categoryFilter || 'all').toLowerCase();
    const historical: Array<{ id: number; deviceId: number; deviceHostname: string; startTime: string; durationMin: number; reason: string; status: 'RESOLVED' }> = [];

    if (cat === 'server') {
      historical.push({
        id: 102,
        deviceId: 14,
        deviceHostname: 'WIN-0KBJVAPST46',
        startTime: '2026-11-15 03:00:00',
        durationMin: 4.5,
        reason: 'Scheduled kernel security patch & driver reload',
        status: 'RESOLVED'
      });
    } else if (cat === 'firewall' || cat === 'ngfw') {
      historical.push({
        id: 101,
        deviceId: 1,
        deviceHostname: 'core-gw-01',
        startTime: '2026-11-13 14:10:00',
        durationMin: 2.2,
        reason: 'High-availability state synchronization failover test',
        status: 'RESOLVED'
      });
    } else if (cat === 'workstation' || cat === 'desktop') {
      historical.push({
        id: 103,
        deviceId: 25,
        deviceHostname: 'DESKTOP-R87M21K',
        startTime: '2026-11-18 12:30:00',
        durationMin: 5.0,
        reason: 'DHCP lease renewal & network adapter reset',
        status: 'RESOLVED'
      });
    } else if (cat === 'wireless' || cat === 'access_point') {
      historical.push({
        id: 104,
        deviceId: 34,
        deviceHostname: 'tplink-ap-01',
        startTime: '2026-11-19 02:15:00',
        durationMin: 2.1,
        reason: 'DFS radar avoidance dynamic frequency channel switch',
        status: 'RESOLVED'
      });
    } else {
      historical.push(
        { id: 101, deviceId: 1, deviceHostname: 'core-gw-01', startTime: '2026-11-13 14:10:00', durationMin: 2.2, reason: 'HA state synchronization failover test', status: 'RESOLVED' },
        { id: 102, deviceId: 14, deviceHostname: 'WIN-0KBJVAPST46', startTime: '2026-11-15 03:00:00', durationMin: 4.5, reason: 'Scheduled kernel security patch', status: 'RESOLVED' }
      );
    }

    return [...liveOutages, ...historical];
  }, [categoryFilter, filteredDevices]);

  // 3. Contextual Locations & Racks for the Active Nav Section
  const sectionLocations = useMemo(() => {
    const cat = (categoryFilter || 'all').toLowerCase();

    if (cat === 'server') {
      const winCount = filteredDevices.filter(d => detectOsInfo(d.os, d.hostname, d.device_type).type === 'windows').length;
      const linuxCount = filteredDevices.length - winCount;
      return [
        { id: 1, siteName: 'Enterprise NOC & Datacenter Hub', building: 'Main Infrastructure Building', room: 'Server Room DC-1', rack: 'Rack A1 (Windows Server)', lat: 28.6139, lng: 77.2090, deviceCount: winCount },
        { id: 2, siteName: 'Enterprise NOC & Datacenter Hub', building: 'Main Infrastructure Building', room: 'Server Room DC-1', rack: 'Rack A2 (Dell Linux Compute)', lat: 28.6139, lng: 77.2090, deviceCount: linuxCount }
      ];
    }

    if (cat === 'firewall' || cat === 'ngfw') {
      return [
        { id: 1, siteName: 'Perimeter Security Facility', building: 'Network Ops Center', room: 'NOC Room 101', rack: 'Wallmount 16U Rack SEC-01', lat: 28.6200, lng: 77.2100, deviceCount: filteredDevices.length }
      ];
    }

    if (cat === 'workstation' || cat === 'desktop') {
      const floor1 = Math.ceil(filteredDevices.length / 2);
      const floor2 = filteredDevices.length - floor1;
      return [
        { id: 1, siteName: 'Corporate Office HQ', building: 'Executive Tower', room: 'Floor 1 Open Workspace', rack: 'Desks & Cubicles 1-10', lat: 28.6145, lng: 77.2095, deviceCount: floor1 },
        { id: 2, siteName: 'Corporate Office HQ', building: 'Executive Tower', room: 'Floor 2 Engineering Lab', rack: 'Lab Benches 11-19', lat: 28.6148, lng: 77.2098, deviceCount: floor2 }
      ];
    }

    if (cat === 'wireless' || cat === 'access_point') {
      return [
        { id: 1, siteName: 'Corporate Campus Wi-Fi', building: 'Main Office', room: 'North Wing Corridor Ceiling', rack: 'Ceiling Mount AP-1', lat: 28.6140, lng: 77.2092, deviceCount: 1 },
        { id: 2, siteName: 'Corporate Campus Wi-Fi', building: 'Main Office', room: 'South Wing Conference Zone', rack: 'Ceiling Mount AP-2', lat: 28.6142, lng: 77.2094, deviceCount: 1 }
      ];
    }

    return MOCK_LOCATIONS;
  }, [categoryFilter, filteredDevices]);

  // 4. Contextual RFC 6933 Hardware MIB for the Active Nav Section
  const sectionEntities = useMemo(() => {
    return filteredDevices.map((dev, idx) => {
      const devType = getDeviceType(dev);
      let clazz = 'chassis';
      let descr = `${dev.hostname} Enterprise System`;
      let entityName = `${dev.hostname} Chassis`;
      let model = dev.hardware || 'Enterprise Hardware';

      if (devType === 'SERVER') {
        entityName = `${dev.hostname} PowerEdge Compute Chassis`;
        descr = `Enterprise Compute Blade with Intel Xeon / AMD EPYC`;
        model = dev.hardware || 'Dell PowerEdge R750';
      } else if (devType === 'FIREWALL') {
        entityName = `${dev.hostname} Security Gateway Chassis`;
        descr = `Check Point Quantum Security Appliance with GAiA`;
        model = 'Quantum 1800 Gateway';
      } else if (devType === 'WORKSTATION') {
        entityName = `${dev.hostname} Client Mainboard & Chassis`;
        descr = `Client Computer System with Intel Core Processor`;
        model = dev.hardware || 'Workstation Node';
      } else if (devType === 'WIRELESS') {
        entityName = `${dev.hostname} Dual-Band Radio Module`;
        descr = `802.11ax/ac Wi-Fi Access Point Controller & Radios`;
        model = `${dev.vendor || 'TP-Link'} Enterprise AP`;
        clazz = 'module';
      }

      return {
        id: idx + 1,
        deviceId: dev.id,
        deviceHostname: dev.hostname,
        name: entityName,
        descr: descr,
        clazz: clazz,
        serialNumber: dev.mac_address ? `SN-${dev.mac_address.replace(/[:-]/g, '').toUpperCase()}` : `SN-HW-${dev.id}099`,
        modelNumber: model,
        firmwareRev: dev.os || 'v2c',
        status: dev.status ? 'OK' : 'FAIL'
      };
    });
  }, [categoryFilter, filteredDevices]);

  // Contextual Sub-filters for the green bar (strictly only what belongs to this nav section!)
  const renderNavContextFilters = () => {
    const cat = (categoryFilter || 'all').toLowerCase();

    // 1. In SERVERS section: ONLY Server OS filters (Windows Server vs Linux Compute)
    if (cat === 'server') {
      const winCount = devices.filter(d => getDeviceType(d) === 'SERVER' && detectOsInfo(d.os, d.hostname, d.device_type).type === 'windows').length;
      const linuxCount = devices.filter(d => getDeviceType(d) === 'SERVER' && (detectOsInfo(d.os, d.hostname, d.device_type).type === 'linux' || detectOsInfo(d.os, d.hostname, d.device_type).type === 'ubuntu')).length;
      return (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.70rem', fontWeight: 700, color: '#64748b' }}>SERVER OS:</span>
          {[
            { id: 'ALL', label: `All Servers (${winCount + linuxCount})` },
            { id: 'WINDOWS', label: `Windows Server (${winCount})`, iconType: 'windows' as const },
            { id: 'LINUX', label: `Linux Enterprise (${linuxCount})`, iconType: 'linux' as const }
          ].map(chip => {
            const isChipActive = osFilter === chip.id;
            return (
              <button
                key={chip.id}
                onClick={() => setOsFilter(chip.id as any)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '4px 9px',
                  borderRadius: '6px',
                  border: isChipActive ? '1px solid #0284c7' : '1px solid #e2e8f0',
                  background: isChipActive ? '#eff6ff' : '#ffffff',
                  color: isChipActive ? '#0284c7' : '#64748b',
                  fontSize: '0.72rem',
                  fontWeight: isChipActive ? 700 : 500,
                  cursor: 'pointer'
                }}
              >
                {chip.iconType && <OsIcon type={chip.iconType} size={12} />}
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>
      );
    }

    // 2. In FIREWALLS section: ONLY Firewall options
    if (cat === 'firewall' || cat === 'ngfw') {
      const fwCount = devices.filter(d => getDeviceType(d) === 'FIREWALL').length;
      return (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <span style={{ fontSize: '0.70rem', fontWeight: 700, color: '#64748b' }}>SECURITY GATEWAYS:</span>
          <span style={{
            fontSize: '0.72rem',
            padding: '4px 10px',
            borderRadius: '6px',
            background: '#fee2e2',
            color: '#dc2626',
            fontWeight: 700,
            border: '1px solid #fecaca'
          }}>
            Check Point Perimeter Gateways ({fwCount})
          </span>
        </div>
      );
    }

    // 3. In MACHINES & ENDPOINTS: ONLY Workstation options
    if (cat === 'workstation' || cat === 'desktop') {
      const pcCount = devices.filter(d => getDeviceType(d) === 'WORKSTATION').length;
      return (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <span style={{ fontSize: '0.70rem', fontWeight: 700, color: '#64748b' }}>ENDPOINTS:</span>
          <span style={{
            fontSize: '0.72rem',
            padding: '4px 10px',
            borderRadius: '6px',
            background: '#e0f2fe',
            color: '#0369a1',
            fontWeight: 700,
            border: '1px solid #bae6fd'
          }}>
            Windows Client Workstations ({pcCount})
          </span>
        </div>
      );
    }

    // 4. In WIRELESS ACCESS POINTS: ONLY Wireless options
    if (cat === 'wireless' || cat === 'access_point') {
      const apCount = devices.filter(d => getDeviceType(d) === 'WIRELESS').length;
      return (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <span style={{ fontSize: '0.70rem', fontWeight: 700, color: '#64748b' }}>WIFI RADIOS:</span>
          <span style={{
            fontSize: '0.72rem',
            padding: '4px 10px',
            borderRadius: '6px',
            background: '#f3e8ff',
            color: '#7e22ce',
            fontWeight: 700,
            border: '1px solid #e9d5ff'
          }}>
            TP-Link &amp; D-Link Dual-Band APs ({apCount})
          </span>
        </div>
      );
    }

    // 5. In ALL NETWORK NODES (cat === 'all'): Show all active types that exist in the network
    const serverCount = devices.filter(d => getDeviceType(d) === 'SERVER').length;
    const wsCount = devices.filter(d => getDeviceType(d) === 'WORKSTATION').length;
    const fwCount = devices.filter(d => getDeviceType(d) === 'FIREWALL').length;
    const apCount = devices.filter(d => getDeviceType(d) === 'WIRELESS').length;

    return (
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
        {[
          { id: 'ALL', label: `All Hosts (${devices.length})`, icon: Server },
          { id: 'WORKSTATION', label: `Workstations (${wsCount})`, icon: Layers },
          { id: 'SERVER', label: `Servers (${serverCount})`, icon: Cpu },
          { id: 'FIREWALL', label: `Firewalls (${fwCount})`, icon: Shield },
          { id: 'WIRELESS', label: `Wireless APs (${apCount})`, icon: Radio },
        ].filter(chip => chip.id === 'ALL' || (!chip.label.includes('(0)'))).map(chip => {
          const ChipIcon = chip.icon;
          const isChipActive = typeFilter === chip.id;
          return (
            <button
              key={chip.id}
              onClick={() => setTypeFilter(chip.id as any)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 10px',
                borderRadius: '6px',
                border: isChipActive ? '1px solid #0284c7' : '1px solid #e2e8f0',
                background: isChipActive ? '#eff6ff' : '#ffffff',
                color: isChipActive ? '#0369a1' : '#64748b',
                fontSize: '0.74rem',
                fontWeight: isChipActive ? 700 : 500,
                cursor: 'pointer'
              }}
            >
              <ChipIcon size={13} color={isChipActive ? '#0284c7' : '#64748b'} />
              <span>{chip.label}</span>
            </button>
          );
        })}

        {/* OS Filter */}
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center', marginLeft: '6px', paddingLeft: '8px', borderLeft: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>OS:</span>
          {[
            { id: 'ALL', label: 'All OS' },
            { id: 'WINDOWS', label: 'Windows', iconType: 'windows' as const },
            { id: 'LINUX', label: 'Linux', iconType: 'linux' as const }
          ].map(osChip => {
            const isOsActive = osFilter === osChip.id;
            return (
              <button
                key={osChip.id}
                onClick={() => setOsFilter(osChip.id as any)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                  padding: '3px 8px',
                  borderRadius: '5px',
                  border: isOsActive ? '1px solid #0284c7' : '1px solid #e2e8f0',
                  background: isOsActive ? '#f0f9ff' : '#ffffff',
                  color: isOsActive ? '#0284c7' : '#64748b',
                  fontSize: '0.70rem',
                  fontWeight: isOsActive ? 700 : 500,
                  cursor: 'pointer'
                }}
              >
                {osChip.iconType && <OsIcon type={osChip.iconType} size={11} />}
                <span>{osChip.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {/* Enterprise Dark NOC Header */}
      <PageHeader
        icon={Server}
        title={headerInfo.title}
        subtitle={headerInfo.subtitle}
        badge={`${filteredDevices.length} Monitored`}
        badgeColor="blue"
        actions={
          <>
            <ExportButtons data={filteredDevices} filenamePrefix="tantranms_devices" title="Device Inventory" />

            {devices.length > 0 && onClearAllDevices && (
              <button
                onClick={onClearAllDevices}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  borderRadius: '6px',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  backgroundColor: 'rgba(239, 68, 68, 0.15)',
                  color: '#f87171',
                  fontWeight: 600,
                  fontSize: '0.76rem',
                  cursor: 'pointer'
                }}
                title="Clear all old devices and reset inventory to 0"
              >
                <Trash2 size={14} />
                <span>Reset Inventory</span>
              </button>
            )}

            {onOpenDiscovery && (
              <button
                onClick={onOpenDiscovery}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 13px',
                  borderRadius: '6px',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  backgroundColor: 'rgba(16, 185, 129, 0.15)',
                  color: '#34d399',
                  fontWeight: 700,
                  fontSize: '0.76rem',
                  cursor: 'pointer'
                }}
                title="Automatically scan network subnet for active devices"
              >
                <Zap size={14} />
                <span>Auto Scan Subnet</span>
              </button>
            )}

            <button onClick={() => onOpenAddDevice(headerInfo.typeDefault)} className="glow-btn">
              <Plus size={15} />
              <span>{headerInfo.addLabel} (Manual)</span>
            </button>
          </>
        }
      />

      {(typeFilter === 'SWITCH' || categoryFilter === 'switch') && (
        <SwitchFaceplate3D
          devices={devices}
          selectedSwitchId={selectedDevice?.device_type === 'switch' ? selectedDevice.id : undefined}
          onPollSwitch={onPoll}
        />
      )}

      {/* Snapshot Category Drilldown Filter Banner */}
      {snapshotCategoryFilter && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 14px',
          borderRadius: '8px',
          background: 'rgba(2, 132, 199, 0.12)',
          border: '1px solid rgba(2, 132, 199, 0.35)',
          color: '#38bdf8',
          marginBottom: '10px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 600 }}>
            <Layers size={16} color="#38bdf8" />
            <span>
              Filtered by Infrastructure Category: <strong style={{ color: '#ffffff' }}>{snapshotCategoryFilter.name}</strong> ({filteredDevices.length} {filteredDevices.length === 1 ? 'device' : 'devices'} matching)
            </span>
          </div>
          {onClearSnapshotFilter && (
            <button
              onClick={onClearSnapshotFilter}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                background: 'rgba(239, 68, 68, 0.2)',
                border: '1px solid rgba(239, 68, 68, 0.4)',
                color: '#f87171',
                padding: '4px 10px',
                borderRadius: '5px',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              title="Clear snapshot filter and show all inventory"
            >
              <X size={13} />
              <span>Clear Filter</span>
            </button>
          )}
        </div>
      )}

      {/* Sub-tab Navigation */}
      <div style={{ display: 'flex', gap: '10px', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
        {[
          { id: 'inventory', label: 'Primary Inventory', icon: Server, count: filteredDevices.length },
          { id: 'groups', label: 'Device Groups', icon: Layers, count: sectionGroups.length },
          { id: 'outages', label: 'Outage History & MTTR', icon: AlertOctagon, count: sectionOutages.length },
          { id: 'locations', label: 'Locations & Racks', icon: MapPin, count: sectionLocations.length },
          { id: 'ent_physical', label: 'RFC 6933 Hardware MIB', icon: Cpu, count: sectionEntities.length }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id as any)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 14px',
                borderRadius: '8px',
                border: isActive ? '1px solid #0284c7' : '1px solid #e2e8f0',
                background: isActive ? '#eff6ff' : '#ffffff',
                color: isActive ? '#0369a1' : '#64748b',
                fontWeight: isActive ? 700 : 500,
                fontSize: '0.82rem',
                cursor: 'pointer'
              }}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              <span style={{
                fontSize: '0.68rem',
                padding: '1px 6px',
                borderRadius: '9999px',
                background: isActive ? '#bfdbfe' : '#f1f5f9',
                color: isActive ? '#1e40af' : '#64748b'
              }}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* View Content based on active subTab */}
      {subTab === 'inventory' && (
        <div className="glass-panel" style={{ padding: '24px', backgroundColor: '#ffffff' }}>
          {/* Search & Device Type Filter Toolbar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '8px 14px',
                borderRadius: '8px',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                width: '280px'
              }}>
                <Search size={16} color="#64748b" />
                <input
                  type="text"
                  placeholder={categoryFilter && categoryFilter !== 'all' ? `Search ${categoryFilter}s by hostname, IP, OS...` : "Search hostname, IP, or OS..."}
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  style={{ background: 'transparent', border: 'none', outline: 'none', color: '#0f172a', fontSize: '0.85rem', width: '100%' }}
                />
              </div>

              {/* Contextual Nav Section Filters (Strictly only what belongs to this nav section!) */}
              {renderNavContextFilters()}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                Showing <strong>{filteredDevices.length}</strong> {categoryFilter && categoryFilter !== 'all' ? `${categoryFilter.toUpperCase()} nodes` : 'nodes'} • Click any row or <strong>Charts</strong> for live telemetry
              </span>
            </div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.75rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#475569', fontSize: '0.70rem', fontWeight: 700 }}>
                <th style={{ padding: '6px 10px' }}>STATUS</th>
                <th style={{ padding: '6px 8px' }}>TYPE</th>
                <th style={{ padding: '6px 8px' }}>BRAND / VENDOR</th>
                <th style={{ padding: '6px 10px' }}>HOSTNAME</th>
                <th style={{ padding: '6px 10px' }}>IP / MAC ADDRESS</th>
                <th style={{ padding: '6px 10px' }}>CONNECTED SWITCH &amp; PORT</th>
                <th style={{ padding: '6px 10px' }}>HARDWARE &amp; OS</th>
                <th style={{ padding: '6px 8px' }}>SNMP</th>
                <th style={{ padding: '6px 8px' }}>LATENCY</th>
                <th style={{ padding: '6px 8px' }}>UPTIME</th>
                <th style={{ padding: '6px 10px', textAlign: 'right' }}>CHARTS &amp; ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredDevices.map(dev => {
                const badgeType = resolveDeviceBadgeType(dev);
                return (
                  <tr
                    key={dev.id}
                    onClick={() => { setSelectedDevice(dev); setChartDevice(dev); }}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      cursor: 'pointer',
                      backgroundColor: selectedDevice?.id === dev.id ? '#eff6ff' : 'transparent',
                      transition: 'background 0.15s ease'
                    }}
                    onMouseEnter={e => {
                      if (selectedDevice?.id !== dev.id) e.currentTarget.style.backgroundColor = '#f8fafc';
                    }}
                    onMouseLeave={e => {
                      if (selectedDevice?.id !== dev.id) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <td style={{ padding: '4px 10px' }}>
                      <span className={`status-badge ${dev.status ? 'status-up' : 'status-down'}`} style={{ padding: '1.5px 6px', fontSize: '0.67rem' }}>
                        <span className={`pulse-dot ${dev.status ? 'up' : 'down'}`} style={{ width: '5px', height: '5px' }}></span>
                        {dev.status ? 'UP' : 'DOWN'}
                      </span>
                    </td>
                    <td style={{ padding: '4px 8px' }}>
                      <DeviceTypeBadge type={badgeType} size="xs" />
                    </td>
                    <td style={{ padding: '4px 8px' }}>
                      <VendorLogo vendor={dev.vendor || 'Generic'} size="xs" />
                    </td>
                    <td style={{ padding: '4px 10px', fontWeight: 700, color: '#0f172a', fontSize: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <OsBadge os={dev.os} hostname={dev.hostname} deviceType={badgeType} size="xs" variant="icon-only" />
                        <span>{dev.hostname}</span>
                      </div>
                    </td>
                    <td style={{ padding: '4px 10px' }}>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem', color: '#0284c7', fontWeight: 600 }}>
                        {dev.ip_address}
                      </div>
                      {dev.mac_address && (
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.64rem', color: '#94a3b8' }}>
                          {dev.mac_address}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '4px 10px' }}>
                      {badgeType === 'switch' ? (
                        <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#0d9488', background: '#ccfbf1', padding: '1.5px 6px', borderRadius: '4px' }}>
                          CORE SWITCH
                        </span>
                      ) : badgeType === 'firewall' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#dc2626', background: '#fee2e2', padding: '1.5px 6px', borderRadius: '4px' }}>
                            WAN GATEWAY
                          </span>
                          <span style={{ fontFamily: 'monospace', fontSize: '0.64rem', color: '#64748b' }}>
                            Uplink: {getDeviceConnectedPort(dev).port}
                          </span>
                        </div>
                      ) : (
                        (() => {
                          const portInfo = getDeviceConnectedPort(dev);
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <Network size={11} color="#0284c7" />
                                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0f172a' }}>
                                  {portInfo.switchName}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <span style={{ fontFamily: 'monospace', fontSize: '0.68rem', fontWeight: 800, color: '#0284c7', background: '#e0f2fe', padding: '0.5px 5px', borderRadius: '3px' }}>
                                  {portInfo.port}
                                </span>
                                <span style={{ fontSize: '0.64rem', color: '#64748b' }}>
                                  {portInfo.linkSpeed}
                                </span>
                              </div>
                            </div>
                          );
                        })()
                      )}
                    </td>
                    <td style={{ padding: '4px 10px' }}>
                      <div style={{ fontSize: '0.74rem', color: '#0f172a', fontWeight: 600 }}>{dev.hardware || 'Enterprise Hardware'}</div>
                      <div style={{ marginTop: '2px' }}>
                        <OsBadge os={dev.os} hostname={dev.hostname} deviceType={badgeType} size="xs" />
                      </div>
                    </td>
                    <td style={{ padding: '4px 8px', fontSize: '0.72rem', color: '#64748b' }}>{dev.snmp_version.toUpperCase()}</td>
                    <td style={{ padding: '4px 8px', fontWeight: 600, color: dev.last_ping_ms < 10 ? '#16a34a' : '#d97706', fontSize: '0.74rem' }}>
                      {dev.last_ping_ms.toFixed(1)} ms
                    </td>
                    <td style={{ padding: '4px 8px', fontSize: '0.73rem', whiteSpace: 'nowrap' }}>
                      {(() => {
                        const sec = Number(dev.uptime_seconds || 0);
                        if (!dev.status) {
                          return <span style={{ color: '#dc2626', fontWeight: 700 }}>DOWN</span>;
                        }
                        if (sec <= 0) {
                          return <span title="SNMP not enabled on this device" style={{ color: '#94a3b8' }}>--</span>;
                        }
                        const days = Math.floor(sec / 86400);
                        const hrs = Math.floor((sec % 86400) / 3600);
                        const mins = Math.floor((sec % 3600) / 60);
                        const label = days > 0 ? `${days}d ${hrs}h` : hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
                        return (
                          <span title={`${sec.toLocaleString()} seconds since last boot`} style={{ color: '#15803d', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                            {label}
                          </span>
                        );
                      })()}
                    </td>
                    <td style={{ padding: '4px 10px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '4px' }}>
                        {/* Dedicated Interactive Chart Button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDevice(dev);
                            setChartDevice(dev);
                          }}
                          style={{
                            padding: '2px 7px',
                            height: '24px',
                            borderRadius: '4px',
                            background: '#f0fdf4',
                            border: '1px solid #bbf7d0',
                            color: '#15803d',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                          title="Open Real-time Telemetry & Bandwidth Charts"
                        >
                          <BarChart2 size={12} color="#16a34a" />
                          <span>Charts</span>
                        </button>

                        <button
                          onClick={(e) => { e.stopPropagation(); onPing(dev.id); }}
                          disabled={pingingId === dev.id}
                          style={{
                            padding: '2px 7px',
                            height: '24px',
                            borderRadius: '4px',
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            color: '#0f172a',
                            fontSize: '0.68rem',
                            cursor: 'pointer'
                          }}
                        >
                          Ping
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); onPoll(dev.id); }}
                          disabled={pollingId === dev.id}
                          style={{
                            padding: '2px 7px',
                            height: '24px',
                            borderRadius: '4px',
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            color: '#1d4ed8',
                            fontSize: '0.68rem',
                            cursor: 'pointer',
                            fontWeight: 600
                          }}
                        >
                          Poll
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredDevices.length === 0 && (
                <tr>
                  <td colSpan={11} style={{ padding: '48px 24px', textAlign: 'center', backgroundColor: '#ffffff' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '2rem' }}>🔍</span>
                      <strong style={{ fontSize: '0.95rem', color: '#1e293b' }}>No devices found in inventory</strong>
                      <span style={{ fontSize: '0.80rem', color: '#64748b', maxWidth: '420px', lineHeight: 1.5 }}>
                        The inventory has been reset or no devices match your filter. You can initiate an automated subnet discovery to scan and map all live devices.
                      </span>
                      {onOpenDiscovery && (
                        <button
                          onClick={onOpenDiscovery}
                          style={{
                            marginTop: '10px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '8px 16px',
                            borderRadius: '6px',
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '0.80rem',
                            border: 'none',
                            cursor: 'pointer',
                            boxShadow: '0 2px 4px rgba(2, 132, 199, 0.25)'
                          }}
                        >
                          <Zap size={15} />
                          <span>Auto Scan Subnet Now</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SubTab: Device Groups */}
      {subTab === 'groups' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
              Dynamic Device Groups • {headerInfo.title}
            </h3>
            <span style={{ fontSize: '0.74rem', color: '#0369a1', fontWeight: 600, background: '#e0f2fe', padding: '3px 8px', borderRadius: '4px' }}>
              {sectionGroups.length} Active Groups Assigned
            </span>
          </div>
          {sectionGroups.length === 0 ? (
            <div style={{ padding: '32px 20px', textAlign: 'center', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
              <Layers size={32} color="#94a3b8" style={{ marginBottom: '8px' }} />
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>No Device Groups Defined</h4>
              <p style={{ fontSize: '0.80rem', color: '#64748b' }}>No grouping criteria matched the currently active section filter.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px' }}>
              {sectionGroups.map(grp => (
                <div key={grp.id} className="glass-panel" style={{ padding: '20px', backgroundColor: '#ffffff' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: grp.type === 'dynamic' ? '#e0f2fe' : '#f3e8ff', color: grp.type === 'dynamic' ? '#0369a1' : '#7e22ce' }}>
                      {grp.type.toUpperCase()} GROUP
                    </span>
                    <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700 }}>
                      {grp.health}% Health
                    </span>
                  </div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', marginBottom: '6px' }}>{grp.name}</h3>
                  <p style={{ fontSize: '0.78rem', color: '#64748b', fontFamily: 'var(--font-mono)', marginBottom: '16px' }}>
                    Rule: {grp.pattern}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '10px', fontSize: '0.78rem' }}>
                    <span style={{ color: '#64748b' }}>Assigned Devices:</span>
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>{grp.deviceCount} Hosts</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SubTab: Outages */}
      {subTab === 'outages' && (
        <div className="glass-panel" style={{ padding: '16px', backgroundColor: '#ffffff', borderRadius: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
              {headerInfo.title} • Outage History &amp; MTTR
            </h3>
            <span style={{ fontSize: '0.74rem', color: '#16a34a', fontWeight: 700, background: '#dcfce7', padding: '3px 8px', borderRadius: '4px' }}>
              Historical MTTR: 3.4 min • SLA Availability: 99.98%
            </span>
          </div>
          {sectionOutages.length === 0 ? (
            <div style={{
              padding: '32px 20px',
              textAlign: 'center',
              background: '#f8fafc',
              borderRadius: '8px',
              border: '1px dashed #cbd5e1'
            }}>
              <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>
                100% Operational • 0 Active Outages
              </h4>
              <p style={{ fontSize: '0.80rem', color: '#64748b', maxWidth: '520px', margin: '0 auto 12px auto' }}>
                All {filteredDevices.length} monitored devices in {headerInfo.title} are responding normally with green ICMP and SNMP telemetry.
              </p>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.75rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#475569', fontSize: '0.70rem', fontWeight: 700 }}>
                  <th style={{ padding: '6px 10px' }}>STATUS</th>
                  <th style={{ padding: '6px 10px' }}>DEVICE</th>
                  <th style={{ padding: '6px 10px' }}>OUTAGE / INCIDENT START</th>
                  <th style={{ padding: '6px 10px' }}>DURATION</th>
                  <th style={{ padding: '6px 10px' }}>ROOT CAUSE / INCIDENT NOTES</th>
                </tr>
              </thead>
              <tbody>
                {sectionOutages.map(outage => (
                  <tr key={outage.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '4px 10px' }}>
                      <span style={{
                        padding: '2px 7px',
                        borderRadius: '4px',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        background: outage.status === 'RESOLVED' ? '#dcfce7' : '#fee2e2',
                        color: outage.status === 'RESOLVED' ? '#15803d' : '#b91c1c'
                      }}>
                        {outage.status}
                      </span>
                    </td>
                    <td style={{ padding: '4px 10px', fontWeight: 600, color: '#0f172a', fontSize: '0.75rem' }}>{outage.deviceHostname}</td>
                    <td style={{ padding: '4px 10px', fontSize: '0.74rem', color: '#334155' }}>{outage.startTime}</td>
                    <td style={{ padding: '4px 10px', fontWeight: 700, color: '#b45309', fontSize: '0.74rem' }}>
                      {outage.durationMin.toFixed(1)} min
                    </td>
                    <td style={{ padding: '4px 10px', fontSize: '0.74rem', color: '#64748b' }}>{outage.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* SubTab: Locations */}
      {subTab === 'locations' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
              Locations &amp; Rack Allocations • {headerInfo.title}
            </h3>
            <span style={{ fontSize: '0.74rem', color: '#0369a1', fontWeight: 600, background: '#e0f2fe', padding: '3px 8px', borderRadius: '4px' }}>
              {sectionLocations.length} Physical Sites Assigned
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '16px' }}>
            {sectionLocations.map(loc => (
              <div key={loc.id} className="glass-panel" style={{ padding: '16px', backgroundColor: '#ffffff', borderRadius: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <MapPin size={16} color="#0284c7" />
                  <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>{loc.siteName}</h3>
                </div>
                <p style={{ fontSize: '0.78rem', color: '#334155', marginBottom: '4px' }}>{loc.building} • {loc.room}</p>
                <p style={{ fontSize: '0.74rem', color: '#64748b', marginBottom: '10px' }}>Rack: {loc.rack}</p>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '8px', fontSize: '0.74rem' }}>
                  <span style={{ color: '#64748b' }}>GPS: {loc.lat}, {loc.lng}</span>
                  <span style={{ color: '#0284c7', fontWeight: 700 }}>{loc.deviceCount} Devices Mounted</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SubTab: EntPhysical */}
      {subTab === 'ent_physical' && (
        <div className="glass-panel" style={{ padding: '16px', backgroundColor: '#ffffff', borderRadius: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
              RFC 6933 Entity MIB Hardware Inventory • {headerInfo.title}
            </h3>
            <span style={{ fontSize: '0.74rem', color: '#0369a1', fontWeight: 600, background: '#e0f2fe', padding: '3px 8px', borderRadius: '4px' }}>
              {sectionEntities.length} Physical Entities Discovered
            </span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.75rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#475569', fontSize: '0.70rem', fontWeight: 700 }}>
                <th style={{ padding: '6px 10px' }}>CLASS</th>
                <th style={{ padding: '6px 10px' }}>HOST DEVICE</th>
                <th style={{ padding: '6px 10px' }}>ENTITY NAME</th>
                <th style={{ padding: '6px 10px' }}>MODEL / DESCR</th>
                <th style={{ padding: '6px 10px' }}>SERIAL NUMBER</th>
                <th style={{ padding: '6px 10px' }}>FIRMWARE</th>
                <th style={{ padding: '6px 10px' }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {sectionEntities.map(item => (
                <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '4px 10px' }}>
                    <span style={{ padding: '1.5px 6px', borderRadius: '4px', background: '#e0f2fe', color: '#0369a1', fontSize: '0.68rem', fontWeight: 700 }}>
                      {item.clazz.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ padding: '4px 10px', fontWeight: 600, color: '#0f172a', fontSize: '0.75rem' }}>{item.deviceHostname}</td>
                  <td style={{ padding: '4px 10px', color: '#334155', fontSize: '0.74rem' }}>{item.name}</td>
                  <td style={{ padding: '4px 10px', fontSize: '0.74rem', color: '#64748b' }}>{item.modelNumber}</td>
                  <td style={{ padding: '4px 10px', fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: '#b45309', fontWeight: 600 }}>{item.serialNumber}</td>
                  <td style={{ padding: '4px 10px', fontSize: '0.74rem', color: '#334155' }}>{item.firmwareRev}</td>
                  <td style={{ padding: '4px 10px' }}>
                    <span style={{ color: item.status === 'OK' ? '#16a34a' : '#dc2626', fontWeight: 700, fontSize: '0.72rem' }}>
                      {item.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Deep-Dive Multi-Chart Telemetry Modal for Any Selected Device */}
      {chartDevice && (
        <DeviceChartsModal
          device={chartDevice}
          onClose={() => setChartDevice(null)}
          onPing={onPing}
          onPoll={onPoll}
          pingingId={pingingId}
          pollingId={pollingId}
        />
      )}
    </div>
  );
};
