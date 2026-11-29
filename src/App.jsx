import React, { useState, useEffect, useRef } from 'react';
import Dashboard from './Dashboard';
import {
  fetchAllReports,
  fetchAllProfiles,
  upsertReportToCloud,
  subscribeToReports,
  signUpUser,
  signInUser,
  signOutUser,
  getActiveSessionUser,
  updateUserProfile
} from './lib/supabaseSync';
import {
  Camera, MapPin, Send, CheckCircle, ShieldAlert,
  Flame, Car, Building2, AlertCircle, ChevronRight,
  Phone, PhoneCall, X, Sun, Moon, Upload, Sparkles, AlertTriangle, Lock, Mail, LogOut, Clock, User, ArrowRight,
  Eye, EyeOff, Save
} from 'lucide-react';

import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

const defaultIcon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41]
});

function MapController({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center) map.flyTo(center, 16, { duration: 1.5 });
  }, [center, map]);
  return null;
}

function LocationPicker({ position, setPosition, setLocationText }) {
  useMapEvents({
    async click(e) {
      const lat = e.latlng.lat;
      const lng = e.latlng.lng;
      setPosition([lat, lng]);
      setLocationText('Fetching address details...');
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
        const data = await response.json();
        setLocationText(data.display_name || `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`);
      } catch (error) {
        setLocationText(`${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`);
      }
    },
  });
  return position ? <Marker position={position} icon={defaultIcon} /> : null;
}

const CATEGORIES = [
  { id: 'road', name: 'Road Incident', icon: Car },
  { id: 'fire', name: 'Fire & Hazards', icon: Flame },
  { id: 'property', name: 'Property Damage', icon: Building2 },
  { id: 'distress', name: 'Person in Distress', icon: AlertCircle }
];

const getAuthorityDetails = (category) => {
  switch (category) {
    case 'Fire & Hazards': return { name: 'Fire & Rescue (Bomba)', number: '994' };
    case 'Road Incident': return { name: 'Police & Ambulance', number: '999' };
    case 'Person in Distress': return { name: 'Emergency Services', number: '999' };
    case 'Property Damage': return { name: 'Local Police', number: '999' };
    default: return { name: 'General Emergency', number: '999' };
  }
};

const getPasswordStrength = (pwd) => {
  if (!pwd) return { score: 0, label: '', color: 'bg-slate-200 dark:bg-slate-800', textColor: 'text-slate-400' };
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-rose-500', textColor: 'text-rose-500' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500', textColor: 'text-amber-500' };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-blue-500', textColor: 'text-blue-500' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-500', textColor: 'text-emerald-500' };
};

const formatMYLocalDigits = (raw) => {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('60')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  digits = digits.slice(0, 10);

  if (digits.length === 0) return '';
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  if (digits.length === 8) return `${digits.slice(0, 2)}-${digits.slice(2, 5)} ${digits.slice(5)}`;
  if (digits.length === 9) return `${digits.slice(0, 2)}-${digits.slice(2, 5)} ${digits.slice(5, 9)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)} ${digits.slice(6, 10)}`;
};

const buildFullMYPhone = (localFormatted) => {
  const formatted = formatMYLocalDigits(localFormatted);
  return formatted ? `+60 ${formatted}` : '';
};

export default function App() {
  const [view, setView] = useState(() => {
    return localStorage.getItem('suspot_view') || 'landing';
  });

  const [userRole, setUserRole] = useState(() => {
    return localStorage.getItem('suspot_role') || null;
  });

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('suspot_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Lookup map of registered profiles keyed by userId for Command Dashboard
  const [profilesMap, setProfilesMap] = useState({});

  // Profile Edit Form State
  const [profileFullName, setProfileFullName] = useState(currentUser?.fullName || '');
  const [profilePhone, setProfilePhone] = useState(formatMYLocalDigits(currentUser?.phone || ''));
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState({ type: '', text: '' });

  // Quick Report (Guest) optional contact fields
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');

  useEffect(() => {
    if (currentUser) {
      setProfileFullName(currentUser.fullName || '');
      setProfilePhone(formatMYLocalDigits(currentUser.phone || ''));
    }
  }, [currentUser]);

  useEffect(() => {
    localStorage.setItem('suspot_view', view);
  }, [view]);

  useEffect(() => {
    if (userRole) {
      localStorage.setItem('suspot_role', userRole);
    } else {
      localStorage.removeItem('suspot_role');
    }
  }, [userRole]);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem('suspot_user', JSON.stringify(currentUser));
    } else {
      localStorage.removeItem('suspot_user');
    }
  }, [currentUser]);

  useEffect(() => {
    getActiveSessionUser().then((sessionUser) => {
      if (sessionUser) {
        setCurrentUser(sessionUser);
        setUserRole(sessionUser.role || 'user');
      }
    });
  }, []);

  const [authTab, setAuthTab] = useState('user');
  const [authMode, setAuthMode] = useState('login');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const passwordStrength = getPasswordStrength(loginPassword);

  const [isAndroid, setIsAndroid] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [step, setStep] = useState(1);

  const [rawImageSrc, setRawImageSrc] = useState(null);
  const [fileForensics, setFileForensics] = useState({
    fileName: null,
    lastModified: null,
    captureSource: 'unknown'
  });
  const [imagePreview, setImagePreview] = useState(null);
  const [imageBase64, setImageBase64] = useState(null);
  const [location, setLocation] = useState('');
  const [mapPosition, setMapPosition] = useState(null);
  const [isLocating, setIsLocating] = useState(false);
  const [description, setDescription] = useState('');
  const [urgencyAnswers, setUrgencyAnswers] = useState({ immediateDanger: false, blockedAccess: false });

  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isDraggingImg, setIsDraggingImg] = useState(false);
  const panOffsetRef = useRef({ x: 0, y: 0 });
  const dragStartRef = useRef({ x: 0, y: 0 });
  const cropBoxRef = useRef(null);
  const activeReportIdRef = useRef(null);
  const lastGuestReportIdRef = useRef(null);

  const updatePanOffset = (nextOffset) => {
    panOffsetRef.current = nextOffset;
    setPanOffset(nextOffset);
  };

  const applyImagePosition = (imgSrc, offset, currentZoom) => {
    const img = new Image();
    img.onload = () => {
      const boxWidth = cropBoxRef.current?.clientWidth || 400;
      const boxHeight = cropBoxRef.current?.clientHeight || 176;
      const outputWidth = 800;
      const outputHeight = Math.round((boxHeight / boxWidth) * outputWidth);

      const canvas = document.createElement('canvas');
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const ctx = canvas.getContext('2d');

      const fitScale = Math.min(boxWidth / img.width, boxHeight / img.height);
      const effectiveScale = fitScale * currentZoom;
      const ratio = outputWidth / boxWidth;

      const drawWidth = img.width * effectiveScale * ratio;
      const drawHeight = img.height * effectiveScale * ratio;

      const centerX = (outputWidth - drawWidth) / 2 + offset.x * ratio;
      const centerY = (outputHeight - drawHeight) / 2 + offset.y * ratio;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, outputWidth, outputHeight);
      ctx.drawImage(img, centerX, centerY, drawWidth, drawHeight);

      const fullDataUrl = canvas.toDataURL('image/jpeg', 0.7);
      const base64String = fullDataUrl.split(',')[1];

      setImagePreview(fullDataUrl);
      setImageBase64({ inlineData: { data: base64String, mimeType: 'image/jpeg' } });
    };
    img.src = imgSrc;
  };

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [suggestedPriority, setSuggestedPriority] = useState('Medium');
  const [aiSummary, setAiSummary] = useState('');
  const [isFalseReport, setIsFalseReport] = useState(false);
  const [authenticityScore, setAuthenticityScore] = useState(null);
  const [falseReason, setFalseReason] = useState('');
  const [forensicFlags, setForensicFlags] = useState([]);
  const [isCalling, setIsCalling] = useState(false);

  const [reports, setReports] = useState(() => {
    try {
      const savedReports = localStorage.getItem('suspot_reports');
      return savedReports ? JSON.parse(savedReports) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('suspot_reports', JSON.stringify(reports));
    } catch (err) {
      console.error('LocalStorage write failed:', err);
    }
  }, [reports]);

  useEffect(() => {
    let active = true;

    fetchAllReports().then((cloudReports) => {
      if (active && Array.isArray(cloudReports) && cloudReports.length > 0) {
        setReports(cloudReports);
        localStorage.setItem('suspot_reports', JSON.stringify(cloudReports));
      }
    });

    fetchAllProfiles().then((map) => {
      if (active && map) setProfilesMap(map);
    });

    const unsubscribe = subscribeToReports((latestReports) => {
      if (active && Array.isArray(latestReports)) {
        setReports(latestReports);
        localStorage.setItem('suspot_reports', JSON.stringify(latestReports));
        fetchAllProfiles().then((map) => {
          if (active && map) setProfilesMap(map);
        });
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const updateReportStatus = (id, newStatus) => {
    const target = reports.find((rep) => rep.id === id);
    if (!target) return;

    const updatedItem = { ...target, status: newStatus };
    setReports((prevReports) =>
      prevReports.map((rep) => (rep.id === id ? updatedItem : rep))
    );
    upsertReportToCloud(updatedItem);
  };

  useEffect(() => {
    setIsAndroid(/android/i.test(navigator.userAgent));
  }, []);

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');

    if (authTab === 'authority') {
      if (loginEmail === 'admin@suspot.com') {
        setCurrentUser({ id: 'authority-admin', email: 'admin@suspot.com', fullName: 'Command Dispatcher', role: 'authority' });
        setUserRole('authority');
        fetchAllProfiles().then((map) => setProfilesMap(map));
        setView('dashboard');
      } else {
        setAuthError('Invalid Authority Credentials. Try admin@suspot.com');
      }
      return;
    }

    if (authMode === 'register' && phoneNumber.replace(/\D/g, '').length < 7) {
      setAuthError('Please enter a valid Malaysian phone number after +60.');
      return;
    }

    setIsAuthLoading(true);
    try {
      const userProfile =
        authMode === 'register'
          ? await signUpUser({
              fullName: fullName.trim(),
              phone: buildFullMYPhone(phoneNumber),
              email: loginEmail.trim(),
              password: loginPassword
            })
          : await signInUser({
              email: loginEmail.trim(),
              password: loginPassword
            });

      if (userProfile) {
        setCurrentUser(userProfile);
        setUserRole('user');
        setProfilesMap((prev) => ({ ...prev, [userProfile.id]: userProfile }));

        if (authMode === 'register' && lastGuestReportIdRef.current) {
          const guestRep = reports.find((r) => r.id === lastGuestReportIdRef.current);
          if (guestRep) {
            const linkedReport = {
              ...guestRep,
              userId: userProfile.id,
              reporterName: userProfile.fullName,
              reporterPhone: userProfile.phone
            };
            setReports((prev) => prev.map((r) => (r.id === linkedReport.id ? linkedReport : r)));
            upsertReportToCloud(linkedReport);
          }
          lastGuestReportIdRef.current = null;
        }

        setView(authMode === 'register' && step === 5 ? 'history' : 'report');
      }
    } catch (err) {
      setAuthError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!currentUser?.id) return;

    if (profilePhone.replace(/\D/g, '').length < 7) {
      setProfileMessage({ type: 'error', text: 'Please enter a valid Malaysian phone number after +60.' });
      return;
    }

    setIsSavingProfile(true);
    setProfileMessage({ type: '', text: '' });

    try {
      const updated = await updateUserProfile({
        id: currentUser.id,
        email: currentUser.email,
        fullName: profileFullName.trim(),
        phone: buildFullMYPhone(profilePhone)
      });

      setCurrentUser(updated);
      setProfilesMap((prev) => ({ ...prev, [updated.id]: updated }));
      setProfileMessage({ type: 'success', text: 'Profile updated and synced across your devices.' });
    } catch (err) {
      setProfileMessage({ type: 'error', text: err.message || 'Failed to update profile.' });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    await signOutUser();
    setCurrentUser(null);
    setUserRole(null);
    setView('landing');
    setFullName('');
    setPhoneNumber('');
    setGuestName('');
    setGuestPhone('');
    setLoginEmail('');
    setLoginPassword('');
    setShowPassword(false);
    setAuthError('');
    setProfileMessage({ type: '', text: '' });
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const isCameraCapture = e.target.hasAttribute('capture');
    setFileForensics({
      fileName: file.name,
      lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null,
      captureSource: isCameraCapture ? 'live_camera' : 'gallery_or_upload'
    });

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target.result;
      const initialOffset = { x: 0, y: 0 };
      const initialZoom = 1;
      setRawImageSrc(dataUrl);
      updatePanOffset(initialOffset);
      setZoom(initialZoom);
      applyImagePosition(dataUrl, initialOffset, initialZoom);
    };
    reader.readAsDataURL(file);
  };

  const handleGetLocation = () => {
    setIsLocating(true);
    setLocation('Detecting location...');
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setMapPosition([lat, lng]);
          try {
            const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
            const data = await response.json();
            setLocation(data.display_name || `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`);
          } catch {
            setLocation(`${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`);
          }
          setIsLocating(false);
        },
        () => {
          setMapPosition([3.1390, 101.6869]);
          setLocation('Kuala Lumpur (Simulated)');
          setIsLocating(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } else {
      setIsLocating(false);
    }
  };

  const runAiAnalysis = async () => {
    setIsAnalyzing(true);
    const apiKey = import.meta.env.VITE_GROQ_API_KEY;

    if (!apiKey) {
      alert("Please add VITE_GROQ_API_KEY to your .env file!");
      setIsAnalyzing(false);
      return;
    }

    try {
      const promptText = `
  You are a forensic emergency triage AI. Analyze the attached photo and the user's report.
  User Description: "${description || 'No description provided'}"
  Claimed Location: "${location || 'Unknown'}"
  Current Local Time: "${new Date().toLocaleTimeString()}"
  User Urgency Flags: Immediate Danger=${urgencyAnswers.immediateDanger}, Blocked Access=${urgencyAnswers.blockedAccess}
  Client File Hints: ${JSON.stringify(fileForensics)}

  Perform these 5 forensic checks:
1. Screen/Recapture Check: Look for pixel grids, moiré patterns, monitor/phone bezels, browser UI, watermarks, or TV news banners indicating a photo of a screen or downloaded image.
2. Visual-Text & Emergency Validity Check:
  - If a user description is provided, verify whether the photo genuinely matches what is described. Flag if benign objects (e.g., toy, candle, empty road, indoor room) are exaggerated as disasters.
  - If NO description is provided ("No description provided"), evaluate the photo on its own: if the image shows no real public hazard, accident, fire, damage, or person in distress (e.g., selfie, indoor room, pet, food, normal street), set "is_false_report" to true with flag "No Emergency Visible".
3. Location & Environment Consistency: Check if visible road markings, license plates, architecture, lighting (day vs. night), and surroundings are plausible for the claimed location and current local time. Also check Client File Hints for EXIF GPS or timestamp mismatches. Flag "Location/Environment Mismatch" if clearly taken elsewhere or at a different time.
4. Severity Calibration: Does the visual evidence support the user's Immediate Danger / Blocked Access claims?
5. Category & Priority: Categorize into EXACTLY ONE of: Road Incident, Fire & Hazards, Property Damage, Person in Distress, or Uncategorized. Assign priority: Low, Medium, or High.

  Respond ONLY with valid JSON:
  {
    "category": "Category",
    "priority": "Priority",
    "ai_description": "1-2 sentence objective description of what is visually in the photo.",
    "is_false_report": boolean,
    "authenticity_score": number (0 to 100),
    "false_reason": "Short explanation if flagged, or empty string if authentic",
    "forensic_flags": ["array of short tags like 'Screen Recapture', 'Text-Image Mismatch', 'No Emergency Visible', 'Location/Environment Mismatch', 'Exaggerated Urgency', or empty"]
  }
`;

      const contentArray = [{ type: "text", text: promptText }];

      if (imageBase64 && imageBase64.inlineData) {
        contentArray.push({
          type: "image_url",
          image_url: {
            url: `data:image/jpeg;base64,${imageBase64.inlineData.data}`
          }
        });
      }

      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: "qwen/qwen3.8-27b",
          messages: [{ role: "user", content: contentArray }],
          temperature: 0,
          max_tokens: 400,
          response_format: { type: "json_object" }
        })
      });

      const data = await response.json();
      if (data.error) throw new Error(data.error.message);

      const cleanText = data.choices[0].message.content.trim();
      const aiResult = JSON.parse(cleanText);

      setSelectedCategory(aiResult.category || 'Uncategorized');
      setSuggestedPriority(aiResult.priority || 'Medium');
      setAiSummary(aiResult.ai_description || '');
      setIsFalseReport(Boolean(aiResult.is_false_report));
      setAuthenticityScore(
        typeof aiResult.authenticity_score === 'number' ? aiResult.authenticity_score : null
      );
      setFalseReason(aiResult.false_reason || '');
      setForensicFlags(Array.isArray(aiResult.forensic_flags) ? aiResult.forensic_flags : []);
      setIsCalling(false);

    } catch (error) {
      console.error("Groq AI Error:", error);
      alert("AI Vision failed. Ensure your Groq API key is correct and you have internet access.");
      setSelectedCategory('Uncategorized');
      setSuggestedPriority('Medium');
      setAiSummary('Could not generate AI description.');
      setIsFalseReport(false);
      setAuthenticityScore(null);
      setFalseReason('');
      setForensicFlags([]);
    } finally {
      setIsAnalyzing(false);
      setStep(3);
    }
  };

  const buildReportPayload = () => {
    if (!activeReportIdRef.current) {
      activeReportIdRef.current = `REP-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const isLoggedInUser = currentUser?.id && currentUser.id !== 'authority-admin';

    return {
      id: activeReportIdRef.current,
      userId: isLoggedInUser ? currentUser.id : null,
      reporterName: isLoggedInUser ? currentUser.fullName : guestName.trim(),
      reporterPhone: isLoggedInUser ? currentUser.phone : buildFullMYPhone(guestPhone),
      category: selectedCategory || 'Uncategorized',
      location: location || 'Location unavailable',
      coordinates: mapPosition || [3.1390, 101.6869],
      description,
      aiSummary,
      isFalseReport,
      authenticityScore,
      falseReason,
      forensicFlags,
      priority: suggestedPriority,
      status: 'Submitted',
      timestamp: new Date().toLocaleTimeString(),
      date: new Date().toLocaleDateString(),
      image: imagePreview
    };
  };

  const saveReportOnce = (payload) => {
    if (!payload.userId) {
      lastGuestReportIdRef.current = payload.id;
    }

    setReports((prev) => {
      const exists = prev.some((r) => r.id === payload.id);
      if (exists) {
        return prev.map((r) => (r.id === payload.id ? payload : r));
      }
      return [payload, ...prev];
    });
    upsertReportToCloud(payload);
  };

  const handleEmergencyCall = () => {
    setIsCalling(true);
    saveReportOnce(buildReportPayload());
  };

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    saveReportOnce(buildReportPayload());
    activeReportIdRef.current = null;
    setStep(5);
  };

  const resetForm = () => {
    activeReportIdRef.current = null;
    panOffsetRef.current = { x: 0, y: 0 };
    setRawImageSrc(null);
    setFileForensics({
      fileName: null,
      lastModified: null,
      captureSource: 'unknown'
    });
    setImagePreview(null);
    setImageBase64(null);
    setPanOffset({ x: 0, y: 0 });
    setZoom(1);
    setIsDraggingImg(false);
    setLocation('');
    setMapPosition(null);
    setDescription('');
    setSelectedCategory(null);
    setUrgencyAnswers({ immediateDanger: false, blockedAccess: false });
    setIsCalling(false);
    setAiSummary('');
    setIsFalseReport(false);
    setAuthenticityScore(null);
    setFalseReason('');
    setForensicFlags([]);
    setStep(1);
  };

  const myHistoryReports =
    userRole === 'user' && currentUser?.id
      ? reports.filter((r) => r.userId === currentUser.id)
      : reports;

  // ==========================================
  // VIEW 1: FULL SCREEN LANDING PAGE
  // ==========================================
  if (view === 'landing') {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center p-6 transition-colors duration-200 ${isDarkMode ? 'dark bg-slate-950' : 'bg-slate-50'}`}>
        <div className="absolute top-6 right-6">
          <button onClick={() => setIsDarkMode(!isDarkMode)} className="p-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-100 transition shadow-sm">
            {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>

        <div className="w-full max-w-sm flex flex-col items-center space-y-8">
          <div className="text-center space-y-4">
            <img src="/logo.png" alt="Logo" className="w-24 h-24 mx-auto rounded-3xl shadow-lg" />
            <div>
              <h1 className="text-4xl font-black tracking-wider uppercase bg-gradient-to-r from-red-500 to-amber-500 bg-clip-text text-transparent">SUSPOT</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 font-medium tracking-wide mt-2">Spot the danger. Send the alert. Save time.</p>
            </div>
          </div>

          <div className="w-full space-y-4">
            <button onClick={() => { setCurrentUser(null); setUserRole('guest'); setView('report'); }} className="w-full relative group overflow-hidden bg-red-600 hover:bg-red-500 text-white rounded-2xl p-1 transition-all duration-300 hover:scale-[1.02] shadow-[0_0_40px_rgba(220,38,38,0.3)] hover:shadow-[0_0_60px_rgba(220,38,38,0.5)]">
              <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGNpcmNsZSBjeD0iMSIgY3k9IjEiIHI9IjEiIGZpbGw9InJnYmEoMjU1LDI1NSwyNTUsMC4xNSkiLz48L3N2Zz4=')] [mask-image:linear-gradient(to_bottom,white,transparent)]"></div>
              <div className="relative border-2 border-red-400/50 rounded-xl py-5 flex items-center justify-center gap-3">
                <AlertTriangle className="w-7 h-7 animate-pulse" />
                <div className="text-left">
                  <div className="font-black text-xl tracking-wide uppercase">Quick Report</div>
                  <div className="text-[10px] font-bold text-red-200 uppercase tracking-widest">No Login Required</div>
                </div>
              </div>
            </button>

            <div className="flex items-center gap-4 py-2">
              <div className="h-px bg-slate-300 dark:bg-slate-800 flex-1"></div>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">OR</span>
              <div className="h-px bg-slate-300 dark:bg-slate-800 flex-1"></div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => { setAuthTab('user'); setAuthMode('login'); setAuthError(''); setView('auth'); }} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white font-bold py-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition">Sign In</button>
              <button onClick={() => { setAuthTab('user'); setAuthMode('register'); setAuthError(''); setView('auth'); }} className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold py-3 rounded-xl hover:bg-slate-800 dark:hover:bg-slate-100 transition">Sign Up</button>
            </div>
          </div>
        </div>

        <div className="absolute bottom-8">
          <button onClick={() => { setAuthTab('authority'); setAuthError(''); setView('auth'); }} className="text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 flex items-center gap-2 transition">
            <ShieldAlert className="w-4 h-4" /> Authority Command Portal
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW 2: AUTHENTICATION SCREEN
  // ==========================================
  if (view === 'auth') {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 transition-colors duration-200 ${isDarkMode ? 'dark bg-slate-950' : 'bg-slate-50'}`}>
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="flex border-b border-slate-200 dark:border-slate-800">
            <button
              onClick={() => { setAuthTab('user'); setLoginPassword(''); setShowPassword(false); setAuthError(''); }}
              className={`flex-1 py-4 text-sm font-bold transition flex items-center justify-center gap-2 ${authTab === 'user' ? 'border-b-2 border-red-500 text-red-600 dark:text-red-400 bg-white dark:bg-slate-800' : 'text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800/50'}`}
            >
              <User size={16} /> Public User
            </button>
            <button
              onClick={() => { setAuthTab('authority'); setLoginPassword(''); setShowPassword(false); setAuthError(''); }}
              className={`flex-1 py-4 text-sm font-bold transition flex items-center justify-center gap-2 ${authTab === 'authority' ? 'border-b-2 border-red-500 text-red-600 dark:text-red-400 bg-white dark:bg-slate-800' : 'text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800/50'}`}
            >
              <ShieldAlert size={16} /> Authority
            </button>
          </div>

          <form onSubmit={handleAuth} className="p-8 space-y-5">
            <div className="text-center mb-6">
              <h2 className="text-xl font-bold text-slate-800 dark:text-white">
                {authTab === 'authority' ? 'Command Portal' : (authMode === 'login' ? 'Welcome Back' : 'Create Account')}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {authTab === 'authority' ? 'Restricted Access for Dispatch Authorities' : 'Sync your account & live reports across all devices'}
              </p>
            </div>

            {authError && (
              <div className="bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium px-3.5 py-2.5 rounded-xl">
                {authError}
              </div>
            )}

            {authTab === 'user' && authMode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Full Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="John Doe"
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500 outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Phone Number</label>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus-within:ring-2 focus-within:ring-red-500 overflow-hidden">
                    <span className="flex items-center gap-1.5 pl-3 pr-2.5 py-3 text-sm font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 select-none">
                      <Phone className="w-4 h-4 text-slate-400" />
                      +60
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(formatMYLocalDigits(e.target.value))}
                      placeholder="123 4567"
                      className="w-full px-3 py-3 bg-transparent text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">{authTab === 'authority' ? 'Official Email' : 'Email Address'}</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder={authTab === 'authority' ? "admin@suspot.com" : "you@example.com"} className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500 outline-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">
                {authTab === 'authority' ? 'System Pin' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={authTab === 'user' ? 6 : undefined}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-11 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>

              {authTab === 'user' && authMode === 'register' && loginPassword.length > 0 && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((level) => (
                      <div
                        key={level}
                        className={`h-1.5 rounded-full transition-all duration-300 ${
                          passwordStrength.score >= level
                            ? passwordStrength.color
                            : 'bg-slate-200 dark:bg-slate-800'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">
                      Use 8+ chars, uppercase, number & symbol
                    </span>
                    <span className={`font-bold uppercase tracking-wider ${passwordStrength.textColor}`}>
                      {passwordStrength.label}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isAuthLoading}
              className="w-full bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-bold py-3.5 rounded-xl transition shadow-lg shadow-red-500/30"
            >
              {isAuthLoading
                ? 'Syncing Account...'
                : authTab === 'authority'
                ? 'Secure Login'
                : authMode === 'login'
                ? 'Sign In'
                : 'Sign Up'}
            </button>

            {authTab === 'user' && (
              <p className="text-center text-sm text-slate-500">
                {authMode === 'login' ? "Don't have an account? " : "Already registered? "}
                <button
                  type="button"
                  onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setLoginPassword(''); setShowPassword(false); setAuthError(''); }}
                  className="font-bold text-red-600 hover:underline"
                >
                  {authMode === 'login' ? 'Sign Up' : 'Sign In'}
                </button>
              </p>
            )}

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
              <button type="button" onClick={() => setView('landing')} className="text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300">
                ← Back to Home
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW 3: MAIN APP
  // ==========================================
  return (
    <div className={isDarkMode ? 'dark' : ''}>
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200">

        <header className="border-b border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 backdrop-blur px-4 sm:px-6 py-4 flex items-center justify-between sticky top-0 z-50">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="SUSPOT Logo"
              onClick={() => setView('landing')}
              className="w-10 h-10 rounded-xl object-cover shadow-sm hidden sm:block cursor-pointer"
            />
            <div>
              <h1
                onClick={() => setView('landing')}
                className="text-xl font-black tracking-wider uppercase bg-gradient-to-r from-red-500 to-amber-500 bg-clip-text text-transparent cursor-pointer"
              >
                SUSPOT
              </h1>
              <p
                onClick={() => userRole === 'user' && setView('profile')}
                className={`text-[10px] sm:text-xs text-slate-500 font-medium tracking-wide ${userRole === 'user' ? 'cursor-pointer hover:text-red-500 transition' : ''}`}
              >
                {userRole === 'user' && currentUser?.fullName
                  ? `Signed in as ${currentUser.fullName}`
                  : 'Spot the danger. Send the alert. Save time.'}
              </p>
            </div>
          </div>

          <div className="flex gap-2 items-center">
            {userRole !== 'authority' && (
              <div className="hidden sm:flex bg-slate-200 dark:bg-slate-800 p-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs mr-2">
                <button onClick={() => setView('report')} className={`px-3 py-1.5 rounded-md font-medium transition ${view === 'report' ? 'bg-red-500 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'}`}>New Report</button>
                <button onClick={() => setView('history')} className={`px-3 py-1.5 rounded-md font-medium transition ${view === 'history' ? 'bg-red-500 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'}`}>My History</button>
                {userRole === 'user' && (
                  <button onClick={() => { setProfileMessage({ type: '', text: '' }); setView('profile'); }} className={`px-3 py-1.5 rounded-md font-medium transition ${view === 'profile' ? 'bg-red-500 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'}`}>Profile</button>
                )}
              </div>
            )}
            <button onClick={() => setIsDarkMode(!isDarkMode)} className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 transition">
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button onClick={handleLogout} className="p-2 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 transition flex items-center gap-2">
              <LogOut className="w-4 h-4" />
              <span className="text-xs font-bold hidden sm:block">{userRole === 'guest' ? 'Exit' : 'Logout'}</span>
            </button>
          </div>
        </header>

        {userRole !== 'authority' && (
          <div className="sm:hidden bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 p-3">
            <div className="flex bg-slate-200/60 dark:bg-slate-800/80 p-1 rounded-xl">
              <button onClick={() => setView('report')} className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all ${view === 'report' ? 'bg-white dark:bg-slate-700 text-red-600 shadow-sm' : 'text-slate-500'}`}>Report</button>
              <button onClick={() => setView('history')} className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all ${view === 'history' ? 'bg-white dark:bg-slate-700 text-red-600 shadow-sm' : 'text-slate-500'}`}>History</button>
              {userRole === 'user' && (
                <button onClick={() => { setProfileMessage({ type: '', text: '' }); setView('profile'); }} className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all ${view === 'profile' ? 'bg-white dark:bg-slate-700 text-red-600 shadow-sm' : 'text-slate-500'}`}>Profile</button>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 max-w-2xl w-full mx-auto p-4 md:p-6">
          {view === 'dashboard' && userRole === 'authority' ? (
            <Dashboard reports={reports} profilesMap={profilesMap} updateReportStatus={updateReportStatus} />
          ) : view === 'profile' && userRole === 'user' ? (
            <div className="space-y-6">
              <header className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="p-3 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-xl">
                  <User className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">My Profile</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Manage your account details synced across devices.</p>
                </div>
              </header>

              <form onSubmit={handleSaveProfile} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
                <div className="flex items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-red-500 to-amber-500 text-white font-black text-xl flex items-center justify-center shadow-md">
                    {(profileFullName || currentUser?.email || 'U').charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">{profileFullName || 'Registered User'}</h3>
                    <p className="text-xs text-slate-500">{currentUser?.email}</p>
                    <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                      Synced Account • {myHistoryReports.length} Report{myHistoryReports.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>

                {profileMessage.text && (
                  <div
                    className={`text-xs font-medium px-3.5 py-2.5 rounded-xl border ${
                      profileMessage.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-900/20 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {profileMessage.text}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Full Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                    <input
                      type="text"
                      required
                      value={profileFullName}
                      onChange={(e) => setProfileFullName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Phone Number</label>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus-within:ring-2 focus-within:ring-red-500 overflow-hidden">
                    <span className="flex items-center gap-1.5 pl-3 pr-2.5 py-3 text-sm font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 select-none">
                      <Phone className="w-4 h-4 text-slate-400" />
                      +60
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(formatMYLocalDigits(e.target.value))}
                      placeholder="123 4567"
                      className="w-full px-3 py-3 bg-transparent text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                    <input
                      type="email"
                      disabled
                      value={currentUser?.email || ''}
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 text-slate-500 cursor-not-allowed"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="w-full bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-bold py-3.5 rounded-xl transition shadow-lg shadow-red-500/20 flex items-center justify-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  {isSavingProfile ? 'Saving Changes...' : 'Save Profile Changes'}
                </button>
              </form>
            </div>
          ) : view === 'history' ? (
            <div className="space-y-6">
              <header className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="p-3 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl"><Clock className="w-6 h-6" /></div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">My Report History</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {userRole === 'user' && currentUser?.email
                      ? `Synced across devices for ${currentUser.email}`
                      : 'Track the live status of your alerts.'}
                  </p>
                </div>
              </header>

              <div className="space-y-6">
                {myHistoryReports.map((rep) => {
                  const isRejected = rep.status === 'Rejected';
                  const isDisp = rep.status === 'Dispatched';
                  const isAck = rep.status === 'Acknowledged' || isDisp || isRejected;
                  const showRejectedStep = isRejected || (rep.isFalseReport && !isDisp);

                  return (
                    <div key={rep.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                      <div className="flex gap-4">
                        {rep.image ? (
                          <img src={rep.image} alt="Report" className="w-20 h-20 object-cover rounded-xl border border-slate-100 dark:border-slate-700" />
                        ) : (
                          <div className="w-20 h-20 bg-slate-100 dark:bg-slate-800 rounded-xl flex items-center justify-center border border-slate-200 dark:border-slate-700"><Camera className="w-6 h-6 text-slate-300" /></div>
                        )}
                        <div className="flex-1">
                          <div className="flex justify-between items-start">
                            <h4 className="font-bold text-slate-900 dark:text-white">{rep.category}</h4>
                            <span className={`text-[10px] font-bold px-2 py-1 rounded border uppercase tracking-wider ${
                              isRejected
                                ? 'bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-900/20'
                                : rep.priority === 'High'
                                ? 'bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-900/20'
                                : 'bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-900/20'
                            }`}>
                              {isRejected ? 'Rejected' : rep.priority}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1 line-clamp-1">{rep.location}</p>
                          <div className="mt-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">ID: {rep.id}</div>
                        </div>
                      </div>

                      {/* USER LIVE STATUS TIMELINE */}
                      <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
                        <h5 className="text-xs font-bold text-slate-800 dark:text-slate-300 mb-4 uppercase tracking-widest text-center">Live Tracking</h5>
                        <div className="relative flex justify-between items-center text-[10px] font-bold text-center z-0">
                          <div className="absolute top-3 left-6 right-6 h-1 bg-slate-100 dark:bg-slate-800 -z-10 rounded-full"></div>
                          <div
                            className={`absolute top-3 left-6 h-1 -z-10 rounded-full transition-all duration-700 ${isRejected ? 'bg-rose-500' : 'bg-emerald-500'}`}
                            style={{ width: (isDisp || isRejected) ? 'calc(100% - 3rem)' : isAck ? '50%' : '0%' }}
                          ></div>

                          <div className="flex flex-col items-center gap-2 w-1/3">
                            <div className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-md"><CheckCircle className="w-4 h-4" /></div>
                            <span className="text-emerald-600 dark:text-emerald-400">Submitted</span>
                          </div>

                          <div className="flex flex-col items-center gap-2 w-1/3">
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors duration-300 ${isAck ? 'bg-emerald-500 text-white shadow-md' : 'bg-slate-200 dark:bg-slate-800 text-slate-400'}`}>
                              {isAck ? <CheckCircle className="w-4 h-4" /> : <div className="w-2 h-2 bg-slate-400 rounded-full"></div>}
                            </div>
                            <span className={isAck ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>Reviewed</span>
                          </div>

                          <div className="flex flex-col items-center gap-2 w-1/3">
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors duration-300 ${
                              isRejected
                                ? 'bg-rose-600 text-white shadow-md'
                                : isDisp
                                ? 'bg-emerald-500 text-white shadow-md'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                            }`}>
                              {isRejected ? <X className="w-4 h-4" /> : isDisp ? <CheckCircle className="w-4 h-4" /> : <div className="w-2 h-2 bg-slate-400 rounded-full"></div>}
                            </div>
                            <span className={
                              isRejected
                                ? 'text-rose-600 dark:text-rose-400'
                                : isDisp
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400'
                            }>
                              {showRejectedStep ? 'Rejected' : 'Dispatched'}
                            </span>
                          </div>
                        </div>

                        {isRejected && (
                          <p className="mt-4 text-center text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800/40 rounded-lg py-2 px-3">
                            {rep.falseReason || 'Report closed by command: visual evidence did not verify an active emergency.'}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
                {myHistoryReports.length === 0 && (
                  <div className="text-center py-12 text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl border-dashed">
                    You have not submitted any reports yet.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-lg dark:shadow-xl transition-colors duration-200">
              <div className="flex items-center justify-between mb-8 pb-4 border-b border-slate-200 dark:border-slate-800 text-[10px] sm:text-xs font-semibold tracking-tight w-full">
                <button onClick={() => setStep(1)} className={`py-2 hover:text-red-600 transition-colors whitespace-nowrap ${step >= 1 ? 'text-red-500' : 'text-slate-400'}`}>1. Details</button>
                <ChevronRight className="w-3 h-3 text-slate-300 mx-0.5" />
                <button onClick={() => step >= 2 && setStep(2)} disabled={step < 2} className={`py-2 hover:text-red-600 transition-colors whitespace-nowrap ${step >= 2 ? 'text-red-500' : 'text-slate-400 cursor-not-allowed'}`}>2. Urgency</button>
                <ChevronRight className="w-3 h-3 text-slate-300 mx-0.5" />
                <button onClick={() => step >= 3 && setStep(3)} disabled={step < 3} className={`py-2 hover:text-red-600 transition-colors whitespace-nowrap ${step >= 3 ? 'text-red-500' : 'text-slate-400 cursor-not-allowed'}`}>3. AI Review</button>
                <ChevronRight className="w-3 h-3 text-slate-300 mx-0.5" />
                <span className={`py-2 whitespace-nowrap ${step >= 5 ? 'text-red-500' : 'text-slate-400'}`}>4. Confirm</span>
              </div>

              {step === 1 && (
                <div className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Upload Incident Photo</label>
                    {rawImageSrc ? (
                      <div className="space-y-2">
                        <div
                          ref={cropBoxRef}
                          onMouseDown={(e) => {
                            setIsDraggingImg(true);
                            dragStartRef.current = { x: e.clientX - panOffsetRef.current.x, y: e.clientY - panOffsetRef.current.y };
                          }}
                          onMouseMove={(e) => {
                            if (!isDraggingImg) return;
                            updatePanOffset({
                              x: e.clientX - dragStartRef.current.x,
                              y: e.clientY - dragStartRef.current.y
                            });
                          }}
                          onMouseUp={() => {
                            if (!isDraggingImg) return;
                            setIsDraggingImg(false);
                            applyImagePosition(rawImageSrc, panOffsetRef.current, zoom);
                          }}
                          onMouseLeave={() => {
                            if (!isDraggingImg) return;
                            setIsDraggingImg(false);
                            applyImagePosition(rawImageSrc, panOffsetRef.current, zoom);
                          }}
                          onTouchStart={(e) => {
                            const t = e.touches[0];
                            setIsDraggingImg(true);
                            dragStartRef.current = { x: t.clientX - panOffsetRef.current.x, y: t.clientY - panOffsetRef.current.y };
                          }}
                          onTouchMove={(e) => {
                            if (!isDraggingImg) return;
                            const t = e.touches[0];
                            updatePanOffset({
                              x: t.clientX - dragStartRef.current.x,
                              y: t.clientY - dragStartRef.current.y
                            });
                          }}
                          onTouchEnd={() => {
                            if (!isDraggingImg) return;
                            setIsDraggingImg(false);
                            applyImagePosition(rawImageSrc, panOffsetRef.current, zoom);
                          }}
                          className="h-44 w-full rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 overflow-hidden relative bg-slate-900 cursor-grab active:cursor-grabbing select-none touch-none"
                        >
                          <img
                            src={rawImageSrc}
                            alt="Adjust framing"
                            draggable={false}
                            style={{
                              transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoom})`,
                              transformOrigin: 'center center'
                            }}
                            className="w-full h-full object-contain pointer-events-none"
                          />
                          <span className="absolute bottom-2 left-2 bg-black/60 text-white text-[10px] font-semibold px-2 py-0.5 rounded">
                            Drag to adjust position
                          </span>
                          <label className="absolute top-2 right-2 bg-white/90 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200 text-[10px] font-bold px-2.5 py-1 rounded-lg cursor-pointer shadow">
                            Change Photo
                            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                          </label>
                        </div>

                        <div className="flex items-center gap-3 px-1">
                          <span className="text-[11px] font-medium text-slate-500">Zoom</span>
                          <input
                            type="range"
                            min="1"
                            max="2.5"
                            step="0.1"
                            value={zoom}
                            onChange={(e) => {
                              const nextZoom = parseFloat(e.target.value);
                              setZoom(nextZoom);
                              applyImagePosition(rawImageSrc, panOffsetRef.current, nextZoom);
                            }}
                            className="flex-1 accent-red-600"
                          />
                        </div>
                      </div>
                    ) : isAndroid ? (
                      <div className="grid grid-cols-2 gap-3">
                        <label className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-red-500/50 rounded-xl flex flex-col items-center justify-center p-6 cursor-pointer bg-slate-50/50 transition">
                          <Camera className="w-8 h-8 text-slate-500 mb-2" /><span className="text-sm font-bold text-slate-700 dark:text-slate-300">Camera</span><input type="file" accept="image/*" capture="environment" onChange={handleImageUpload} className="hidden" />
                        </label>
                        <label className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-red-500/50 rounded-xl flex flex-col items-center justify-center p-6 cursor-pointer bg-slate-50/50 transition">
                          <Upload className="w-8 h-8 text-slate-500 mb-2" /><span className="text-sm font-bold text-slate-700 dark:text-slate-300">Gallery</span><input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                        </label>
                      </div>
                    ) : (
                      <label className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-red-500/50 rounded-xl flex flex-col items-center justify-center p-6 cursor-pointer bg-slate-50/50 transition relative overflow-hidden">
                        <Camera className="w-10 h-10 text-slate-400 mb-2" /><span className="text-sm text-slate-500">Click to capture or upload photo</span><input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                      </label>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Location Mapping</label>
                    <div className="flex gap-2 mb-3">
                      <textarea value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Click GPS to detect location..." rows="2" className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-4 py-2.5 text-xs text-slate-800 dark:text-slate-300 focus:outline-none focus:border-red-500 resize-none transition-colors" />
                      <button type="button" onClick={handleGetLocation} disabled={isLocating} className="bg-red-600 hover:bg-red-500 border border-red-500 px-4 rounded-lg flex flex-col justify-center items-center gap-1 text-xs font-bold text-white transition h-auto">
                        <MapPin className="w-4 h-4" /> {isLocating ? 'Locating...' : 'GPS'}
                      </button>
                    </div>
                    <div className="h-64 w-full bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden relative z-0">
                      {mapPosition ? (
                        <MapContainer center={mapPosition} zoom={16} scrollWheelZoom={true} style={{ height: '100%', width: '100%', zIndex: 0 }}>
                          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                          <LocationPicker position={mapPosition} setPosition={setMapPosition} setLocationText={setLocation} />
                          <MapController center={mapPosition} />
                        </MapContainer>
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-500"><MapPin className="w-8 h-8 mb-2 opacity-30" /><span className="text-xs">Click GPS to load the map</span></div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Brief Incident Description</label>
                    <textarea rows="3" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe what you see..." className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-3 text-sm text-slate-800 dark:text-slate-300 focus:outline-none focus:border-red-500 transition-colors" />
                  </div>

                  {/* Quick Report (Guest) Optional Contact Details */}
                  {userRole === 'guest' && (
                    <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                          Your Contact Details
                        </span>
                        <span className="text-[10px] font-semibold text-slate-400">
                          Optional • For dispatcher callback
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                          <input
                            type="text"
                            value={guestName}
                            onChange={(e) => setGuestName(e.target.value)}
                            placeholder="Your Name"
                            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500 outline-none"
                          />
                        </div>
                        <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus-within:ring-2 focus-within:ring-red-500 overflow-hidden">
                          <span className="flex items-center gap-1 pl-2.5 pr-2 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 select-none">
                            +60
                          </span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            value={guestPhone}
                            onChange={(e) => setGuestPhone(formatMYLocalDigits(e.target.value))}
                            placeholder="123 4567"
                            className="w-full px-2.5 py-2.5 bg-transparent text-xs text-slate-900 dark:text-white outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <button disabled={!description && !imagePreview} onClick={() => setStep(2)} className="w-full bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-red-600 hover:text-white disabled:opacity-50 font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-all">
                    Continue to Urgency Check <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Assess Urgency</h3>
                    <p className="text-xs text-slate-500">These help our system assign an appropriate triage priority.</p>
                  </div>
                  <div className="space-y-3">
                    <label className="flex items-center gap-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                      <input type="checkbox" checked={urgencyAnswers.immediateDanger} onChange={(e) => setUrgencyAnswers({ ...urgencyAnswers, immediateDanger: e.target.checked })} className="w-5 h-5 accent-red-500" />
                      <div><span className="text-sm font-medium text-slate-800 dark:text-slate-200">Immediate threat to human life or safety?</span></div>
                    </label>
                    <label className="flex items-center gap-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                      <input type="checkbox" checked={urgencyAnswers.blockedAccess} onChange={(e) => setUrgencyAnswers({ ...urgencyAnswers, blockedAccess: e.target.checked })} className="w-5 h-5 accent-red-500" />
                      <div><span className="text-sm font-medium text-slate-800 dark:text-slate-200">Blocking main emergency or transport routes?</span></div>
                    </label>
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => setStep(1)} className="w-1/3 bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 py-3 rounded-lg text-sm font-medium transition">Back</button>
                    <button onClick={runAiAnalysis} disabled={isAnalyzing} className="flex-1 bg-red-600 hover:bg-red-500 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition">
                      {isAnalyzing ? 'Vision AI Processing...' : 'Analyze with AI'}
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-6">
                  {isFalseReport && (
                    <div className="bg-red-50 dark:bg-red-900/20 border-2 border-red-500/50 p-4 rounded-xl flex items-start gap-3">
                      <AlertTriangle className="w-6 h-6 text-red-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-bold text-red-800 dark:text-red-400 uppercase tracking-wide">Potential False Report Detected</h4>
                        <p className="text-xs text-red-700 dark:text-red-300 mt-1">
                          {falseReason || 'Our AI indicates your description does not match the visual evidence.'}
                        </p>
                        {forensicFlags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {forensicFlags.map((flag, idx) => (
                              <span key={idx} className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
                                {flag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-500 uppercase font-semibold">AI Suggested Category</span>
                      <span className="bg-red-100 text-red-600 text-xs px-2.5 py-1 rounded-full font-bold">{selectedCategory}</span>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-3">
                      <span className="text-xs text-slate-500 uppercase font-semibold">Calculated Priority</span>
                      <span className={`text-xs px-2.5 py-1 rounded-full font-bold border ${suggestedPriority === 'High' ? 'bg-rose-100 text-rose-600' : suggestedPriority === 'Medium' ? 'bg-amber-100 text-amber-600' : 'bg-emerald-100 text-emerald-600'}`}>
                        {suggestedPriority} Priority
                      </span>
                    </div>
                    {typeof authenticityScore === 'number' && (
                      <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-3">
                        <span className="text-xs text-slate-500 uppercase font-semibold">Authenticity Score</span>
                        <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${authenticityScore >= 70 ? 'bg-emerald-100 text-emerald-700' : authenticityScore >= 40 ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'}`}>
                          {authenticityScore}%
                        </span>
                      </div>
                    )}
                    {aiSummary && (
                      <div className="mt-4 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 p-4 rounded-lg">
                        <div className="flex items-center gap-2 mb-1">
                          <Sparkles className="w-4 h-4 text-indigo-500" />
                          <span className="text-xs font-bold uppercase text-indigo-700">AI Visual Analysis</span>
                        </div>
                        <p className="text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed">{aiSummary}</p>
                      </div>
                    )}
                  </div>

                  {!isFalseReport && (
                    <div className={`border rounded-xl p-6 text-center space-y-5 transition-all duration-300 ${suggestedPriority === 'High' || isCalling ? 'bg-rose-50 border-rose-200 dark:bg-rose-900/10' : 'bg-amber-50 border-amber-200 dark:bg-amber-900/10'}`}>
                      <div className="flex justify-center">
                        <div className={`p-4 rounded-full ${isCalling ? 'bg-rose-600 animate-pulse' : (suggestedPriority === 'High' ? 'bg-rose-200 text-rose-600' : 'bg-amber-200 text-amber-600')}`}>
                          <PhoneCall className={`w-10 h-10 ${isCalling ? 'text-white' : ''}`} />
                        </div>
                      </div>
                      <div>
                        <h4 className={`text-xl font-bold ${isCalling ? 'text-rose-600 animate-pulse' : (suggestedPriority === 'High' ? 'text-rose-700' : 'text-amber-700')}`}>
                          {isCalling ? `Active Call with ${getAuthorityDetails(selectedCategory).name}` : (suggestedPriority === 'High' ? 'Emergency Action Advised' : 'Optional Action')}
                        </h4>
                        <p className={`text-sm mt-2 ${isCalling ? 'text-rose-800 font-bold' : 'text-slate-600'}`}>
                          {isCalling ? `Report data forwarded to command center. Dialing ${getAuthorityDetails(selectedCategory).number}...` : `Contact ${getAuthorityDetails(selectedCategory).name} now. Your report will be sent automatically.`}
                        </p>
                      </div>
                      <div className="flex flex-col gap-3 pt-2">
                        {isCalling ? (
                          <button onClick={() => { activeReportIdRef.current = null; setStep(5); }} className="w-full font-bold py-3.5 rounded-lg flex items-center justify-center gap-2 bg-slate-800 text-white hover:bg-slate-700 transition">
                            <X className="w-5 h-5" /> End Call & Finish
                          </button>
                        ) : (
                          <>
                            <button onClick={handleEmergencyCall} className={`w-full font-bold py-3.5 rounded-lg flex items-center justify-center gap-2 text-white shadow-lg transition ${suggestedPriority === 'High' ? 'bg-rose-600 hover:bg-rose-500' : 'bg-amber-500 hover:bg-amber-400'}`}>
                              <Phone className="w-5 h-5" /> Call {getAuthorityDetails(selectedCategory).number} & Send Report
                            </button>
                            {suggestedPriority === 'High' && (
                              <button onClick={handleSubmit} className="w-full bg-slate-200 text-slate-800 font-medium py-3.5 rounded-lg hover:bg-slate-300 transition">
                                Just Send Report (No Call)
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {suggestedPriority !== 'High' && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase mb-2">Change Category</label>
                        <div className="grid grid-cols-2 gap-2">
                          {CATEGORIES.map((cat) => (
                            <button key={cat.id} type="button" onClick={() => setSelectedCategory(cat.name)} className={`p-3 rounded-lg border text-left text-xs ${selectedCategory === cat.name ? 'border-red-500 bg-red-50 text-red-700' : 'bg-slate-50 text-slate-600'}`}>
                              <div className="font-semibold">{cat.name}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-3">
                        <button onClick={() => setStep(2)} className="sm:w-1/4 bg-slate-200 text-slate-800 py-3 rounded-lg text-sm font-medium">Back</button>
                        <button onClick={handleSubmit} disabled={isCalling} className="flex-1 bg-red-600 text-white font-bold py-3 rounded-lg flex justify-center items-center gap-2 disabled:opacity-50">
                          <Send className="w-4 h-4" /> Submit Alert
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {step === 5 && (
                <div className="text-center py-8 space-y-6">
                  <div>
                    <div className="flex justify-center mb-4"><CheckCircle className="w-16 h-16 text-emerald-500" /></div>
                    <h3 className="text-2xl font-black text-slate-900 dark:text-white">Alert Dispatched</h3>
                    <p className="text-sm text-slate-500 mt-2">Report submitted successfully.</p>
                  </div>

                  {userRole === 'guest' && (
                    <div className="bg-gradient-to-br from-indigo-50 to-purple-50 dark:from-indigo-900/20 dark:to-purple-900/20 border border-indigo-100 dark:border-indigo-800/50 rounded-2xl p-5 mx-auto text-left shadow-sm">
                      <div className="flex items-start gap-3">
                        <div className="bg-indigo-100 dark:bg-indigo-900/50 p-2 rounded-xl text-indigo-600 dark:text-indigo-400">
                          <AlertCircle className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-800 dark:text-white">Want to track real-time updates from authorities?</h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-3">Create a quick account to receive push notifications and live status changes for this incident.</p>
                          <button onClick={() => { setAuthTab('user'); setAuthMode('register'); setAuthError(''); setView('auth'); }} className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-sm hover:text-indigo-700 transition group">
                            Create a quick account <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
                    <button onClick={resetForm} className="bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-6 py-3 rounded-xl text-sm font-bold hover:bg-slate-300 dark:hover:bg-slate-700 transition">
                      Submit Another Report
                    </button>
                    <button onClick={() => { setView('history'); resetForm(); }} className="bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-6 py-3 rounded-xl text-sm font-bold shadow-lg transition">
                      View My History
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}