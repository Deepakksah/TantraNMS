//go:build !windows

package ping

import (
	"fmt"
	"net"
	"os/exec"
	"regexp"
	"strconv"
	"time"
)

// PingResult stores latency and reachability
type PingResult struct {
	Alive     bool
	LatencyMs float64
	Error     error
}

var unixPingTimeRe = regexp.MustCompile(`time[=<]([0-9.]+)\s*ms`)

// FastPing performs ICMP Echo via system ping on Linux/macOS with TCP fallback.
func FastPing(host string, timeout time.Duration) PingResult {
	waitSec := int(timeout.Seconds())
	if waitSec < 1 {
		waitSec = 1
	}

	start := time.Now()
	cmd := exec.Command("ping", "-c", "1", "-W", strconv.Itoa(waitSec), host)
	out, err := cmd.CombinedOutput()
	elapsed := float64(time.Since(start).Microseconds()) / 1000.0

	if err == nil {
		latency := elapsed
		if m := unixPingTimeRe.FindStringSubmatch(string(out)); len(m) == 2 {
			if parsed, perr := strconv.ParseFloat(m[1], 64); perr == nil {
				latency = parsed
			}
		}
		return PingResult{Alive: true, LatencyMs: latency, Error: nil}
	}

	// Fallback: quick TCP probe on common ports if ICMP is blocked in container
	for _, port := range []string{"443", "80", "22", "445"} {
		tStart := time.Now()
		conn, terr := net.DialTimeout("tcp", net.JoinHostPort(host, port), timeout/2)
		if terr == nil {
			_ = conn.Close()
			return PingResult{Alive: true, LatencyMs: float64(time.Since(tStart).Microseconds()) / 1000.0, Error: nil}
		}
	}

	return PingResult{Alive: false, LatencyMs: 0, Error: fmt.Errorf("host %s unreachable: %w", host, err)}
}

