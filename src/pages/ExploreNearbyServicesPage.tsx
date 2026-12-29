import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Clock,
  Crosshair,
  ExternalLink,
  Globe,
  GraduationCap,
  HeartPulse,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  Plane,
  Scissors,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Star,
  Utensils,
  Wrench,
  X,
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
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  CATEGORY_BY_ID,
  getTodayOpeningHoursLine,
  haversineDistanceKm,
  isSafeHttpUrl,
  isValidCoord,
  NEARBY_SERVICE_CATEGORIES,
  RADIUS_OPTIONS_KM,
  resolveCategoryParam,
  type ActiveLocation,
  type NearbyServiceCategory,
  type NearbyServiceCategoryId,
  type NearbyServiceItem,
  type ServiceSubcategory,
} from '../data/nearbyServiceCategories';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as
  | string
  | undefined;

const CATEGORY_ICONS: Record<
  NearbyServiceCategoryId,
  React.ComponentType<{ className?: string }>
> = {
  'food-bakery': Utensils,
  shopping: ShoppingBag,
  medical: HeartPulse,
  'personal-care': Scissors,
  'daily-services': Wrench,
  education: GraduationCap,
  travel: Plane,
  emergency: ShieldAlert,
};

const PLACE_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'nationalPhoneNumber',
  'internationalPhoneNumber',
  'websiteURI',
  'rating',
  'userRatingCount',
  'businessStatus',
  'primaryType',
  'primaryTypeDisplayName',
  'regularOpeningHours',
  'googleMapsURI',
];

interface SdkPlace {
  id?: string;
  displayName?: string | null;
  formattedAddress?: string | null;
  location?: { lat: () => number; lng: () => number } | null;
  nationalPhoneNumber?: string | null;
  internationalPhoneNumber?: string | null;
  websiteURI?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  businessStatus?: string | null;
  primaryType?: string | null;
  primaryTypeDisplayName?: string | null;
  regularOpeningHours?: {
    weekdayDescriptions?: string[] | null;
  } | null;
  googleMapsURI?: string | null;
  isOpen?: () => Promise<boolean | undefined>;
}

interface AutocompleteSuggestionItem {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => {
      fetchFields: (opts: { fields: string[] }) => Promise<void>;
      location?: { lat: () => number; lng: () => number } | null;
      displayName?: string | null;
    };
  };
}

interface PlacesLibraryShape {
  Place: {
    searchNearby: (req: {
      fields: string[];
      locationRestriction: {
        center: { lat: number; lng: number };
        radius: number;
      };
      includedTypes?: string[];
      maxResultCount?: number;
      rankPreference?: string;
      language?: string;
      region?: string;
    }) => Promise<{ places?: SdkPlace[] }>;
    searchByText: (req: {
      textQuery: string;
      fields: string[];
      locationBias?: {
        center: { lat: number; lng: number };
        radius: number;
      };
      isOpenNow?: boolean;
      minRating?: number;
      maxResultCount?: number;
      language?: string;
      region?: string;
    }) => Promise<{ places?: SdkPlace[] }>;
  };
  AutocompleteSessionToken: new () => unknown;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      sessionToken: unknown;
      includedRegionCodes?: string[];
    }) => Promise<{ suggestions?: AutocompleteSuggestionItem[] }>;
  };
}

function formatTypeLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDistanceLabel(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m straight-line`;
  return `${km.toFixed(km < 10 ? 2 : 1)} km straight-line`;
}

function checkQuotaError(err: unknown): boolean {
  const msg = String(err || '');
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError')
  );
}

function dedupeAndSort(items: NearbyServiceItem[]): NearbyServiceItem[] {
  const seen: Record<string, boolean> = {};
  const unique: NearbyServiceItem[] = [];
  for (const item of items) {
    const key =
      item.placeId ||
      `${item.name.trim().toLowerCase()}|${item.lat.toFixed(4)}|${item.lng.toFixed(4)}`;
    if (seen[key]) continue;
    seen[key] = true;
    unique.push(item);
  }
  return unique.sort((a, b) => a.distanceKm - b.distanceKm);
}

async function normalizeSdkPlace(
  place: SdkPlace,
  origin: ActiveLocation,
  category: NearbyServiceCategory,
  subcategory: ServiceSubcategory,
): Promise<NearbyServiceItem | null> {
  if (!place.location) return null;
  const lat = place.location.lat();
  const lng = place.location.lng();
  if (!isValidCoord(lat, lng)) return null;

  const distanceKm = haversineDistanceKm(origin.lat, origin.lng, lat, lng);
  let isOpenNow: boolean | null = null;
  if (typeof place.isOpen === 'function') {
    try {
      const openState = await place.isOpen();
      if (typeof openState === 'boolean') isOpenNow = openState;
    } catch {
      isOpenNow = null;
    }
  }

  const name = place.displayName?.trim() || 'Unnamed Place';
  const safeMapsUri = isSafeHttpUrl(place.googleMapsURI)
    ? String(place.googleMapsURI)
    : buildGoogleMapsPlaceUrl(lat, lng, name);

  const weekdayDescriptions = Array.isArray(
    place.regularOpeningHours?.weekdayDescriptions,
  )
    ? place.regularOpeningHours.weekdayDescriptions
    : null;

  return {
    id: place.id || `${lat.toFixed(5)}-${lng.toFixed(5)}-${name}`,
    placeId: place.id,
    name,
    categoryId: category.id,
    categoryLabel:
      subcategory.id === 'all' ? category.label : subcategory.label,
    subcategoryId: subcategory.id,
    primaryType:
      place.primaryTypeDisplayName || formatTypeLabel(place.primaryType),
    address: place.formattedAddress || 'Address not provided',
    lat,
    lng,
    distanceKm,
    phone:
      place.nationalPhoneNumber || place.internationalPhoneNumber || null,
    website: isSafeHttpUrl(place.websiteURI) ? String(place.websiteURI) : null,
    rating: typeof place.rating === 'number' ? place.rating : null,
    reviewCount:
      typeof place.userRatingCount === 'number' ? place.userRatingCount : null,
    isOpenNow,
    openingHours: weekdayDescriptions,
    todayHours: getTodayOpeningHoursLine(weekdayDescriptions),
    businessStatus: place.businessStatus || null,
    googleMapsUrl: safeMapsUri,
    directionsUrl: buildGoogleMapsDirectionsUrl({
      destLat: lat,
      destLng: lng,
      destName: name,
      originLat: origin.lat,
      originLng: origin.lng,
    }),
    source: 'google-places',
    listingType: 'business',
  };
}

const PlacesLibraryBridge: React.FC<{
  onReady: (lib: PlacesLibraryShape) => void;
}> = ({ onReady }) => {
  const placesLib = useMapsLibrary('places') as unknown as
    | PlacesLibraryShape
    | null;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    if (placesLib) onReadyRef.current(placesLib);
  }, [placesLib]);

  return null;
};

const MapBoundsSync: React.FC<{
  centerLat: number;
  centerLng: number;
  servicesKey: string;
  services: NearbyServiceItem[];
  selectedServiceId: string | null;
}> = ({ centerLat, centerLng, servicesKey, services, selectedServiceId }) => {
  const map = useMap();
  const coreLib = useMapsLibrary('core') as unknown as {
    LatLngBounds?: new () => {
      extend: (pt: { lat: number; lng: number }) => void;
    };
  } | null;
  const lastFitKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map || !coreLib?.LatLngBounds || selectedServiceId) return;
    const fitKey = `${centerLat.toFixed(4)}:${centerLng.toFixed(4)}:${servicesKey}`;
    if (lastFitKeyRef.current === fitKey) return;
    lastFitKeyRef.current = fitKey;

    if (services.length === 0) {
      map.panTo({ lat: centerLat, lng: centerLng });
      map.setZoom(13);
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    bounds.extend({ lat: centerLat, lng: centerLng });
    services
      .slice(0, 30)
      .forEach((s) => bounds.extend({ lat: s.lat, lng: s.lng }));
    (map as unknown as { fitBounds: (b: unknown, pad?: number) => void }).fitBounds(
      bounds,
      56,
    );
  }, [map, coreLib, centerLat, centerLng, servicesKey, services, selectedServiceId]);

  return null;
};

const InteractiveServicesMap: React.FC<{
  origin: ActiveLocation;
  services: NearbyServiceItem[];
  selectedService: NearbyServiceItem | null;
  onSelectService: (item: NearbyServiceItem | null) => void;
  onOpenDetails: (item: NearbyServiceItem) => void;
}> = ({
  origin,
  services,
  selectedService,
  onSelectService,
  onOpenDetails,
}) => {
  const servicesKey = useMemo(
    () => services.map((s) => s.id).join('|'),
    [services],
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="h-[540px] w-full">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={{ lat: origin.lat, lng: origin.lng }}
          defaultZoom={13}
          gestureHandling="greedy"
          style={{ width: '100%', height: '100%' }}
        >
          <MapBoundsSync
            centerLat={origin.lat}
            centerLng={origin.lng}
            servicesKey={servicesKey}
            services={services}
            selectedServiceId={selectedService?.id ?? null}
          />

          <AdvancedMarker
            position={{ lat: origin.lat, lng: origin.lng }}
            title={`Your search location: ${origin.label}`}
          >
            <Pin
              background="#1d4ed8"
              borderColor="#ffffff"
              glyphColor="#ffffff"
            />
          </AdvancedMarker>

          {services.map((service) => {
            const isSelected = selectedService?.id === service.id;
            const pinBg =
              service.listingType === 'verified-organisation'
                ? '#059669'
                : isSelected
                  ? '#4f46e5'
                  : '#dc2626';
            return (
              <AdvancedMarker
                key={service.id}
                position={{ lat: service.lat, lng: service.lng }}
                title={service.name}
                onClick={() => onSelectService(service)}
              >
                <Pin
                  background={pinBg}
                  borderColor="#ffffff"
                  glyphColor="#ffffff"
                  scale={isSelected ? 1.2 : 1}
                />
              </AdvancedMarker>
            );
          })}

          {selectedService && (
            <InfoWindow
              position={{ lat: selectedService.lat, lng: selectedService.lng }}
              onCloseClick={() => onSelectService(null)}
            >
              <div className="max-w-[260px] space-y-2 p-1 text-slate-900">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold leading-snug">
                    {selectedService.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {selectedService.primaryType || selectedService.categoryLabel}{' '}
                    ·{' '}
                    {selectedService.listingType === 'verified-organisation'
                      ? 'Verified Organisation'
                      : 'Business Listing'}
                  </div>
                  <div className="text-[11px] font-medium text-slate-700 tabular-nums">
                    {formatDistanceLabel(selectedService.distanceKm)}
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-snug">
                  {selectedService.address}
                </p>
                {selectedService.todayHours && (
                  <p className="text-[11px] text-slate-600">
                    {selectedService.todayHours}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-700">
                  {selectedService.rating !== null &&
                    selectedService.rating !== undefined && (
                      <span className="inline-flex items-center gap-0.5 font-semibold tabular-nums">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {selectedService.rating.toFixed(1)}
                        {selectedService.reviewCount
                          ? ` (${selectedService.reviewCount})`
                          : ''}
                      </span>
                    )}
                  {selectedService.isOpenNow === true && (
                    <span className="font-semibold text-emerald-700">
                      Open now
                    </span>
                  )}
                  {selectedService.isOpenNow === false && (
                    <span className="font-semibold text-rose-700">Closed</span>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <a
                    href={selectedService.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                  >
                    <Navigation className="h-3 w-3" />
                    Directions
                  </a>
                  <button
                    type="button"
                    onClick={() => onOpenDetails(selectedService)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    View Details
                  </button>
                </div>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span>Blue pin: Your location</span>
          <span>Red pin: Nearby business listings</span>
          <span>Green pin: Verified organisations</span>
        </div>
        <span className="tabular-nums font-medium text-slate-700">
          {services.length} locations shown
        </span>
      </div>
    </div>
  );
};

const ServiceDetailsModal: React.FC<{
  service: NearbyServiceItem;
  onClose: () => void;
}> = ({ service, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-details-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              <span>{service.primaryType || service.categoryLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums font-medium text-slate-700">
                {formatDistanceLabel(service.distanceKm)}
              </span>
              <span aria-hidden="true">·</span>
              {service.listingType === 'verified-organisation' ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified Organisation
                </span>
              ) : (
                <span className="text-slate-600 font-medium">
                  Business Listing
                </span>
              )}
            </div>
            <h2
              id="service-details-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {service.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-4 text-sm text-slate-700">
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <div className="text-xs font-medium text-slate-500">Address</div>
              <div className="text-slate-900">{service.address}</div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                {service.lat.toFixed(5)}, {service.lng.toFixed(5)}
              </div>
            </div>
          </div>

          {service.phone && (
            <div className="flex items-center gap-3">
              <Phone className="h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <div className="text-xs font-medium text-slate-500">Phone</div>
                <a
                  href={`tel:${service.phone.replace(/[^\d+]/g, '')}`}
                  className="font-medium text-indigo-700 hover:underline tabular-nums"
                >
                  {service.phone}
                </a>
              </div>
            </div>
          )}

          {service.website && isSafeHttpUrl(service.website) && (
            <div className="flex items-center gap-3">
              <Globe className="h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500">Website</div>
                <a
                  href={service.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block truncate text-indigo-700 hover:underline"
                >
                  {service.website}
                </a>
              </div>
            </div>
          )}

          {service.rating !== null && service.rating !== undefined && (
            <div className="flex items-center gap-3">
              <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
              <div className="tabular-nums">
                <span className="font-semibold text-slate-900">
                  {service.rating.toFixed(1)}
                </span>{' '}
                <span className="text-slate-500">
                  {service.reviewCount
                    ? `(${service.reviewCount} reviews)`
                    : 'rating'}
                </span>
              </div>
            </div>
          )}

          {(service.isOpenNow !== null && service.isOpenNow !== undefined) ||
          (service.openingHours && service.openingHours.length > 0) ? (
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-slate-500">
                    Opening Hours
                  </span>
                  {service.isOpenNow === true && (
                    <span className="font-semibold text-emerald-700">
                      Open now
                    </span>
                  )}
                  {service.isOpenNow === false && (
                    <span className="font-semibold text-rose-700">
                      Closed right now
                    </span>
                  )}
                </div>
                {service.openingHours && service.openingHours.length > 0 && (
                  <ul className="space-y-0.5 text-xs text-slate-600 tabular-nums">
                    {service.openingHours.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <span className="text-[11px] text-slate-500">
            {service.listingType === 'verified-organisation'
              ? 'Verified by HelpBridge AI directory'
              : 'Public business listing via Google Maps Platform Places (not NGO-verified)'}
          </span>
          <div className="flex items-center gap-2">
            <a
              href={service.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Maps
            </a>
            <a
              href={service.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Navigation className="h-3.5 w-3.5" />
              Directions
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ExploreNearbyServicesPage: React.FC = () => {
  const { user } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const resolvedInitial = resolveCategoryParam(searchParams.get('category'));
  const initialSubParam = searchParams.get('subcategory');
  const initialCategoryObj = CATEGORY_BY_ID[resolvedInitial.categoryId];
  const initialSubId =
    initialSubParam &&
    initialCategoryObj.subcategories.some((s) => s.id === initialSubParam)
      ? initialSubParam
      : resolvedInitial.subcategoryId;

  const [selectedCategoryId, setSelectedCategoryId] =
    useState<NearbyServiceCategoryId>(resolvedInitial.categoryId);
  const [selectedSubcategoryId, setSelectedSubcategoryId] =
    useState<string>(initialSubId);
  const [categoryFilterText, setCategoryFilterText] = useState<string>('');

  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [minRating, setMinRating] = useState<number>(0);
  const [openNow, setOpenNow] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  const [searchInput, setSearchInput] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');

  const [activeLocation, setActiveLocation] = useState<ActiveLocation | null>(
    null,
  );
  const [locationInput, setLocationInput] = useState<string>('');
  const [locatingGps, setLocatingGps] = useState<boolean>(false);
  const [geocoding, setGeocoding] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestionItem[]>(
    [],
  );
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);
  const sessionTokenRef = useRef<unknown | null>(null);
  const profileAttemptedRef = useRef<boolean>(false);

  const [placesLib, setPlacesLib] = useState<PlacesLibraryShape | null>(null);
  const [results, setResults] = useState<NearbyServiceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showMoreIndex, setShowMoreIndex] = useState<number>(0);
  const [serverPage, setServerPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [usedClientSdk, setUsedClientSdk] = useState<boolean>(false);

  const [selectedMapService, setSelectedMapService] =
    useState<NearbyServiceItem | null>(null);
  const [detailModalService, setDetailModalService] =
    useState<NearbyServiceItem | null>(null);

  const lastFailedKeyRef = useRef<string | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const selectedCategory = CATEGORY_BY_ID[selectedCategoryId];
  const selectedSubcategory =
    selectedCategory.subcategories.find((s) => s.id === selectedSubcategoryId) ??
    selectedCategory.subcategories[0];

  const selectCategoryAndSub = (
    catId: NearbyServiceCategoryId,
    subId = 'all',
  ) => {
    setSelectedCategoryId(catId);
    setSelectedSubcategoryId(subId);
    setActiveQuery('');
    setSearchInput('');
    setResults([]);
    setSelectedMapService(null);
    setShowMoreIndex(0);
    setServerPage(1);
    setErrorMsg(null);
    lastFailedKeyRef.current = null;
    lastFetchedKeyRef.current = null;

    const next = new URLSearchParams(searchParams);
    next.set('category', catId);
    if (subId === 'all') next.delete('subcategory');
    else next.set('subcategory', subId);
    setSearchParams(next, { replace: true });
  };

  // Live category/subcategory finder matches
  const matchingSubcategoryShortcuts = useMemo(() => {
    const term = categoryFilterText.trim().toLowerCase();
    if (!term) return [];
    const matches: Array<{
      categoryId: NearbyServiceCategoryId;
      categoryLabel: string;
      subcategoryId: string;
      subcategoryLabel: string;
    }> = [];
    for (const cat of NEARBY_SERVICE_CATEGORIES) {
      for (const sub of cat.subcategories) {
        if (sub.id === 'all') continue;
        const hay = [cat.label, sub.label, ...sub.searchKeywords]
          .join(' ')
          .toLowerCase();
        if (hay.includes(term)) {
          matches.push({
            categoryId: cat.id,
            categoryLabel: cat.label,
            subcategoryId: sub.id,
            subcategoryLabel: sub.label,
          });
        }
      }
    }
    return matches.slice(0, 12);
  }, [categoryFilterText]);

  // Optional silent fallback to saved profile location
  useEffect(() => {
    if (activeLocation || profileAttemptedRef.current || !user?.location?.trim()) {
      return;
    }
    profileAttemptedRef.current = true;
    const saved = user.location.trim();
    fetch(`/api/location/geocode?q=${encodeURIComponent(saved)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (
          data?.location &&
          isValidCoord(data.location.lat, data.location.lng)
        ) {
          setActiveLocation({
            lat: data.location.lat,
            lng: data.location.lng,
            label: data.location.label || saved,
            source: 'profile',
          });
          setLocationInput(saved);
        }
      })
      .catch(() => {
        // Ignore silent profile fallback failure.
      });
  }, [activeLocation, user]);

  // Debounced Places Autocomplete for location input
  useEffect(() => {
    const trimmed = locationInput.trim();
    if (!placesLib || trimmed.length < 3 || !showSuggestions) {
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
        includedRegionCodes: ['IN'],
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
  }, [locationInput, placesLib, showSuggestions]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setLocationError(
        'Location detection is not supported in this browser. Enter your city, area, or PIN code.',
      );
      return;
    }
    setLocatingGps(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setLocatingGps(false);
        if (!isValidCoord(lat, lng)) {
          setLocationError('GPS returned invalid coordinates. Try manual search.');
          return;
        }
        setActiveLocation({
          lat,
          lng,
          label: `Current GPS location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          source: 'gps',
        });
        lastFailedKeyRef.current = null;
        lastFetchedKeyRef.current = null;
      },
      (err) => {
        setLocatingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError(
            'Location permission was denied. Enter your city, area, or PIN code below to search.',
          );
        } else if (err.code === err.TIMEOUT) {
          setLocationError(
            'GPS request timed out. Please try again or enter your city, area, or PIN code.',
          );
        } else {
          setLocationError(
            'Could not determine your GPS location. Enter your city, area, or PIN code.',
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const handleSelectAutocomplete = async (s: AutocompleteSuggestionItem) => {
    if (!s.placePrediction) return;
    setShowSuggestions(false);
    setSuggestions([]);
    setGeocoding(true);
    setLocationError(null);
    try {
      const place = s.placePrediction.toPlace();
      await place.fetchFields({ fields: ['location', 'displayName'] });
      sessionTokenRef.current = null;
      if (!place.location) {
        throw new Error('Selected place does not include coordinates.');
      }
      const lat = place.location.lat();
      const lng = place.location.lng();
      if (!isValidCoord(lat, lng)) {
        throw new Error('Selected place returned invalid coordinates.');
      }
      const label = s.placePrediction.text.text;
      setLocationInput(label);
      setActiveLocation({ lat, lng, label, source: 'autocomplete' });
      lastFailedKeyRef.current = null;
      lastFetchedKeyRef.current = null;
    } catch (err) {
      if (checkQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setLocationError(
        'Could not resolve that location. Try the Set Location button.',
      );
    } finally {
      setGeocoding(false);
    }
  };

  const handleManualLocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = locationInput.trim();
    if (trimmed.length < 2) {
      setLocationError('Enter a city, area, or 6-digit PIN code.');
      return;
    }
    setShowSuggestions(false);
    setGeocoding(true);
    setLocationError(null);
    try {
      const res = await fetch(
        `/api/location/geocode?q=${encodeURIComponent(trimmed)}`,
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not find that location.');
      }
      if (
        !data.location ||
        !isValidCoord(data.location.lat, data.location.lng)
      ) {
        throw new Error('Location lookup returned invalid coordinates.');
      }
      setActiveLocation({
        lat: data.location.lat,
        lng: data.location.lng,
        label: data.location.label || trimmed,
        source: 'manual',
      });
      lastFailedKeyRef.current = null;
      lastFetchedKeyRef.current = null;
    } catch (err) {
      setLocationError(
        err instanceof Error ? err.message : 'Unable to look up that location.',
      );
    } finally {
      setGeocoding(false);
    }
  };

  const runInitialSearch = useCallback(
    async (opts?: { force?: boolean }) => {
      if (!activeLocation) return;

      const reqKey = JSON.stringify({
        lat: activeLocation.lat.toFixed(4),
        lng: activeLocation.lng.toFixed(4),
        categoryId: selectedCategoryId,
        subcategoryId: selectedSubcategory.id,
        radiusKm,
        q: activeQuery.trim().toLowerCase(),
        minRating,
        openNow,
        hasPlacesLib: Boolean(placesLib),
      });

      if (!opts?.force) {
        if (lastFailedKeyRef.current === reqKey) return;
        if (lastFetchedKeyRef.current === reqKey) return;
      }

      setLoading(true);
      setErrorMsg(null);
      setSelectedMapService(null);
      setShowMoreIndex(0);
      setServerPage(1);

      try {
        const apiUrl = new URL('/api/nearby-services', window.location.origin);
        apiUrl.searchParams.set('lat', String(activeLocation.lat));
        apiUrl.searchParams.set('lng', String(activeLocation.lng));
        apiUrl.searchParams.set('radiusKm', String(radiusKm));
        apiUrl.searchParams.set('category', selectedCategoryId);
        apiUrl.searchParams.set('subcategory', selectedSubcategory.id);
        if (activeQuery.trim()) apiUrl.searchParams.set('q', activeQuery.trim());
        if (minRating > 0) apiUrl.searchParams.set('minRating', String(minRating));
        if (openNow) apiUrl.searchParams.set('openNow', 'true');
        apiUrl.searchParams.set('page', '1');
        apiUrl.searchParams.set('limit', '12');

        const res = await fetch(apiUrl.toString());
        const data = await res.json();

        if (!res.ok) {
          if (res.status === 429 || data.quotaExceeded) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          lastFailedKeyRef.current = reqKey;
          throw new Error(data.error || 'Could not load nearby places.');
        }

        // If backend server key is configured, use backend proxy results directly
        if (!data.useClientPlacesSdk) {
          setUsedClientSdk(false);
          setResults(dedupeAndSort(data.services ?? []));
          setHasMore(Boolean(data.hasMore));
          lastFetchedKeyRef.current = reqKey;
          return;
        }

        // Otherwise use official Google Maps Platform JS Places API (New) SDK
        setUsedClientSdk(true);
        if (!MAPS_API_KEY) {
          setResults([]);
          setHasMore(false);
          setErrorMsg(
            'Google Maps Platform key is not active yet. Please refresh or configure GOOGLE_PLACES_API_KEY on the server.',
          );
          lastFailedKeyRef.current = reqKey;
          return;
        }

        if (!placesLib) {
          setLoading(false);
          return;
        }

        const radiusMeters = Math.min(radiusKm * 1000, 50_000);
        const trimmedQuery = activeQuery.trim();
        let rawPlaces: SdkPlace[] = [];

        if (trimmedQuery.length > 0) {
          const textRes = await placesLib.Place.searchByText({
            textQuery: trimmedQuery,
            fields: PLACE_FIELDS,
            locationBias: {
              center: { lat: activeLocation.lat, lng: activeLocation.lng },
              radius: radiusMeters,
            },
            isOpenNow: openNow || undefined,
            minRating: minRating > 0 ? minRating : undefined,
            maxResultCount: 20,
            language: 'en',
            region: 'IN',
          });
          rawPlaces = textRes.places ?? [];
        } else if (
          selectedSubcategory.includedTypes &&
          selectedSubcategory.includedTypes.length > 0
        ) {
          const nearbyRes = await placesLib.Place.searchNearby({
            fields: PLACE_FIELDS,
            locationRestriction: {
              center: { lat: activeLocation.lat, lng: activeLocation.lng },
              radius: radiusMeters,
            },
            includedTypes: selectedSubcategory.includedTypes.slice(0, 10),
            maxResultCount: 20,
            rankPreference: 'DISTANCE',
            language: 'en',
            region: 'IN',
          });
          rawPlaces = nearbyRes.places ?? [];
        } else {
          const queryText =
            selectedSubcategory.textQuery || selectedSubcategory.label;
          const textRes = await placesLib.Place.searchByText({
            textQuery: queryText,
            fields: PLACE_FIELDS,
            locationBias: {
              center: { lat: activeLocation.lat, lng: activeLocation.lng },
              radius: radiusMeters,
            },
            isOpenNow: openNow || undefined,
            minRating: minRating > 0 ? minRating : undefined,
            maxResultCount: 20,
            language: 'en',
            region: 'IN',
          });
          rawPlaces = textRes.places ?? [];
        }

        const normalized = (
          await Promise.all(
            rawPlaces.map((p) =>
              normalizeSdkPlace(
                p,
                activeLocation,
                selectedCategory,
                selectedSubcategory,
              ),
            ),
          )
        ).filter((item): item is NearbyServiceItem => item !== null);

        const uniqueSorted = dedupeAndSort(normalized);
        setResults(uniqueSorted);
        const pool =
          selectedSubcategory.loadMoreQueries.length > 0
            ? selectedSubcategory.loadMoreQueries
            : selectedCategory.loadMoreQueries;
        setHasMore(trimmedQuery.length === 0 && pool.length > 0);
        lastFetchedKeyRef.current = reqKey;
      } catch (err) {
        if (checkQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setErrorMsg(
            'Google Maps Platform quota reached for today. Please try again later.',
          );
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Unable to load nearby places right now.',
          );
        }
        lastFailedKeyRef.current = reqKey;
      } finally {
        setLoading(false);
      }
    },
    [
      activeLocation,
      selectedCategoryId,
      selectedCategory,
      selectedSubcategory,
      radiusKm,
      activeQuery,
      minRating,
      openNow,
      placesLib,
    ],
  );

  useEffect(() => {
    void runInitialSearch();
  }, [runInitialSearch]);

  const handleShowMore = async () => {
    if (!activeLocation || loadingMore) return;
    setLoadingMore(true);
    setErrorMsg(null);
    try {
      if (!usedClientSdk) {
        const nextPage = serverPage + 1;
        const apiUrl = new URL('/api/nearby-services', window.location.origin);
        apiUrl.searchParams.set('lat', String(activeLocation.lat));
        apiUrl.searchParams.set('lng', String(activeLocation.lng));
        apiUrl.searchParams.set('radiusKm', String(radiusKm));
        apiUrl.searchParams.set('category', selectedCategoryId);
        apiUrl.searchParams.set('subcategory', selectedSubcategory.id);
        if (activeQuery.trim()) apiUrl.searchParams.set('q', activeQuery.trim());
        if (minRating > 0) apiUrl.searchParams.set('minRating', String(minRating));
        if (openNow) apiUrl.searchParams.set('openNow', 'true');
        apiUrl.searchParams.set('page', String(nextPage));
        apiUrl.searchParams.set('limit', '12');

        const res = await fetch(apiUrl.toString());
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load more places.');
        setResults((prev) => dedupeAndSort([...prev, ...(data.services ?? [])]));
        setServerPage(nextPage);
        setHasMore(Boolean(data.hasMore));
        return;
      }

      if (!placesLib) return;
      const pool =
        selectedSubcategory.loadMoreQueries.length > 0
          ? selectedSubcategory.loadMoreQueries
          : selectedCategory.loadMoreQueries;
      const nextQuery = pool[showMoreIndex];
      if (!nextQuery) {
        setHasMore(false);
        return;
      }

      const radiusMeters = Math.min(radiusKm * 1000, 50_000);
      const textRes = await placesLib.Place.searchByText({
        textQuery: nextQuery,
        fields: PLACE_FIELDS,
        locationBias: {
          center: { lat: activeLocation.lat, lng: activeLocation.lng },
          radius: radiusMeters,
        },
        isOpenNow: openNow || undefined,
        minRating: minRating > 0 ? minRating : undefined,
        maxResultCount: 20,
        language: 'en',
        region: 'IN',
      });

      const normalized = (
        await Promise.all(
          (textRes.places ?? []).map((p) =>
            normalizeSdkPlace(
              p,
              activeLocation,
              selectedCategory,
              selectedSubcategory,
            ),
          ),
        )
      ).filter((item): item is NearbyServiceItem => item !== null);

      setResults((prev) => dedupeAndSort([...prev, ...normalized]));
      const nextIdx = showMoreIndex + 1;
      setShowMoreIndex(nextIdx);
      setHasMore(nextIdx < pool.length);
    } catch (err) {
      if (checkQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        setErrorMsg('Google Maps Platform quota reached for today.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Could not load additional places.',
        );
      }
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lastFailedKeyRef.current = null;
    lastFetchedKeyRef.current = null;
    setActiveQuery(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput('');
    setActiveQuery('');
    lastFailedKeyRef.current = null;
    lastFetchedKeyRef.current = null;
  };

  const visibleServices = useMemo(() => {
    return results
      .filter((item) => item.distanceKm <= radiusKm)
      .filter((item) => {
        if (minRating > 0) {
          return typeof item.rating === 'number' && item.rating >= minRating;
        }
        return true;
      })
      .filter((item) => {
        if (openNow) return item.isOpenNow === true;
        return true;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [results, radiusKm, minRating, openNow]);

  const anyOpeningHoursAvailable = useMemo(
    () =>
      results.some(
        (item) => typeof item.isOpenNow === 'boolean' || Boolean(item.todayHours),
      ),
    [results],
  );

  const pageBody = (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {MAPS_API_KEY && <PlacesLibraryBridge onReady={setPlacesLib} />}

      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Explore Nearby Services
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Discover real daily-use shops, businesses, and services near you —
            bakeries, medical shops, groceries, salons, banks, ATMs, schools,
            travel, and emergency services.
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span>Looking for verified welfare support?</span>
            <Link
              to="/nearby-help"
              className="font-semibold text-indigo-700 hover:underline whitespace-nowrap"
            >
              Verified NGO Finder
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/organisations"
              className="font-semibold text-indigo-700 hover:underline whitespace-nowrap"
            >
              Organisations Directory
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to="/government-schemes"
              className="font-semibold text-indigo-700 hover:underline whitespace-nowrap"
            >
              Government Schemes
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 w-fit shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'map'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            Map View
          </button>
        </div>
      </div>

      {/* Location Picker Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locatingGps}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {locatingGps ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Crosshair className="h-4 w-4" />
            )}
            Use My Current Location
          </button>

          <form
            onSubmit={(e) => void handleManualLocationSubmit(e)}
            className="relative flex flex-1 gap-2"
          >
            <div className="relative flex-1">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={locationInput}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() =>
                  window.setTimeout(() => setShowSuggestions(false), 180)
                }
                onChange={(e) => {
                  setLocationInput(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Enter city, area, or PIN code (e.g., Kadapa, Banjara Hills, 516001)"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {showSuggestions && suggestions.length > 0 && (
                <ul className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100">
                  {suggestions.map((s, idx) => {
                    const label = s.placePrediction?.text.text;
                    if (!label) return null;
                    return (
                      <li key={s.placePrediction?.placeId || idx}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void handleSelectAutocomplete(s)}
                          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">{label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <button
              type="submit"
              disabled={geocoding}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {geocoding ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Set Location'
              )}
            </button>
          </form>
        </div>

        {locationError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{locationError}</span>
          </div>
        )}

        {activeLocation && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="font-semibold text-slate-900">
                Searching around:
              </span>
              <span className="truncate max-w-md text-slate-700">
                {activeLocation.label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {activeLocation.lat.toFixed(4)}, {activeLocation.lng.toFixed(4)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500">
                {activeLocation.source === 'gps'
                  ? 'Browser GPS'
                  : activeLocation.source === 'profile'
                    ? 'Saved profile fallback'
                    : 'Manual location'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveLocation(null);
                setResults([]);
                setSelectedMapService(null);
                lastFetchedKeyRef.current = null;
                lastFailedKeyRef.current = null;
              }}
              className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap cursor-pointer"
            >
              Change location
            </button>
          </div>
        )}
      </section>

      {/* 8 Main Categories + Quick Category Search */}
      <section aria-label="Service categories" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Browse Categories ({NEARBY_SERVICE_CATEGORIES.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={categoryFilterText}
              onChange={(e) => setCategoryFilterText(e.target.value)}
              placeholder="Find a category (e.g., Bakery, ATM, Salon)"
              aria-label="Find a service category"
              className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {categoryFilterText && (
              <button
                type="button"
                aria-label="Clear category filter"
                onClick={() => setCategoryFilterText('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Instant Subcategory Search Matches */}
        {categoryFilterText.trim().length > 0 && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
            {matchingSubcategoryShortcuts.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-indigo-900">
                  Matching types:
                </span>
                {matchingSubcategoryShortcuts.map((m) => (
                  <button
                    key={`${m.categoryId}:${m.subcategoryId}`}
                    type="button"
                    onClick={() => {
                      selectCategoryAndSub(m.categoryId, m.subcategoryId);
                      setCategoryFilterText('');
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {m.subcategoryLabel}
                    <span className="font-normal text-[11px] opacity-75">
                      ({m.categoryLabel})
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                No matching category found for &ldquo;{categoryFilterText}
                &rdquo;. You can still search it directly by name below.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {NEARBY_SERVICE_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const active = cat.id === selectedCategoryId;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => selectCategoryAndSub(cat.id, 'all')}
                className={`flex min-h-[60px] flex-col items-start justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <span className="leading-tight whitespace-nowrap truncate max-w-full">
                  {cat.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Exact Subcategory Selector */}
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5"
          role="group"
          aria-label={`${selectedCategory.label} subcategories`}
        >
          {selectedCategory.subcategories.map((sub) => {
            const active = sub.id === selectedSubcategory.id;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => selectCategoryAndSub(selectedCategory.id, sub.id)}
                className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {sub.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Search & Filter Toolbar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={selectedCategory.searchPlaceholder}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search query"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1"
              role="group"
              aria-label="Search radius"
            >
              {RADIUS_OPTIONS_KM.map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => {
                    setRadiusKm(km);
                    lastFailedKeyRef.current = null;
                  }}
                  className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                    radiusKm === km
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>

            <select
              aria-label="Minimum rating"
              value={minRating}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value={0}>Any rating</option>
              <option value={3.5}>3.5+ stars</option>
              <option value={4}>4.0+ stars</option>
              <option value={4.5}>4.5+ stars</option>
            </select>

            <button
              type="button"
              aria-pressed={openNow}
              onClick={() => setOpenNow((v) => !v)}
              className={`min-h-[42px] rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                openNow
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Open Now
            </button>
          </div>
        </div>
      </section>

      {/* Active Category Header & Counts */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            {selectedSubcategory.id === 'all'
              ? selectedCategory.label
              : `${selectedSubcategory.label} · ${selectedCategory.label}`}
          </h2>
          <p className="text-xs text-slate-500">
            {selectedCategory.description}
          </p>
        </div>
        {activeLocation && !loading && (
          <div className="text-xs text-slate-600 tabular-nums">
            Showing{' '}
            <span className="font-semibold text-slate-900">
              {visibleServices.length}
            </span>{' '}
            place{visibleServices.length === 1 ? '' : 's'} within {radiusKm} km
            · Nearest first
          </div>
        )}
      </div>

      {/* Main Content States */}
      {!activeLocation ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <MapPin className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Select your location to find nearby shops &amp; services
            </h3>
            <p className="mx-auto max-w-md text-sm text-slate-600">
              Use GPS permission or enter your city, area, or PIN code above so
              we fetch real matching places and sort them by exact distance.
            </p>
          </div>
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locatingGps}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            {locatingGps ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Crosshair className="h-4 w-4" />
            )}
            Use My Current Location
          </button>
        </div>
      ) : errorMsg ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-6 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-rose-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="space-y-1">
              <div className="font-semibold">Unable to load nearby places</div>
              <p className="text-xs text-rose-800">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              lastFailedKeyRef.current = null;
              lastFetchedKeyRef.current = null;
              void runInitialSearch({ force: true });
            }}
            className="inline-flex min-h-[38px] items-center rounded-xl border border-rose-300 bg-white px-4 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : loading ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            Searching real nearby {selectedSubcategory.label.toLowerCase()}...
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <div className="h-3 w-28 rounded bg-slate-200" />
                <div className="h-5 w-3/4 rounded bg-slate-200" />
                <div className="h-3 w-full rounded bg-slate-100" />
                <div className="h-3 w-2/3 rounded bg-slate-100" />
                <div className="pt-4 flex gap-2">
                  <div className="h-9 w-24 rounded-lg bg-slate-200" />
                  <div className="h-9 w-24 rounded-lg bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : viewMode === 'map' && MAPS_API_KEY ? (
        <InteractiveServicesMap
          origin={activeLocation}
          services={visibleServices}
          selectedService={selectedMapService}
          onSelectService={setSelectedMapService}
          onOpenDetails={setDetailModalService}
        />
      ) : visibleServices.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">
            No {selectedSubcategory.label.toLowerCase()} found within {radiusKm}{' '}
            km
            {activeQuery ? ` matching "${activeQuery}"` : ''}
            {openNow
              ? anyOpeningHoursAvailable
                ? ' that are open right now'
                : ' (opening hours data is unavailable for these listings)'
              : ''}
            .
          </p>
          <p className="text-xs text-slate-500">
            Try increasing the distance filter, turning off Open Now, or
            searching another keyword.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {radiusKm < 50 && (
              <button
                type="button"
                onClick={() => {
                  const next = RADIUS_OPTIONS_KM.find((r) => r > radiusKm) ?? 50;
                  setRadiusKm(next);
                  lastFailedKeyRef.current = null;
                }}
                className="min-h-[38px] rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Expand to {RADIUS_OPTIONS_KM.find((r) => r > radiusKm) ?? 50} km
              </button>
            )}
            {(openNow || minRating > 0 || activeQuery) && (
              <button
                type="button"
                onClick={() => {
                  setOpenNow(false);
                  setMinRating(0);
                  clearSearch();
                }}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visibleServices.map((service) => (
              <article
                key={service.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                    <span className="truncate max-w-[140px]">
                      {service.primaryType || selectedSubcategory.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {formatDistanceLabel(service.distanceKm)}
                    </span>
                    <span aria-hidden="true">·</span>
                    {service.listingType === 'verified-organisation' ? (
                      <span className="font-semibold text-emerald-700">
                        Verified Org
                      </span>
                    ) : (
                      <span>Business Listing</span>
                    )}
                  </div>

                  <h3 className="font-display text-base font-bold leading-snug text-slate-900">
                    {service.name}
                  </h3>

                  <p className="flex items-start gap-1.5 text-xs text-slate-600 leading-relaxed">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="line-clamp-2">{service.address}</span>
                  </p>

                  {service.todayHours && (
                    <p className="flex items-start gap-1.5 text-xs text-slate-600">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="line-clamp-1 tabular-nums">
                        {service.todayHours}
                      </span>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
                    {service.rating !== null &&
                      service.rating !== undefined && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <span className="font-semibold">
                            {service.rating.toFixed(1)}
                          </span>
                          {service.reviewCount ? (
                            <span className="text-slate-500">
                              ({service.reviewCount})
                            </span>
                          ) : null}
                        </span>
                      )}

                    {service.isOpenNow === true && (
                      <span className="font-semibold text-emerald-700">
                        Open now
                      </span>
                    )}
                    {service.isOpenNow === false && (
                      <span className="font-semibold text-rose-700">Closed</span>
                    )}

                    {service.phone && (
                      <a
                        href={`tel:${service.phone.replace(/[^\d+]/g, '')}`}
                        className="inline-flex items-center gap-1 text-indigo-700 hover:underline tabular-nums"
                      >
                        <Phone className="h-3 w-3" />
                        {service.phone}
                      </a>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                  <a
                    href={service.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Directions
                  </a>
                  <button
                    type="button"
                    onClick={() => setDetailModalService(service)}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    View Details
                  </button>
                  {MAPS_API_KEY && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMapService(service);
                        setViewMode('map');
                      }}
                      title="Show on Map"
                      aria-label={`Show ${service.name} on map`}
                      className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-indigo-700 cursor-pointer"
                    >
                      <MapIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void handleShowMore()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                {loadingMore ? 'Loading more places...' : 'Show More'}
              </button>
            </div>
          )}
        </>
      )}

      {/* Honest Data & Distance Disclosure */}
      <footer className="border-t border-slate-200 pt-4 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          Ordinary business listings from Google Maps Platform Places are
          labeled separately from HelpBridge AI verified NGOs. Distances are
          straight-line (Haversine); use Directions for road routes.
        </span>
        <span>
          Source:{' '}
          {usedClientSdk
            ? 'Google Maps Platform Places (JS SDK)'
            : 'Google Maps Platform Places (Backend API)'}
        </span>
      </footer>

      {detailModalService && (
        <ServiceDetailsModal
          service={detailModalService}
          onClose={() => setDetailModalService(null)}
        />
      )}
    </div>
  );

  if (!MAPS_API_KEY) {
    return pageBody;
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
      {pageBody}
    </APIProvider>
  );
};
