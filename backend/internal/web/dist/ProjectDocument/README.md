# 📘 VTAS Project — Complete Technical Reference & Architectural Document

> **System Name:** VTAS Project (Security & Surveillance Platform)  
> **Platform & Framework:** ASP.NET Core 9.0 (MVC) on Windows x64  
> **Client:** Jindal Steel & Power / Industrial Infrastructure  
> **Date of Documentation:** October 2026  
> **Author/Maintainer:** VTAS Engineering Team  

---

## 📑 Table of Contents

1. [Executive Summary & High-Level Architecture](#1-executive-summary--high-level-architecture)
2. [Complete Project Directory Structure](#2-complete-project-directory-structure)
3. [Master API Directory & Endpoints Catalog](#3-master-api-directory--endpoints-catalog)
   - 3.1 Authentication & User Session (`AccountController`)
   - 3.2 Dashboard & Device Statistics (`HomeController`, `DeviceController`)
   - 3.3 Bulk Data Import Module (`BulkUpload/`)
   - 3.4 Geolocation & Location Hierarchy (`GeolocationController`)
   - 3.5 Alert Escalation & Notification (`EscalationController`, `Services/`)
   - 3.6 Panel Management & Alarm Receivers (`PanelController`, `Panels/`)
   - 3.7 Lifeline & Video Streaming Engine (`Lifeline/`, `NvrSdkController`)
   - 3.8 Logging & Progress Tracking (`LogsController`)
4. [Database Schema & Entity Relationship Map](#4-database-schema--entity-relationship-map)
5. [Frontend Single-Page-Application (SPA) Shell](#5-frontend-single-page-application-spa-shell)
6. [Bulk Upload Pipeline & Real-Time Tracking Engine](#6-bulk-upload-pipeline--real-time-tracking-engine)
7. [System Configuration & appsettings.json Reference](#7-system-configuration--appsettingsjson-reference)
8. [Critical Engineering Solutions & Troubleshooting Knowledge](#8-critical-engineering-solutions--troubleshooting-knowledge)

---

## 1. Executive Summary & High-Level Architecture

VTAS is an enterprise-scale surveillance, physical security information management (PSIM), and industrial awareness platform. It orchestrates:
- **Mass Surveillance:** NVRs, Cameras, and generic security hardware.
- **Access Control & Panels:** Smart-i, Vighnaharta, Securico, Securex, Squadron, Texecom, DSC, CCure, and Lenel.
- **Geospatial Mapping:** 4-tier location hierarchy (*Zone → Street → Building → Unit*) with 2D/3D map plotting.
- **Live Event Handling & Automation:** ProEvents, Macro screens, WonderWall multi-display configuration.
- **Automated Escalation:** Email alerts via MailKit SMTP and SMS broadcasts via HTTP gateways.
- **High-Performance Bulk Import:** Ingesting thousands of device, camera, panel, and employee records via ClosedXML.

### Technology Stack Summary

| Layer | Component | Detail |
|---|---|---|
| **Runtime & Host** | .NET 9.0 (C# latest) | Kestrel Web Server bound to `http://0.0.0.0:8091` |
| **Data Access** | Entity Framework Core + Dapper | Microsoft SQL Server (`vtasdata`), `VTASDbContext` |
| **Authentication** | ASP.NET Core Cookie Auth | Sliding expiration (60 minutes), Argon2id password hashing |
| **Excel Ingestion** | ClosedXML & EPPlus | High-speed multi-sheet spreadsheet parsing |
| **Video Engine** | FFmpeg Native Binary | RTSP stream transmuxing to browser-compatible HLS |
| **Frontend Shell** | Razor Pages (.cshtml) + jQuery | Dynamic DOM injection (`loadModule`) into a persistent shell |

---

## 2. Complete Project Directory Structure

```
VTASProject/
├── Program.cs                         # Application bootstrapper, DI registration, dynamic view engine paths
├── appsettings.json                   # DB Connection, session timeout, logging filters, server URLs
├── log4net.config                     # Rolling file log appender configuration
├── VTASProject.csproj                 # MSBuild definitions and NuGet package references
├── ffmpeg.exe                         # Native video transcoding engine
│
├── Controllers/                       # Master HTTP Request Handlers
│   ├── AccountController.cs           # Core system controller (Login, Users, WonderWall, Sequences, Audits)
│   ├── HomeController.cs              # Dashboard, uptime calculation, report generation, system cards
│   ├── DeviceController.cs            # Device master form and partial view loader
│   ├── GeolocationController.cs       # Map coordinates, location CRUD, zone hierarchy
│   ├── EscalationController.cs        # Email/SMS escalation rules and trigger mappings
│   ├── LogsController.cs              # Log viewer, log truncation, bulk upload progress tracking
│   ├── PanelController.cs             # Panel management shell
│   │
│   ├── BulkUpload/                    # Bulk Data Ingestion Controllers
│   │   ├── CameraUploadController.cs  # Camera Excel upload with auto-location resolution
│   │   ├── NvrUploadController.cs     # NVR Excel upload (multi-sheet: NVR + Channels)
│   │   ├── PersonUploadController.cs  # Person & User bulk Excel import
│   │   ├── SiaPanelController.cs      # 7 SIA Panel brands + JSON zone mapping
│   │   ├── GenericUploadController.cs # Non-camera security device bulk import
│   │   ├── UploadProgressTracker.cs   # In-memory thread-safe state tracker for all uploads
│   │   └── NvrDeviceHelper.cs         # Device table linkage helper
│   │
│   ├── Panels/                        # Hardware Panel Integrations
│   │   ├── BasePanelController.cs     # Abstract base for panel command execution
│   │   ├── CcureController.cs         # Software House CCure 9000 integration
│   │   ├── DscController.cs           # DSC Neo alarm panel integration
│   │   ├── LenelController.cs         # Lenel OnGuard integration
│   │   ├── SmartIController.cs        # Smart-i access panel integration
│   │   ├── TexecomController.cs       # Texecom Premier Elite alarm integration
│   │   └── VighnahartaController.cs   # Vighnaharta security panel integration
│   │
│   └── Lifeline/                      # Video & Live Health Engine
│       ├── LifelineController.cs      # Live camera polling & watchdog service
│       └── NvrSdkController.cs        # Direct SDK integration with NVR firmware
│
├── Services/                          # Reusable Business & Infrastructure Logic
│   ├── Email/                         # SMTP Email Infrastructure
│   │   ├── SmtpEmailSender.cs         # MailKit SMTP client implementation
│   │   ├── SmtpValidator.cs           # SMTP server handshake and credentials validator
│   │   ├── SmtpProviderDetector.cs    # Auto-detects SSL/TLS ports for Gmail, Office365, etc.
│   │   └── ISmtpEmailSender.cs        # Interface contract for email delivery
│   │
│   └── Sms/                           # SMS Gateway Infrastructure
│       ├── SmsGatewaySender.cs        # HTTP REST SMS client implementation
│       ├── SmsValidator.cs            # Phone number and payload validator
│       ├── SmsRequestBuilder.cs       # Dynamic URL and JSON payload builder
│       └── ISmsGatewaySender.cs       # Interface contract for SMS delivery
│
├── Models/                            # Entity Framework Core Data Entities
│   ├── DeviceTbl.cs                   # Master device record (60+ columns)
│   ├── CameraTbl.cs                   # Camera specific attributes and removed states
│   ├── NvrTbl.cs                      # NVR hardware, channel counts, and IPs
│   ├── UserTbl.cs                     # Operator credentials, roles, and status
│   ├── PersonTbl.cs                   # Personnel records (employees, contractors)
│   ├── GeoRollupCameraLinkTbl.cs      # Intersection table linking cameras to 4-tier geo
│   ├── CameraZoneTbl.cs               # Geolocation Tier 1: Zone
│   ├── CameraStreetTbl.cs             # Geolocation Tier 2: Street
│   ├── CameraBuildingTbl.cs           # Geolocation Tier 3: Building
│   └── CameraUnitTbl.cs               # Geolocation Tier 4: Unit
│
├── Data/                              # Database Context
│   └── VTASDbContext.cs               # EF Core DbContext mapping SQL Server tables
│
├── Views/                             # Presentation Layer (Modularized Structure)
│   ├── Account/                       # Application Views (Organized by Feature)
│   │   ├── Login/Login.cshtml         # User login screen
│   │   ├── FirstLayout/               # Master application shell with sidebar & top nav
│   │   ├── Camera/                    # Camera master overview and edit modal
│   │   ├── NvrSetup/                  # NVR master and configuration screens
│   │   ├── DeviceMaster/              # Device master form partials
│   │   ├── UserMaster/                # User administration and role assignment
│   │   ├── PersonMaster/              # Employee master table
│   │   ├── GeoRollup/                 # Geospatial rollup and camera mapping
│   │   ├── Escalation/                # Alert escalation rule configurator
│   │   ├── WonderWall/                # Multi-monitor video wall manager
│   │   └── SystemSettings/            # Global system parameters
│   │
│   ├── Upload/                        # Bulk Upload Views
│   │   └── _BulkUpload.cshtml         # Unified Excel upload UI with live audit terminal
│   │
│   └── Logs/                          # System Logs Viewer
│       └── _LogsOverview.cshtml       # Real-time log inspector and search
│
├── BulkUploadTemplates/               # Auto-generated Excel templates (.xlsx)
├── BulkUploadJson/                    # Panel zone mapping JSON specifications
├── Tasks/                             # Developer Task Tracking & Backlog
│   └── README.md                      # Task history and architectural changes
└── ProjectDocument/                   # Complete System Documentation (PDF & Markdown)
```

---

## 3. Master API Directory & Endpoints Catalog

### 3.1 Authentication & Session Management (`AccountController`)

| Endpoint | Verb | Parameters | Returns | Purpose |
|---|---|---|---|---|
| `/Account/Login` | `GET` | None | HTML View | Renders the login screen. |
| `/Account/CheckLogin` | `POST` | `Username`, `Password` | JSON `{ success, message, redirectUrl }` | Validates credentials via Argon2id, issues Auth Cookie. |
| `/Account/Logout` | `POST` | CSRF Token | Redirect | Clears auth cookies, destroys in-memory session, logs out user. |
| `/Account/ShutdownServer` | `POST` | CSRF Token | JSON `{ success, message }` | Gracefully terminates background Kestrel web host. |
| `/Account/GetUserMaster` | `GET` | None | Partial HTML | Renders user administration grid. |
| `/Account/SaveUser` | `POST` | User Form Model | JSON `{ success, message }` | Creates or updates user account and hashed password. |
| `/Account/DeleteUser/{id}` | `POST` | `id` (int) | JSON `{ success, message }` | Soft-deletes user record. |

### 3.2 Dashboard & Device Statistics (`HomeController`, `DeviceController`)

| Endpoint | Verb | Parameters | Returns | Purpose |
|---|---|---|---|---|
| `/Home/GetDashboard` | `GET` | None | Partial HTML | Main system dashboard with live device count widgets. |
| `/Home/GetDashboardCounts` | `GET` | None | JSON | Returns active, inactive, and faulty device counters. |
| `/Home/GetCameraReports` | `GET` | `date` (string) | JSON / HTML | Daily camera uptime and status report. |
| `/Device/GetDeviceForm` | `GET` | `id` (int, optional) | Partial HTML | Loads device edit or creation modal form. |

### 3.3 Bulk Data Import Module (`BulkUpload/`)

| Endpoint | Verb | Parameters | Returns | Purpose |
|---|---|---|---|---|
| `/BulkUpload/PersonUpload/GetBulkUpload` | `GET` | None | Partial HTML | Loads master bulk import interface with 12 tabs. |
| `/BulkUpload/CameraUpload/DownloadTemplate` | `GET` | None | File (.xlsx) | Generates and downloads Camera Excel template. |
| `/BulkUpload/CameraUpload/UploadCameraData` | `POST` | `ExcelFile` (IFormFile), `startRow` (int) | JSON `{ success, isPaused, processedCount }` | Ingests cameras, creates records, resolves locations. |
| `/BulkUpload/NvrUpload/DownloadTemplate` | `GET` | None | File (.xlsx) | Downloads 2-sheet NVR + Channels template. |
| `/BulkUpload/NvrUpload/UploadNVRData` | `POST` | `ExcelFile`, `startRow` | JSON | Ingests NVR hardware, channels, and stream mappings. |
| `/BulkUpload/SiaPanel/DownloadTemplate` | `GET` | `type`, `brand` | File (.xlsx) | Generates template for SIA panels (Smart-i, Texecom, etc.). |
| `/BulkUpload/SiaPanel/ImportData` | `POST` | `ExcelFile`, `PanelId`, `PanelBrand`, `startRow` | JSON | Ingests panels and auto-binds JSON zone definitions. |
| `/BulkUpload/GenericUpload/DownloadTemplate`| `GET` | None | File (.xlsx) | Downloads generic non-camera device template. |
| `/BulkUpload/GenericUpload/UploadGenericDevices`| `POST` | `ExcelFile`, `startRow` | JSON | Ingests generic security hardware. |
| `/BulkUpload/PersonUpload/DownloadTemplate`| `GET` | `type` | File (.xlsx) | Downloads employee / person template. |
| `/BulkUpload/PersonUpload/ImportData` | `POST` | `ExcelFile`, `UploadType`, `startRow` | JSON | Ingests personnel records into database. |

### 3.4 Live Progress & Control Endpoints (`LogsController`)

| Endpoint | Verb | Parameters | Returns | Purpose |
|---|---|---|---|---|
| `/BulkUpload/GetActiveUpload` | `GET` | None | JSON `{ hasActive, key, processed, total, status, percent }` | Global poller checking if any upload is running or paused. |
| `/BulkUpload/GetProgress` | `GET` | `type` (string) | JSON `{ processed, total, status }` | Type-specific upload progress poller. |
| `/BulkUpload/Pause` | `POST` | `type` (string) | JSON `{ success }` | Signals backend loop to gracefully pause at current row. |
| `/BulkUpload/Resume` | `POST` | `type` (string) | JSON `{ success }` | Signals backend loop to resume processing. |
| `/BulkUpload/ClearUpload` | `POST` | `type` (optional) | JSON `{ success }` | Resets progress tracking dictionary for category or all. |
| `/Logs/FetchLogs` | `GET` | `category`, `search`, `fromDate`, `toDate` | JSON Array | Fetches parsed text log lines for live console. |

### 3.5 Geolocation & Map Engine (`GeolocationController`)

| Endpoint | Verb | Parameters | Returns | Purpose |
|---|---|---|---|---|
| `/Geolocation/GetMapManagement` | `GET` | None | Partial HTML | Loads Leaflet GIS map with plotted camera pins. |
| `/Geolocation/GetZones` | `GET` | None | JSON Array | Returns all Tier 1 Zones. |
| `/Geolocation/GetStreetsByZone` | `GET` | `zoneId` (int) | JSON Array | Returns Tier 2 Streets under specified Zone. |
| `/Geolocation/GetBuildingsByStreet`| `GET` | `streetId` (int) | JSON Array | Returns Tier 3 Buildings under specified Street. |
| `/Geolocation/GetUnitsByBuilding` | `GET` | `buildingId` (int) | JSON Array | Returns Tier 4 Units under specified Building. |
| `/Geolocation/SaveCameraLocation` | `POST` | `CameraId`, `Lat`, `Lng` | JSON | Updates camera GIS coordinates. |

---

## 4. Database Schema & Entity Relationship Map

The system relies on an enterprise relational schema in Microsoft SQL Server (`vtasdata`).

### Core Tables & Relationships

```
┌─────────────────┐       1:1       ┌─────────────────┐
│   Camera_TBL    │ ─────────────── │   Device_TBL    │
│ (CamIp, Name)   │                 │ (DvcName, Type) │
└─────────────────┘                 └─────────────────┘
         │                                   │
         │ M:1                               │ M:1
         ▼                                   ▼
┌─────────────────────────┐         ┌─────────────────┐
│ GeoRollupCameraLink_TBL │         │  CameraZone_TBL │
│ (Links Cam to 4 Tiers)  │         │ (Zone Name, ID) │
└─────────────────────────┘         └─────────────────┘
         │                                   │ 1:M
         │                                   ▼
         │                          ┌─────────────────┐
         │                          │ CameraStreet_TBL│
         │                          └─────────────────┘
         │                                   │ 1:M
         │                                   ▼
         │                          ┌────────────────────┐
         │                          │ CameraBuilding_TBL │
         │                          └────────────────────┘
         │                                   │ 1:M
         │                                   ▼
         │                          ┌─────────────────┐
         └────────────────────────► │  CameraUnit_TBL │
                                    └─────────────────┘
```

### Table Dictionary

1. **`Device_TBL`:** The central device registry. Every camera, NVR channel, alarm panel, and sensor has an entry here.
   - `DevicePrk` (PK): Auto-increment primary key.
   - `DvcNameTxt`: Unique human-readable name.
   - `DvcDeviceTypeFrk`: Device type code (`3` = Camera, `1` = Panel, `2` = NVR).
   - `DvcCommonDeviceTypeFrk`: Standardized hardware classification.
   - `DvcZoneFrk`, `DvcStreetFrk`, `DvcBuildingFrk`, `DvcUnitFrk`: Foreign keys to location hierarchy.
   - `DvcCameraFrk`: Nullable FK to `Camera_TBL`.
   - `DvcIsMobileBln`, `DvcDecommissionedBln`: System operational state flags.

2. **`Camera_TBL`:** Camera-specific network and hardware attributes.
   - `CameraPrk` (PK): Primary key.
   - `CamNameTxt`: Camera name.
   - `CamLocationTxt`: Concatenated string of Zone + Street + Building + Unit.
   - `CamIpaddressTxt`: Static IP address of camera.
   - `CamInstalledDateDtm`: Commission date.
   - `CamRemovedStateFrk`: Hardware status (`3` = Active in service).

3. **`GeoRollupCameraLink_TBL`:** Bridge entity enabling high-speed roll-up queries for GIS maps without scanning full strings.
   - `GclCameraFrk`: Foreign key to `Camera_TBL`.
   - `GclZoneFrk`, `GclStreetFrk`, `GclBuildingFrk`, `GclUnitFrk`: Foreign keys to location tiers.

4. **`User_TBL`:** System authentication and user accounts.
   - `UserPrk` (PK): Primary key.
   - `UsrNameTxt`: Login username.
   - `UsrPasswordTxt`: Password hash generated by Argon2id.
   - `UsrUserRoleFrk`: Access level code (Administrator, Operator, Auditor).

---

## 5. Frontend Single-Page-Application (SPA) Shell

The user interface utilizes a modern Single-Page-Application architecture implemented via Razor Views without client-side heavy frameworks (e.g. React/Angular), ensuring maximum performance and zero build-step overhead.

### How SPA Navigation Works (`FirstLayout.cshtml`)

1. **Persistent Outer Shell:**
   - The left sidebar (`#sidebar`) and top navigation bar (`<header class="top-nav">`) are rendered once and never reload.
2. **Dynamic Content Area:**
   - The main body contains `<div id="dynamic-content-area">`.
3. **Module Ingestion via `loadModule(path)`:**
   - When a user clicks any sidebar navigation item:
     ```javascript
     function loadModule(path) {
         var finalUrl = path.startsWith('/') ? path : '/Account/' + path;
         $.ajax({
             url: finalUrl + '?v=' + new Date().getTime(),
             type: 'GET',
             success: function (res) {
                 $("#dynamic-content-area").html(res);
             }
         });
     }
     ```
   - Only the partial view HTML is returned from the controller and injected into the dynamic area.
4. **Non-Breaking Navigation:**
   - Because the outer shell never unloads, global JavaScript timers, video streams, and **Bulk Upload Progress Trackers** continue to execute uninterrupted across all module navigations.

---

## 6. Bulk Upload Pipeline & Real-Time Tracking Engine

The bulk data import system allows operators to import hundreds or thousands of cameras, devices, or users simultaneously.

### The Pipeline Architecture

```
User selects .xlsx file
         │
         ▼
AJAX POST to /BulkUpload/{Type}/UploadData
         │
         ▼
Read into MemoryStream ──► ClosedXML IXLWorkbook
         │
         ▼
Skip header row (Row 1)
         │
         ▼
Loop through rows (i = startRow to totalRows):
  ├── Validate Mandatory Fields (e.g. CamName)
  ├── Check Duplicates via EF Core AnyAsync()
  ├── Auto-Resolve Location Hierarchy (Zone/Street/Building/Unit)
  ├── Begin DB Transaction
  ├── Insert Camera_TBL & Device_TBL
  ├── Insert GeoRollupCameraLink_TBL
  ├── Commit Transaction
  ├── Increment processedCount++
  ├── UploadProgressTracker.SetProgress(processedCount, totalRows)
  └── Check if Pause was requested
         │
         ▼
Return JSON Summary (Added, Skipped, Paused)
```

### Real-Time Dual Progress Visualization

1. **Top-Bar Widget (`#topBarUploadProgress`):**
   - Positioned in the top navigation header on the right side next to the Theme Switcher.
   - Displays live module tag (`CAMERA`, `NVR`), row counter (`45 / 150 rows`), percentage (`30%`), and animated progress bar.
   - Includes **Pause (`⏸`)**, **Resume (`▶`)**, **Stop (`⏹`)**, and **Cut / Dismiss (`✕`)** controls.
   - Visible across all application pages.

2. **Non-Blocking Toast Widget (`#uploadProgressToast`):**
   - Floating Bootstrap toast at bottom-right corner.
   - Completely non-blocking (screen is never frozen).
   - Features a standard **Cut Button (`btn-close` ✕)** so the operator can close/dismiss the floating toast at any time with a single click.

---

## 7. System Configuration & appsettings.json Reference

### Current Production Configuration

```json
{
  "ConnectionStrings": {
    "DefaultConnection": "Server=192.168.5.22;Database=vtasdata;User Id=sa;Password=***;TrustServerCertificate=True;Encrypt=False;MultipleActiveResultSets=true;Max Pool Size=200;Min Pool Size=1;Connection Timeout=15;ConnectRetryCount=1;ConnectRetryInterval=2"
  },
  "SessionTimeoutSeconds": 600,
  "EPPlus": {
    "ExcelPackage": {
      "LicenseContext": "NonCommercial"
    }
  },
  "Logging": {
    "LogLevel": {
      "Default": "Information",
      "Microsoft.AspNetCore": "Warning",
      "Microsoft.EntityFrameworkCore.Database.Command": "Warning",
      "Microsoft.EntityFrameworkCore.Database.Transaction": "Error",
      "Microsoft.EntityFrameworkCore": "Warning"
    }
  },
  "Urls": "http://0.0.0.0:8091",
  "AllowedHosts": "*"
}
```

### Key Parameter Explanations

- **`Connection Timeout=15; ConnectRetryCount=1; ConnectRetryInterval=2`:**  
  Eliminates the legacy 30-second login timeout loop. If the network or SQL server is slow, it fails fast rather than holding client sockets in 10-second retry loops.
- **`Min Pool Size=1; Max Pool Size=200`:**  
  Allows instant application startup without waiting for 10 initial database connection handshakes.
- **`Microsoft.EntityFrameworkCore.Database.Command: Warning`:**  
  Silences noisy multi-line SQL queries printing 50+ table columns in the terminal console.
- **`Microsoft.EntityFrameworkCore.Database.Transaction: Error`:**  
  Silences harmless MARS savepoint warnings during batch operations.

---

## 8. Critical Engineering Solutions & Troubleshooting Knowledge

### 1. The 30-Second Login Delay Fix
- **Root Cause:**
  1. ADO.NET SQL Connection string had `ConnectRetryCount=3; ConnectRetryInterval=10`. If a socket had high latency, it spent `3 × 10 = 30 seconds` retrying before opening.
  2. `HomeController.cs` had a blocking `HttpClient.GetByteArrayAsync` downloading external DataTables CDN scripts synchronously on startup, stalling the thread pool.
- **Solution:**
  - Adjusted connection retry parameters to `ConnectRetryCount=1; ConnectRetryInterval=2; Connection Timeout=15; Min Pool Size=1`.
  - Removed external CDN HTTP calls; utilized local assets already present in `wwwroot/lib/datatables/`.
  - Changed user queries in `AccountController.cs` to `AsNoTracking()` with `FirstOrDefaultAsync()`.

### 2. Loose Views Cleanup & Dynamic View Routing
- **Problem:**
  - 31 loose `.cshtml` files were floating in `Views/Account/` root alongside 18 subdirectories, creating maintenance confusion.
- **Solution:**
  - Organized all views into subfolders (`Views/Account/{Feature}/`).
  - Added dynamic subfolder resolution in `Program.cs`:
    ```csharp
    builder.Services.Configure<RazorViewEngineOptions>(options => {
        var accountPath = Path.Combine(builder.Environment.ContentRootPath, "Views", "Account");
        foreach (var dir in Directory.GetDirectories(accountPath)) {
            var folderName = Path.GetFileName(dir);
            options.ViewLocationFormats.Add("/Views/Account/" + folderName + "/{0}.cshtml");
        }
    });
    ```

### 3. File Locking with `dotnet run`
- When running `dotnet run` in an interactive terminal, `bin/Debug/net9.0/VTASProject.dll` is locked by the Windows OS.
- Do NOT spawn background build commands while `dotnet run` is active. Simply press `Ctrl+C` in the running terminal and run `dotnet run` again to reload updated C# binaries.
- Razor Views (`.cshtml`) and `appsettings.json` take effect immediately without recompilation.

---
*End of Technical Reference Document.*
