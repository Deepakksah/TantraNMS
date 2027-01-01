package poller

import (
	"fmt"
	"log"
	"net"
	"sync"
	"time"
	"tantranms/internal/alerts"
	"tantranms/internal/database"
	"tantranms/internal/ping"
)

var (
	knownIPsMu sync.Mutex
	knownIPs   = make(map[string]bool)
)

// StartRogueDeviceWatcher periodically checks the local /24 subnet for newly joined
// IP addresses not present in the devices inventory and fires a NewDeviceDetected alert.
func StartRogueDeviceWatcher(interval time.Duration) {
	if interval <= 0 {
		interval = 15 * time.Minute
	}

	scanOnce := func() {
		devices, err := database.GetAllDevices()
		if err != nil || len(devices) == 0 {
			return
		}
		knownIPsMu.Lock()
		for _, d := range devices {
			knownIPs[d.IPAddress] = true
		}
		knownIPsMu.Unlock()

		// Derive subnet prefix from first device IPv4
		baseIP := net.ParseIP(devices[0].IPAddress).To4()
		if baseIP == nil {
			return
		}
		prefix := fmt.Sprintf("%d.%d.%d.", baseIP[0], baseIP[1], baseIP[2])

		for host := 1; host <= 254; host++ {
			ip := fmt.Sprintf("%s%d", prefix, host)
			knownIPsMu.Lock()
			seen := knownIPs[ip]
			knownIPsMu.Unlock()
			if seen {
				continue
			}

			res := ping.FastPing(ip, 400*time.Millisecond)
			if res.Alive {
				knownIPsMu.Lock()
				knownIPs[ip] = true
				knownIPsMu.Unlock()
				msg := fmt.Sprintf("NEW DEVICE: Unknown reachable host %s detected on subnet %s0/24 (%.1f ms)", ip, prefix, res.LatencyMs)
				log.Println("[ROGUE-WATCHER]", msg)
				alerts.DispatchWebhookNotification("warning", "NewDeviceDetected", ip, ip, msg)
			}
		}
	}

	go func() {
		time.Sleep(30 * time.Second)
		scanOnce()
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for range ticker.C {
			scanOnce()
		}
	}()
	log.Println("Scheduled New/Rogue Device Watcher started with interval:", interval)
}

