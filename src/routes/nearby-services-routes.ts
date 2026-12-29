import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { organisations } from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  CATEGORY_BY_ID,
  getTodayOpeningHoursLine,
  haversineDistanceKm,
  isSafeHttpUrl,
  isValidCoord,
  LEGACY_CATEGORY_ALIASES,
  NEARBY_SERVICE_CATEGORIES,
  RADIUS_OPTIONS_KM,
  type NearbyServiceItem,
} from '../data/nearbyServiceCategories.ts';

export const nearbyServicesRouter = Router();

interface CacheEntry {
  expiresAt: number;
  payload: unknown;
}

const CACHE_TTL_MS = 120_000;
const MAX_CACHE_ENTRIES = 120;
const searchCache = new Map<string, CacheEntry>();

function getCached(key: string): unknown | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return entry.payload;
}

function setCached(key: string, payload: unknown): void {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
}

function parseRadiusKm(raw: unknown): number {
  const parsed = Number(raw);
  if ((RADIUS_OPTIONS_KM as readonly number[]).includes(parsed)) {
    return parsed;
  }
  return 10;
}

function parsePage(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 50) : 1;
}

function parseLimit(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 20) : 12;
}

function parseMinRating(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 5) return null;
  return n;
}

function formatPrimaryType(raw: string | undefined | null): string | null {
  if (!raw) return null;
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function dedupeAndSortByDistance(items: NearbyServiceItem[]): NearbyServiceItem[] {
  const seen = new Set<string>();
  const unique: NearbyServiceItem[] = [];
  for (const item of items) {
    const key =
      item.placeId ||
      `${item.name.trim().toLowerCase()}|${item.lat.toFixed(4)}|${item.lng.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique.sort((a, b) => a.distanceKm - b.distanceKm);
}

interface GooglePlaceRestItem {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
  primaryType?: string;
  primaryTypeDisplayName?: { text?: string };
  regularOpeningHours?: {
    openNow?: boolean;
    weekdayDescriptions?: string[];
  };
  currentOpeningHours?: {
    openNow?: boolean;
  };
  googleMapsUri?: string;
  googleMapsLinks?: {
    directionsUri?: string;
    placeUri?: string;
  };
}

function getServerGooglePlacesKey(): string | null {
  const key = (
    process.env.GOOGLE_PLACES_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
  return key.length > 0 ? key : null;
}

async function queryVerifiedHelpBridgeNgos(params: {
  lat: number;
  lng: number;
  radiusKm: number;
  q: string;
  page: number;
  limit: number;
}): Promise<{
  services: NearbyServiceItem[];
  total: number;
  hasMore: boolean;
}> {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(organisations)
    .where(
      and(
        eq(organisations.isActive, true),
        eq(organisations.isVerified, true),
        eq(organisations.verificationStatus, 'approved'),
      ),
    );

  const qLower = params.q.trim().toLowerCase();

  const mapped: NearbyServiceItem[] = [];
  for (const org of rows) {
    if (!isValidCoord(org.latitude, org.longitude)) continue;

    const servicesOffered = Array.isArray(org.servicesOffered)
      ? org.servicesOffered.map((s) => String(s))
      : [];

    if (qLower) {
      const hay = [
        org.name,
        org.description,
        org.address,
        org.city,
        org.state,
        org.categorySlug,
        ...servicesOffered,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(qLower)) continue;
    }

    const distanceKm = haversineDistanceKm(
      params.lat,
      params.lng,
      org.latitude,
      org.longitude,
    );
    if (distanceKm > params.radiusKm) continue;

    mapped.push({
      id: `ngo-${org.id}`,
      name: org.name,
      categoryId: 'ngos-social-support',
      categoryLabel: 'NGOs & Social Support Centres',
      primaryType: formatPrimaryType(org.categorySlug) || 'Verified NGO',
      address: [org.address, org.city, org.state].filter(Boolean).join(', '),
      lat: org.latitude,
      lng: org.longitude,
      distanceKm,
      phone: org.phone || null,
      website: isSafeHttpUrl(org.website) ? org.website : null,
      email: org.email || null,
      rating: null,
      reviewCount: null,
      isOpenNow: null,
      openingHours: null,
      todayHours: null,
      businessStatus: 'VERIFIED',
      googleMapsUrl: buildGoogleMapsPlaceUrl(
        org.latitude,
        org.longitude,
        org.name,
      ),
      directionsUrl: buildGoogleMapsDirectionsUrl({
        destLat: org.latitude,
        destLng: org.longitude,
        destName: org.name,
        originLat: params.lat,
        originLng: params.lng,
      }),
      source: 'helpbridge-db',
      listingType: 'verified-organisation',
      verified: true,
      servicesOffered,
      description: org.description || null,
    });
  }

  mapped.sort((a, b) => a.distanceKm - b.distanceKm);

  const total = mapped.length;
  const start = (params.page - 1) * params.limit;
  const slice = mapped.slice(start, start + params.limit);
  return {
    services: slice,
    total,
    hasMore: start + slice.length < total,
  };
}

nearbyServicesRouter.get('/nearby-services/categories', (_req, res) => {
  res.json({
    categories: NEARBY_SERVICE_CATEGORIES,
    radiusOptionsKm: RADIUS_OPTIONS_KM,
  });
});

nearbyServicesRouter.get('/nearby-services/ngos', async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!isValidCoord(lat, lng)) {
      res.status(400).json({
        error: 'Valid latitude and longitude coordinates are required.',
      });
      return;
    }

    const radiusKm = parseRadiusKm(req.query.radiusKm);
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit);

    const result = await queryVerifiedHelpBridgeNgos({
      lat,
      lng,
      radiusKm,
      q,
      page,
      limit,
    });

    res.json({
      provider: 'helpbridge-db',
      ...result,
      appliedFilters: { lat, lng, radiusKm, q, page, limit },
    });
  } catch (error) {
    console.error('Nearby NGOs lookup error:', error);
    res.status(500).json({
      error: 'Unable to load verified NGOs right now.',
    });
  }
});

nearbyServicesRouter.get('/nearby-services', async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!isValidCoord(lat, lng)) {
      res.status(400).json({
        error:
          'Please provide a valid latitude and longitude to search nearby services.',
      });
      return;
    }

    const categoryRaw =
      typeof req.query.category === 'string'
        ? req.query.category.trim().toLowerCase()
        : 'food-bakery';
    const radiusKm = parseRadiusKm(req.query.radiusKm);
    const q =
      typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const minRating = parseMinRating(req.query.minRating);
    const openNow = req.query.openNow === 'true' || req.query.openNow === '1';
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit);

    // Keep verified NGO lookup strictly separate and database-backed
    if (categoryRaw === 'ngos-social-support') {
      const result = await queryVerifiedHelpBridgeNgos({
        lat,
        lng,
        radiusKm,
        q,
        page,
        limit,
      });
      res.json({
        provider: 'helpbridge-db',
        useClientPlacesSdk: false,
        categoryId: 'ngos-social-support',
        categoryLabel: 'NGOs & Social Support Centres',
        ...result,
        appliedFilters: { lat, lng, radiusKm, q, minRating, openNow, page, limit },
      });
      return;
    }

    let resolvedCategoryId = categoryRaw;
    let resolvedSubcategoryId =
      typeof req.query.subcategory === 'string'
        ? req.query.subcategory.trim().toLowerCase()
        : 'all';

    if (!CATEGORY_BY_ID[resolvedCategoryId] && LEGACY_CATEGORY_ALIASES[resolvedCategoryId]) {
      const alias = LEGACY_CATEGORY_ALIASES[resolvedCategoryId];
      resolvedCategoryId = alias.categoryId;
      if (!req.query.subcategory) {
        resolvedSubcategoryId = alias.subcategoryId;
      }
    }

    const category = CATEGORY_BY_ID[resolvedCategoryId];
    if (!category) {
      res.status(400).json({
        error: `Unknown service category "${categoryRaw}".`,
      });
      return;
    }

    const subcategory =
      category.subcategories.find((s) => s.id === resolvedSubcategoryId) ??
      category.subcategories[0];

    const serverKey = getServerGooglePlacesKey();
    if (!serverKey) {
      res.json({
        provider: 'client-places-sdk',
        useClientPlacesSdk: true,
        categoryId: category.id,
        categoryLabel: category.label,
        subcategoryId: subcategory.id,
        subcategoryLabel: subcategory.label,
        services: [],
        total: 0,
        hasMore: false,
        appliedFilters: {
          lat,
          lng,
          radiusKm,
          subcategory: subcategory.id,
          q,
          minRating,
          openNow,
          page,
          limit,
        },
      });
      return;
    }

    const cacheKey = JSON.stringify({
      lat: Math.round(lat * 1000) / 1000,
      lng: Math.round(lng * 1000) / 1000,
      radiusKm,
      category: category.id,
      subcategory: subcategory.id,
      q: q.toLowerCase(),
      minRating,
      openNow,
      page,
      limit,
    });
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const loadMorePool =
      subcategory.loadMoreQueries.length > 0
        ? subcategory.loadMoreQueries
        : category.loadMoreQueries;

    const useTextSearch =
      q.length > 0 ||
      page > 1 ||
      (!subcategory.includedTypes && Boolean(subcategory.textQuery));

    const textQuery =
      q.length > 0
        ? q
        : page > 1
          ? loadMorePool[(page - 2) % Math.max(1, loadMorePool.length)] ||
            subcategory.label
          : subcategory.textQuery || subcategory.label;

    const includedTypes =
      subcategory.includedTypes && subcategory.includedTypes.length > 0
        ? subcategory.includedTypes
        : category.googleIncludedTypes;

    const endpoint = useTextSearch
      ? 'https://places.googleapis.com/v1/places:searchText'
      : 'https://places.googleapis.com/v1/places:searchNearby';

    const radiusMeters = Math.min(radiusKm * 1000, 50_000);
    const bodyPayload = useTextSearch
      ? {
          textQuery,
          languageCode: 'en',
          regionCode: 'IN',
          maxResultCount: 20,
          openNow: openNow || undefined,
          minRating: minRating ?? undefined,
          locationBias: {
            circle: {
              center: { latitude: lat, longitude: lng },
              radius: radiusMeters,
            },
          },
        }
      : {
          includedTypes: includedTypes.slice(0, 10),
          languageCode: 'en',
          regionCode: 'IN',
          maxResultCount: 20,
          rankPreference: 'DISTANCE',
          locationRestriction: {
            circle: {
              center: { latitude: lat, longitude: lng },
              radius: radiusMeters,
            },
          },
        };

    const fieldMask = [
      'places.id',
      'places.displayName',
      'places.formattedAddress',
      'places.location',
      'places.nationalPhoneNumber',
      'places.internationalPhoneNumber',
      'places.websiteUri',
      'places.rating',
      'places.userRatingCount',
      'places.businessStatus',
      'places.primaryType',
      'places.primaryTypeDisplayName',
      'places.regularOpeningHours',
      'places.currentOpeningHours',
      'places.googleMapsUri',
      'places.googleMapsLinks',
    ].join(',');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    let apiRes: Response;
    try {
      apiRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': serverKey,
          'X-Goog-FieldMask': fieldMask,
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!apiRes.ok) {
      const statusCode = apiRes.status;
      if (statusCode === 429) {
        res.status(429).json({
          error: 'Places search quota reached. Please try again shortly.',
          quotaExceeded: true,
        });
        return;
      }
      if (statusCode === 403 || statusCode === 400) {
        res.status(statusCode).json({
          error: 'Unable to query nearby places with the current configuration.',
        });
        return;
      }
      res.status(502).json({
        error: 'Nearby places service is temporarily unavailable.',
      });
      return;
    }

    const data = (await apiRes.json()) as { places?: GooglePlaceRestItem[] };
    const rawPlaces = Array.isArray(data.places) ? data.places : [];

    const items: NearbyServiceItem[] = [];
    for (const p of rawPlaces) {
      const pLat = p.location?.latitude;
      const pLng = p.location?.longitude;
      if (!isValidCoord(pLat, pLng)) continue;

      const distanceKm = haversineDistanceKm(lat, lng, Number(pLat), Number(pLng));
      if (distanceKm > radiusKm) continue;

      const rating = typeof p.rating === 'number' ? p.rating : null;
      if (minRating !== null && (rating === null || rating < minRating)) continue;

      const isOpenNow =
        typeof p.currentOpeningHours?.openNow === 'boolean'
          ? p.currentOpeningHours.openNow
          : typeof p.regularOpeningHours?.openNow === 'boolean'
            ? p.regularOpeningHours.openNow
            : null;
      if (openNow && isOpenNow !== true) continue;

      const name = p.displayName?.text?.trim() || 'Unnamed Place';
      const safePlaceUri = isSafeHttpUrl(p.googleMapsLinks?.placeUri)
        ? String(p.googleMapsLinks?.placeUri)
        : isSafeHttpUrl(p.googleMapsUri)
          ? String(p.googleMapsUri)
          : buildGoogleMapsPlaceUrl(Number(pLat), Number(pLng), name);

      const safeDirectionsUri = isSafeHttpUrl(p.googleMapsLinks?.directionsUri)
        ? String(p.googleMapsLinks?.directionsUri)
        : buildGoogleMapsDirectionsUrl({
            destLat: Number(pLat),
            destLng: Number(pLng),
            destName: name,
            originLat: lat,
            originLng: lng,
          });

      const weekdayDescriptions = Array.isArray(
        p.regularOpeningHours?.weekdayDescriptions,
      )
        ? p.regularOpeningHours.weekdayDescriptions
        : null;

      items.push({
        id:
          p.id ||
          `${Number(pLat).toFixed(5)}-${Number(pLng).toFixed(5)}-${name}`,
        placeId: p.id,
        name,
        categoryId: category.id,
        categoryLabel: category.label,
        subcategoryId: subcategory.id,
        primaryType:
          p.primaryTypeDisplayName?.text || formatPrimaryType(p.primaryType),
        address: p.formattedAddress || 'Address not provided',
        lat: Number(pLat),
        lng: Number(pLng),
        distanceKm,
        phone: p.nationalPhoneNumber || p.internationalPhoneNumber || null,
        website: isSafeHttpUrl(p.websiteUri) ? String(p.websiteUri) : null,
        rating,
        reviewCount:
          typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
        isOpenNow,
        openingHours: weekdayDescriptions,
        todayHours: getTodayOpeningHoursLine(weekdayDescriptions),
        businessStatus: p.businessStatus || null,
        googleMapsUrl: safePlaceUri,
        directionsUrl: safeDirectionsUri,
        source: 'google-places',
        listingType: 'business',
      });
    }

    const sorted = dedupeAndSortByDistance(items);

    const payload = {
      provider: 'google-places',
      useClientPlacesSdk: false,
      categoryId: category.id,
      categoryLabel: category.label,
      subcategoryId: subcategory.id,
      subcategoryLabel: subcategory.label,
      services: sorted.slice(0, limit),
      total: sorted.length,
      hasMore: q.length === 0 && page <= loadMorePool.length,
      appliedFilters: {
        lat,
        lng,
        radiusKm,
        subcategory: subcategory.id,
        q,
        minRating,
        openNow,
        page,
        limit,
      },
    };
    setCached(cacheKey, payload);
    res.json(payload);
  } catch (error) {
    console.error('Nearby services API error:', error);
    res.status(502).json({
      error: 'Nearby places request timed out or could not complete.',
    });
  }
});
