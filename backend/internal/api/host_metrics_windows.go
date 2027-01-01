//go:build windows

package api

import (
	"syscall"
	"time"
	"unsafe"
	"tantranms/internal/database"
)

type winMemoryStatusEx struct {
	cbSize                  uint32
	dwMemoryLoad            uint32
	ullTotalPhys            uint64
	ullAvailPhys            uint64
	ullTotalPageFile        uint64
	ullAvailPageFile        uint64
	ullTotalVirtual         uint64
	ullAvailVirtual         uint64
	ullAvailExtendedVirtual uint64
}

type winFileTime struct {
	dwLowDateTime  uint32
	dwHighDateTime uint32
}

func winFileTimeTo64(ft winFileTime) int64 {
	return int64(ft.dwHighDateTime)<<32 + int64(ft.dwLowDateTime)
}

// initRealHostTelemetry continuously measures actual Windows host CPU, Memory, Disk & Uptime
func initRealHostTelemetry() {
	realMetricsInit.Do(func() {
		go func() {
			kernel32 := syscall.NewLazyDLL("kernel32.dll")
			globalMemoryStatusEx := kernel32.NewProc("GlobalMemoryStatusEx")
			getSystemTimes := kernel32.NewProc("GetSystemTimes")
			getDiskFreeSpaceEx := kernel32.NewProc("GetDiskFreeSpaceExW")
			getTickCount64 := kernel32.NewProc("GetTickCount64")

			for {
				var ms winMemoryStatusEx
				ms.cbSize = uint32(unsafe.Sizeof(ms))
				ret, _, _ := globalMemoryStatusEx.Call(uintptr(unsafe.Pointer(&ms)))
				memLoad := 0.0
				if ret != 0 {
					memLoad = float64(ms.dwMemoryLoad)
				}

				var idle1, kern1, user1 winFileTime
				getSystemTimes.Call(uintptr(unsafe.Pointer(&idle1)), uintptr(unsafe.Pointer(&kern1)), uintptr(unsafe.Pointer(&user1)))
				time.Sleep(500 * time.Millisecond)
				var idle2, kern2, user2 winFileTime
				getSystemTimes.Call(uintptr(unsafe.Pointer(&idle2)), uintptr(unsafe.Pointer(&kern2)), uintptr(unsafe.Pointer(&user2)))

				idle := winFileTimeTo64(idle2) - winFileTimeTo64(idle1)
				kern := winFileTimeTo64(kern2) - winFileTimeTo64(kern1)
				user := winFileTimeTo64(user2) - winFileTimeTo64(user1)

				cpuLoad := 0.0
				total := kern + user
				if total > 0 {
					cpuLoad = float64(total-idle) / float64(total) * 100.0
					if cpuLoad < 0.1 {
						cpuLoad = 0.1
					} else if cpuLoad > 99.9 {
						cpuLoad = 99.9
					}
				}

				var freeBytes, totalBytes, totalFree int64
				dir, _ := syscall.UTF16PtrFromString("C:\\")
				rDisk, _, _ := getDiskFreeSpaceEx.Call(
					uintptr(unsafe.Pointer(dir)),
					uintptr(unsafe.Pointer(&freeBytes)),
					uintptr(unsafe.Pointer(&totalBytes)),
					uintptr(unsafe.Pointer(&totalFree)),
				)
				diskLoad := 0.0
				if rDisk != 0 && totalBytes > 0 {
					used := totalBytes - totalFree
					diskLoad = (float64(used) / float64(totalBytes)) * 100.0
				}

				var hostUptimeSec int64 = 0
				rTick, _, _ := getTickCount64.Call()
				if rTick != 0 {
					hostUptimeSec = int64(rTick / 1000)
				}

				realMetricsMu.Lock()
				realCpuUsage = float64(int(cpuLoad*10)) / 10.0
				realMemUsage = float64(int(memLoad*10)) / 10.0
				realDiskUsage = float64(int(diskLoad*10)) / 10.0
				realUptimeSec = hostUptimeSec
				realMetricsMu.Unlock()

				devices, err := database.GetAllDevices()
				if err == nil {
					for _, dev := range devices {
						if dev.IPAddress == "127.0.0.1" || dev.IPAddress == "172.168.1.11" || dev.Hostname == "WIN-TBI5QJB6P82" {
							cVal := realCpuUsage
							mVal := realMemUsage
							dVal := realDiskUsage
							_ = database.UpdateDeviceTelemetry(dev.ID, &cVal, &mVal, &dVal)
							if hostUptimeSec > 0 {
								_ = database.UpdateDeviceStatus(dev.ID, true, 0.2, hostUptimeSec, "", "")
							}
							_ = database.InsertMetric(dev.ID, "cpu", cVal, 0)
							_ = database.InsertMetric(dev.ID, "memory", mVal, 0)
							_ = database.InsertMetric(dev.ID, "disk", dVal, 0)
							break
						}
					}
				}

				time.Sleep(3 * time.Second)
			}
		}()
	})
}

