import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { useApp } from '../context/AppContext';
import type { Organisation } from '../types';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as
  | string
  | undefined;

interface RouteSummary {
  distanceKm: string;
  durationMin: number;
}

const DEFAULT_CENTER = { lat: 17.385, lng: 78.4867 };

function serializeEndpoint(pt: { lat: number; lng: number } | null): string {
  return pt ? `${pt.lat},${pt.lng}` : '';
}

interface MapsPolylineInstance {
  setMap: (map: unknown | null) => void;
  setOptions: (opts: { strokeColor: string; strokeWeight: number }) => void;
}

interface RouteComputeResult {
  routes?: Array<{
    createPolylines: () => MapsPolylineInstance[];
    viewport?: unknown;
    distanceMeters?: number;
    durationMillis?: number;
  }>;
}

interface MapsRoutesLibrary {
  Route: {
    computeRoutes: (req: {
      origin: { lat: number; lng: number };
      destination: { lat: number; lng: number };
      travelMode: string;
      fields: string[];
    }) => Promise<RouteComputeResult>;
  };
}

interface MapsPlaceInstance {
  id: string;
  displayName?: string | null;
  location?: { lat: () => number; lng: () => number } | null;
  fetchFields: (opts: { fields: string[] }) => Promise<void>;
}

interface MapsAutocompleteSuggestion {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => MapsPlaceInstance;
  };
}

interface MapsPlacesLibrary {
  AutocompleteSessionToken: new () => unknown;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      sessionToken: unknown;
    }) => Promise<{ suggestions?: MapsAutocompleteSuggestion[] }>;
  };
}

const RouteOverlay: React.FC<{
  origin: { lat: number; lng: number } | null;
  destination: { lat: number; lng: number } | null;
  onSummary: (summary: RouteSummary | null) => void;
}> = ({ origin, destination, onSummary }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as
    | MapsRoutesLibrary
    | null;
  const polylinesRef = useRef<MapsPolylineInstance[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const onSummaryRef = useRef(onSummary);

  useEffect(() => {
    onSummaryRef.current = onSummary;
  });

  const originKey = serializeEndpoint(origin);
  const destKey = serializeEndpoint(destination);

  useEffect(() => {
    if (!originKey || !destKey || !routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      return;
    }

    const requestKey = `${originKey}->${destKey}`;
    if (lastFetchedKeyRef.current === requestKey) return;
    lastFetchedKeyRef.current = requestKey;

    let cancelled = false;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    routesLib.Route.computeRoutes({
      origin: origin!,
      destination: destination!,
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    })
      .then(({ routes }) => {
        if (cancelled) return;
        const primary = routes?.[0];
        if (!primary) {
          onSummaryRef.current(null);
          return;
        }
        const lines = primary.createPolylines();
        lines.forEach((poly) => {
          poly.setOptions({ strokeColor: '#4f46e5', strokeWeight: 5 });
          poly.setMap(map);
        });
        polylinesRef.current = lines;
        if (primary.viewport) {
          (map as unknown as { fitBounds: (vp: unknown) => void }).fitBounds(
            primary.viewport,
          );
        }
        onSummaryRef.current({
          distanceKm: ((primary.distanceMeters ?? 0) / 1000).toFixed(1),
          durationMin: Math.max(
            1,
            Math.round((primary.durationMillis ?? 0) / 60000),
          ),
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('Route calculation error:', err);
        const msg = String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onSummaryRef.current(null);
      });

    return () => {
      cancelled = true;
    };
  }, [originKey, destKey, routesLib, map, origin, destination]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

const NearbyHelpMapView: React.FC<{
  organisations: Organisation[];
  userCenter: { lat: number; lng: number };
  onCenterChange: (center: { lat: number; lng: number }, label?: string) => void;
}> = ({ organisations, userCenter, onCenterChange }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places') as unknown as
    | MapsPlacesLibrary
    | null;

  const [selectedOrg, setSelectedOrg] = useState<Organisation | null>(null);
  const [areaQuery, setAreaQuery] = useState('');
  const [suggestions, setSuggestions] = useState<MapsAutocompleteSuggestion[]>(
    [],
  );
  const sessionTokenRef = useRef<unknown | null>(null);

  const [routeDest, setRouteDest] = useState<{
    lat: number;
    lng: number;
    name: string;
  } | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);

  // Debounced Places Autocomplete (New) strictly for city/neighborhood centering
  useEffect(() => {
    const trimmed = areaQuery.trim();
    if (!placesLib || trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (!cancelled) setSuggestions(res.suggestions ?? []);
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [areaQuery, placesLib]);

  const handleSelectAreaSuggestion = async (
    s: MapsAutocompleteSuggestion,
  ) => {
    if (!s.placePrediction) return;
    const place = s.placePrediction.toPlace();
    try {
      await place.fetchFields({ fields: ['location', 'displayName'] });
      if (place.location) {
        const nextCenter = {
          lat: place.location.lat(),
          lng: place.location.lng(),
        };
        onCenterChange(nextCenter, s.placePrediction.text.text);
        map?.panTo(nextCenter);
        map?.setZoom(11);
      }
      setAreaQuery(s.placePrediction.text.text);
      setSuggestions([]);
      sessionTokenRef.current = null;
    } catch (err) {
      console.error('Place fetchFields error:', err);
    }
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={areaQuery}
          onChange={(e) => setAreaQuery(e.target.value)}
          placeholder="Search a city or neighborhood on Google Maps to center nearby verified NGOs..."
          className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
        />
        {suggestions.length > 0 && (
          <ul className="absolute left-0 right-0 top-12 z-20 rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100">
            {suggestions.map((s, idx) => {
              const pred = s.placePrediction;
              if (!pred) return null;
              return (
                <li key={pred.placeId || idx}>
                  <button
                    type="button"
                    onClick={() => void handleSelectAreaSuggestion(s)}
                    className="w-full min-h-[44px] px-4 py-2.5 text-left text-xs text-slate-700 hover:bg-indigo-50 cursor-pointer"
                  >
                    {pred.text.text}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {routeDest && routeSummary && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-950">
          <div>
            <span className="font-semibold">Route to {routeDest.name}:</span>{' '}
            <span className="font-mono tabular-nums">
              {routeSummary.distanceKm} km · ~{routeSummary.durationMin} mins
            </span>
          </div>
          <a
            href={`https://www.google.com/maps/dir/?api=1&origin=${userCenter.lat},${userCenter.lng}&destination=${routeDest.lat},${routeDest.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-indigo-700 underline"
          >
            Open in Google Maps
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      <div className="h-[460px] w-full overflow-hidden rounded-2xl border border-slate-200">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={userCenter}
          defaultZoom={5}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <RouteOverlay
            origin={routeDest ? userCenter : null}
            destination={routeDest ? { lat: routeDest.lat, lng: routeDest.lng } : null}
            onSummary={setRouteSummary}
          />

          {/* User Current / Selected Location Marker */}
          <AdvancedMarker position={userCenter} title="Your Reference Location">
            <Pin background="#2563eb" borderColor="#1e40af" glyphColor="#ffffff" />
          </AdvancedMarker>

          {/* Strictly Verified & Approved NGOs */}
          {organisations.map((org) => (
            <AdvancedMarker
              key={`org_${org.id}`}
              position={{ lat: org.latitude, lng: org.longitude }}
              onClick={() => setSelectedOrg(org)}
            >
              <Pin background="#059669" borderColor="#065f46" glyphColor="#ffffff" />
            </AdvancedMarker>
          ))}

          {selectedOrg && (
            <InfoWindow
              position={{ lat: selectedOrg.latitude, lng: selectedOrg.longitude }}
              onCloseClick={() => setSelectedOrg(null)}
            >
              <div className="max-w-xs space-y-1.5 p-1 text-xs">
                <div className="font-semibold text-slate-900">
                  {selectedOrg.name}
                </div>
                <div className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <ShieldCheck className="h-3 w-3" />
                  Verified Support Centre
                </div>
                <div className="text-slate-600">{selectedOrg.address}</div>
                <div className="font-medium text-slate-800">
                  {selectedOrg.phone}
                </div>
                {typeof selectedOrg.distanceKm === 'number' && (
                  <div className="text-slate-500 font-mono">
                    ~{selectedOrg.distanceKm} km away
                  </div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setRouteDest({
                      lat: selectedOrg.latitude,
                      lng: selectedOrg.longitude,
                      name: selectedOrg.name,
                    })
                  }
                  className="mt-1 inline-flex items-center gap-1 font-semibold text-indigo-600 underline cursor-pointer"
                >
                  <Navigation className="h-3 w-3" />
                  Route on Map
                </button>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </div>
  );
};

interface ActiveSearchLocation {
  lat: number;
  lng: number;
  label: string;
  source: 'gps' | 'manual' | 'profile';
}

const RADIUS_STEPS = ['5', '10', '25', '50', 'all'] as const;

export const NearbyHelpPage: React.FC = () => {
  const { categories, user } = useApp();
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [radiusKm, setRadiusKm] = useState<string>('all');
  const [nearestDistanceKm, setNearestDistanceKm] = useState<number | null>(null);
  const [missingCoordsCount, setMissingCoordsCount] = useState(0);

  const [activeLocation, setActiveLocation] =
    useState<ActiveSearchLocation | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [showLocationEditor, setShowLocationEditor] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [locStatus, setLocStatus] = useState<string | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const profileAppliedRef = useRef(false);

  // Use saved profile location ONLY as a clearly labelled fallback when user has valid coordinates
  useEffect(() => {
    if (profileAppliedRef.current || activeLocation) return;
    if (
      user &&
      typeof user.latitude === 'number' &&
      typeof user.longitude === 'number' &&
      Number.isFinite(user.latitude) &&
      Number.isFinite(user.longitude) &&
      !(user.latitude === 0 && user.longitude === 0)
    ) {
      profileAppliedRef.current = true;
      setActiveLocation({
        lat: user.latitude,
        lng: user.longitude,
        label: user.location || 'Saved Profile Location',
        source: 'profile',
      });
      setLocStatus(
        'Using your saved profile location as fallback. Click "Use My Current Location" or enter a different city/PIN anytime.',
      );
    }
  }, [user, activeLocation]);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (categoryFilter !== 'all') params.set('category', categoryFilter);
    if (activeLocation) {
      params.set('lat', String(activeLocation.lat));
      params.set('lng', String(activeLocation.lng));
      if (radiusKm !== 'all') params.set('radiusKm', radiusKm);
    }

    fetch(`/api/organisations?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        setOrganisations(data.organisations ?? []);
        setNearestDistanceKm(
          typeof data.nearestDistanceKm === 'number'
            ? data.nearestDistanceKm
            : null,
        );
        setMissingCoordsCount(Number(data.missingCoordinatesCount ?? 0));
      })
      .catch((err) => {
        console.error('Load orgs error:', err);
        setOrganisations([]);
      })
      .finally(() => setLoading(false));
  }, [categoryFilter, radiusKm, activeLocation]);

  const detectLocation = () => {
    setLocError(null);
    if (!navigator.geolocation) {
      setLocError(
        'Geolocation is not supported by this browser. Please enter your city, district, state, or PIN code manually.',
      );
      return;
    }
    setGpsLoading(true);
    setLocStatus('Requesting browser GPS permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        setActiveLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: `Current GPS Location (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
          source: 'gps',
        });
        setShowLocationEditor(false);
        setLocStatus(
          'GPS location acquired. Verified organisations are sorted nearest-first using straight-line Haversine distance.',
        );
      },
      (err) => {
        setGpsLoading(false);
        setLocStatus(null);
        const reason =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied.'
            : 'Unable to determine your GPS location.';
        setLocError(
          `${reason} Distances will not be guessed—please enter your city, district, state, or PIN code below.`,
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleManualGeocode = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = manualInput.trim();
    if (q.length < 2) {
      setLocError('Please enter a city, district, state, or 6-digit PIN code.');
      return;
    }
    setGeocoding(true);
    setLocError(null);
    setLocStatus(null);
    try {
      const res = await fetch(
        `/api/location/geocode?q=${encodeURIComponent(q)}`,
      );
      const data = await res.json();
      if (!res.ok || !data.location) {
        setLocError(
          data.error ||
            `Could not find coordinates for "${q}". Try another city, district, or PIN code.`,
        );
        return;
      }
      setActiveLocation({
        lat: data.location.lat,
        lng: data.location.lng,
        label: data.location.label,
        source: 'manual',
      });
      setShowLocationEditor(false);
      setLocStatus(
        'Search location updated. Verified organisations are sorted nearest-first from this location.',
      );
    } catch {
      setLocError(
        'Location lookup failed due to a network error. Please try again or use GPS.',
      );
    } finally {
      setGeocoding(false);
    }
  };

  const clearLocation = () => {
    setActiveLocation(null);
    setRadiusKm('all');
    setLocStatus(null);
    setLocError(null);
    setShowLocationEditor(true);
  };

  const nextLargerRadius = () => {
    const idx = RADIUS_STEPS.indexOf(radiusKm as (typeof RADIUS_STEPS)[number]);
    if (idx >= 0 && idx < RADIUS_STEPS.length - 1) {
      return RADIUS_STEPS[idx + 1];
    }
    return 'all';
  };

  const mapCenter = activeLocation
    ? { lat: activeLocation.lat, lng: activeLocation.lng }
    : DEFAULT_CENTER;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-indigo-600">
            Nearby Verified Help Finder
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Locate Verified NGOs &amp; Support Centres
          </h1>
          <p className="text-sm text-slate-600">
            Every support centre shown below is administrator-verified. Set your
            location to sort the closest centres first using straight-line
            Haversine distance (Earth radius 6,371 km).
          </p>
        </div>

        <button
          type="button"
          disabled={gpsLoading}
          onClick={detectLocation}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {gpsLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Navigation className="h-4 w-4" />
          )}
          Use My Current Location
        </button>
      </div>

      {/* Active Search Location Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <MapPin
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                activeLocation ? 'text-indigo-600' : 'text-amber-600'
              }`}
            />
            <div className="text-sm">
              {activeLocation ? (
                <>
                  <div className="font-semibold text-slate-900">
                    Searching near: {activeLocation.label}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono">
                    Source:{' '}
                    {activeLocation.source === 'gps'
                      ? 'Browser GPS'
                      : activeLocation.source === 'manual'
                        ? 'Manual Location Search'
                        : 'Saved Profile Fallback'}{' '}
                    · {activeLocation.lat.toFixed(4)},{' '}
                    {activeLocation.lng.toFixed(4)}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-semibold text-slate-900">
                    No search location selected yet
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Click &ldquo;Use My Current Location&rdquo; or enter your
                    city, district, state, or PIN code below. Distances are not
                    calculated or guessed until you choose a location.
                  </div>
                </>
              )}
            </div>
          </div>

          {activeLocation && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowLocationEditor((prev) => !prev)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {showLocationEditor ? 'Hide Search' : 'Change Location'}
              </button>
              <button
                type="button"
                onClick={clearLocation}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {(!activeLocation || showLocationEditor) && (
          <form
            onSubmit={(e) => void handleManualGeocode(e)}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              aria-label="Enter city, district, state, or PIN code"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Enter city, district, state, or PIN code (e.g., Kadapa, 516001, Vijayawada, New Delhi)..."
              className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="submit"
              disabled={geocoding}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer shrink-0"
            >
              {geocoding ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Locating...
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  Set Search Location
                </>
              )}
            </button>
          </form>
        )}

        {locStatus && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs text-indigo-900">
            {locStatus}
          </div>
        )}
        {locError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800">
            {locError}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
        <select
          aria-label="Filter by assistance category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm sm:col-span-2"
        >
          <option value="all">All Assistance Categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by search radius"
          value={radiusKm}
          disabled={!activeLocation}
          onChange={(e) => setRadiusKm(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm disabled:bg-slate-50 disabled:text-slate-400"
        >
          <option value="all">Show All Verified Organisations</option>
          <option value="5">Within 5 km</option>
          <option value="10">Within 10 km</option>
          <option value="25">Within 25 km</option>
          <option value="50">Within 50 km</option>
        </select>

        <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-800">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
          Verified &amp; Approved Only
        </div>
      </div>

      {/* Google Maps Section */}
      {MAPS_API_KEY ? (
        <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
          <NearbyHelpMapView
            organisations={organisations.filter((o) => !o.coordinatesMissing)}
            userCenter={mapCenter}
            onCenterChange={(center, label) => {
              setActiveLocation({
                lat: center.lat,
                lng: center.lng,
                label: label || `${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`,
                source: 'manual',
              });
              setLocError(null);
              setLocStatus(
                `Map centered on ${label || 'selected place'}. Sorting verified NGOs nearest-first.`,
              );
            }}
          />
        </APIProvider>
      ) : (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <strong>Interactive Map Pending API Key:</strong>{' '}
          <code className="font-mono text-xs">VITE_GOOGLE_MAPS_API_KEY</code> is
          not configured in this environment. Manual city/PIN geocoding (via
          OpenStreetMap Nominatim), accurate straight-line Haversine sorting,
          and external Google Maps Directions links remain fully functional
          below.
        </div>
      )}

      {missingCoordsCount > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          Note: {missingCoordsCount} verified organisation record(s) are missing
          valid latitude/longitude coordinates and cannot have distances
          calculated until an administrator updates them.
        </div>
      )}

      {/* Directory List */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Verified Support Centres ({organisations.length})
          </h2>
          {activeLocation && (
            <p className="text-xs text-slate-500">
              Distances shown are <strong>straight-line (Haversine)</strong> —
              click <strong>Get Directions</strong> for actual road travel
              distance.
            </p>
          )}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 py-8">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading verified organisations...
          </div>
        ) : organisations.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800">
              {radiusKm !== 'all' && activeLocation
                ? `No verified organisations found within ${radiusKm} km of your selected location.`
                : 'No verified organisations match your current filter.'}
            </p>
            {radiusKm !== 'all' && nearestDistanceKm !== null && (
              <p className="text-xs text-slate-600">
                The nearest verified organisation matching this category is
                approximately{' '}
                <strong className="font-mono">{nearestDistanceKm} km</strong>{' '}
                away (straight-line).
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {radiusKm !== 'all' && (
                <button
                  type="button"
                  onClick={() => setRadiusKm(nextLargerRadius())}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {nextLargerRadius() === 'all'
                    ? 'Show All Verified Organisations'
                    : `Expand Radius to ${nextLargerRadius()} km`}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setRadiusKm('all');
                }}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Show All Verified Organisations
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {organisations.map((org) => (
              <div
                key={org.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {org.name}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verified NGO
                      </span>
                      <span>·</span>
                      <span>
                        {org.city}, {org.state}
                      </span>
                      {typeof org.averageRating === 'number' &&
                        org.averageRating > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                              {org.averageRating} ({org.reviewCount ?? 0})
                            </span>
                          </>
                        )}
                    </div>
                  </div>
                  {org.coordinatesMissing ? (
                    <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 shrink-0">
                      Coordinates missing
                    </span>
                  ) : typeof org.distanceKm === 'number' ? (
                    <span
                      title="Straight-line distance (Haversine, Earth radius 6371 km). Click Directions for road distance."
                      className="inline-flex flex-col items-end rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-700 shrink-0 tabular-nums"
                    >
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {org.distanceKm} km
                      </span>
                      <span className="text-[10px] font-sans font-normal text-indigo-600">
                        straight-line
                      </span>
                    </span>
                  ) : null}
                </div>

                <p className="text-sm text-slate-600 leading-relaxed">
                  {org.description}
                </p>

                <div className="text-xs text-slate-500">
                  Services:{' '}
                  {Array.isArray(org.servicesOffered)
                    ? org.servicesOffered.join(' · ')
                    : ''}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
                  <div className="space-y-0.5 text-slate-700">
                    <div>{org.address}</div>
                    <div className="font-semibold">{org.phone}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      to={`/appointments`}
                      className="font-semibold text-emerald-700 hover:underline"
                    >
                      Book Visit
                    </Link>
                    <Link
                      to={`/feedback?org=${org.id}`}
                      className="font-semibold text-amber-700 hover:underline"
                    >
                      Rate NGO
                    </Link>
                    {!org.coordinatesMissing && (
                      <a
                        href={
                          activeLocation
                            ? `https://www.google.com/maps/dir/?api=1&origin=${activeLocation.lat},${activeLocation.lng}&destination=${org.latitude},${org.longitude}`
                            : `https://www.google.com/maps/dir/?api=1&destination=${org.latitude},${org.longitude}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                      >
                        Get Directions
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {org.website && (
                      <a
                        href={org.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-slate-700 hover:underline"
                      >
                        Website
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

