//go:build !windows

package service

import (
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
)

const ServiceName = "tantranms"
const ServiceDisplayName = "TantraNMS"
const ServiceDescription = "Enterprise NOC real-time telemetry, SNMP polling, automated subnet discovery, and incident notification engine."

func IsWindowsService() bool {
	return false
}

func RunService(onStart func(), onStop func()) error {
	if onStart != nil {
		go onStart()
	}
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	if onStop != nil {
		onStop()
	}
	return nil
}

func InstallService() error {
	return fmt.Errorf("use systemd unit file on Linux/macOS (see docker-compose.yml or README)")
}

func UninstallService() error {
	return fmt.Errorf("use systemctl disable tantranms on Linux")
}

func StartService() error {
	return fmt.Errorf("use systemctl start tantranms on Linux")
}

func StopService() error {
	return fmt.Errorf("use systemctl stop tantranms on Linux")
}

func GetExecutableDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	return filepath.Dir(exe)
}
