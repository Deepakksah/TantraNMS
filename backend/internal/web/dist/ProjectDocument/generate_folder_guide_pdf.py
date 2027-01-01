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
            self.drawString(54, 750, "VTAS — Project Directory & Folder Structure Reference Guide")
            self.setStrokeColor(colors.HexColor("#cbd5e1"))
            self.setLineWidth(0.5)
            self.line(54, 744, 558, 744)
        
        # Footer
        page_str = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(558, 36, page_str)
        self.drawString(54, 36, "VTAS Project Directory Guide — Confidential & Internal Use")
        self.setStrokeColor(colors.HexColor("#cbd5e1"))
        self.setLineWidth(0.5)
        self.line(54, 46, 558, 46)
        
        self.restoreState()

def build_pdf():
    output_dir = os.path.dirname(os.path.abspath(__file__))
    pdf_path = os.path.join(output_dir, "VTAS_Folder_Structure_and_Directory_Guide.pdf")
    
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
    c_primary = colors.HexColor("#0f172a")    # Deep Slate
    c_accent = colors.HexColor("#2563eb")     # Royal Blue
    c_teal = colors.HexColor("#0d9488")       # Teal
    c_muted = colors.HexColor("#475569")      # Muted slate
    c_light_bg = colors.HexColor("#f8fafc")   # Off-white
    c_border = colors.HexColor("#e2e8f0")     # Light border
    c_code_bg = colors.HexColor("#f1f5f9")    # Slate 100
    c_amber = colors.HexColor("#d97706")      # Amber
    c_green = colors.HexColor("#16a34a")      # Green
    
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
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=12,
        leading=16,
        textColor=c_accent,
        spaceAfter=15
    )
    
    meta_style = ParagraphStyle(
        'MetaStyle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=c_muted
    )

    h1_style = ParagraphStyle(
        'Heading1_Custom',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=14,
        leading=18,
        textColor=c_primary,
        spaceBefore=14,
        spaceAfter=8,
        keepWithNext=True
    )
    
    h2_style = ParagraphStyle(
        'Heading2_Custom',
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
        'Body_Custom',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=c_primary,
        spaceAfter=6
    )

    body_bold = ParagraphStyle(
        'Body_Bold',
        parent=body_style,
        fontName='Helvetica-Bold'
    )

    table_cell = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=11.5,
        textColor=c_primary
    )

    table_header = ParagraphStyle(
        'TableHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=12,
        textColor=colors.white
    )

    badge_style = ParagraphStyle(
        'Badge',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=10,
        textColor=colors.white
    )

    callout_text = ParagraphStyle(
        'CalloutText',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12.5,
        textColor=colors.HexColor("#1e293b")
    )

    story = []

    # =========================================================================
    # COVER / HEADER BLOCK
    # =========================================================================
    story.append(Paragraph("VTAS Project Directory Guide", title_style))
    story.append(Paragraph("Complete Folder Structure, Subsystem Roles & Architectural Purpose", subtitle_style))
    
    meta_text = (
        "<b>Application:</b> VTAS Enterprise Surveillance & Device Management System &nbsp;|&nbsp; "
        "<b>Framework:</b> ASP.NET Core (.NET 8) / EF Core<br/>"
        "<b>Audience:</b> Developers, System Architects, Onboarding Engineers & System Administrators<br/>"
        "<b>Scope:</b> Top-level folders, subdirectories, AI tooling (.claude), build artifacts, and data stores."
    )
    story.append(Paragraph(meta_text, meta_style))
    story.append(Spacer(1, 10))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_accent, spaceBefore=4, spaceAfter=14))

    # =========================================================================
    # EXECUTIVE SUMMARY & HIGH-LEVEL CATEGORIZATION
    # =========================================================================
    story.append(Paragraph("1. High-Level Folder Categorization", h1_style))
    story.append(Paragraph(
        "The VTAS codebase is organized into clear functional layers to separate business logic, "
        "data persistence, client-side assets, external hardware SDKs, background processing, and developer tooling. "
        "The table below categorizes every folder by its functional responsibility and lifecycle:",
        body_style
    ))

    overview_data = [
        [
            Paragraph("Category", table_header),
            Paragraph("Directory / Folders", table_header),
            Paragraph("Primary Role & Impact on Runtime", table_header),
            Paragraph("Git Status", table_header)
        ],
        [
            Paragraph("<b>Core Business Logic</b>", table_cell),
            Paragraph("<code>Controllers/</code><br/><code>Services/</code><br/><code>Filters/</code>", table_cell),
            Paragraph("Handles HTTP endpoints, API requests, bulk ingestion loops, and external notifications (Email/SMS). <b>Critical for application execution.</b>", table_cell),
            Paragraph("<font color='#16a34a'><b>Tracked</b></font>", table_cell)
        ],
        [
            Paragraph("<b>Data & Storage Layer</b>", table_cell),
            Paragraph("<code>Data/</code><br/><code>Models/</code>", table_cell),
            Paragraph("EF Core DbContext, DB entity models, schema definitions, and migration mappings. <b>Critical for database operations.</b>", table_cell),
            Paragraph("<font color='#16a34a'><b>Tracked</b></font>", table_cell)
        ],
        [
            Paragraph("<b>User Interface (UI)</b>", table_cell),
            Paragraph("<code>Views/</code><br/><code>wwwroot/</code>", table_cell),
            Paragraph("Razor Pages (.cshtml), layouts, CSS styles, JavaScript client logic, vendor libraries, and video stream caches. <b>Critical for UI.</b>", table_cell),
            Paragraph("<font color='#16a34a'><b>Tracked</b></font>", table_cell)
        ],
        [
            Paragraph("<b>Bulk Data Ingestion</b>", table_cell),
            Paragraph("<code>BulkUploadTemplates/</code><br/><code>BulkUploadJson/</code>", table_cell),
            Paragraph("Sample Excel templates for end-users to download, plus fast server-side JSON caches used during imports.", table_cell),
            Paragraph("<font color='#2563eb'><b>Templates Tracked</b></font><br/><font color='#d97706'>JSON Ignored</font>", table_cell)
        ],
        [
            Paragraph("<b>AI & Dev Tooling</b>", table_cell),
            Paragraph("<code>.claude/</code>", table_cell),
            Paragraph("Permissions and CLI configuration for Claude Code assistant. <b>Zero impact on production execution.</b>", table_cell),
            Paragraph("<font color='#64748b'>Tracked</font>", table_cell)
        ],
        [
            Paragraph("<b>Build & Deployment</b>", table_cell),
            Paragraph("<code>bin/</code>, <code>obj/</code><br/><code>Publish/</code>", table_cell),
            Paragraph("Compiler output, temporary binary objects, and ready-to-deploy IIS production assemblies. Auto-generated during build.", table_cell),
            Paragraph("<font color='#dc2626'><b>Ignored</b></font>", table_cell)
        ],
        [
            Paragraph("<b>Documentation & Tasks</b>", table_cell),
            Paragraph("<code>ProjectDocument/</code><br/><code>Tasks/</code><br/><code>Screensort/</code>", table_cell),
            Paragraph("Architectural specs, generated PDF guides, Python PDF scripts, developer task logs, and visual UI reference snapshots.", table_cell),
            Paragraph("<font color='#16a34a'><b>Tracked</b></font>", table_cell)
        ],
    ]

    t_overview = Table(overview_data, colWidths=[110, 115, 215, 64])
    t_overview.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_primary),
        ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('INNERGRID', (0, 0), (-1, -1), 0.5, c_border),
        ('BOX', (0, 0), (-1, -1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, c_light_bg]),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_overview)
    story.append(Spacer(1, 14))

    # =========================================================================
    # DETAILED FOLDER DIRECTORY BREAKDOWN
    # =========================================================================
    story.append(Paragraph("2. Deep-Dive: Directory Roles & Contents", h1_style))

    # .claude
    story.append(Paragraph("<code>.claude/</code> — AI Coding Assistant Permissions", h2_style))
    story.append(Paragraph(
        "<b>Role:</b> Contains local configuration and permissions for the <b>Claude Code CLI</b> developer tool.<br/>"
        "<b>Key File:</b> <code>settings.local.json</code> stores pre-approved terminal execution rules (e.g. <code>dotnet build</code>, <code>Get-Process</code>).<br/>"
        "<b>Importance:</b> It enables the AI assistant to run harmless build and status commands without prompting the developer every single time. "
        "<b>It has zero influence on the web application runtime, security, or database.</b>",
        body_style
    ))

    # Controllers
    story.append(Paragraph("<code>Controllers/</code> — Core API & MVC Request Handlers", h2_style))
    story.append(Paragraph(
        "<b>Role:</b> The central routing and business logic hub of VTAS. Receives HTTP requests from the browser, orchestrates database actions, and returns Views or JSON APIs.<br/>"
        "<b>Key Files & Subdirectories:</b>",
        body_style
    ))

    controllers_data = [
        [Paragraph("File / Subfolder", table_header), Paragraph("Description & Responsibility", table_header)],
        [Paragraph("<code>AccountController.cs</code>", table_cell), Paragraph("User authentication, session management, Device Master views, GeoRollup hierarchy, and macro configuration.", table_cell)],
        [Paragraph("<code>HomeController.cs</code>", table_cell), Paragraph("Dashboard statistics, system overview, live alarm metrics, and landing navigation.", table_cell)],
        [Paragraph("<code>LogsController.cs</code>", table_cell), Paragraph("Real-time log viewer, live streaming of upload and system text logs (e.g. <code>camera_upload.log</code>).", table_cell)],
        [Paragraph("<code>DeviceController.cs</code>", table_cell), Paragraph("RESTful endpoints for querying and manipulating camera, NVR, and sensor device records.", table_cell)],
        [Paragraph("<code>EscalationController.cs</code>", table_cell), Paragraph("Alert escalation matrices, email/SMS notification dispatch logic on alarm triggers.", table_cell)],
        [Paragraph("<code>GeolocationController.cs</code>", table_cell), Paragraph("Zone, Street, Building, and Unit geographic mapping and GPS coordinate management.", table_cell)],
        [Paragraph("<code>PanelController.cs</code>", table_cell), Paragraph("Hardware panel communication, status polling, and alarm state management.", table_cell)],
        [Paragraph("<code>BulkUpload/</code>", table_cell), Paragraph("<b>Bulk Ingestion Engine:</b> Contains <code>CameraUploadController</code>, <code>NvrUploadController</code>, <code>SiaPanelController</code>, <code>PersonUploadController</code>, and <code>UploadProgressTracker</code> (thread-safe state & pause/resume).", table_cell)],
    ]
    t_controllers = Table(controllers_data, colWidths=[150, 354])
    t_controllers.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_accent),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('INNERGRID', (0, 0), (-1, -1), 0.5, c_border),
        ('BOX', (0, 0), (-1, -1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, c_light_bg]),
        ('TOPPADDING', (0, 0), (-1, -1), 3),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
    ]))
    story.append(t_controllers)
    story.append(Spacer(1, 10))

    # Data & Models
    story.append(Paragraph("<code>Data/</code> & <code>Models/</code> — Database & Entity Architecture", h2_style))
    story.append(Paragraph(
        "<b>Data/VTASDbContext.cs:</b> The Entity Framework Core DbContext (over 800 KB). Defines table relationships, foreign key constraints, column data types, indices, and execution strategies for over 80 database tables.<br/>"
        "<b>Models/:</b> Contains strongly-typed C# entity classes (e.g., <code>CameraTbl</code>, <code>DeviceTbl</code>, <code>GeoRollupCameraLinkTbl</code>, <code>PersonTbl</code>, <code>ProEventTbl</code>) as well as Data Transfer Objects (DTOs) and ViewModels.",
        body_style
    ))

    # Services
    story.append(Paragraph("<code>Services/</code> — Background & External Integration Services", h2_style))
    story.append(Paragraph(
        "Contains encapsulated business services injected via ASP.NET Core Dependency Injection (DI):<br/>"
        "• <b><code>Email/</code>:</b> <code>SmtpEmailSender</code>, <code>SmtpValidator</code>, <code>SmtpProfile</code> — Handles MailKit/MimeKit SMTP email dispatch for alarm alerts and user password notifications.<br/>"
        "• <b><code>Sms/</code>:</b> <code>SmsGatewaySender</code>, <code>SmsRequestBuilder</code>, <code>SmsValidator</code> — Formats and dispatches SMS alerts through external HTTP gateways.<br/>"
        "• <b><code>NvrSdk/</code>:</b> Hardware-level vendor communication protocols, RTSP stream URI generation, and NVR device discovery.",
        body_style
    ))

    # Views & wwwroot
    story.append(Paragraph("<code>Views/</code> & <code>wwwroot/</code> — User Interface & Static Assets", h2_style))
    story.append(Paragraph(
        "• <b><code>Views/Account/FirstLayout/FirstLayout.cshtml</code>:</b> The master application layout shell. Hosts the top navigation bar, live non-blocking upload progress widget, pause/resume/stop controls, theme switcher, and global toast notifications.<br/>"
        "• <b><code>Views/Account/Camera/</code>, <code>Views/Account/NvrSetup/</code>:</b> Modular Razor partials for device configuration.<br/>"
        "• <b><code>Views/Upload/_BulkUpload.cshtml</code>:</b> The interactive bulk file upload modal interface.<br/>"
        "• <b><code>wwwroot/css/</code>, <code>js/</code>, <code>lib/</code>:</b> Static assets including Bootstrap 5, FontAwesome, jQuery, custom responsive stylesheets, and frontend script modules.<br/>"
        "• <b><code>wwwroot/streams/</code>:</b> Dynamic temporary cache buffer for active camera RTSP/HLS live video feeds.",
        body_style
    ))

    story.append(PageBreak())

    # =========================================================================
    # PAGE 2: BULK UPLOAD, ARTIFACTS, MAINTENANCE & SAFETY
    # =========================================================================
    story.append(Paragraph("3. Bulk Upload Subsystem Directories", h1_style))
    story.append(Paragraph(
        "VTAS features an enterprise-grade Excel bulk import engine capable of parsing thousands of records "
        "with real-time progress broadcasting, background concurrency, and row-level database transactions:",
        body_style
    ))

    bulk_data = [
        [Paragraph("Directory", table_header), Paragraph("Type", table_header), Paragraph("Purpose & Operational Details", table_header)],
        [
            Paragraph("<code>BulkUploadTemplates/</code>", table_cell),
            Paragraph("Static Templates", table_cell),
            Paragraph("Contains downloadable sample spreadsheet templates (<code>Camera_Import_Template.xlsx</code>, <code>NVR_Template.xlsx</code>, etc.) that end-users download, populate with device parameters, and upload.", table_cell)
        ],
        [
            Paragraph("<code>BulkUploadJson/</code>", table_cell),
            Paragraph("Temporary Cache", table_cell),
            Paragraph("When a large Excel file is uploaded, the backend streams the parsed rows into temporary JSON chunks in this folder. This avoids holding massive row collections in RAM, preventing memory spikes during multi-thousand row imports.", table_cell)
        ],
        [
            Paragraph("<code>Controllers/BulkUpload/</code>", table_cell),
            Paragraph("Engine Handlers", table_cell),
            Paragraph("Specialized controllers executing database transactions per row, error handling, rollback safety, and state synchronization with <code>UploadProgressTracker</code>.", table_cell)
        ]
    ]
    t_bulk = Table(bulk_data, colWidths=[120, 84, 300])
    t_bulk.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_teal),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('INNERGRID', (0, 0), (-1, -1), 0.5, c_border),
        ('BOX', (0, 0), (-1, -1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, c_light_bg]),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_bulk)
    story.append(Spacer(1, 14))

    story.append(Paragraph("4. Documentation, Tooling & Operational Directories", h1_style))
    story.append(Paragraph(
        "These directories support developer collaboration, project tracking, and enterprise documentation:",
        body_style
    ))

    doc_data = [
        [Paragraph("Directory", table_header), Paragraph("Contents & Primary Purpose", table_header)],
        [
            Paragraph("<code>ProjectDocument/</code>", table_cell),
            Paragraph("<b>Central Technical Archive:</b><br/>"
                      "• <code>README.md</code> — 26 KB comprehensive architectural specification and API reference.<br/>"
                      "• <code>VTAS_Comprehensive_Project_Documentation.pdf</code> — Complete technical manual.<br/>"
                      "• <code>VTAS_Folder_Structure_and_Directory_Guide.pdf</code> — This directory reference manual.<br/>"
                      "• <code>generate_pdf.py</code> & <code>generate_folder_guide_pdf.py</code> — Automated PDF generation scripts.", table_cell)
        ],
        [
            Paragraph("<code>Tasks/</code>", table_cell),
            Paragraph("<b>Sprint & Task Management:</b> Contains <code>README.md</code> tracking active feature backlogs, bug fixes, implementation notes, and milestone completions.", table_cell)
        ],
        [
            Paragraph("<code>Screensort/</code>", table_cell),
            Paragraph("<b>Visual UI References:</b> Contains historical screenshot captures of UI screens, alarm dialogs, and table layouts used during interface refactoring.", table_cell)
        ],
        [
            Paragraph("<code>Publish/</code>", table_cell),
            Paragraph("<b>Production Release Bundle:</b> Pre-compiled binaries (<code>VTASProject.dll</code>), runtime dependencies, and web configs produced by <code>publish.bat</code> for deployment to IIS servers.", table_cell)
        ],
        [
            Paragraph("<code>Properties/</code>", table_cell),
            Paragraph("<b>Environment Profiles:</b> Contains <code>launchSettings.json</code> which defines local HTTP ports (e.g. <code>http://0.0.0.0:8091</code>), environment variables, and IIS Express profiles.", table_cell)
        ]
    ]
    t_doc = Table(doc_data, colWidths=[120, 384])
    t_doc.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_primary),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('INNERGRID', (0, 0), (-1, -1), 0.5, c_border),
        ('BOX', (0, 0), (-1, -1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, c_light_bg]),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_doc)
    story.append(Spacer(1, 14))

    # =========================================================================
    # MAINTENANCE, CLEANUP & SAFETY MATRIX
    # =========================================================================
    story.append(Paragraph("5. Maintenance, Cleanup & Safe Deletion Matrix", h1_style))
    story.append(Paragraph(
        "When performing disk cleanup or preparing git commits, refer to this safety matrix before deleting or modifying folders:",
        body_style
    ))

    matrix_data = [
        [
            Paragraph("Directory", table_header),
            Paragraph("Safe to Delete?", table_header),
            Paragraph("Regeneration Behavior & Guidance", table_header)
        ],
        [
            Paragraph("<code>bin/</code> & <code>obj/</code>", table_cell),
            Paragraph("<font color='#16a34a'><b>YES (Safe)</b></font>", table_cell),
            Paragraph("Automatically recreated on the next <code>dotnet build</code> or <code>dotnet run</code>. Ideal to delete if facing build caching bugs.", table_cell)
        ],
        [
            Paragraph("<code>Publish/</code>", table_cell),
            Paragraph("<font color='#16a34a'><b>YES (Safe)</b></font>", table_cell),
            Paragraph("Re-generated anytime by running <code>publish.bat</code>. Kept in <code>.gitignore</code> to keep repo size small.", table_cell)
        ],
        [
            Paragraph("<code>BulkUploadJson/</code>", table_cell),
            Paragraph("<font color='#16a34a'><b>YES (Safe)</b></font>", table_cell),
            Paragraph("Can be safely cleared when no upload is currently active. Automatically populates during bulk imports.", table_cell)
        ],
        [
            Paragraph("<code>.claude/</code>", table_cell),
            Paragraph("<font color='#d97706'><b>Optional</b></font>", table_cell),
            Paragraph("Safe to delete, but Claude Code will re-ask for command execution permissions on next launch.", table_cell)
        ],
        [
            Paragraph("<code>Controllers/</code>, <code>Data/</code>, <code>Views/</code>, <code>Models/</code>, <code>Services/</code>", table_cell),
            Paragraph("<font color='#dc2626'><b>NEVER DELETE</b></font>", table_cell),
            Paragraph("<b>CRITICAL SOURCE CODE.</b> Deletion will cause catastrophic application failure and loss of core functionality.", table_cell)
        ],
        [
            Paragraph("<code>BulkUploadTemplates/</code>", table_cell),
            Paragraph("<font color='#dc2626'><b>NEVER DELETE</b></font>", table_cell),
            Paragraph("Required for user downloads. Missing templates will cause 404 errors when users click 'Download Template'.", table_cell)
        ],
    ]
    t_matrix = Table(matrix_data, colWidths=[120, 94, 290])
    t_matrix.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_accent),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('INNERGRID', (0, 0), (-1, -1), 0.5, c_border),
        ('BOX', (0, 0), (-1, -1), 0.5, c_border),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, c_light_bg]),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_matrix)
    story.append(Spacer(1, 14))

    # Concluding Callout
    callout_content = [
        [
            Paragraph(
                "<b>Quick Reference Summary for New Team Members:</b><br/>"
                "• <b>To change UI:</b> Edit <code>Views/</code> and <code>wwwroot/</code>.<br/>"
                "• <b>To modify APIs / Business Logic:</b> Edit <code>Controllers/</code> and <code>Services/</code>.<br/>"
                "• <b>To adjust Database Mappings:</b> Edit <code>Data/VTASDbContext.cs</code> and <code>Models/</code>.<br/>"
                "• <b>To understand System Architecture:</b> Read <code>ProjectDocument/README.md</code> and the generated PDFs.",
                callout_text
            )
        ]
    ]
    t_callout = Table(callout_content, colWidths=[504])
    t_callout.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_code_bg),
        ('BOX', (0, 0), (-1, -1), 1, c_accent),
        ('TOPPADDING', (0, 0), (-1, -1), 8),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
        ('LEFTPADDING', (0, 0), (-1, -1), 12),
        ('RIGHTPADDING', (0, 0), (-1, -1), 12),
    ]))
    story.append(t_callout)

    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"Directory Guide PDF successfully built: {pdf_path}")

if __name__ == "__main__":
    build_pdf()
