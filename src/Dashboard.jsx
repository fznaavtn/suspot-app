import React, { useState, useEffect, useRef } from 'react';
import {
  AlertTriangle, Clock, ShieldAlert, ChevronDown, ChevronUp,
  PhoneCall, Phone, CheckCircle, MapPin, Sparkles, Navigation, ExternalLink,
  X, Eye, EyeOff, User, Pencil, Save, Search, History
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

const getRecommendedDispatcher = (category) => {
  switch (category) {
    case 'Fire & Hazards':
      return { agency: 'Fire & Rescue (Bomba)', code: '994' };
    case 'Road Incident':
      return { agency: 'Traffic Police & Ambulance', code: '999' };
    case 'Person in Distress':
      return { agency: 'Emergency Medical & Police', code: '999' };
    case 'Property Damage':
      return { agency: 'Local Council / Police', code: '999' };
    default:
      return { agency: 'General Response Unit', code: '999' };
  }
};

const formatAuditTime = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function DashboardMapController({ targetCoords, triggerKey }) {
  const map = useMap();
  useEffect(() => {
    if (Array.isArray(targetCoords) && targetCoords.length === 2) {
      map.flyTo(targetCoords, 16, { duration: 1.5 });
    }
  }, [targetCoords, triggerKey, map]);
  return null;
}

const createCustomIcon = (priority, isFalseReport = false) => {
  let color = '#10b981';
  if (isFalseReport) color = '#0f172a';
  else if (priority === 'High') color = '#e11d48';
  else if (priority === 'Medium') color = '#f59e0b';

  const svgTemplate = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${color}" width="36px" height="36px" stroke="white" stroke-width="2" style="filter: drop-shadow(0px 4px 4px rgba(0, 0, 0, 0.3));">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
      <circle cx="12" cy="10" r="3" fill="white"></circle>
    </svg>
  `;

  return L.divIcon({
    className: 'custom-colored-pin',
    html: svgTemplate,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36]
  });
};

export default function Dashboard({
  reports = [],
  profilesMap = {},
  updateReportStatus,
  onUpdateReporterContact,
}) {
  const [expandedReportId, setExpandedReportId] = useState(null);
  const [focusedCoords, setFocusedCoords] = useState(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [showFalsePins, setShowFalsePins] = useState(true);

  // Filter & Search State
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline Admin Contact Edit State
  const [editingContactId, setEditingContactId] = useState(null);
  const [contactDraft, setContactDraft] = useState({ name: '', phone: '' });
  const [savingContactId, setSavingContactId] = useState(null);
  const [localContactOverrides, setLocalContactOverrides] = useState({});

  // Audit Trail State (keyed by report ID)
  const [auditLogs, setAuditLogs] = useState({});

  const latestReportIdRef = useRef(reports[0]?.id || null);

  const appendAuditEntry = (reportId, action, detail = '') => {
    setAuditLogs((prev) => {
      const existing = prev[reportId] || [];
      return {
        ...prev,
        [reportId]: [
          ...existing,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            action,
            detail,
            time: formatAuditTime(),
          },
        ],
      };
    });
  };

  useEffect(() => {
    const newest = reports[0];
    if (newest && newest.id !== latestReportIdRef.current) {
      latestReportIdRef.current = newest.id;
      if (Array.isArray(newest.coordinates)) {
        setFocusedCoords(newest.coordinates);
        setFocusTrigger((prev) => prev + 1);
      }
    }
  }, [reports]);

  // Metrics Counts
  const highPriorityCount = reports.filter(
    (r) => r.priority === 'High' && !r.isFalseReport && r.status !== 'Rejected'
  ).length;
  const falseReportCount = reports.filter((r) => r.isFalseReport).length;
  const activeCount = reports.filter((r) => r.status !== 'Rejected').length;
  const dispatchedCount = reports.filter((r) => r.status === 'Dispatched').length;
  const rejectedCount = reports.filter((r) => r.status === 'Rejected').length;

  const filterChips = [
    { key: 'all', label: 'All', count: reports.length },
    { key: 'critical', label: 'Critical / High', count: highPriorityCount },
    { key: 'active', label: 'Active', count: activeCount },
    { key: 'false', label: 'Flagged False', count: falseReportCount },
    { key: 'dispatched', label: 'Dispatched', count: dispatchedCount },
    { key: 'rejected', label: 'Rejected', count: rejectedCount },
  ];

  // Helper to resolve reporter name & phone consistently across search & cards
  const resolveReporterInfo = (rep) => {
    const matchedProfile = rep.userId ? profilesMap[rep.userId] : null;
    const override = localContactOverrides[rep.id];
    const reporterName =
      override?.reporterName ?? (matchedProfile?.fullName || rep.reporterName || '');
    const reporterPhone =
      override?.reporterPhone ?? (matchedProfile?.phone || rep.reporterPhone || '');
    return {
      reporterName,
      reporterPhone,
      isRegisteredUser: Boolean(rep.userId),
    };
  };

  // Apply Filter Chip + Search Query
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredReports = reports.filter((rep) => {
    if (activeFilter === 'critical' && !(rep.priority === 'High' && !rep.isFalseReport && rep.status !== 'Rejected')) {
      return false;
    }
    if (activeFilter === 'active' && rep.status === 'Rejected') {
      return false;
    }
    if (activeFilter === 'false' && !rep.isFalseReport) {
      return false;
    }
    if (activeFilter === 'dispatched' && rep.status !== 'Dispatched') {
      return false;
    }
    if (activeFilter === 'rejected' && rep.status !== 'Rejected') {
      return false;
    }

    if (!normalizedQuery) return true;

    const { reporterName, reporterPhone } = resolveReporterInfo(rep);
    const searchableText = [
      rep.id,
      rep.category,
      rep.location,
      rep.priority,
      rep.status,
      reporterName,
      reporterPhone,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return searchableText.includes(normalizedQuery);
  });

  const visibleMapReports = reports.filter(
    (rep) => Array.isArray(rep.coordinates) && (showFalsePins || !rep.isFalseReport)
  );

  const initialCenter =
    visibleMapReports.length > 0
      ? visibleMapReports[0].coordinates
      : reports.length > 0 && reports[0].coordinates
      ? reports[0].coordinates
      : [3.1390, 101.6869];

  const handleToggleExpand = (rep) => {
    const nextId = expandedReportId === rep.id ? null : rep.id;
    setExpandedReportId(nextId);

    if (editingContactId && editingContactId !== rep.id) {
      setEditingContactId(null);
    }

    if (nextId && Array.isArray(rep.coordinates)) {
      setFocusedCoords(rep.coordinates);
      setFocusTrigger((prev) => prev + 1);
    }

    if (nextId && rep.status === 'Submitted') {
      updateReportStatus?.(rep.id, 'Acknowledged');
      appendAuditEntry(rep.id, 'Acknowledged', 'Opened & reviewed by command');
    }
  };

  const handleAction = (e, rep, type) => {
    e.stopPropagation();
    const dispatcher = getRecommendedDispatcher(rep.category);
    updateReportStatus?.(rep.id, type);

    if (type === 'Dispatched') {
      appendAuditEntry(
        rep.id,
        rep.isFalseReport ? 'Override & Dispatched' : 'Dispatched',
        `Assigned to ${dispatcher.agency}`
      );
    } else if (type === 'Rejected') {
      appendAuditEntry(rep.id, 'Rejected', 'Marked false / non-emergency');
    } else if (type === 'Acknowledged') {
      appendAuditEntry(rep.id, 'Acknowledged', 'Reviewed by command');
    }
  };

  const startEditingContact = (e, rep, currentName, currentPhone) => {
    e.stopPropagation();
    setEditingContactId(rep.id);
    setContactDraft({
      name: currentName || '',
      phone: currentPhone || '',
    });
  };

  const cancelEditingContact = (e) => {
    e.stopPropagation();
    setEditingContactId(null);
    setContactDraft({ name: '', phone: '' });
  };

  const handleSaveContact = async (e, repId) => {
    e.stopPropagation();
    const cleanedName = contactDraft.name.trim();
    const cleanedPhone = contactDraft.phone.trim();

    if (typeof onUpdateReporterContact === 'function') {
      setSavingContactId(repId);
      try {
        await onUpdateReporterContact(repId, {
          reporterName: cleanedName,
          reporterPhone: cleanedPhone,
        });
      } finally {
        setSavingContactId(null);
      }
    }

    setLocalContactOverrides((prev) => ({
      ...prev,
      [repId]: {
        reporterName: cleanedName,
        reporterPhone: cleanedPhone,
      },
    }));
    appendAuditEntry(
      repId,
      'Caller Contact Updated',
      [cleanedName, cleanedPhone].filter(Boolean).join(' • ') || 'Cleared caller info'
    );
    setEditingContactId(null);
  };

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Command Dashboard</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">Live emergency operations & tracking</p>
      </header>

      {/* Dynamic Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-2">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-l-4 border-l-rose-500 shadow-sm flex items-center justify-between dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Critical Priority</p>
            <h3 className="text-2xl font-black text-slate-800 dark:text-white mt-1">{highPriorityCount}</h3>
          </div>
          <AlertTriangle className="text-rose-500 w-8 h-8 opacity-50" />
        </div>
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-l-4 border-l-amber-500 shadow-sm flex items-center justify-between dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Active Alerts</p>
            <h3 className="text-2xl font-black text-slate-800 dark:text-white mt-1">{activeCount}</h3>
          </div>
          <Clock className="text-amber-500 w-8 h-8 opacity-50" />
        </div>
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-l-4 border-l-slate-900 dark:border-l-slate-300 shadow-sm flex items-center justify-between dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Flagged False</p>
            <h3 className="text-2xl font-black text-slate-800 dark:text-white mt-1">{falseReportCount}</h3>
          </div>
          <ShieldAlert className="text-slate-900 dark:text-slate-300 w-8 h-8 opacity-50" />
        </div>
      </div>

      {/* Global Command Map */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-indigo-500" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">Live Incident Map</h3>
          </div>

          <div className="flex items-center gap-3 flex-wrap text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-rose-600"></div> High</span>
            <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-amber-500"></div> Med</span>
            <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-emerald-500"></div> Low</span>

            <button
              type="button"
              onClick={() => setShowFalsePins((prev) => !prev)}
              aria-pressed={showFalsePins}
              title={showFalsePins ? 'Hide Flagged False pins on map' : 'Show Flagged False pins on map'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition cursor-pointer ${
                showFalsePins
                  ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:border-slate-200 dark:hover:bg-slate-300'
                  : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
              }`}
            >
              <div className={`w-2 h-2 rounded-full ${showFalsePins ? 'bg-white dark:bg-slate-900' : 'bg-slate-400'}`}></div>
              <span>Flagged False</span>
              {showFalsePins ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            </button>
          </div>
        </div>
        <div className="h-64 w-full z-0 relative bg-slate-100">
          <MapContainer center={initialCenter} zoom={15} scrollWheelZoom={true} style={{ height: '100%', width: '100%', zIndex: 0 }}>
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            />
            <DashboardMapController targetCoords={focusedCoords} triggerKey={focusTrigger} />

            {visibleMapReports.map((rep) => (
              <Marker key={`map-${rep.id}`} position={rep.coordinates} icon={createCustomIcon(rep.priority, rep.isFalseReport)}>
                <Popup>
                  <div className="font-sans min-w-[170px]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${rep.priority === 'High' ? 'bg-rose-100 text-rose-700' : rep.priority === 'Medium' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {rep.priority} Priority
                      </span>
                      {rep.isFalseReport && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider bg-slate-900 text-white">
                          Flagged False
                        </span>
                      )}
                    </div>
                    <strong className="block text-sm mt-2 text-slate-900">{rep.category}</strong>
                    <span className="text-xs text-slate-500 block mt-1 line-clamp-2">{rep.location}</span>
                    <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-400 font-mono">{rep.id}</span>
                      <a
                        href={`https://waze.com/ul?ll=${rep.coordinates[0]},${rep.coordinates[1]}&navigate=yes`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-indigo-600 hover:underline"
                      >
                        Waze →
                      </a>
                    </div>
                  </div>
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>
      </div>

      {/* Quick Search & Status/Priority Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Report ID, location, category, caller name, or phone..."
            className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {filterChips.map((chip) => {
            const isSelected = activeFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setActiveFilter(chip.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer border ${
                  isSelected
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-700'
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    isSelected
                      ? 'bg-white/20 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Incident Feed */}
      <div className="space-y-3">
        {filteredReports.map((rep) => {
          const isRejected = rep.status === 'Rejected';
          const isDispatched = rep.status === 'Dispatched';
          const isAcknowledged = rep.status === 'Acknowledged' || isDispatched || isRejected;
          const dispatcher = getRecommendedDispatcher(rep.category);
          const isNew = rep.status === 'Submitted';
          const hasCoords = Array.isArray(rep.coordinates) && rep.coordinates.length === 2;

          const { reporterName, reporterPhone, isRegisteredUser } = resolveReporterInfo(rep);
          const isEditingThisContact = editingContactId === rep.id;
          const isSavingThisContact = savingContactId === rep.id;

          // Build chronological audit trail (base submission + status/contact events)
          const baseTimeline = [
            {
              id: `${rep.id}-submitted`,
              action: 'Report Received',
              detail: `${rep.priority} priority • ${rep.category}`,
              time: [rep.date, rep.timestamp].filter(Boolean).join(' • ') || 'Recorded',
            },
          ];

          if (rep.acknowledgedAt) {
            baseTimeline.push({
              id: `${rep.id}-ack-db`,
              action: 'Acknowledged',
              detail: 'Reviewed by command',
              time: rep.acknowledgedAt,
            });
          }
          if (rep.dispatchedAt) {
            baseTimeline.push({
              id: `${rep.id}-disp-db`,
              action: 'Dispatched',
              detail: `Assigned to ${dispatcher.agency}`,
              time: rep.dispatchedAt,
            });
          }
          if (rep.rejectedAt) {
            baseTimeline.push({
              id: `${rep.id}-rej-db`,
              action: 'Rejected',
              detail: 'Marked false / non-emergency',
              time: rep.rejectedAt,
            });
          }

          const sessionEntries = auditLogs[rep.id] || [];
          const fullAuditTrail = [...baseTimeline, ...sessionEntries];

          return (
            <div
              key={rep.id}
              onClick={() => handleToggleExpand(rep)}
              className={`bg-white dark:bg-slate-900 border rounded-xl p-4 shadow-sm cursor-pointer transition-all ${rep.isFalseReport ? 'border-slate-900 dark:border-slate-400 bg-slate-50/80 dark:bg-slate-950/60' : 'border-slate-200 dark:border-slate-800 hover:border-indigo-500/30 dark:hover:border-indigo-500/30'} ${isNew ? 'border-l-4 border-l-indigo-500' : ''}`}
            >
              <div className="flex justify-between items-start">
                <div className="space-y-2 w-full">
                  <div className="flex items-center gap-2 flex-wrap">
                    {isNew && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-indigo-600 text-white uppercase tracking-wider flex items-center gap-1 animate-pulse shadow-sm">
                        <Sparkles className="w-3 h-3" /> New
                      </span>
                    )}

                    <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">{rep.id}</span>

                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border uppercase tracking-wider ${rep.priority === 'High' ? 'bg-rose-100 text-rose-600 border-rose-200 dark:bg-rose-500/20 dark:text-rose-400 dark:border-rose-500/30' : rep.priority === 'Medium' ? 'bg-amber-100 text-amber-600 border-amber-200 dark:bg-amber-500/20 dark:text-amber-400 dark:border-amber-500/30' : 'bg-emerald-100 text-emerald-600 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-400 dark:border-emerald-500/30'}`}>
                      {rep.priority}
                    </span>

                    {rep.isFalseReport && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900 uppercase tracking-wider flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Flagged False
                      </span>
                    )}

                    {isDispatched && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 uppercase tracking-wider">
                        Dispatched
                      </span>
                    )}

                    {isRejected && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-rose-900 text-rose-200 uppercase tracking-wider">
                        Rejected
                      </span>
                    )}
                  </div>

                  <div className="flex justify-between">
                    <div>
                      <h4 className="text-base font-semibold text-slate-900 dark:text-white">{rep.category}</h4>
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-1 max-w-[250px] sm:max-w-md">{rep.location}</p>
                    </div>
                    {rep.image && expandedReportId !== rep.id && (
                      <img src={rep.image} alt="Report" className="h-14 w-14 object-cover rounded-md border border-slate-200 dark:border-slate-700" />
                    )}
                  </div>
                </div>

                <div className="text-slate-400 dark:text-slate-500 ml-4 pt-2">
                  {expandedReportId === rep.id ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                </div>
              </div>

              {expandedReportId === rep.id && (
                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-sm" onClick={(e) => e.stopPropagation()}>

                  {/* 1. FLAGGED FALSE REPORT */}
                  {rep.isFalseReport && (
                    <div className={`p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 border transition-all duration-300 ${
                      isRejected
                        ? 'bg-rose-50 border-rose-300 dark:bg-rose-950/40 dark:border-rose-800'
                        : isDispatched
                        ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800'
                        : 'bg-slate-100 border-slate-300 dark:bg-slate-800/70 dark:border-slate-700'
                    }`}>
                      <div className="flex items-center gap-3">
                        <div className={`p-3 rounded-full text-white ${isDispatched ? 'bg-emerald-500' : isRejected ? 'bg-rose-600' : 'bg-slate-900 dark:bg-slate-700'}`}>
                          {isDispatched ? <CheckCircle className="w-6 h-6" /> : isRejected ? <X className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
                        </div>
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 block">
                            AI Forensic Triage Alert
                          </span>
                          <h4 className={`text-sm font-bold ${isDispatched ? 'text-emerald-800 dark:text-emerald-400' : isRejected ? 'text-rose-800 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                            {isRejected
                              ? 'Report Rejected (False / Non-Emergency)'
                              : isDispatched
                              ? `Override: ${dispatcher.agency} Dispatched`
                              : 'Suspected False or Recaptured Report'}
                          </h4>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {isRejected
                              ? 'User tracking updated to Rejected. No units deployed.'
                              : rep.falseReason || 'Visual evidence does not support an active emergency.'}
                          </p>
                        </div>
                      </div>

                      {!isRejected && !isDispatched && (
                        <div className="flex gap-2 w-full sm:w-auto">
                          <button
                            onClick={(e) => handleAction(e, rep, 'Rejected')}
                            className="flex-1 sm:flex-none px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg transition shadow-sm whitespace-nowrap flex items-center justify-center gap-1"
                          >
                            <X className="w-4 h-4" /> Reject Report
                          </button>
                          <button
                            onClick={(e) => handleAction(e, rep, 'Dispatched')}
                            className="flex-1 sm:flex-none px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg transition shadow-sm whitespace-nowrap"
                          >
                            Override & Dispatch
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 2. HIGH PRIORITY */}
                  {rep.priority === 'High' && !rep.isFalseReport && !isRejected && (
                    <div className={`p-4 rounded-xl flex items-center justify-between gap-3 border transition-all duration-300 ${isDispatched ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800' : 'bg-rose-50 border-rose-300 dark:bg-rose-900/40 dark:border-rose-600 shadow-[0_0_20px_rgba(225,29,72,0.15)]'}`}>
                      <div className="flex items-center gap-3">
                        {isDispatched ? (
                          <div className="p-3 bg-emerald-500 rounded-full text-white">
                            <CheckCircle className="w-6 h-6" />
                          </div>
                        ) : (
                          <div className="p-3 bg-rose-600 rounded-full text-white animate-pulse shadow-[0_0_15px_rgba(225,29,72,0.8)] border-4 border-rose-400 dark:border-rose-800">
                            <PhoneCall className="w-6 h-6 animate-bounce" />
                          </div>
                        )}
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 block">
                            Auto-Routed: {dispatcher.agency}
                          </span>
                          <h4 className={`text-sm font-bold ${isDispatched ? 'text-emerald-800 dark:text-emerald-400' : 'text-rose-800 dark:text-rose-400 uppercase tracking-wide'}`}>
                            {isDispatched ? `${dispatcher.agency} Dispatched` : 'Incoming Emergency Alert!'}
                          </h4>
                          <p className={`text-xs ${isDispatched ? 'text-emerald-600 dark:text-emerald-500' : 'text-rose-600 dark:text-rose-400 font-bold'}`}>
                            {isDispatched ? 'Responders are en route.' : 'Reviewed by command — awaiting immediate dispatch.'}
                          </p>
                        </div>
                      </div>

                      {!isDispatched && (
                        <button
                          onClick={(e) => handleAction(e, rep, 'Dispatched')}
                          className="px-4 py-3 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition shadow-lg whitespace-nowrap hover:scale-105 active:scale-95"
                        >
                          Dispatch {dispatcher.agency.split(' ')[0]}
                        </button>
                      )}
                    </div>
                  )}

                  {/* 3. MEDIUM/LOW PRIORITY */}
                  {(rep.priority === 'Medium' || rep.priority === 'Low') && !rep.isFalseReport && !isRejected && (
                    <div className={`p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 border transition-all duration-300 ${isDispatched ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800' : isAcknowledged ? 'bg-indigo-50 border-indigo-200 dark:bg-indigo-900/20 dark:border-indigo-800' : 'bg-amber-50 border-amber-200 dark:bg-amber-900/10 dark:border-amber-800/50'}`}>
                      <div className="flex items-center gap-3">
                        {isDispatched ? (
                          <div className="p-3 bg-emerald-500 rounded-full text-white">
                            <CheckCircle className="w-6 h-6" />
                          </div>
                        ) : isAcknowledged ? (
                          <div className="p-3 bg-indigo-500 rounded-full text-white">
                            <CheckCircle className="w-6 h-6" />
                          </div>
                        ) : (
                          <div className="p-3 bg-amber-500 rounded-full text-white">
                            <Clock className="w-6 h-6" />
                          </div>
                        )}
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 block">
                            Detected Unit: {dispatcher.agency}
                          </span>
                          <h4 className={`text-sm font-bold ${isDispatched ? 'text-emerald-800 dark:text-emerald-400' : isAcknowledged ? 'text-indigo-800 dark:text-indigo-400' : 'text-amber-800 dark:text-amber-400'}`}>
                            {isDispatched ? `${dispatcher.agency} Dispatched` : isAcknowledged ? 'Reviewed & Ready to Dispatch' : 'Pending Review'}
                          </h4>
                          <p className={`text-xs ${isDispatched ? 'text-emerald-600 dark:text-emerald-500' : isAcknowledged ? 'text-indigo-600 dark:text-indigo-500' : 'text-amber-600 dark:text-amber-500'}`}>
                            {isDispatched ? 'Authority notified and en route.' : isAcknowledged ? 'User tracking updated to Reviewed.' : `Response SLA: Within ${rep.priority === 'Medium' ? '2' : '12'} hours`}
                          </p>
                        </div>
                      </div>

                      {!isDispatched && (
                        <div className="flex gap-2 w-full sm:w-auto">
                          {!isAcknowledged && (
                            <button
                              onClick={(e) => handleAction(e, rep, 'Acknowledged')}
                              className="flex-1 sm:flex-none px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-lg transition shadow-sm whitespace-nowrap flex items-center justify-center gap-1"
                            >
                              <CheckCircle className="w-4 h-4" /> Acknowledge
                            </button>
                          )}
                          <button
                            onClick={(e) => handleAction(e, rep, 'Dispatched')}
                            className="flex-1 sm:flex-none px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition shadow-sm whitespace-nowrap flex items-center justify-center gap-1"
                          >
                            <PhoneCall className="w-4 h-4" /> Dispatch Authorities
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* REPORTER CONTACT CARD (Registered User Profile OR Quick Report Guest + Admin Caller Edit) */}
                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400">
                          <User className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Reporter Contact</span>
                            <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${isRegisteredUser ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>
                              {isRegisteredUser ? 'Verified User' : 'Quick Report'}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                            {reporterName || 'Anonymous Reporter'}
                            {reporterPhone && (
                              <span className="font-mono font-semibold text-slate-600 dark:text-slate-300 ml-2">
                                • {reporterPhone}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {!isEditingThisContact && (
                          <button
                            type="button"
                            onClick={(e) => startEditingContact(e, rep, reporterName, reporterPhone)}
                            className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                          >
                            <Pencil className="w-3.5 h-3.5" /> {reporterName ? 'Edit Info' : 'Fill Caller Name'}
                          </button>
                        )}
                        {reporterPhone && (
                          <a
                            href={`tel:${reporterPhone.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition shadow-sm"
                          >
                            <Phone className="w-3.5 h-3.5" /> Call Reporter
                          </a>
                        )}
                      </div>
                    </div>

                    {isEditingThisContact && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                        <input
                          type="text"
                          value={contactDraft.name}
                          onChange={(e) => setContactDraft((prev) => ({ ...prev, name: e.target.value }))}
                          placeholder="Caller name (asked on call)"
                          className="px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <input
                          type="tel"
                          value={contactDraft.phone}
                          onChange={(e) => setContactDraft((prev) => ({ ...prev, phone: e.target.value }))}
                          placeholder="Caller phone number"
                          className="px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <div className="flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            disabled={isSavingThisContact}
                            onClick={(e) => handleSaveContact(e, rep.id)}
                            className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white transition"
                          >
                            <Save className="w-3.5 h-3.5" /> {isSavingThisContact ? 'Saving...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={cancelEditingContact}
                            className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600 transition"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {rep.image && (
                    <img
                      src={rep.image}
                      alt="Full Report"
                      className="w-full max-h-64 object-cover rounded-lg border border-slate-200 dark:border-slate-700 my-3"
                    />
                  )}

                  <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 p-2 rounded-lg">
                    <span><strong>Date:</strong> {rep.date}</span>
                    <span><strong>Time:</strong> {rep.timestamp}</span>
                  </div>

                  <div className="space-y-2">
                    <p className="text-slate-800 dark:text-slate-300"><strong>Location:</strong> {rep.location}</p>
                    {hasCoords && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] font-mono text-slate-500 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md">
                          GPS: {rep.coordinates[0].toFixed(5)}, {rep.coordinates[1].toFixed(5)}
                        </span>
                        <a
                          href={`https://waze.com/ul?ll=${rep.coordinates[0]},${rep.coordinates[1]}&navigate=yes`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white transition shadow-sm"
                        >
                          <Navigation className="w-3.5 h-3.5" /> Open in Waze
                        </a>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${rep.coordinates[0]},${rep.coordinates[1]}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-white transition shadow-sm"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Google Maps
                        </a>
                      </div>
                    )}
                  </div>

                  {rep.description && (
                    <p className="text-slate-800 dark:text-slate-300"><strong>User Note:</strong> {rep.description}</p>
                  )}

                  {rep.aiSummary && (
                    <div className={`border p-3 rounded-lg mt-2 ${rep.isFalseReport ? 'bg-slate-100 border-slate-300 dark:bg-slate-800/70 dark:border-slate-700' : 'bg-indigo-50 border-indigo-200 dark:bg-indigo-900/20 dark:border-indigo-800/50'}`}>
                      <span className={`text-xs font-bold uppercase block mb-1 flex items-center gap-1 ${rep.isFalseReport ? 'text-slate-900 dark:text-slate-200' : 'text-indigo-700 dark:text-indigo-400'}`}>
                        AI Visual Analysis {rep.isFalseReport ? '(MISMATCH DETECTED)' : ''}
                      </span>
                      <p className={`text-xs leading-relaxed ${rep.isFalseReport ? 'text-slate-700 dark:text-slate-300' : 'text-indigo-900 dark:text-indigo-200'}`}>
                        {rep.aiSummary}
                      </p>
                    </div>
                  )}

                  {/* 4. DISPATCH TIMESTAMP & COMMAND AUDIT TRAIL */}
                  <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 p-3 rounded-xl space-y-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <History className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Command Audit Trail</span>
                    </div>
                    <ol className="space-y-1.5 border-l-2 border-indigo-200 dark:border-indigo-800 ml-1.5 pl-3">
                      {fullAuditTrail.map((entry) => (
                        <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                          <div>
                            <span className="font-bold text-slate-800 dark:text-slate-200">{entry.action}</span>
                            {entry.detail && (
                              <span className="text-slate-500 dark:text-slate-400 ml-1.5">— {entry.detail}</span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                            {entry.time}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>

                </div>
              )}
            </div>
          );
        })}

        {filteredReports.length === 0 && (
          <div className="text-center py-12 text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
            <p>
              {reports.length === 0
                ? 'No active incidents reported.'
                : 'No incidents match your current search or filter.'}
            </p>
            {(activeFilter !== 'all' || searchQuery) && reports.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('all');
                  setSearchQuery('');
                }}
                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}