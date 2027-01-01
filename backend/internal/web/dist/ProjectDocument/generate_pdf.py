import os
import sys
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super(NumberedCanvas, self).__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            canvas.Canvas.showPage(self)
        canvas.Canvas.save(self)

    def draw_page_decorations(self, page_count):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#64748b"))
        
        # Header (Pages > 1)
        if self._pageNumber > 1:
            self.drawString(54, 750, "VTAS — Comprehensive Technical Reference & Architecture")
            self.setStrokeColor(colors.HexColor("#e2e8f0"))
            self.setLineWidth(0.5)
            self.line(54, 744, 558, 744)
        
        # Footer
        page_str = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(558, 36, page_str)
        self.drawString(54, 36, "CONFIDENTIAL —  VTAS Veracity Platform")
        self.setStrokeColor(colors.HexColor("#e2e8f0"))
        self.setLineWidth(0.5)
        self.line(54, 46, 558, 46)
        
        self.restoreState()

def build_pdf():
    output_dir = os.path.dirname(os.path.abspath(__file__))
    pdf_path = os.path.join(output_dir, "VTAS_Comprehensive_Project_Documentation.pdf")
    
    doc = SimpleDocTemplate(
        pdf_path,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=54,
        bottomMargin=54
    )
    
    styles = getSampleStyleSheet()
    
    # Custom Palette
    c_primary = colors.HexColor("#0f172a")    # Slate 900
    c_accent = colors.HexColor("#0284c7")     # Sky 600
    c_secondary = colors.HexColor("#334155")  # Slate 700
    c_bg_light = colors.HexColor("#f8fafc")   # Slate 50
    c_border = colors.HexColor("#cbd5e1")     # Slate 300
    c_text = colors.HexColor("#1e293b")       # Slate 800
    
    # Custom Typography Styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=28,
        textColor=c_primary,
        spaceAfter=6
    )
    
    subtitle_style = ParagraphStyle(
        'DocSubTitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=11,
        leading=15,
        textColor=c_accent,
        spaceAfter=15
    )
    
    meta_style = ParagraphStyle(
        'DocMeta',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#64748b"),
        spaceAfter=20
    )
    
    h1_style = ParagraphStyle(
        'SectionH1',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=14,
        leading=18,
        textColor=c_primary,
        spaceBefore=14,
        spaceAfter=6,
        keepWithNext=True
    )
    
    h2_style = ParagraphStyle(
        'SectionH2',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=15,
        textColor=c_accent,
        spaceBefore=10,
        spaceAfter=4,
        keepWithNext=True
    )
    
    body_style = ParagraphStyle(
        'BodyDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=c_text,
        spaceAfter=6
    )
    
    code_style = ParagraphStyle(
        'CodeStyle',
        parent=styles['Normal'],
        fontName='Courier',
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#0f172a"),
        spaceAfter=0
    )
    
    table_cell = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8,
        leading=11,
        textColor=c_text
    )
    
    table_cell_bold = ParagraphStyle(
        'TableCellBold',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=11,
        textColor=c_primary
    )
    
    table_cell_header = ParagraphStyle(
        'TableCellHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=11,
        textColor=colors.white
    )

    story = []
    
    # ── HEADER & COVER BANNER ──
    story.append(Paragraph("VTAS — Security & Surveillance Management Platform", title_style))
    story.append(Paragraph("Comprehensive Architectural & Technical Reference Document", subtitle_style))
    story.append(Paragraph("<b>Client:</b> JVeracity &nbsp;|&nbsp; <b>Framework:</b> ASP.NET Core 9.0 MVC &nbsp;|&nbsp; <b>Platform:</b> i-Comply / VTAS &nbsp;|&nbsp; <b>Date:</b> October 2026", meta_style))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=0, spaceAfter=15))
    
    # ── SECTION 1: EXECUTIVE SUMMARY ──
    story.append(Paragraph("1. Executive Summary & Core Platform Architecture", h1_style))
    story.append(Paragraph(
        "VTAS is an enterprise surveillance, security management, and physical security information management (PSIM) platform. "
        "The system coordinates real-time video surveillance, hardware alarm panels, geospatial mapping, automated email/SMS escalation, and bulk Excel data ingestion.",
        body_style
    ))
    
    tech_data = [
        [Paragraph("Layer", table_cell_header), Paragraph("Technology", table_cell_header), Paragraph("Technical Specification & Purpose", table_cell_header)],
        [Paragraph("Runtime", table_cell_bold), Paragraph(".NET 9.0 (C# latest)", table_cell), Paragraph("High performance Kestrel web host bound to http://0.0.0.0:8091", table_cell)],
        [Paragraph("Data Access", table_cell_bold), Paragraph("EF Core + Dapper", table_cell), Paragraph("Microsoft SQL Server ('vtasdata'), optimized pooled connections", table_cell)],
        [Paragraph("Authentication", table_cell_bold), Paragraph("ASP.NET Core Cookie", table_cell), Paragraph("Sliding 60-min session expiration, Argon2id password hash", table_cell)],
        [Paragraph("Bulk Ingestion", table_cell_bold), Paragraph("ClosedXML + EPPlus", table_cell), Paragraph("Multi-sheet Excel parser with background row tracking & rollback", table_cell)],
        [Paragraph("Video Stream", table_cell_bold), Paragraph("FFmpeg Native Engine", table_cell), Paragraph("RTSP-to-HLS transmuxing for zero-plugin browser streaming", table_cell)],
        [Paragraph("Frontend UI", table_cell_bold), Paragraph("Razor Pages + jQuery", table_cell), Paragraph("SPA architecture using dynamic loadModule DOM injection", table_cell)],
    ]
    t_tech = Table(tech_data, colWidths=[80, 130, 294])
    t_tech.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_primary),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('GRID', (0,0), (-1,-1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, c_bg_light]),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(t_tech)
    story.append(Spacer(1, 12))
    
    # ── SECTION 2: PROJECT DIRECTORY STRUCTURE ──
    story.append(Paragraph("2. Project Directory Structure & Organization", h1_style))
    story.append(Paragraph(
        "The codebase has been refactored into modular subdirectories to eliminate loose files and ensure clean separation of concerns:",
        body_style
    ))
    
    dir_data = [
        [Paragraph("Directory", table_cell_header), Paragraph("Key Contents", table_cell_header), Paragraph("Architectural Responsibility", table_cell_header)],
        [Paragraph("Controllers/", table_cell_bold), Paragraph("Account, Home, Device, Geolocation, Escalation, Logs", table_cell), Paragraph("REST API & MVC controllers managing core platform capabilities", table_cell)],
        [Paragraph("Controllers/BulkUpload/", table_cell_bold), Paragraph("Camera, NVR, Person, SiaPanel, Generic, UploadProgressTracker", table_cell), Paragraph("Excel bulk ingestion, location resolution, and live progress state", table_cell)],
        [Paragraph("Controllers/Panels/", table_cell_bold), Paragraph("BasePanel, Ccure, Dsc, Lenel, SmartI, Texecom, Vighnaharta", table_cell), Paragraph("Hardware alarm receivers and protocol integrations", table_cell)],
        [Paragraph("Services/Email/", table_cell_bold), Paragraph("SmtpEmailSender, SmtpValidator, SmtpProviderDetector", table_cell), Paragraph("MailKit SMTP client with automated SSL/TLS port detection", table_cell)],
        [Paragraph("Services/Sms/", table_cell_bold), Paragraph("SmsGatewaySender, SmsValidator, SmsRequestBuilder", table_cell), Paragraph("REST HTTP SMS client for critical security alerts", table_cell)],
        [Paragraph("Views/Account/", table_cell_bold), Paragraph("18 Modular folders (Login, FirstLayout, Camera, NvrSetup, etc.)", table_cell), Paragraph("Feature-segregated Razor views dynamically resolved in Program.cs", table_cell)],
        [Paragraph("Views/Upload/", table_cell_bold), Paragraph("_BulkUpload.cshtml", table_cell), Paragraph("Unified 12-tab import interface with live terminal console", table_cell)],
        [Paragraph("Data/ & Models/", table_cell_bold), Paragraph("VTASDbContext.cs, DeviceTbl, CameraTbl, NvrTbl, UserTbl", table_cell), Paragraph("Entity Framework Core schema and relational mappings", table_cell)],
    ]
    t_dir = Table(dir_data, colWidths=[120, 160, 224])
    t_dir.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_primary),
        ('GRID', (0,0), (-1,-1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, c_bg_light]),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(t_dir)
    story.append(Spacer(1, 14))
    
    # ── SECTION 3: MASTER API DIRECTORY ──
    story.append(Paragraph("3. Master API Directory & Endpoints Catalog", h1_style))
    story.append(Paragraph(
        "Below is the complete reference of all system endpoints. Any agent or developer can use this table to make API calls without scanning controller code:",
        body_style
    ))
    
    api_data = [
        [Paragraph("Endpoint", table_cell_header), Paragraph("Verb", table_cell_header), Paragraph("Parameters", table_cell_header), Paragraph("Description & Return", table_cell_header)],
        [Paragraph("/Account/CheckLogin", table_cell_bold), Paragraph("POST", table_cell), Paragraph("Username, Password", table_cell), Paragraph("Validates Argon2id hash; sets Cookie. Returns JSON {success, redirectUrl}.", table_cell)],
        [Paragraph("/Account/Logout", table_cell_bold), Paragraph("POST", table_cell), Paragraph("CSRF Token", table_cell), Paragraph("Signs out cookie, clears HttpContext.Session. Redirects to /Account/Login.", table_cell)],
        [Paragraph("/Account/ShutdownServer", table_cell_bold), Paragraph("POST", table_cell), Paragraph("CSRF Token", table_cell), Paragraph("Gracefully stops the Kestrel background host.", table_cell)],
        [Paragraph("/Home/GetDashboard", table_cell_bold), Paragraph("GET", table_cell), Paragraph("None", table_cell), Paragraph("Returns partial view with live device metrics and status cards.", table_cell)],
        [Paragraph("/BulkUpload/CameraUpload/DownloadTemplate", table_cell_bold), Paragraph("GET", table_cell), Paragraph("None", table_cell), Paragraph("Generates & returns Camera_Template.xlsx (6 columns).", table_cell)],
        [Paragraph("/BulkUpload/CameraUpload/UploadCameraData", table_cell_bold), Paragraph("POST", table_cell), Paragraph("ExcelFile, startRow", table_cell), Paragraph("Ingests cameras, auto-resolves Zone/Street/Building/Unit, returns JSON.", table_cell)],
        [Paragraph("/BulkUpload/NvrUpload/DownloadTemplate", table_cell_bold), Paragraph("GET", table_cell), Paragraph("None", table_cell), Paragraph("Downloads 2-sheet NVR and Channel mapping template.", table_cell)],
        [Paragraph("/BulkUpload/NvrUpload/UploadNVRData", table_cell_bold), Paragraph("POST", table_cell), Paragraph("ExcelFile, startRow", table_cell), Paragraph("Ingests NVRs and channels in batch transaction.", table_cell)],
        [Paragraph("/BulkUpload/SiaPanel/DownloadTemplate", table_cell_bold), Paragraph("GET", table_cell), Paragraph("type, brand", table_cell), Paragraph("Generates template for Smart-i, Texecom, DSC, Securico, etc.", table_cell)],
        [Paragraph("/BulkUpload/SiaPanel/ImportData", table_cell_bold), Paragraph("POST", table_cell), Paragraph("ExcelFile, PanelId, brand", table_cell), Paragraph("Ingests panels and applies JSON zone configurations.", table_cell)],
        [Paragraph("/BulkUpload/GetActiveUpload", table_cell_bold), Paragraph("GET", table_cell), Paragraph("None", table_cell), Paragraph("Global poller returning {hasActive, key, processed, total, status, percent}.", table_cell)],
        [Paragraph("/BulkUpload/Pause", table_cell_bold), Paragraph("POST", table_cell), Paragraph("type", table_cell), Paragraph("Signals loop to pause; saves startRow for seamless resume.", table_cell)],
        [Paragraph("/BulkUpload/Resume", table_cell_bold), Paragraph("POST", table_cell), Paragraph("type", table_cell), Paragraph("Clears pause request and resumes from paused row.", table_cell)],
        [Paragraph("/BulkUpload/ClearUpload", table_cell_bold), Paragraph("POST", table_cell), Paragraph("type (optional)", table_cell), Paragraph("Clears state from memory dictionary.", table_cell)],
        [Paragraph("/Geolocation/GetMapManagement", table_cell_bold), Paragraph("GET", table_cell), Paragraph("None", table_cell), Paragraph("Renders Leaflet GIS map with interactive camera markers.", table_cell)],
        [Paragraph("/Geolocation/GetZones", table_cell_bold), Paragraph("GET", table_cell), Paragraph("None", table_cell), Paragraph("Returns JSON array of all Tier-1 Zones.", table_cell)],
        [Paragraph("/Geolocation/GetStreetsByZone", table_cell_bold), Paragraph("GET", table_cell), Paragraph("zoneId", table_cell), Paragraph("Returns JSON array of Streets linked to given Zone.", table_cell)],
        [Paragraph("/Logs/FetchLogs", table_cell_bold), Paragraph("GET", table_cell), Paragraph("category, search, dates", table_cell), Paragraph("Returns parsed text logs for Live Import Audit console.", table_cell)],
    ]
    t_api = Table(api_data, colWidths=[140, 36, 120, 208])
    t_api.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_primary),
        ('GRID', (0,0), (-1,-1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, c_bg_light]),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
    ]))
    story.append(t_api)
    story.append(Spacer(1, 14))
    
    # ── SECTION 4: DATABASE SCHEMA & MAPPINGS ──
    story.append(Paragraph("4. Database Schema & Relational Structure", h1_style))
    story.append(Paragraph(
        "Database: <b>vtasdata</b> (MS SQL Server). Below are the core tables and why 50+ columns exist even when Excel templates only provide 6 columns:",
        body_style
    ))
    
    db_data = [
        [Paragraph("Table Name", table_cell_header), Paragraph("Key Columns", table_cell_header), Paragraph("Business Purpose & Technical Requirement", table_cell_header)],
        [Paragraph("Device_TBL", table_cell_bold), Paragraph("DevicePrk, DvcNameTxt, DvcDeviceTypeFrk, DvcZoneFrk, DvcStreetFrk, DvcBuildingFrk, DvcUnitFrk, DvcCameraFrk, DvcIsMobileBln", table_cell), Paragraph("Central registry of all physical/virtual assets. Extra 50 columns hold GIS coordinates, icon zoom levels, alarms, and hardware states needed by WonderWall.", table_cell)],
        [Paragraph("Camera_TBL", table_cell_bold), Paragraph("CameraPrk, CamNameTxt, CamLocationTxt, CamIpaddressTxt, CamInstalledDateDtm, CamRemovedStateFrk", table_cell), Paragraph("Camera network configurations and operational lifecycle state. Linked 1:1 with Device_TBL.", table_cell)],
        [Paragraph("GeoRollupCameraLink_TBL", table_cell_bold), Paragraph("GclCameraFrk, GclZoneFrk, GclStreetFrk, GclBuildingFrk, GclUnitFrk", table_cell), Paragraph("High-speed relational bridge enabling instant GIS rollup queries without regex parsing.", table_cell)],
        [Paragraph("CameraZone_TBL", table_cell_bold), Paragraph("CameraZonePrk, CznNameTxt", table_cell), Paragraph("Tier 1 Location: Main plant sectors or geographical zones.", table_cell)],
        [Paragraph("CameraStreet_TBL", table_cell_bold), Paragraph("CameraStreetPrk, CstNameTxt, CstCameraZoneFrk", table_cell), Paragraph("Tier 2 Location: Internal plant roads and avenues.", table_cell)],
        [Paragraph("CameraBuilding_TBL", table_cell_bold), Paragraph("CameraBuildingPrk, CblNameTxt, CblCameraStreetFrk", table_cell), Paragraph("Tier 3 Location: Specific building or workshop structures.", table_cell)],
        [Paragraph("CameraUnit_TBL", table_cell_bold), Paragraph("CameraUnitPrk, CntNameTxt, CntCameraBuildingFrk", table_cell), Paragraph("Tier 4 Location: Granular rooms, control cabins, or units.", table_cell)],
        [Paragraph("User_TBL", table_cell_bold), Paragraph("UserPrk, UsrNameTxt, UsrPasswordTxt, UsrUserRoleFrk", table_cell), Paragraph("System operators and credentials. Password hashes use Argon2id.", table_cell)],
    ]
    t_db = Table(db_data, colWidths=[120, 160, 224])
    t_db.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), c_primary),
        ('GRID', (0,0), (-1,-1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, c_bg_light]),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
    ]))
    story.append(t_db)
    story.append(Spacer(1, 14))
    
    # ── SECTION 5: FRONTEND SPA & BULK UPLOAD TRACKING ──
    story.append(Paragraph("5. Frontend SPA Architecture & Dual Progress Tracking", h1_style))
    story.append(Paragraph(
        "<b>Single Page Architecture:</b> Navigation does not perform full browser reloads. The shell (<i>FirstLayout.cshtml</i>) maintains the top header, sidebar, and background pollers permanently. Clicking menu items calls <code>loadModule(path)</code> which injects views into <code>#dynamic-content-area</code>.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Dual Non-Blocking Progress Bar System:</b><br/>"
        "1. <b>Top-Bar Widget:</b> Positioned on the right side next to the Theme Switcher. Shows Module Badge, <code>X / Y rows</code>, live percentage, animated bar, Pause, Resume, Stop, and Dismiss (✕) buttons.<br/>"
        "2. <b>Non-Blocking Toast Widget:</b> Floating Bootstrap toast at bottom-right with a dedicated <b>Cut Button (✕)</b>. Operators can close/dismiss the floating toast at any time without interrupting the upload.",
        body_style
    ))
    story.append(Spacer(1, 10))
    
    # ── SECTION 6: CONFIGURATION & TROUBLESHOOTING ──
    story.append(Paragraph("6. Configuration & Troubleshooting Knowledge", h1_style))
    story.append(Paragraph(
        "<b>Eliminating the 30-Second Login Delay:</b> The legacy connection string contained <code>ConnectRetryCount=3; ConnectRetryInterval=10; Min Pool Size=10</code>. If latency spiked, the socket took 30s in retries. Setting <code>ConnectRetryCount=1; ConnectRetryInterval=2; Connection Timeout=15; Min Pool Size=1</code> and removing blocking external HTTP downloads in HomeController reduced login time to < 1.5 seconds.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Console SQL Logging (Mute / Unmute):</b> To silence noisy 50-column EF Core SQL logs in the terminal console, <code>appsettings.json</code> uses:<br/>"
        "<code>\"Microsoft.EntityFrameworkCore.Database.Command\": \"Warning\"</code><br/>"
        "<code>\"Microsoft.EntityFrameworkCore.Database.Transaction\": \"Error\"</code><br/>"
        "To unmute for debugging, change <code>Warning</code> to <code>Information</code>. Text logs in <code>Logs/*.txt</code> are always written regardless of this setting.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Accidental Logout Safety:</b> If an operator clicks Logout while an upload is running, the background C# thread continues inserting rows into the database without aborting. A safety prompt confirms if the operator wishes to exit the monitoring UI.",
        body_style
    ))
    
    # Build Document
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"SUCCESS: PDF generated at: {pdf_path}")

if __name__ == "__main__":
    build_pdf()
