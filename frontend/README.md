# TantraNMS Frontend

React 19 + TypeScript 7 + Vite 8 web dashboard for **TantraNMS — Enterprise Network Management System**.

## Scripts

```powershell
npm install      # Install dependencies
npm run dev      # Start Vite dev server (http://localhost:5173, proxies API to :8081)
npm run build    # Type-check and build production bundle to dist/
npm run lint     # Run oxlint checks
npm run preview  # Preview built bundle locally
```

## Embedding Into the Go Backend

After running `npm run build`, copy the compiled output into the Go embed directory:

```powershell
Copy-Item -Path 'dist\*' -Destination '..\backend\internal\web\dist' -Recurse -Force -Exclude 'ProjectDocument'
```

See the root [README.md](../README.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) for full architecture and setup details.
