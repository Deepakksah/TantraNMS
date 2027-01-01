package database

import (
	"context"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// EnsureDatabaseCreated connects to the default postgres database if tantranms doesn't exist, and creates it
func EnsureDatabaseCreated(connStr string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Try pinging the target db directly first
	cfg, err := pgxpool.ParseConfig(connStr)
	if err == nil {
		testPool, err := pgxpool.NewWithConfig(ctx, cfg)
		if err == nil {
			if pingErr := testPool.Ping(ctx); pingErr == nil {
				testPool.Close()
				return nil // Database exists and is accessible
			}
			testPool.Close()
		}
	}

	// Derive default postgres connection string
	targetDB := "tantranms"
	maintConnStr := connStr
	if idx := strings.LastIndex(connStr, "/"); idx != -1 {
		rest := connStr[idx+1:]
		qIdx := strings.Index(rest, "?")
		if qIdx != -1 {
			targetDB = rest[:qIdx]
			maintConnStr = connStr[:idx+1] + "postgres" + rest[qIdx:]
		} else {
			targetDB = rest
			maintConnStr = connStr[:idx+1] + "postgres"
		}
	}

	log.Printf("[DB Init] Checking if database %q exists via maintenance connection...", targetDB)
	conn, err := pgx.Connect(ctx, maintConnStr)
	if err != nil {
		return fmt.Errorf("unable to connect to PostgreSQL maintenance database: %w", err)
	}
	defer conn.Close(ctx)

	var exists bool
	checkQuery := "SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = $1)"
	if err := conn.QueryRow(ctx, checkQuery, targetDB).Scan(&exists); err != nil {
		return fmt.Errorf("failed checking database existence: %w", err)
	}

	if !exists {
		log.Printf("[DB Init] Database %q does not exist. Creating now...", targetDB)
		createQuery := fmt.Sprintf("CREATE DATABASE %s", targetDB)
		if _, err := conn.Exec(ctx, createQuery); err != nil {
			return fmt.Errorf("failed to create database %q: %w", targetDB, err)
		}
		log.Printf("[DB Init] Database %q created successfully!", targetDB)
	}

	return nil
}

// RunAutoMigrations creates all required tables and indexes if they do not exist
func RunAutoMigrations() error {
	if Pool == nil {
		return fmt.Errorf("database pool is not initialized")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	schemaSQL := `
	-- 1. Users Table
	CREATE TABLE IF NOT EXISTS users (
		id SERIAL PRIMARY KEY,
		username VARCHAR(100) UNIQUE NOT NULL,
		email VARCHAR(255) UNIQUE NOT NULL,
		password_hash VARCHAR(255) NOT NULL,
		role VARCHAR(50) DEFAULT 'user',
		full_name VARCHAR(150),
		phone VARCHAR(50),
		department VARCHAR(100),
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);

	-- 2. Devices Table
	CREATE TABLE IF NOT EXISTS devices (
		id SERIAL PRIMARY KEY,
		hostname VARCHAR(255) NOT NULL,
		ip_address VARCHAR(64) NOT NULL,
		snmp_version VARCHAR(10) DEFAULT 'v2c',
		snmp_community VARCHAR(100) DEFAULT 'public',
		snmp_port INT DEFAULT 161,
		snmp_user VARCHAR(100),
		snmp_auth_proto VARCHAR(20),
		snmp_auth_pass VARCHAR(255),
		snmp_priv_proto VARCHAR(20),
		snmp_priv_pass VARCHAR(255),
		os VARCHAR(100),
		version VARCHAR(100),
		hardware VARCHAR(255),
		sys_name VARCHAR(255),
		sys_descr TEXT,
		location VARCHAR(255),
		device_type VARCHAR(100) DEFAULT 'server',
		vendor VARCHAR(100) DEFAULT 'Generic',
		mac_address VARCHAR(100),
		status BOOLEAN DEFAULT false,
		last_ping_ms FLOAT DEFAULT 0,
		last_polled_at TIMESTAMP WITH TIME ZONE,
		uptime_seconds BIGINT DEFAULT 0,
		cpu_percent DOUBLE PRECISION,
		memory_percent DOUBLE PRECISION,
		disk_percent DOUBLE PRECISION,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);

	-- Self-healing: Ensure columns exist if table was created in an older migration
	ALTER TABLE devices ADD COLUMN IF NOT EXISTS cpu_percent DOUBLE PRECISION;
	ALTER TABLE devices ADD COLUMN IF NOT EXISTS memory_percent DOUBLE PRECISION;
	ALTER TABLE devices ADD COLUMN IF NOT EXISTS disk_percent DOUBLE PRECISION;

	-- Self-healing: Correct misclassified Sophos firewalls, cameras, and web appliances
	UPDATE devices 
	SET device_type = 'firewall', 
	    hardware = 'Sophos Next-Gen Firewall / Security Gateway', 
	    os = 'Sophos Firewall OS (SFOS)',
	    hostname = CASE WHEN hostname LIKE 'linux-node-%' THEN REPLACE(hostname, 'linux-node-', 'sophos-fw-') ELSE hostname END
	WHERE (LOWER(vendor) LIKE '%sophos%' OR LOWER(hostname) LIKE '%sophos%' OR mac_address LIKE '7c:5a:1c%' OR mac_address LIKE '7c-5a-1c%');

	UPDATE devices 
	SET device_type = 'camera' 
	WHERE (hostname LIKE 'cam-%' OR LOWER(vendor) LIKE '%hikvision%' OR LOWER(vendor) LIKE '%dahua%' OR LOWER(vendor) LIKE '%axis%' OR LOWER(vendor) LIKE '%tvt%' OR LOWER(vendor) LIKE '%prama%') 
	  AND device_type != 'camera';

	UPDATE devices 
	SET device_type = 'appliance' 
	WHERE hostname LIKE 'web-node-%' AND device_type = 'workstation';

	-- 3. Ports Table
	CREATE TABLE IF NOT EXISTS ports (
		id SERIAL PRIMARY KEY,
		device_id INT REFERENCES devices(id) ON DELETE CASCADE,
		if_index INT NOT NULL,
		if_name VARCHAR(255),
		if_descr VARCHAR(255),
		if_alias VARCHAR(255),
		if_type VARCHAR(100),
		if_speed BIGINT DEFAULT 0,
		if_oper_status VARCHAR(20) DEFAULT 'down',
		if_admin_status VARCHAR(20) DEFAULT 'down',
		if_in_octets BIGINT DEFAULT 0,
		if_out_octets BIGINT DEFAULT 0,
		if_in_errors BIGINT DEFAULT 0,
		if_out_errors BIGINT DEFAULT 0,
		if_in_rate_bps BIGINT DEFAULT 0,
		if_out_rate_bps BIGINT DEFAULT 0,
		last_polled_at TIMESTAMP WITH TIME ZONE,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		CONSTRAINT unique_device_port UNIQUE(device_id, if_index)
	);

	-- 4. Sensors Table
	CREATE TABLE IF NOT EXISTS sensors (
		id SERIAL PRIMARY KEY,
		device_id INT REFERENCES devices(id) ON DELETE CASCADE,
		sensor_class VARCHAR(50) NOT NULL,
		sensor_type VARCHAR(100),
		sensor_descr VARCHAR(255),
		sensor_oid VARCHAR(255),
		current_value FLOAT DEFAULT 0,
		unit VARCHAR(20),
		warning_low FLOAT,
		warning_high FLOAT,
		critical_low FLOAT,
		critical_high FLOAT,
		status VARCHAR(20) DEFAULT 'ok',
		last_polled_at TIMESTAMP WITH TIME ZONE,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);

	-- 5. Alerts Table
	CREATE TABLE IF NOT EXISTS alerts (
		id SERIAL PRIMARY KEY,
		device_id INT REFERENCES devices(id) ON DELETE CASCADE,
		severity VARCHAR(20) DEFAULT 'warning',
		message TEXT NOT NULL,
		rule_name VARCHAR(100),
		status VARCHAR(20) DEFAULT 'active',
		fired_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		resolved_at TIMESTAMP WITH TIME ZONE
	);

	-- 6. Partitioned Metrics Table
	CREATE TABLE IF NOT EXISTS device_metrics (
		id BIGSERIAL,
		device_id INT NOT NULL,
		metric_type VARCHAR(50) NOT NULL,
		entity_id INT,
		val_1 FLOAT NOT NULL,
		val_2 FLOAT DEFAULT 0,
		recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
		PRIMARY KEY (id, recorded_at)
	) PARTITION BY RANGE (recorded_at);

	CREATE TABLE IF NOT EXISTS device_metrics_default PARTITION OF device_metrics DEFAULT;

	CREATE INDEX IF NOT EXISTS idx_device_metrics_query 
	ON device_metrics (device_id, metric_type, recorded_at DESC);

	-- 6b. Compact Hourly & Daily Rollup Tables (keeps 1-2+ years fast even after 90d raw purge)
	CREATE TABLE IF NOT EXISTS device_metrics_hourly (
		device_id INT NOT NULL,
		metric_type VARCHAR(50) NOT NULL,
		bucket_time TIMESTAMP WITH TIME ZONE NOT NULL,
		val_1 FLOAT NOT NULL DEFAULT 0,
		val_2 FLOAT NOT NULL DEFAULT 0,
		sample_count INT NOT NULL DEFAULT 1,
		PRIMARY KEY (device_id, metric_type, bucket_time)
	);

	CREATE INDEX IF NOT EXISTS idx_device_metrics_hourly_query
	ON device_metrics_hourly (device_id, metric_type, bucket_time DESC);

	CREATE TABLE IF NOT EXISTS device_metrics_daily (
		device_id INT NOT NULL,
		metric_type VARCHAR(50) NOT NULL,
		bucket_time TIMESTAMP WITH TIME ZONE NOT NULL,
		val_1 FLOAT NOT NULL DEFAULT 0,
		val_2 FLOAT NOT NULL DEFAULT 0,
		sample_count INT NOT NULL DEFAULT 1,
		PRIMARY KEY (device_id, metric_type, bucket_time)
	);

	CREATE INDEX IF NOT EXISTS idx_device_metrics_daily_query
	ON device_metrics_daily (device_id, metric_type, bucket_time DESC);

	-- 7. Personnel & Alert Recipients Table
	CREATE TABLE IF NOT EXISTS alert_recipients (
		id SERIAL PRIMARY KEY,
		name VARCHAR(150) NOT NULL,
		email VARCHAR(255) NOT NULL,
		phone VARCHAR(50) NOT NULL,
		department VARCHAR(100),
		role VARCHAR(100),
		on_call_status VARCHAR(50) DEFAULT 'active',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);

	-- 8. Recipient Device Routing Rules Table
	CREATE TABLE IF NOT EXISTS recipient_device_rules (
		id SERIAL PRIMARY KEY,
		recipient_id INT REFERENCES alert_recipients(id) ON DELETE CASCADE,
		device_id INT REFERENCES devices(id) ON DELETE CASCADE,
		send_email BOOLEAN DEFAULT true,
		send_sms BOOLEAN DEFAULT false,
		alert_types VARCHAR(255) DEFAULT 'all',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		CONSTRAINT unique_recipient_device UNIQUE (recipient_id, device_id)
	);

	-- 9. Password Resets & Mobile/Email OTP Verification Table
	CREATE TABLE IF NOT EXISTS password_resets (
		id SERIAL PRIMARY KEY,
		user_id INT REFERENCES users(id) ON DELETE CASCADE,
		otp_code VARCHAR(10) NOT NULL,
		method VARCHAR(20) NOT NULL DEFAULT 'both',
		destination VARCHAR(255) NOT NULL,
		expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
		used BOOLEAN DEFAULT false,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);

	CREATE INDEX IF NOT EXISTS idx_password_resets_lookup 
	ON password_resets (user_id, otp_code, used);

	-- 10. Cloud Services Table (AWS, Azure, GCP, M365)
	CREATE TABLE IF NOT EXISTS cloud_services (
		id SERIAL PRIMARY KEY,
		provider VARCHAR(50) NOT NULL,
		service_name VARCHAR(200) NOT NULL,
		resource_id VARCHAR(255) NOT NULL,
		region VARCHAR(100) DEFAULT 'global',
		status VARCHAR(50) DEFAULT 'Healthy',
		metric_key VARCHAR(100) DEFAULT 'Status',
		metric_value VARCHAR(100) DEFAULT 'Online',
		budget_spent VARCHAR(100) DEFAULT '$0 / mo',
		sla_percent FLOAT DEFAULT 100.0,
		is_demo BOOLEAN DEFAULT false,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);

	-- 11. Virtual Workloads Table (Docker Containers, Kubernetes Pods, LXC)
	CREATE TABLE IF NOT EXISTS virtual_workloads (
		id SERIAL PRIMARY KEY,
		name VARCHAR(200) NOT NULL,
		engine VARCHAR(50) NOT NULL,
		namespace VARCHAR(100) DEFAULT 'default',
		image VARCHAR(255),
		status VARCHAR(50) DEFAULT 'Running',
		cpu_percent FLOAT DEFAULT 0.0,
		memory_used_mb FLOAT DEFAULT 0.0,
		memory_limit_mb FLOAT DEFAULT 512.0,
		net_rx_mb FLOAT DEFAULT 0.0,
		net_tx_mb FLOAT DEFAULT 0.0,
		restarts INT DEFAULT 0,
		uptime VARCHAR(50) DEFAULT 'Active',
		is_demo BOOLEAN DEFAULT false,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);

	-- 12. Device Outages & Quarterly SLA Tracking Table
	CREATE TABLE IF NOT EXISTS device_outages (
		id SERIAL PRIMARY KEY,
		device_id INT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
		outage_start TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
		outage_end TIMESTAMP WITH TIME ZONE,
		duration_seconds BIGINT DEFAULT 0,
		cause VARCHAR(255) DEFAULT 'Host Unreachable (ICMP Ping / SNMP Timeout)',
		detection_method VARCHAR(50) DEFAULT 'ICMP_PING',
		status VARCHAR(20) DEFAULT 'active',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);

	CREATE INDEX IF NOT EXISTS idx_device_outages_time 
	ON device_outages (device_id, outage_start, outage_end);

	CREATE INDEX IF NOT EXISTS idx_device_outages_status 
	ON device_outages (device_id, status);

	-- Drop email unique constraint if present so administrator accounts can share notification mailboxes
	ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key;

	-- Self-healing: Ensure all Windows Enterprise Servers (WIN-*) are typed as servers
	UPDATE devices 
	SET device_type = 'server', 
	    hardware = CASE 
	        WHEN vendor ILIKE '%supermicro%' THEN 'Supermicro Production Server' 
	        WHEN vendor ILIKE '%microsoft%' THEN 'Microsoft Production Server'
	        ELSE 'Dell Inc. Production Server' 
	    END,
	    os = 'Windows Server'
	WHERE (hostname ILIKE 'win-%' OR hostname ILIKE 'win-node-%')
	  AND hostname NOT ILIKE 'win-client-%'
	  AND hostname NOT ILIKE 'desktop-%'
	  AND hostname NOT ILIKE 'laptop-%'
	  AND ip_address != '172.168.1.18'
	  AND device_type != 'server';

	-- Self-healing: Ensure node 18 is recognized as Enterprise Linux Compute Node (Cockpit & OpenSSH)
	UPDATE devices
	SET hostname = 'linux-node-18',
	    device_type = 'server',
	    vendor = 'Dell Inc.',
	    hardware = 'Dell Inc. Compute Node',
	    os = 'Enterprise Linux (Cockpit)'
	WHERE ip_address = '172.168.1.18';

	-- Self-healing: Ensure WIN-49GSPF4PDUB (.13) is classified as server
	UPDATE devices
	SET device_type = 'server',
	    hardware = 'Dell Inc. Production Server',
	    os = 'Windows Server'
	WHERE ip_address = '172.168.1.13';

	-- Self-healing: Ensure D-Link DGS-1210 Managed Switch (172.168.1.31) is properly typed as switch
	UPDATE devices
	SET hostname = 'D-Link switch-31',
	    device_type = 'switch',
	    vendor = 'D-Link International',
	    hardware = 'D-Link DGS-1210-10/ME Managed Switch',
	    os = 'D-Link Switch OS'
	WHERE (ip_address = '172.168.1.31' OR sys_descr ILIKE '%DGS-%');

	-- Self-healing: Ensure TP-Link Wi-Fi AP is properly typed as access_point
	UPDATE devices
	SET hostname = 'WiFi-AP-TPLink',
	    device_type = 'access_point',
	    vendor = 'TP-Link',
	    hardware = 'TP-Link Wireless Access Point / Router',
	    os = 'TP-Link AP Firmware'
	WHERE (ip_address = '172.168.1.30' OR mac_address ILIKE 'c0-c9-e3%' OR mac_address ILIKE 'c0:c9:e3%');

	-- Self-healing: Ensure Synergy is properly recognized as a Workstation PC
	UPDATE devices
	SET device_type = 'workstation',
	    hardware = 'Dell Inc. Workstation PC',
	    os = 'Windows 10/11 Enterprise'
	WHERE (ip_address = '172.168.1.72' OR hostname ILIKE 'synergy')
	  AND device_type != 'workstation';

	-- 13. NTP Clock Synchronization Tracking
	CREATE TABLE IF NOT EXISTS device_ntp_sync (
		device_id INT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
		configured_server VARCHAR(255) DEFAULT '172.168.1.10 (TantraNMS Master)',
		last_synced_at TIMESTAMPTZ,
		offset_ms DOUBLE PRECISION DEFAULT 3420.0,
		stratum INT DEFAULT 3,
		status VARCHAR(50) DEFAULT 'PENDING',
		sync_method VARCHAR(50) DEFAULT 'NTP_V4',
		created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
	);

	-- 14. Monitored OS Services & Daemons Table (Windows & Linux)
	CREATE TABLE IF NOT EXISTS monitored_services (
		id SERIAL PRIMARY KEY,
		device_hostname VARCHAR(200) NOT NULL,
		os_type VARCHAR(50) NOT NULL DEFAULT 'windows',
		service_name VARCHAR(200) NOT NULL,
		descr VARCHAR(255),
		protocol VARCHAR(100) NOT NULL,
		port INT DEFAULT 0,
		user_account VARCHAR(100) DEFAULT 'SYSTEM',
		status VARCHAR(50) DEFAULT 'RUNNING',
		latency_ms DOUBLE PRECISION DEFAULT 0.0,
		cpu_percent DOUBLE PRECISION DEFAULT 0.0,
		memory_mb DOUBLE PRECISION DEFAULT 0.0,
		pid INT DEFAULT 0,
		last_polled TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
		created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
	);

	-- 15. Custom Per-Device / Global Alert Rules Table
	CREATE TABLE IF NOT EXISTS custom_alert_rules (
		id SERIAL PRIMARY KEY,
		name VARCHAR(150) NOT NULL,
		device_id INT,
		metric VARCHAR(40) NOT NULL,
		operator VARCHAR(5) NOT NULL,
		threshold DOUBLE PRECISION NOT NULL,
		severity VARCHAR(20) NOT NULL DEFAULT 'warning',
		enabled BOOLEAN NOT NULL DEFAULT true,
		created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
	);

	-- 16. Network Config Backups Table (for Switch/Router/Firewall Diff)
	CREATE TABLE IF NOT EXISTS config_backups (
		id SERIAL PRIMARY KEY,
		device_id INT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
		label VARCHAR(150) DEFAULT '',
		content TEXT NOT NULL,
		sha256 VARCHAR(64) NOT NULL,
		created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
	);
	CREATE INDEX IF NOT EXISTS idx_config_backups_device ON config_backups (device_id, created_at DESC);

	-- 17. Scoped API Keys Table (SHA-256 hash stored; plaintext shown once at creation)
	CREATE TABLE IF NOT EXISTS api_keys (
		id SERIAL PRIMARY KEY,
		name VARCHAR(150) NOT NULL,
		key_prefix VARCHAR(24) NOT NULL,
		key_hash VARCHAR(64) NOT NULL UNIQUE,
		scopes VARCHAR(255) NOT NULL DEFAULT 'read',
		last_used_at TIMESTAMPTZ,
		created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
	);

	-- 18. External REST API / HTTP Synthetic Monitors
	CREATE TABLE IF NOT EXISTS http_monitors (
		id SERIAL PRIMARY KEY,
		name VARCHAR(150) NOT NULL,
		url TEXT NOT NULL,
		method VARCHAR(10) NOT NULL DEFAULT 'GET',
		expected_status INT NOT NULL DEFAULT 200,
		keyword VARCHAR(200) DEFAULT '',
		last_status VARCHAR(20) NOT NULL DEFAULT 'pending',
		last_http_code INT NOT NULL DEFAULT 0,
		last_latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
		last_error TEXT DEFAULT '',
		last_checked_at TIMESTAMPTZ,
		created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
	);
	`

	_, err := Pool.Exec(ctx, schemaSQL)
	if err != nil {
		return fmt.Errorf("auto-migration error: %w", err)
	}

	log.Println("[DB Init] All 12 enterprise database tables & indexes verified/created successfully.")

	return nil
}
