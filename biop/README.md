# BIOP Dashboard

The application is in the `biop` directory. Run npm commands from that directory
(not the workspace root).

## Run locally

In PowerShell:

```powershell
Set-Location G:\BIOPROJECT\biop
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

The dashboard frontend can start independently. To load live device data, start
the API in a second terminal:

```powershell
Set-Location G:\BIOPROJECT\biop
npm run backend
```

The API uses SQL Server. Configure `SQL_SERVER`, `SQL_DATABASE`, `SQL_USER`, and
`SQL_PASSWORD` in the local `.env` file before starting the backend. The Vite
development server proxies `/api` requests to `http://localhost:8080`.

## Other commands

```powershell
npm run build
npm run lint
```
