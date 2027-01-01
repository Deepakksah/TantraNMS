package main

import (
	"fmt"
	"time"
	"tantranms/internal/ping"
)

func main() {
	target := "172.168.1.63"
	fmt.Printf("Pinging %s via FastPing...\n", target)
	for i := 1; i <= 4; i++ {
		res := ping.FastPing(target, 1500*time.Millisecond)
		fmt.Printf("Attempt %d: Alive=%v, Latency=%.2fms, Error=%v\n", i, res.Alive, res.LatencyMs, res.Error)
		time.Sleep(500 * time.Millisecond)
	}
}

