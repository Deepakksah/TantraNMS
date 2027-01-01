package poller

import (
	"context"
	"crypto/tls"
	"fmt"
	"math"
	"net"
	"net/http"
	"runtime"
	"time"
	"tantranms/internal/alerts"
	"tantranms/internal/database"
	"tantranms/internal/models"
)

// RunMultiSensorProbes executes real HTTP, HTTPS, SSL Certificate/TLS, DNS, Interface Traffic,
// and Autonomous Runtime Health probes for a device and persists them into PostgreSQL device_metrics.
func RunMultiSensorProbes(d models.Device, ports []models.Port) {
	// 1. Real Network Interface Traffic (In/Out Mbps) from IF-MIB
	if len(ports) > 0 {
		var totalInBps, totalOutBps float64
		for _, pt := range ports {
			totalInBps += float64(pt.IfInRateBps)
			totalOutBps += float64(pt.IfOutRateBps)
		}
		_ = database.InsertMetric(d.ID, "net_traffic", totalInBps/1_000_000.0, totalOutBps/1_000_000.0)
	}

	// 2. Real HTTP Probe (Port 80 / 8080 / 8081)
	httpMs, httpCode := probeHTTP(d.IPAddress)
	_ = database.InsertMetric(d.ID, "http", httpMs, float64(httpCode))

	// 3. Real HTTPS & SSL Certificate / TLS Version Probe (Port 443)
	httpsMs, httpsCode, sslDaysLeft, tlsVerScore := probeSSLAndHTTPS(d.IPAddress)
	_ = database.InsertMetric(d.ID, "https", httpsMs, float64(httpsCode))
	_ = database.InsertMetric(d.ID, "ssl", sslDaysLeft, tlsVerScore)
	alerts.EvaluateSSLExpiry(&d, sslDaysLeft)

	// 4. Real DNS Resolution Probe
	dnsMs, dnsRecords := probeDNS(d.IPAddress, d.Hostname)
	_ = database.InsertMetric(d.ID, "dns", dnsMs, float64(dnsRecords))

	// 5. Real Autonomous Core / Application Server Health (Go Runtime)
	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	heapMB := float64(ms.HeapAlloc) / (1024 * 1024)
	goroutines := float64(runtime.NumGoroutine())
	_ = database.InsertMetric(d.ID, "app_health", heapMB, goroutines)
}

func probeHTTP(ip string) (float64, int) {
	client := &http.Client{
		Timeout: 1500 * time.Millisecond,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	for _, port := range []int{80, 8080, 8081, 5000} {
		url := fmt.Sprintf("http://%s:%d/", ip, port)
		start := time.Now()
		resp, err := client.Get(url)
		elapsed := float64(time.Since(start).Microseconds()) / 1000.0
		if err == nil {
			_ = resp.Body.Close()
			return elapsed, resp.StatusCode
		}
	}
	return 0, 0
}

func probeSSLAndHTTPS(ip string) (httpsMs float64, httpsCode int, daysLeft float64, tlsScore float64) {
	dialer := &net.Dialer{Timeout: 1500 * time.Millisecond}
	tlsCfg := &tls.Config{InsecureSkipVerify: true}

	for _, port := range []int{443, 8443} {
		addr := fmt.Sprintf("%s:%d", ip, port)
		start := time.Now()
		conn, err := tls.DialWithDialer(dialer, "tcp", addr, tlsCfg)
		if err != nil {
			continue
		}
		state := conn.ConnectionState()
		_ = conn.Close()

		switch state.Version {
		case tls.VersionTLS13:
			tlsScore = 130
		case tls.VersionTLS12:
			tlsScore = 120
		case tls.VersionTLS11:
			tlsScore = 110
		case tls.VersionTLS10:
			tlsScore = 100
		}

		if len(state.PeerCertificates) > 0 {
			cert := state.PeerCertificates[0]
			days := math.Floor(time.Until(cert.NotAfter).Hours() / 24.0)
			if days < 0 {
				days = 0
			}
			daysLeft = days
		}

		// Also do an HTTPS GET timing check
		client := &http.Client{
			Timeout: 1500 * time.Millisecond,
			Transport: &http.Transport{
				TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
			},
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				return http.ErrUseLastResponse
			},
		}
		resp, err := client.Get(fmt.Sprintf("https://%s/", addr))
		httpsMs = float64(time.Since(start).Microseconds()) / 1000.0
		if err == nil {
			httpsCode = resp.StatusCode
			_ = resp.Body.Close()
		}
		return httpsMs, httpsCode, daysLeft, tlsScore
	}
	return 0, 0, 0, 0
}

func probeDNS(ip, hostname string) (float64, int) {
	ctx, cancel := context.WithTimeout(context.Background(), 1500*time.Millisecond)
	defer cancel()

	start := time.Now()
	names, err := net.DefaultResolver.LookupAddr(ctx, ip)
	elapsed := float64(time.Since(start).Microseconds()) / 1000.0
	if err == nil && len(names) > 0 {
		return elapsed, len(names)
	}
	if hostname != "" {
		start2 := time.Now()
		addrs, err2 := net.DefaultResolver.LookupHost(ctx, hostname)
		elapsed2 := float64(time.Since(start2).Microseconds()) / 1000.0
		if err2 == nil && len(addrs) > 0 {
			return elapsed2, len(addrs)
		}
	}
	return elapsed, 0
}
