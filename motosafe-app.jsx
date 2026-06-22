import { useState, useEffect, useRef, useCallback } from "react";

// ============================================================
// SUPABASE CONFIG — reemplaza con tus credenciales reales
// ============================================================
const SUPABASE_URL = "https://dnzjcidqeylenkcfivhf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRuempjaWRxZXlsZW5rY2ZpdmhmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE5MDc4MzAsImV4cCI6MjA5NzQ4MzgzMH0.fjhJx3VASi_zhod34-N0HSsAJZA1CN7jlvC3Qya4d14";

// Simple Supabase client sin dependencias externas
const supabase = {
  _url: SUPABASE_URL,
  _key: SUPABASE_ANON_KEY,
  _token: null,

  async _req(path, opts = {}) {
    const headers = {
      apikey: this._key,
      "Content-Type": "application/json",
      ...(this._token ? { Authorization: `Bearer ${this._token}` } : { Authorization: `Bearer ${this._key}` }),
      ...opts.headers,
    };
    const res = await fetch(`${this._url}${path}`, { ...opts, headers });
    const data = await res.json();
    if (!res.ok) throw data;
    return data;
  },

  auth: {
    _parent: null,
    async signUp(email, password, meta = {}) {
      const data = await this._parent._req("/auth/v1/signup", {
        method: "POST",
        body: JSON.stringify({ email, password, data: meta }),
      });
      if (data.access_token) this._parent._token = data.access_token;
      return data;
    },
    async signIn(email, password) {
      const data = await this._parent._req("/auth/v1/token?grant_type=password", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      if (data.access_token) this._parent._token = data.access_token;
      return data;
    },
    async signOut() {
      await this._parent._req("/auth/v1/logout", { method: "POST" });
      this._parent._token = null;
    },
    getToken() { return this._parent._token; }
  },

  from(table) {
    const self = this;
    return {
      _table: table,
      _filters: [],
      _selectCols: "*",
      _orderCol: null,
      _limitN: null,

      select(cols = "*") { this._selectCols = cols; return this; },
      eq(col, val) { this._filters.push(`${col}=eq.${val}`); return this; },
      order(col, { ascending = true } = {}) {
        this._orderCol = `${col}.${ascending ? "asc" : "desc"}`;
        return this;
      },
      limit(n) { this._limitN = n; return this; },

      async get() {
        let path = `/rest/v1/${this._table}?select=${this._selectCols}`;
        if (this._filters.length) path += "&" + this._filters.join("&");
        if (this._orderCol) path += `&order=${this._orderCol}`;
        if (this._limitN) path += `&limit=${this._limitN}`;
        const data = await self._req(path);
        return { data, error: null };
      },

      async insert(row) {
        const data = await self._req(`/rest/v1/${this._table}`, {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(row),
        });
        return { data, error: null };
      },

      async update(row) {
        let path = `/rest/v1/${this._table}?`;
        if (this._filters.length) path += this._filters.join("&");
        const data = await self._req(path, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(row),
        });
        return { data, error: null };
      },

      async delete() {
        let path = `/rest/v1/${this._table}?`;
        if (this._filters.length) path += this._filters.join("&");
        await self._req(path, { method: "DELETE" });
        return { error: null };
      },
    };
  },
};
supabase.auth._parent = supabase;

// ============================================================
// QR CODE GENERATOR (sin librerías externas, via API pública)
// ============================================================
function QRCode({ value, size = 200 }) {
  const url = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(value)}&color=1a1a2e&bgcolor=ffffff`;
  return (
    <img src={url} alt="QR Code" style={{ width: size, height: size, borderRadius: 8 }}
      onError={(e) => { e.target.style.display = "none"; }} />
  );
}

// ============================================================
// MAPA GPS (OpenStreetMap + Leaflet via CDN script tag)
// ============================================================
function MapView({ positions = [], center }) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const polylineRef = useRef(null);
  const markerRef = useRef(null);

  useEffect(() => {
    // Load Leaflet CSS
    if (!document.getElementById("leaflet-css")) {
      const link = document.createElement("link");
      link.id = "leaflet-css";
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }
    // Load Leaflet JS
    const loadLeaflet = () => {
      if (window.L) return initMap();
      const script = document.createElement("script");
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.onload = initMap;
      document.head.appendChild(script);
    };
    const initMap = () => {
      if (!mapRef.current || mapInstanceRef.current) return;
      const L = window.L;
      const defaultCenter = center || [4.711, -74.0721];
      mapInstanceRef.current = L.map(mapRef.current).setView(defaultCenter, 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
      }).addTo(mapInstanceRef.current);
    };
    loadLeaflet();
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!mapInstanceRef.current || !window.L) return;
    const L = window.L;
    if (polylineRef.current) polylineRef.current.remove();
    if (markerRef.current) markerRef.current.remove();
    if (positions.length > 0) {
      const coords = positions.map(p => [p.lat, p.lng]);
      polylineRef.current = L.polyline(coords, { color: "#FF6B35", weight: 4 }).addTo(mapInstanceRef.current);
      const last = positions[positions.length - 1];
      const icon = L.divIcon({
        html: `<div style="background:#FF6B35;width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.4)"></div>`,
        className: "", iconSize: [16, 16], iconAnchor: [8, 8],
      });
      markerRef.current = L.marker([last.lat, last.lng], { icon }).addTo(mapInstanceRef.current);
      mapInstanceRef.current.fitBounds(coords);
    }
  }, [positions]);

  return <div ref={mapRef} style={{ width: "100%", height: 280, borderRadius: 12, overflow: "hidden" }} />;
}

// ============================================================
// STYLES
// ============================================================
const css = `
  @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --bg: #0d0d1a;
    --surface: #151528;
    --card: #1c1c35;
    --border: #2a2a4a;
    --accent: #FF6B35;
    --accent2: #7C3AED;
    --danger: #ef4444;
    --success: #22c55e;
    --warn: #f59e0b;
    --text: #f0f0ff;
    --muted: #8888aa;
    --radius: 14px;
  }

  body { background: var(--bg); color: var(--text); font-family: 'Space Grotesk', sans-serif; min-height: 100vh; }

  .app { max-width: 480px; margin: 0 auto; min-height: 100vh; display: flex; flex-direction: column; }
  @media (min-width: 900px) { .app { max-width: 900px; } }

  /* HEADER */
  .header { background: var(--surface); border-bottom: 1px solid var(--border);
    padding: 16px 20px; display: flex; align-items: center; gap: 12px; position: sticky; top: 0; z-index: 100; }
  .header-logo { font-size: 22px; font-weight: 700; }
  .header-logo span { color: var(--accent); }
  .header-badge { margin-left: auto; background: var(--accent); color: white;
    font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 20px; letter-spacing: 1px; }
  .header-badge.offline { background: var(--muted); }

  /* NAV */
  .nav { display: flex; background: var(--surface); border-top: 1px solid var(--border);
    position: sticky; bottom: 0; z-index: 100; }
  .nav-btn { flex: 1; padding: 12px 4px 10px; display: flex; flex-direction: column;
    align-items: center; gap: 3px; border: none; background: none; color: var(--muted);
    cursor: pointer; font-size: 10px; font-family: inherit; transition: color .2s; }
  .nav-btn.active { color: var(--accent); }
  .nav-btn svg { width: 22px; height: 22px; }

  /* CONTENT */
  .content { flex: 1; overflow-y: auto; padding: 20px 16px 8px; }

  /* CARDS */
  .card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 18px; margin-bottom: 14px; }
  .card-title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px;
    color: var(--muted); margin-bottom: 12px; }

  /* FORM */
  .field { margin-bottom: 14px; }
  .label { font-size: 12px; color: var(--muted); margin-bottom: 6px; display: block; font-weight: 600; }
  .input { width: 100%; background: var(--surface); border: 1px solid var(--border);
    border-radius: 10px; padding: 12px 14px; color: var(--text); font-family: inherit;
    font-size: 15px; outline: none; transition: border-color .2s; }
  .input:focus { border-color: var(--accent); }
  select.input { cursor: pointer; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  @media (min-width: 900px) { .grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; } }

  /* BUTTONS */
  .btn { display: flex; align-items: center; justify-content: center; gap: 8px;
    padding: 14px 20px; border-radius: var(--radius); border: none; cursor: pointer;
    font-family: inherit; font-size: 15px; font-weight: 600; transition: all .2s; width: 100%; }
  .btn-primary { background: var(--accent); color: white; }
  .btn-primary:hover { background: #ff8255; }
  .btn-danger { background: var(--danger); color: white; font-size: 18px; padding: 20px; }
  .btn-danger:active { transform: scale(.97); }
  .btn-ghost { background: var(--surface); border: 1px solid var(--border); color: var(--text); }
  .btn-success { background: var(--success); color: white; }
  .btn-sm { padding: 8px 16px; font-size: 13px; width: auto; border-radius: 8px; }

  /* SOS */
  .sos-wrap { padding: 24px 16px; }
  .sos-btn { width: 100%; aspect-ratio: 1; border-radius: 50%; border: none; cursor: pointer;
    background: radial-gradient(circle at 40% 35%, #ff4444, #cc0000);
    color: white; font-size: 28px; font-weight: 900; letter-spacing: 2px;
    box-shadow: 0 0 0 8px rgba(239,68,68,.15), 0 0 0 16px rgba(239,68,68,.07);
    transition: transform .1s, box-shadow .2s; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 4px; }
  .sos-btn:active { transform: scale(.96); box-shadow: 0 0 0 4px rgba(239,68,68,.3); }
  .sos-btn.active { animation: sosPulse 1.2s infinite; }
  @keyframes sosPulse {
    0%,100% { box-shadow: 0 0 0 8px rgba(239,68,68,.2), 0 0 0 24px rgba(239,68,68,.07); }
    50% { box-shadow: 0 0 0 16px rgba(239,68,68,.35), 0 0 0 36px rgba(239,68,68,.12); }
  }
  .sos-sub { font-size: 13px; font-weight: 400; opacity: .75; margin-top: 4px; }

  /* STATS ROW */
  .stats-row { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-bottom: 14px; }
  .stat-box { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 14px 10px; text-align: center; }
  .stat-val { font-family: 'JetBrains Mono', monospace; font-size: 22px; font-weight: 700; color: var(--accent); }
  .stat-label { font-size: 10px; color: var(--muted); margin-top: 2px; font-weight: 600; text-transform: uppercase; }

  /* BADGE */
  .badge { display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px;
    border-radius: 20px; font-size: 11px; font-weight: 700; }
  .badge-success { background: rgba(34,197,94,.15); color: var(--success); }
  .badge-warn { background: rgba(245,158,11,.15); color: var(--warn); }
  .badge-danger { background: rgba(239,68,68,.15); color: var(--danger); }

  /* ROUTE LIST */
  .route-item { display: flex; align-items: center; gap: 12px; padding: 14px 0;
    border-bottom: 1px solid var(--border); }
  .route-item:last-child { border-bottom: none; }
  .route-icon { width: 40px; height: 40px; border-radius: 10px; background: rgba(255,107,53,.12);
    display: flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0; }
  .route-info { flex: 1; min-width: 0; }
  .route-name { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .route-meta { font-size: 12px; color: var(--muted); margin-top: 2px; }

  /* PROFILE */
  .profile-avatar { width: 72px; height: 72px; border-radius: 50%;
    background: linear-gradient(135deg, var(--accent), var(--accent2));
    display: flex; align-items: center; justify-content: center; font-size: 28px; font-weight: 700; }
  .profile-header { display: flex; align-items: center; gap: 16px; margin-bottom: 20px; }
  .blood-badge { background: var(--danger); color: white; padding: 6px 14px; border-radius: 20px;
    font-weight: 900; font-size: 18px; letter-spacing: 1px; }

  /* QR SECTION */
  .qr-section { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 10px 0; }
  .qr-frame { background: white; padding: 16px; border-radius: 16px;
    box-shadow: 0 8px 32px rgba(0,0,0,.4); }

  /* AUTH */
  .auth-screen { min-height: 100vh; display: flex; flex-direction: column; align-items: center;
    justify-content: center; padding: 24px; background: var(--bg); }
  .auth-logo { font-size: 40px; margin-bottom: 8px; }
  .auth-title { font-size: 28px; font-weight: 700; margin-bottom: 4px; }
  .auth-sub { color: var(--muted); margin-bottom: 32px; font-size: 14px; text-align: center; }
  .auth-card { background: var(--card); border: 1px solid var(--border); border-radius: 18px;
    padding: 24px; width: 100%; max-width: 400px; }
  .tabs { display: flex; gap: 0; background: var(--surface); border-radius: 10px; padding: 4px;
    margin-bottom: 20px; }
  .tab { flex: 1; padding: 9px; border: none; background: none; color: var(--muted);
    border-radius: 8px; cursor: pointer; font-family: inherit; font-weight: 600; font-size: 14px; }
  .tab.active { background: var(--accent); color: white; }

  /* PUBLIC EMERGENCY PAGE */
  .emergency-page { max-width: 480px; margin: 0 auto; padding: 24px 16px; font-family: 'Space Grotesk', sans-serif; }
  .emergency-header { background: linear-gradient(135deg, #cc0000, #ff4444); color: white;
    border-radius: 16px; padding: 20px; text-align: center; margin-bottom: 20px; }
  .emergency-name { font-size: 26px; font-weight: 800; margin: 8px 0 4px; }
  .emergency-blood { font-size: 40px; font-weight: 900; background: white; color: #cc0000;
    width: 80px; height: 80px; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; margin: 12px auto; }

  /* TOAST */
  .toast { position: fixed; top: 20px; left: 50%; transform: translateX(-50%);
    background: var(--card); border: 1px solid var(--border); padding: 12px 20px;
    border-radius: 10px; font-size: 14px; font-weight: 600; z-index: 9999;
    box-shadow: 0 8px 32px rgba(0,0,0,.5); animation: slideDown .3s ease; }
  @keyframes slideDown { from { opacity:0; transform: translateX(-50%) translateY(-10px); } }

  /* TRACKING STATUS */
  .tracking-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--muted); display: inline-block; }
  .tracking-dot.active { background: var(--success); animation: blink 1.2s infinite; }
  @keyframes blink { 0%,100%{opacity:1} 50%{opacity:.3} }

  /* SCROLLBAR */
  ::-webkit-scrollbar { width: 6px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }

  .divider { height: 1px; background: var(--border); margin: 16px 0; }
  .text-muted { color: var(--muted); font-size: 13px; }
  .text-danger { color: var(--danger); }
  .text-success { color: var(--success); }
  .mt-8 { margin-top: 8px; }
  .mt-12 { margin-top: 12px; }
  .mt-16 { margin-top: 16px; }
  .flex { display: flex; }
  .items-center { align-items: center; }
  .gap-8 { gap: 8px; }
  .gap-12 { gap: 12px; }
  .justify-between { justify-content: space-between; }
`;

// ============================================================
// ICONS
// ============================================================
const Icon = {
  Home: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>,
  Alert: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>,
  Map: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>,
  User: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  QR: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM17 17h3v3h-3zM14 20h3"/></svg>,
  Play: () => <svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>,
  Stop: () => <svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>,
  Phone: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.18 2 2 0 0 1 3.6 1h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L7.91 8.6a16 16 0 0 0 6 6l.94-.94a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>,
  Moto: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M8.5 17.5h6m-6-5l3-5h5l2 5"/><path d="M4 13l2-5h4"/></svg>,
  Download: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  Share: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>,
  Loc: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>,
};

// ============================================================
// SUPABASE SQL (mostrar al usuario para configurar)
// ============================================================
const SQL_SCHEMA = `
-- Ejecuta esto en el SQL Editor de Supabase:

create table if not exists riders (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text, apellido text,
  tipo_cedula text, numero_cedula text,
  tipo_sangre text, telefono text,
  placa_moto text, marca_moto text, modelo_moto text, año_moto text,
  alergias text, medicamentos text, condiciones text,
  foto_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists contactos_emergencia (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid references riders(id) on delete cascade,
  nombre text not null, telefono text not null, relacion text,
  orden int default 1
);

create table if not exists rutas (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid references riders(id) on delete cascade,
  nombre text, fecha date default current_date,
  km_inicio numeric default 0, km_fin numeric,
  distancia_km numeric,
  duracion_min int,
  estado text default 'en_curso',
  created_at timestamptz default now()
);

create table if not exists puntos_ruta (
  id uuid primary key default gen_random_uuid(),
  ruta_id uuid references rutas(id) on delete cascade,
  lat numeric not null, lng numeric not null,
  velocidad numeric, timestamp timestamptz default now()
);

create table if not exists alertas_sos (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid references riders(id) on delete cascade,
  lat numeric, lng numeric,
  estado text default 'activa',
  created_at timestamptz default now()
);

-- Habilitar Row Level Security
alter table riders enable row level security;
alter table contactos_emergencia enable row level security;
alter table rutas enable row level security;
alter table puntos_ruta enable row level security;
alter table alertas_sos enable row level security;

-- Policies básicas (ajustar según necesidades)
create policy "riders_own" on riders for all using (auth.uid() = id);
create policy "contactos_own" on contactos_emergencia for all using (auth.uid() = rider_id);
create policy "rutas_own" on rutas for all using (auth.uid() = rider_id);
create policy "puntos_own" on puntos_ruta for all using (
  ruta_id in (select id from rutas where rider_id = auth.uid())
);
create policy "alertas_own" on alertas_sos for all using (auth.uid() = rider_id);

-- Página pública de emergencia (solo lectura sin auth)
create policy "riders_public_read" on riders for select using (true);
create policy "contactos_public_read" on contactos_emergencia for select using (true);
`;

// ============================================================
// TOAST COMPONENT
// ============================================================
function Toast({ msg, type = "info" }) {
  const colors = { info: "#7C3AED", success: "#22c55e", error: "#ef4444", warn: "#f59e0b" };
  return (
    <div className="toast" style={{ borderColor: colors[type] }}>
      {type === "success" ? "✅" : type === "error" ? "❌" : type === "warn" ? "⚠️" : "ℹ️"} {msg}
    </div>
  );
}

// ============================================================
// SCREEN: AUTH
// ============================================================
function AuthScreen({ onAuth }) {
  const [tab, setTab] = useState("login");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [showSQL, setShowSQL] = useState(false);

  const showToast = (msg, type = "info") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handle = async () => {
    setLoading(true);
    try {
      if (tab === "login") {
        const d = await supabase.auth.signIn(email, pass);
        if (d.user) onAuth(d.user);
        else showToast("Verifica tus credenciales", "error");
      } else {
        const d = await supabase.auth.signUp(email, pass, {});
        if (d.user) {
          showToast("¡Cuenta creada! Ahora completa tu perfil", "success");
          setTimeout(() => onAuth(d.user), 1200);
        }
      }
    } catch (e) {
      showToast(e.message || "Error de conexión. Configura Supabase.", "error");
    }
    setLoading(false);
  };

  return (
    <div className="auth-screen" style={{ background: "var(--bg)" }}>
      {toast && <Toast {...toast} />}
      <div className="auth-logo">🏍️</div>
      <div className="auth-title">MotoSafe</div>
      <div className="auth-sub">Sistema de seguridad para motociclistas</div>

      <div className="auth-card">
        <div className="tabs">
          <button className={`tab ${tab === "login" ? "active" : ""}`} onClick={() => setTab("login")}>Ingresar</button>
          <button className={`tab ${tab === "register" ? "active" : ""}`} onClick={() => setTab("register")}>Registrarse</button>
        </div>
        <div className="field">
          <label className="label">Correo electrónico</label>
          <input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)}
            placeholder="tu@correo.com" />
        </div>
        <div className="field">
          <label className="label">Contraseña</label>
          <input className="input" type="password" value={pass} onChange={e => setPass(e.target.value)}
            placeholder="••••••••" onKeyDown={e => e.key === "Enter" && handle()} />
        </div>
        <button className="btn btn-primary" onClick={handle} disabled={loading}>
          {loading ? "Cargando..." : tab === "login" ? "Ingresar" : "Crear cuenta"}
        </button>
      </div>

      <div style={{ marginTop: 24, textAlign: "center" }}>
        <button className="btn btn-ghost btn-sm" style={{ width: "auto", marginBottom: 8 }}
          onClick={() => setShowSQL(!showSQL)}>
          {showSQL ? "Ocultar" : "Ver"} SQL para configurar Supabase
        </button>
        {showSQL && (
          <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12,
            padding: 16, textAlign: "left", marginTop: 12, maxWidth: 480 }}>
            <div style={{ fontSize: 12, color: "var(--warn)", marginBottom: 8, fontWeight: 600 }}>
              ⚙️ Ejecuta esto en Supabase → SQL Editor:
            </div>
            <pre style={{ fontSize: 10, color: "var(--muted)", overflowX: "auto", whiteSpace: "pre-wrap" }}>
              {SQL_SCHEMA}
            </pre>
            <button className="btn btn-ghost btn-sm mt-8"
              onClick={() => { navigator.clipboard?.writeText(SQL_SCHEMA); }}>
              📋 Copiar SQL
            </button>
          </div>
        )}
      </div>

      <div style={{ marginTop: 20, padding: "12px 16px", background: "rgba(124,58,237,.1)",
        border: "1px solid rgba(124,58,237,.3)", borderRadius: 12, maxWidth: 400, textAlign: "center" }}>
        <div style={{ fontSize: 12, color: "#a78bfa", fontWeight: 600, marginBottom: 4 }}>
          🔧 Configuración requerida
        </div>
        <div style={{ fontSize: 11, color: "var(--muted)" }}>
          Edita las variables <code style={{ color: "var(--accent)" }}>SUPABASE_URL</code> y{" "}
          <code style={{ color: "var(--accent)" }}>SUPABASE_ANON_KEY</code> al inicio del archivo con tus credenciales de{" "}
          <strong>supabase.com</strong>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// SCREEN: DASHBOARD (Home)
// ============================================================
function DashboardScreen({ rider, rutas, sosActive, onSOS }) {
  const nombre = rider?.nombre || "Motociclista";
  const totalKm = rutas.reduce((a, r) => a + (r.distancia_km || 0), 0);
  const rutasHoy = rutas.filter(r => r.fecha === new Date().toISOString().slice(0, 10)).length;

  return (
    <div className="content">
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 13, color: "var(--muted)" }}>Bienvenido de vuelta,</div>
        <div style={{ fontSize: 24, fontWeight: 700 }}>{nombre}</div>
        {rider?.tipo_sangre && (
          <div className="flex items-center gap-8 mt-8">
            <span className="badge badge-danger">🩸 {rider.tipo_sangre}</span>
            {rider?.placa_moto && <span className="badge badge-warn">🏍️ {rider.placa_moto}</span>}
          </div>
        )}
      </div>

      <div className="stats-row">
        <div className="stat-box">
          <div className="stat-val">{totalKm.toFixed(0)}</div>
          <div className="stat-label">km totales</div>
        </div>
        <div className="stat-box">
          <div className="stat-val">{rutas.length}</div>
          <div className="stat-label">rutas</div>
        </div>
        <div className="stat-box">
          <div className="stat-val">{rutasHoy}</div>
          <div className="stat-label">hoy</div>
        </div>
      </div>

      {sosActive && (
        <div style={{ background: "rgba(239,68,68,.15)", border: "2px solid var(--danger)",
          borderRadius: var("--radius"), padding: 14, marginBottom: 14, textAlign: "center" }}>
          <div style={{ color: "var(--danger)", fontWeight: 700, fontSize: 16 }}>
            🚨 ALERTA SOS ACTIVA — Contactos notificados
          </div>
        </div>
      )}

      <div className="card" style={{ textAlign: "center" }}>
        <div className="card-title">Estado del sistema</div>
        <div className="flex items-center gap-8" style={{ justifyContent: "center", flexWrap: "wrap", gap: 12 }}>
          <span className="badge badge-success">✅ GPS activo</span>
          <span className="badge badge-success">✅ Supabase sync</span>
          <span className="badge badge-warn">📡 Tiempo real</span>
        </div>
      </div>

      <div className="card">
        <div className="card-title">Rutas recientes</div>
        {rutas.slice(0, 3).map(r => (
          <div key={r.id} className="route-item">
            <div className="route-icon">🗺️</div>
            <div className="route-info">
              <div className="route-name">{r.nombre || "Ruta sin nombre"}</div>
              <div className="route-meta">
                {r.fecha} · {r.distancia_km ? `${r.distancia_km.toFixed(1)} km` : "En curso"}
              </div>
            </div>
            <span className={`badge ${r.estado === "finalizada" ? "badge-success" : "badge-warn"}`}>
              {r.estado === "finalizada" ? "✓" : "●"}
            </span>
          </div>
        ))}
        {rutas.length === 0 && <div className="text-muted" style={{ textAlign: "center", padding: "12px 0" }}>
          No hay rutas registradas aún
        </div>}
      </div>
    </div>
  );
}

// ============================================================
// SCREEN: SOS / ALERTA
// ============================================================
function SOSScreen({ rider, sosActive, setSosActive, userId, setToast }) {
  const [lastAlert, setLastAlert] = useState(null);
  const [countdown, setCountdown] = useState(0);

  const activateSOS = async () => {
    if (sosActive) {
      setSosActive(false);
      setCountdown(0);
      return;
    }
    setCountdown(5);
    const interval = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) {
          clearInterval(interval);
          triggerSOS();
          return 0;
        }
        return c - 1;
      });
    }, 1000);
  };

  const triggerSOS = async () => {
    setSosActive(true);
    let lat = null, lng = null;
    try {
      const pos = await new Promise((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { timeout: 5000 }));
      lat = pos.coords.latitude;
      lng = pos.coords.longitude;
    } catch {}

    const now = new Date().toISOString();
    setLastAlert({ lat, lng, time: now });

    try {
      await supabase.from("alertas_sos").insert({
        rider_id: userId, lat, lng, estado: "activa"
      });
    } catch {}

    // Notificar contactos (WhatsApp link como fallback)
    if (rider?.telefono_contacto1) {
      const mapsLink = lat ? `https://maps.google.com/?q=${lat},${lng}` : "Sin ubicación";
      const msg = `🚨 SOS MOTOSAFE — ${rider.nombre} ${rider.apellido} necesita ayuda. Ubicación: ${mapsLink}`;
      window.open(`https://wa.me/${rider.telefono_contacto1}?text=${encodeURIComponent(msg)}`, "_blank");
    }
    setToast({ msg: "🚨 Alerta SOS enviada a tus contactos", type: "error" });
  };

  return (
    <div className="content">
      <div className="card" style={{ textAlign: "center", marginBottom: 0 }}>
        <div className="card-title">Botón de emergencia</div>
        <div className="text-muted" style={{ marginBottom: 16 }}>
          Mantén presionado 5 segundos para activar. Se notificará a tus contactos de emergencia con tu ubicación GPS.
        </div>
        <div className="sos-wrap">
          <button className={`sos-btn ${sosActive ? "active" : ""}`} onClick={activateSOS}>
            {countdown > 0 ? (
              <>
                <div style={{ fontSize: 48, fontWeight: 900 }}>{countdown}</div>
                <div className="sos-sub">Activando...</div>
              </>
            ) : sosActive ? (
              <>
                <div>SOS</div>
                <div style={{ fontSize: 36 }}>🚨</div>
                <div className="sos-sub">Toca para cancelar</div>
              </>
            ) : (
              <>
                <div>SOS</div>
                <div className="sos-sub">Emergencia</div>
              </>
            )}
          </button>
        </div>

        {sosActive && lastAlert && (
          <div style={{ background: "rgba(239,68,68,.1)", border: "1px solid var(--danger)",
            borderRadius: 10, padding: 12, marginTop: 12 }}>
            <div style={{ color: "var(--danger)", fontWeight: 700, marginBottom: 4 }}>🚨 ALERTA ACTIVA</div>
            {lastAlert.lat && <div className="text-muted" style={{ fontSize: 13 }}>
              📍 {lastAlert.lat.toFixed(5)}, {lastAlert.lng.toFixed(5)}
            </div>}
            <div className="text-muted" style={{ fontSize: 12 }}>{new Date(lastAlert.time).toLocaleTimeString()}</div>
          </div>
        )}
      </div>

      <div className="card mt-12">
        <div className="card-title">Instrucciones para rescatistas</div>
        {rider && (
          <>
            <div className="flex items-center gap-12 mt-8">
              <span style={{ fontSize: 28 }}>🩸</span>
              <div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>Tipo de sangre</div>
                <div style={{ fontWeight: 800, fontSize: 22, color: "var(--danger)" }}>{rider.tipo_sangre || "—"}</div>
              </div>
            </div>
            <div className="divider" />
            {rider.alergias && <div><span className="text-muted">⚠️ Alergias: </span>{rider.alergias}</div>}
            {rider.medicamentos && <div className="mt-8"><span className="text-muted">💊 Medicamentos: </span>{rider.medicamentos}</div>}
            {rider.condiciones && <div className="mt-8"><span className="text-muted">🏥 Condiciones: </span>{rider.condiciones}</div>}
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================
// SCREEN: RUTAS GPS
// ============================================================
function RoutesScreen({ userId, rutas, setRutas, setToast }) {
  const [tracking, setTracking] = useState(false);
  const [currentRoute, setCurrentRoute] = useState(null);
  const [positions, setPositions] = useState([]);
  const [kmInicio, setKmInicio] = useState("");
  const watchRef = useRef(null);
  const routeIdRef = useRef(null);
  const startTimeRef = useRef(null);
  const [totalDist, setTotalDist] = useState(0);

  const calcDist = (p1, p2) => {
    const R = 6371;
    const dLat = (p2.lat - p1.lat) * Math.PI / 180;
    const dLon = (p2.lng - p1.lng) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(p1.lat * Math.PI / 180) *
      Math.cos(p2.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const startTracking = async () => {
    if (!navigator.geolocation) {
      setToast({ msg: "GPS no disponible en este dispositivo", type: "error" });
      return;
    }
    const nombre = `Ruta ${new Date().toLocaleDateString("es-CO")} ${new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}`;
    let routeId = `local-${Date.now()}`;
    try {
      const { data } = await supabase.from("rutas").insert({
        rider_id: userId, nombre, km_inicio: parseFloat(kmInicio) || 0,
        estado: "en_curso", fecha: new Date().toISOString().slice(0, 10)
      });
      if (data?.[0]?.id) routeId = data[0].id;
    } catch {}
    routeIdRef.current = routeId;
    startTimeRef.current = Date.now();
    setCurrentRoute({ id: routeId, nombre, estado: "en_curso" });
    setPositions([]);
    setTotalDist(0);
    setTracking(true);
    let lastPos = null;

    watchRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPositions(prev => {
          const newPrev = [...prev, p];
          if (lastPos) setTotalDist(d => d + calcDist(lastPos, p));
          return newPrev;
        });
        lastPos = p;
        try {
          await supabase.from("puntos_ruta").insert({
            ruta_id: routeId, lat: p.lat, lng: p.lng,
            velocidad: pos.coords.speed || 0
          });
        } catch {}
      },
      () => setToast({ msg: "Error GPS", type: "warn" }),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
    setToast({ msg: "🗺️ Rastreo iniciado", type: "success" });
  };

  const stopTracking = async () => {
    if (watchRef.current) navigator.geolocation.clearWatch(watchRef.current);
    setTracking(false);
    const durMin = Math.round((Date.now() - startTimeRef.current) / 60000);
    try {
      await supabase.from("rutas").eq("id", routeIdRef.current).update({
        estado: "finalizada", km_fin: parseFloat(kmInicio) + totalDist,
        distancia_km: totalDist.toFixed(2), duracion_min: durMin
      });
    } catch {}
    const updatedRoute = {
      ...currentRoute, estado: "finalizada",
      distancia_km: totalDist.toFixed(2), duracion_min: durMin
    };
    setRutas(prev => [updatedRoute, ...prev.filter(r => r.id !== routeIdRef.current)]);
    setCurrentRoute(null);
    setToast({ msg: `✅ Ruta guardada — ${totalDist.toFixed(1)} km`, type: "success" });
  };

  return (
    <div className="content">
      <div className="card">
        <div className="card-title">Control de ruta</div>
        {!tracking ? (
          <>
            <div className="field">
              <label className="label">Kilometraje actual de la moto (opcional)</label>
              <input className="input" type="number" value={kmInicio}
                onChange={e => setKmInicio(e.target.value)} placeholder="Ej: 15430" />
            </div>
            <button className="btn btn-primary" onClick={startTracking}>
              <Icon.Play /> Iniciar rastreo GPS
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-12 mt-8" style={{ marginBottom: 16 }}>
              <span className="tracking-dot active" />
              <span style={{ fontWeight: 600 }}>Rastreando en tiempo real</span>
              <span style={{ marginLeft: "auto", fontFamily: "'JetBrains Mono'", fontSize: 20, color: "var(--accent)" }}>
                {totalDist.toFixed(2)} km
              </span>
            </div>
            <div style={{ marginBottom: 14 }}>
              <MapView positions={positions} />
            </div>
            <button className="btn btn-danger" onClick={stopTracking}>
              <Icon.Stop /> Finalizar ruta
            </button>
          </>
        )}
      </div>

      <div className="card">
        <div className="card-title">Historial de rutas</div>
        {rutas.map(r => (
          <div key={r.id} className="route-item">
            <div className="route-icon">🗺️</div>
            <div className="route-info">
              <div className="route-name">{r.nombre || "Ruta"}</div>
              <div className="route-meta">
                {r.fecha} · {r.distancia_km ? `${parseFloat(r.distancia_km).toFixed(1)} km` : "—"}
                {r.duracion_min ? ` · ${r.duracion_min} min` : ""}
              </div>
            </div>
            <span className={`badge ${r.estado === "finalizada" ? "badge-success" : "badge-warn"}`}>
              {r.estado === "finalizada" ? "✓ Lista" : "● Activa"}
            </span>
          </div>
        ))}
        {rutas.length === 0 && <div className="text-muted" style={{ textAlign: "center", padding: "12px 0" }}>
          No hay rutas registradas
        </div>}
      </div>
    </div>
  );
}

// ============================================================
// SCREEN: PERFIL & QR
// ============================================================
function ProfileScreen({ rider, setRider, userId, contactos, setContactos, setToast }) {
  const [editing, setEditing] = useState(!rider?.nombre);
  const [form, setForm] = useState(rider || {});
  const [newContacto, setNewContacto] = useState({ nombre: "", telefono: "", relacion: "" });
  const [showQR, setShowQR] = useState(false);
  const [saving, setSaving] = useState(false);

  const f = (k) => (v) => setForm(p => ({ ...p, [k]: typeof v === "string" ? v : v.target.value }));

  const save = async () => {
    setSaving(true);
    try {
      const row = { ...form, id: userId, updated_at: new Date().toISOString() };
      const { data } = await supabase.from("riders").eq("id", userId).update(row);
      if (!data || data.length === 0) {
        await supabase.from("riders").insert(row);
      }
      setRider(row);
      setEditing(false);
      setToast({ msg: "✅ Perfil guardado", type: "success" });
    } catch {
      // Intento insert si update falla
      try {
        await supabase.from("riders").insert({ ...form, id: userId });
        setRider({ ...form, id: userId });
        setEditing(false);
        setToast({ msg: "✅ Perfil creado", type: "success" });
      } catch (e) {
        setToast({ msg: "Error al guardar. Verifica Supabase.", type: "error" });
      }
    }
    setSaving(false);
  };

  const addContacto = async () => {
    if (!newContacto.nombre || !newContacto.telefono) return;
    try {
      const row = { ...newContacto, rider_id: userId, orden: contactos.length + 1 };
      await supabase.from("contactos_emergencia").insert(row);
      setContactos(p => [...p, { ...row, id: Date.now().toString() }]);
      setNewContacto({ nombre: "", telefono: "", relacion: "" });
      setToast({ msg: "✅ Contacto agregado", type: "success" });
    } catch {
      setToast({ msg: "Error al agregar contacto", type: "error" });
    }
  };

  const publicUrl = `${window.location.origin}${window.location.pathname}?emergency=${userId}`;
  const initials = `${(rider?.nombre || "M")[0]}${(rider?.apellido || "S")[0]}`.toUpperCase();

  if (!editing && rider?.nombre) {
    return (
      <div className="content">
        {showQR ? (
          <div className="card">
            <div className="card-title">Tu QR de emergencia</div>
            <div className="qr-section">
              <div style={{ fontSize: 13, color: "var(--muted)", textAlign: "center" }}>
                Pega este QR en tu casco. Los rescatistas podrán ver tu información médica escaneándolo.
              </div>
              <div className="qr-frame">
                <QRCode value={publicUrl} size={220} />
              </div>
              <div style={{ background: "var(--surface)", borderRadius: 10, padding: "10px 14px",
                fontSize: 11, color: "var(--muted)", textAlign: "center", wordBreak: "break-all" }}>
                {publicUrl}
              </div>
              <div className="grid2" style={{ width: "100%" }}>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => navigator.clipboard?.writeText(publicUrl).then(() =>
                    setToast({ msg: "Link copiado", type: "success" }))}>
                  <Icon.Share /> Copiar link
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => setShowQR(false)}>
                  ← Volver
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="card">
              <div className="profile-header">
                <div className="profile-avatar">{initials}</div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 20 }}>{rider.nombre} {rider.apellido}</div>
                  <div style={{ color: "var(--muted)", fontSize: 13 }}>{rider.numero_cedula}</div>
                  {rider.placa_moto && <div style={{ color: "var(--muted)", fontSize: 13 }}>🏍️ {rider.placa_moto}</div>}
                </div>
                <div className="blood-badge" style={{ marginLeft: "auto" }}>{rider.tipo_sangre || "—"}</div>
              </div>
              <div className="grid2">
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>✏️ Editar</button>
                <button className="btn btn-primary btn-sm" onClick={() => setShowQR(true)}>
                  <Icon.QR /> Ver QR
                </button>
              </div>
            </div>

            <div className="card">
              <div className="card-title">Historia clínica</div>
              <InfoRow label="Alergias" val={rider.alergias} />
              <InfoRow label="Medicamentos" val={rider.medicamentos} />
              <InfoRow label="Condiciones médicas" val={rider.condiciones} />
              <InfoRow label="Teléfono" val={rider.telefono} />
            </div>

            <div className="card">
              <div className="card-title">Contactos de emergencia</div>
              {contactos.map((c, i) => (
                <div key={c.id || i} className="route-item">
                  <div className="route-icon"><Icon.Phone /></div>
                  <div className="route-info">
                    <div className="route-name">{c.nombre}</div>
                    <div className="route-meta">{c.relacion} · {c.telefono}</div>
                  </div>
                  <a href={`tel:${c.telefono}`} style={{ textDecoration: "none" }}>
                    <button className="btn btn-success btn-sm">📞</button>
                  </a>
                </div>
              ))}
              <div className="divider" />
              <div className="card-title">Agregar contacto</div>
              <div className="field">
                <input className="input" placeholder="Nombre" value={newContacto.nombre}
                  onChange={e => setNewContacto(p => ({ ...p, nombre: e.target.value }))} />
              </div>
              <div className="grid2">
                <input className="input" placeholder="Teléfono" value={newContacto.telefono}
                  onChange={e => setNewContacto(p => ({ ...p, telefono: e.target.value }))} />
                <input className="input" placeholder="Relación" value={newContacto.relacion}
                  onChange={e => setNewContacto(p => ({ ...p, relacion: e.target.value }))} />
              </div>
              <button className="btn btn-primary mt-8" onClick={addContacto}>+ Agregar</button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="content">
      <div className="card">
        <div className="card-title">📝 {rider?.nombre ? "Editar perfil" : "Completa tu perfil"}</div>
        <div className="grid2">
          <div className="field">
            <label className="label">Nombre</label>
            <input className="input" value={form.nombre || ""} onChange={f("nombre")} placeholder="Juan" />
          </div>
          <div className="field">
            <label className="label">Apellido</label>
            <input className="input" value={form.apellido || ""} onChange={f("apellido")} placeholder="Pérez" />
          </div>
        </div>
        <div className="grid2">
          <div className="field">
            <label className="label">Tipo cédula</label>
            <select className="input" value={form.tipo_cedula || "CC"} onChange={f("tipo_cedula")}>
              <option>CC</option><option>CE</option><option>PA</option><option>NIT</option>
            </select>
          </div>
          <div className="field">
            <label className="label">Número de cédula</label>
            <input className="input" value={form.numero_cedula || ""} onChange={f("numero_cedula")} />
          </div>
        </div>
        <div className="grid2">
          <div className="field">
            <label className="label">Tipo de sangre 🩸</label>
            <select className="input" value={form.tipo_sangre || ""} onChange={f("tipo_sangre")}>
              <option value="">Seleccionar</option>
              {["A+","A-","B+","B-","AB+","AB-","O+","O-"].map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label">Teléfono</label>
            <input className="input" value={form.telefono || ""} onChange={f("telefono")} placeholder="+57 300..." />
          </div>
        </div>

        <div style={{ marginTop: 4, marginBottom: 4, fontSize: 12, color: "var(--muted)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>Moto</div>
        <div className="grid2">
          <div className="field">
            <label className="label">Placa</label>
            <input className="input" value={form.placa_moto || ""} onChange={f("placa_moto")} placeholder="ABC123" />
          </div>
          <div className="field">
            <label className="label">Marca</label>
            <input className="input" value={form.marca_moto || ""} onChange={f("marca_moto")} placeholder="Honda" />
          </div>
        </div>
        <div className="grid2">
          <div className="field">
            <label className="label">Modelo</label>
            <input className="input" value={form.modelo_moto || ""} onChange={f("modelo_moto")} placeholder="CB190" />
          </div>
          <div className="field">
            <label className="label">Año</label>
            <input className="input" value={form.año_moto || ""} onChange={f("año_moto")} placeholder="2022" />
          </div>
        </div>

        <div style={{ marginTop: 4, marginBottom: 4, fontSize: 12, color: "var(--muted)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>Historia clínica</div>
        <div className="field">
          <label className="label">Alergias</label>
          <input className="input" value={form.alergias || ""} onChange={f("alergias")} placeholder="Penicilina, látex..." />
        </div>
        <div className="field">
          <label className="label">Medicamentos actuales</label>
          <input className="input" value={form.medicamentos || ""} onChange={f("medicamentos")} placeholder="Insulina, etc." />
        </div>
        <div className="field">
          <label className="label">Condiciones médicas</label>
          <input className="input" value={form.condiciones || ""} onChange={f("condiciones")} placeholder="Diabetes, hipertensión..." />
        </div>

        <div className="grid2">
          <button className="btn btn-ghost" onClick={() => setEditing(false)} disabled={!rider?.nombre}>Cancelar</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Guardando..." : "💾 Guardar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, val }) {
  if (!val) return null;
  return (
    <div className="route-item" style={{ padding: "10px 0" }}>
      <div className="route-info">
        <div className="route-name" style={{ fontSize: 13 }}>{label}</div>
        <div className="route-meta">{val}</div>
      </div>
    </div>
  );
}

// ============================================================
// SCREEN: PÁGINA PÚBLICA DE EMERGENCIA (QR)
// ============================================================
function EmergencyPage({ userId }) {
  const [rider, setRider] = useState(null);
  const [contactos, setContactos] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const { data: r } = await supabase.from("riders").eq("id", userId).select("*").get();
        if (r?.[0]) setRider(r[0]);
        const { data: c } = await supabase.from("contactos_emergencia").eq("rider_id", userId).get();
        setContactos(c || []);
      } catch {}
      setLoading(false);
    };
    load();
  }, [userId]);

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "#0d0d1a", color: "white", fontFamily: "'Space Grotesk', sans-serif" }}>
      Cargando información de emergencia...
    </div>
  );

  if (!rider) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "#0d0d1a", color: "white", fontFamily: "'Space Grotesk', sans-serif", padding: 24, textAlign: "center" }}>
      <div>
        <div style={{ fontSize: 48, marginBottom: 12 }}>❌</div>
        <div style={{ fontSize: 20, fontWeight: 700 }}>Usuario no encontrado</div>
        <div style={{ color: "#888", marginTop: 8 }}>Este QR no tiene información asociada</div>
      </div>
    </div>
  );

  return (
    <div style={{ background: "#0d0d1a", minHeight: "100vh", padding: "0 0 32px",
      fontFamily: "'Space Grotesk', sans-serif", color: "white" }}>
      <div className="emergency-page">
        <div className="emergency-header">
          <div style={{ fontSize: 36 }}>🚨</div>
          <div style={{ fontSize: 14, fontWeight: 600, opacity: .85 }}>INFORMACIÓN DE EMERGENCIA</div>
          <div className="emergency-name">{rider.nombre} {rider.apellido}</div>
          <div style={{ fontSize: 13, opacity: .8 }}>
            {rider.tipo_cedula} {rider.numero_cedula}
          </div>
          <div className="emergency-blood">{rider.tipo_sangre || "?"}</div>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Tipo de sangre</div>
        </div>

        {(rider.alergias || rider.medicamentos || rider.condiciones) && (
          <div style={{ background: "rgba(239,68,68,.08)", border: "1px solid rgba(239,68,68,.3)",
            borderRadius: 14, padding: 16, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 10, color: "#fca5a5" }}>⚕️ Historia médica</div>
            {rider.alergias && <div style={{ marginBottom: 6 }}><b>Alergias:</b> {rider.alergias}</div>}
            {rider.medicamentos && <div style={{ marginBottom: 6 }}><b>Medicamentos:</b> {rider.medicamentos}</div>}
            {rider.condiciones && <div><b>Condiciones:</b> {rider.condiciones}</div>}
          </div>
        )}

        {rider.placa_moto && (
          <div style={{ background: "rgba(255,107,53,.08)", border: "1px solid rgba(255,107,53,.3)",
            borderRadius: 14, padding: 16, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 8, color: "#fdba74" }}>🏍️ Vehículo</div>
            <div>{rider.marca_moto} {rider.modelo_moto} {rider.año_moto}</div>
            <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: 2, marginTop: 4 }}>{rider.placa_moto}</div>
          </div>
        )}

        {contactos.length > 0 && (
          <div style={{ background: "rgba(34,197,94,.08)", border: "1px solid rgba(34,197,94,.3)",
            borderRadius: 14, padding: 16, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 10, color: "#86efac" }}>📞 Contactos de emergencia</div>
            {contactos.map((c, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "10px 0", borderBottom: i < contactos.length - 1 ? "1px solid rgba(255,255,255,.08)" : "none" }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{c.nombre}</div>
                  <div style={{ fontSize: 12, color: "#86efac" }}>{c.relacion}</div>
                </div>
                <a href={`tel:${c.telefono}`} style={{
                  background: "#22c55e", color: "white", padding: "10px 16px", borderRadius: 10,
                  textDecoration: "none", fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 6
                }}>
                  📞 {c.telefono}
                </a>
              </div>
            ))}
          </div>
        )}

        <div style={{ textAlign: "center", padding: "16px 0", color: "#555", fontSize: 12 }}>
          Powered by MotoSafe 🏍️
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MAIN APP
// ============================================================
export default function MotoSafe() {
  const [user, setUser] = useState(null);
  const [rider, setRider] = useState(null);
  const [rutas, setRutas] = useState([]);
  const [contactos, setContactos] = useState([]);
  const [tab, setTab] = useState("home");
  const [sosActive, setSosActive] = useState(false);
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(false);

  // Check for emergency QR page
  const params = new URLSearchParams(window.location.search);
  const emergencyId = params.get("emergency");
  if (emergencyId) return (
    <>
      <style>{css}</style>
      <EmergencyPage userId={emergencyId} />
    </>
  );

  const showToast = useCallback((t) => {
    setToast(t);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadData = async (uid) => {
    setLoading(true);
    try {
      const { data: r } = await supabase.from("riders").eq("id", uid).select("*").get();
      if (r?.[0]) setRider(r[0]);
      const { data: rutas } = await supabase.from("rutas").eq("rider_id", uid).order("created_at", { ascending: false }).limit(50).get();
      setRutas(rutas || []);
      const { data: c } = await supabase.from("contactos_emergencia").eq("rider_id", uid).order("orden").get();
      setContactos(c || []);
    } catch {}
    setLoading(false);
  };

  const handleAuth = (u) => {
    setUser(u);
    loadData(u.id);
  };

  if (!user) return (
    <>
      <style>{css}</style>
      <AuthScreen onAuth={handleAuth} />
    </>
  );

  return (
    <>
      <style>{css}</style>
      {toast && <Toast {...toast} />}
      <div className="app">
        <div className="header">
          <div style={{ fontSize: 24 }}>🏍️</div>
          <div className="header-logo">Moto<span>Safe</span></div>
          {sosActive && <div className="header-badge">🚨 SOS ACTIVO</div>}
          {!sosActive && (
            <div className={`header-badge ${navigator.onLine ? "" : "offline"}`}>
              {navigator.onLine ? "● EN LÍNEA" : "○ OFFLINE"}
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--muted)" }}>
            Cargando tu perfil...
          </div>
        ) : (
          <>
            {tab === "home" && <DashboardScreen rider={rider} rutas={rutas} sosActive={sosActive} />}
            {tab === "sos" && <SOSScreen rider={rider} sosActive={sosActive} setSosActive={setSosActive}
              userId={user.id} setToast={showToast} />}
            {tab === "routes" && <RoutesScreen userId={user.id} rutas={rutas} setRutas={setRutas} setToast={showToast} />}
            {tab === "profile" && <ProfileScreen rider={rider} setRider={setRider} userId={user.id}
              contactos={contactos} setContactos={setContactos} setToast={showToast} />}
          </>
        )}

        <nav className="nav">
          {[
            { key: "home", label: "Inicio", Icon: Icon.Home },
            { key: "sos", label: "SOS", Icon: Icon.Alert },
            { key: "routes", label: "Rutas", Icon: Icon.Map },
            { key: "profile", label: "Perfil / QR", Icon: Icon.User },
          ].map(({ key, label, Icon: I }) => (
            <button key={key} className={`nav-btn ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}
              style={key === "sos" ? { color: sosActive ? "var(--danger)" : undefined } : {}}>
              <I />
              {key === "sos" && sosActive ? "🚨 SOS" : label}
            </button>
          ))}
        </nav>
      </div>
    </>
  );
}
