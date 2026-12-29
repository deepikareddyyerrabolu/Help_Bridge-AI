export type NearbyServiceSource = 'google-places' | 'helpbridge-db';

export type NearbyServiceCategoryId =
  | 'food-bakery'
  | 'shopping'
  | 'medical'
  | 'personal-care'
  | 'daily-services'
  | 'education'
  | 'travel'
  | 'emergency';

export interface ServiceSubcategory {
  id: string;
  label: string;
  searchKeywords: string[];
  /** Google Places API (New) Table A types for strict Nearby Search */
  includedTypes?: string[];
  /** Targeted Text Search query (used when no exact Table A type exists or for Show More) */
  textQuery?: string;
  /** Follow-up queries for Show More pagination — strictly scoped to this subcategory */
  loadMoreQueries: string[];
}

export interface NearbyServiceCategory {
  id: NearbyServiceCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  googleIncludedTypes: string[];
  loadMoreQueries: string[];
  searchPlaceholder: string;
  subcategories: ServiceSubcategory[];
}

export interface NearbyServiceItem {
  id: string;
  placeId?: string;
  name: string;
  categoryId: NearbyServiceCategoryId | 'ngos-social-support';
  categoryLabel: string;
  subcategoryId?: string;
  primaryType?: string | null;
  address: string;
  lat: number;
  lng: number;
  distanceKm: number;
  phone?: string | null;
  website?: string | null;
  email?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  isOpenNow?: boolean | null;
  openingHours?: string[] | null;
  todayHours?: string | null;
  businessStatus?: string | null;
  googleMapsUrl: string;
  directionsUrl: string;
  source: NearbyServiceSource;
  listingType: 'business' | 'verified-organisation';
  verified?: boolean;
  servicesOffered?: string[];
  description?: string | null;
}

export interface ActiveLocation {
  lat: number;
  lng: number;
  label: string;
  source: 'gps' | 'manual' | 'autocomplete' | 'profile';
}

export const RADIUS_OPTIONS_KM = [1, 5, 10, 25, 50] as const;

export const NEARBY_SERVICE_CATEGORIES: NearbyServiceCategory[] = [
  {
    id: 'food-bakery',
    label: 'Food & Bakery',
    shortLabel: 'Food & Bakery',
    description:
      'Bakeries, cake shops, sweet shops, restaurants, hotels, cafes, tiffin centres, and juice shops.',
    googleIncludedTypes: [
      'bakery',
      'cake_shop',
      'restaurant',
      'cafe',
      'coffee_shop',
      'juice_shop',
      'dessert_shop',
    ],
    loadMoreQueries: [
      'bakery cake shop',
      'sweet shop mithai',
      'tiffin centre breakfast restaurant',
      'cafe juice shop',
    ],
    searchPlaceholder: 'Search bakery, cake shop, sweet shop, restaurant, cafe...',
    subcategories: [
      {
        id: 'all',
        label: 'All Food & Bakery',
        searchKeywords: ['food', 'eat', 'dining', 'snacks'],
        includedTypes: [
          'bakery',
          'cake_shop',
          'restaurant',
          'cafe',
          'coffee_shop',
          'juice_shop',
          'dessert_shop',
        ],
        loadMoreQueries: [
          'bakery cake shop',
          'sweet shop mithai',
          'tiffin centre breakfast',
          'cafe juice shop',
        ],
      },
      {
        id: 'bakeries',
        label: 'Bakeries',
        searchKeywords: ['bakery', 'bread', 'puffs', 'biscuits', 'bakehouse'],
        includedTypes: ['bakery'],
        loadMoreQueries: ['bakery', 'bread bakery bakehouse'],
      },
      {
        id: 'cake-shops',
        label: 'Cake Shops',
        searchKeywords: ['cake', 'pastry', 'birthday cake', 'dessert'],
        includedTypes: ['cake_shop'],
        textQuery: 'cake shop pastry',
        loadMoreQueries: ['cake shop', 'birthday cake pastry shop'],
      },
      {
        id: 'sweet-shops',
        label: 'Sweet Shops',
        searchKeywords: ['sweet', 'mithai', 'halwai', 'laddu'],
        textQuery: 'sweet shop mithai',
        loadMoreQueries: ['sweet shop', 'indian sweets mithai'],
      },
      {
        id: 'restaurants',
        label: 'Restaurants',
        searchKeywords: ['restaurant', 'dinner', 'lunch', 'meals', 'biryani'],
        includedTypes: [
          'restaurant',
          'indian_restaurant',
          'family_restaurant',
          'south_indian_restaurant',
          'vegetarian_restaurant',
        ],
        loadMoreQueries: ['veg restaurant meals', 'family restaurant biryani'],
      },
      {
        id: 'hotels',
        label: 'Hotels',
        searchKeywords: ['hotel', 'lodge', 'stay', 'residency'],
        includedTypes: ['hotel'],
        loadMoreQueries: ['hotel stay', 'hotel restaurant'],
      },
      {
        id: 'cafes',
        label: 'Cafes',
        searchKeywords: ['cafe', 'coffee', 'tea', 'espresso'],
        includedTypes: ['cafe', 'coffee_shop', 'tea_house'],
        loadMoreQueries: ['cafe coffee shop', 'tea shop'],
      },
      {
        id: 'tiffin-centres',
        label: 'Tiffin Centres',
        searchKeywords: ['tiffin', 'idli', 'dosa', 'breakfast', 'mess'],
        textQuery: 'tiffin centre breakfast',
        loadMoreQueries: ['tiffin center dosa idli', 'breakfast hotel'],
      },
      {
        id: 'juice-shops',
        label: 'Juice Shops',
        searchKeywords: ['juice', 'fresh juice', 'milkshake', 'smoothie'],
        includedTypes: ['juice_shop'],
        textQuery: 'fresh juice shop',
        loadMoreQueries: ['fruit juice shop', 'milkshake juice bar'],
      },
    ],
  },
  {
    id: 'shopping',
    label: 'Shopping',
    shortLabel: 'Shopping',
    description:
      'Grocery stores, supermarkets, clothing, footwear, mobile, electronics, stationery, and book shops.',
    googleIncludedTypes: [
      'grocery_store',
      'supermarket',
      'clothing_store',
      'shoe_store',
      'cell_phone_store',
      'electronics_store',
      'book_store',
    ],
    loadMoreQueries: [
      'supermarket grocery store',
      'stationery book shop',
      'mobile electronics shop',
      'clothing footwear store',
    ],
    searchPlaceholder: 'Search grocery, supermarket, mobile, clothing, books...',
    subcategories: [
      {
        id: 'all',
        label: 'All Shopping',
        searchKeywords: ['shop', 'store', 'market', 'buy'],
        includedTypes: [
          'grocery_store',
          'supermarket',
          'clothing_store',
          'shoe_store',
          'cell_phone_store',
          'electronics_store',
          'book_store',
        ],
        loadMoreQueries: [
          'supermarket grocery store',
          'stationery shop',
          'mobile phone electronics shop',
        ],
      },
      {
        id: 'grocery-stores',
        label: 'Grocery Stores',
        searchKeywords: ['grocery', 'kirana', 'provisions', 'general store'],
        includedTypes: ['grocery_store', 'convenience_store', 'general_store'],
        loadMoreQueries: ['kirana general store', 'grocery provision store'],
      },
      {
        id: 'supermarkets',
        label: 'Supermarkets',
        searchKeywords: ['supermarket', 'mart', 'hypermarket', 'dmart'],
        includedTypes: ['supermarket', 'hypermarket'],
        loadMoreQueries: ['supermarket hypermarket', 'mini mart grocery'],
      },
      {
        id: 'clothing-shops',
        label: 'Clothing Shops',
        searchKeywords: ['clothes', 'clothing', 'garments', 'sarees', 'textiles'],
        includedTypes: ['clothing_store', 'womens_clothing_store'],
        loadMoreQueries: ['textiles saree shop', 'readymade garments store'],
      },
      {
        id: 'footwear-shops',
        label: 'Footwear Shops',
        searchKeywords: ['footwear', 'shoes', 'chappal', 'sandals'],
        includedTypes: ['shoe_store'],
        loadMoreQueries: ['footwear shoe shop', 'sandals footwear store'],
      },
      {
        id: 'mobile-shops',
        label: 'Mobile Shops',
        searchKeywords: ['mobile', 'phone', 'smartphone', 'accessories'],
        includedTypes: ['cell_phone_store'],
        loadMoreQueries: ['mobile shop accessories', 'smartphone store'],
      },
      {
        id: 'electronics-shops',
        label: 'Electronics Shops',
        searchKeywords: ['electronics', 'tv', 'appliances', 'laptop', 'computer'],
        includedTypes: ['electronics_store'],
        loadMoreQueries: ['electronics home appliances shop', 'computer laptop store'],
      },
      {
        id: 'stationery-shops',
        label: 'Stationery Shops',
        searchKeywords: ['stationery', 'pens', 'notebooks', 'xerox', 'office supplies'],
        textQuery: 'stationery shop',
        loadMoreQueries: ['stationery books notebooks shop', 'fancy stationery store'],
      },
      {
        id: 'book-shops',
        label: 'Book Shops',
        searchKeywords: ['books', 'book store', 'textbooks', 'novels'],
        includedTypes: ['book_store'],
        loadMoreQueries: ['book stall book shop', 'academic textbook store'],
      },
    ],
  },
  {
    id: 'medical',
    label: 'Medical',
    shortLabel: 'Medical',
    description:
      'Pharmacies, medical stores, clinics, hospitals, diagnostic labs, dental clinics, and optical stores.',
    googleIncludedTypes: [
      'pharmacy',
      'drugstore',
      'medical_clinic',
      'hospital',
      'general_hospital',
      'medical_lab',
      'dental_clinic',
      'dentist',
    ],
    loadMoreQueries: [
      'pharmacy medical store',
      'diagnostic lab pathology',
      'dental clinic hospital',
      'optical store eye glasses',
    ],
    searchPlaceholder: 'Search pharmacy, medical shop, hospital, clinic, lab...',
    subcategories: [
      {
        id: 'all',
        label: 'All Medical',
        searchKeywords: ['medical', 'health', 'doctor', 'care'],
        includedTypes: [
          'pharmacy',
          'drugstore',
          'medical_clinic',
          'hospital',
          'general_hospital',
          'medical_lab',
          'dental_clinic',
          'dentist',
        ],
        loadMoreQueries: [
          'pharmacy medical store',
          'diagnostic laboratory',
          'optical store eye glasses',
        ],
      },
      {
        id: 'pharmacies',
        label: 'Pharmacies',
        searchKeywords: ['pharmacy', 'chemist', 'tablets', 'medicine'],
        includedTypes: ['pharmacy', 'drugstore'],
        loadMoreQueries: ['pharmacy', '24 hour pharmacy'],
      },
      {
        id: 'medical-shops',
        label: 'Medical Shops',
        searchKeywords: ['medical shop', 'medical store', 'chemist', 'drugstore', 'medicines'],
        includedTypes: ['pharmacy', 'drugstore'],
        loadMoreQueries: ['medical store', 'medical shop chemist'],
      },
      {
        id: 'clinics',
        label: 'Clinics',
        searchKeywords: ['clinic', 'doctor', 'consultation', 'physician'],
        includedTypes: ['medical_clinic', 'doctor'],
        loadMoreQueries: ['medical clinic doctor', 'family clinic'],
      },
      {
        id: 'hospitals',
        label: 'Hospitals',
        searchKeywords: ['hospital', 'multi speciality', 'apollo', 'sunrise', 'nursing home'],
        includedTypes: ['hospital', 'general_hospital'],
        loadMoreQueries: ['multi speciality hospital', 'general hospital'],
      },
      {
        id: 'diagnostic-labs',
        label: 'Diagnostic Labs',
        searchKeywords: ['diagnostic', 'lab', 'blood test', 'scan', 'xray', 'pathology'],
        includedTypes: ['medical_lab'],
        textQuery: 'diagnostic lab pathology',
        loadMoreQueries: ['diagnostic centre blood test', 'scan centre radiology'],
      },
      {
        id: 'dental-clinics',
        label: 'Dental Clinics',
        searchKeywords: ['dental', 'dentist', 'teeth', 'tooth'],
        includedTypes: ['dental_clinic', 'dentist'],
        loadMoreQueries: ['dental clinic', 'dental hospital'],
      },
      {
        id: 'optical-stores',
        label: 'Optical Stores',
        searchKeywords: ['optical', 'specs', 'glasses', 'eye care', 'spectacles'],
        textQuery: 'optical store spectacles',
        loadMoreQueries: ['opticals eye glasses shop', 'eye clinic optical store'],
      },
    ],
  },
  {
    id: 'personal-care',
    label: 'Personal Care',
    shortLabel: 'Personal Care',
    description:
      'Salons, beauty parlours, barber shops, laundry services, and tailoring shops.',
    googleIncludedTypes: [
      'beauty_salon',
      'hair_salon',
      'barber_shop',
      'laundry',
      'tailor',
    ],
    loadMoreQueries: [
      'beauty parlour salon',
      'barber shop hair cut',
      'laundry dry cleaning',
      'tailoring shop ladies gents',
    ],
    searchPlaceholder: 'Search salon, beauty parlour, barber, laundry, tailor...',
    subcategories: [
      {
        id: 'all',
        label: 'All Personal Care',
        searchKeywords: ['grooming', 'care', 'hair', 'wash', 'stitch'],
        includedTypes: [
          'beauty_salon',
          'hair_salon',
          'barber_shop',
          'laundry',
          'tailor',
        ],
        loadMoreQueries: ['beauty parlour', 'laundry dry clean', 'tailor shop'],
      },
      {
        id: 'salons',
        label: 'Salons',
        searchKeywords: ['salon', 'hair salon', 'spa', 'haircut', 'unisex'],
        includedTypes: ['hair_salon', 'beauty_salon'],
        loadMoreQueries: ['unisex hair salon', 'grooming salon'],
      },
      {
        id: 'beauty-parlours',
        label: 'Beauty Parlours',
        searchKeywords: ['beauty parlour', 'parlor', 'makeup', 'facial', 'bridal'],
        textQuery: 'beauty parlour',
        loadMoreQueries: ['ladies beauty parlour', 'bridal makeup parlour'],
      },
      {
        id: 'barber-shops',
        label: 'Barber Shops',
        searchKeywords: ['barber', 'haircut', 'shave', 'mens salon'],
        includedTypes: ['barber_shop'],
        loadMoreQueries: ['barber shop mens salon', 'hair cutting shop'],
      },
      {
        id: 'laundry',
        label: 'Laundry Services',
        searchKeywords: ['laundry', 'dry clean', 'ironing', 'wash'],
        includedTypes: ['laundry'],
        loadMoreQueries: ['dry cleaners laundry', 'ironing laundry service'],
      },
      {
        id: 'tailoring',
        label: 'Tailoring Shops',
        searchKeywords: ['tailor', 'tailoring', 'stitching', 'alteration', 'boutique'],
        includedTypes: ['tailor'],
        loadMoreQueries: ['tailor stitching shop', 'ladies gents tailor'],
      },
    ],
  },
  {
    id: 'daily-services',
    label: 'Daily Services',
    shortLabel: 'Daily Services',
    description:
      'Banks, ATMs, petrol pumps, repair shops, mechanics, and hardware shops.',
    googleIncludedTypes: [
      'bank',
      'atm',
      'gas_station',
      'car_repair',
      'hardware_store',
    ],
    loadMoreQueries: [
      'bank atm branch',
      'petrol pump fuel station',
      'repair shop electrician plumber',
      'bike car mechanic workshop',
    ],
    searchPlaceholder: 'Search bank, ATM, petrol pump, repair, mechanic, hardware...',
    subcategories: [
      {
        id: 'all',
        label: 'All Daily Services',
        searchKeywords: ['service', 'utility', 'daily', 'fix'],
        includedTypes: ['bank', 'atm', 'gas_station', 'car_repair', 'hardware_store'],
        loadMoreQueries: [
          'mobile appliance repair shop',
          'petrol bunk fuel station',
          'bike mechanic workshop',
        ],
      },
      {
        id: 'banks',
        label: 'Banks',
        searchKeywords: ['bank', 'sbi', 'hdfc', 'icici', 'union bank', 'branch'],
        includedTypes: ['bank'],
        loadMoreQueries: ['bank branch', 'cooperative bank'],
      },
      {
        id: 'atms',
        label: 'ATMs',
        searchKeywords: ['atm', 'cash', 'withdraw'],
        includedTypes: ['atm'],
        loadMoreQueries: ['atm cash machine', '24 hour atm'],
      },
      {
        id: 'petrol-pumps',
        label: 'Petrol Pumps',
        searchKeywords: ['petrol', 'diesel', 'fuel', 'gas station', 'bunk'],
        includedTypes: ['gas_station'],
        loadMoreQueries: ['petrol pump fuel station', 'petrol bunk'],
      },
      {
        id: 'repair-shops',
        label: 'Repair Shops',
        searchKeywords: ['repair', 'mobile repair', 'electronics repair', 'electrician', 'plumber'],
        textQuery: 'repair shop electronics mobile appliance',
        loadMoreQueries: ['mobile repair shop', 'ac fridge tv repair service'],
      },
      {
        id: 'mechanics',
        label: 'Mechanics',
        searchKeywords: ['mechanic', 'garage', 'workshop', 'bike repair', 'car repair', 'puncture'],
        includedTypes: ['car_repair'],
        textQuery: 'mechanic workshop bike car repair',
        loadMoreQueries: ['bike mechanic puncture shop', 'car service garage'],
      },
      {
        id: 'hardware-shops',
        label: 'Hardware Shops',
        searchKeywords: ['hardware', 'paint', 'plumbing', 'electrical', 'tools'],
        includedTypes: ['hardware_store'],
        loadMoreQueries: ['hardware electrical shop', 'paint plumbing hardware store'],
      },
    ],
  },
  {
    id: 'education',
    label: 'Education',
    shortLabel: 'Education',
    description: 'Schools, colleges, libraries, and coaching centres.',
    googleIncludedTypes: [
      'school',
      'primary_school',
      'secondary_school',
      'university',
      'library',
    ],
    loadMoreQueries: [
      'college degree engineering junior college',
      'coaching centre tuition institute',
      'public library study hall',
    ],
    searchPlaceholder: 'Search school, college, library, coaching centre...',
    subcategories: [
      {
        id: 'all',
        label: 'All Education',
        searchKeywords: ['education', 'study', 'learn', 'institute'],
        includedTypes: [
          'school',
          'primary_school',
          'secondary_school',
          'university',
          'library',
        ],
        loadMoreQueries: ['college', 'coaching centre tuition'],
      },
      {
        id: 'schools',
        label: 'Schools',
        searchKeywords: ['school', 'high school', 'primary school', 'cbse', 'academy'],
        includedTypes: ['school', 'primary_school', 'secondary_school'],
        loadMoreQueries: ['high school', 'public school'],
      },
      {
        id: 'colleges',
        label: 'Colleges',
        searchKeywords: ['college', 'university', 'degree', 'junior', 'engineering', 'btech'],
        textQuery: 'college',
        loadMoreQueries: ['degree college junior college', 'engineering pharmacy college'],
      },
      {
        id: 'libraries',
        label: 'Libraries',
        searchKeywords: ['library', 'reading room', 'study hall', 'books'],
        includedTypes: ['library'],
        loadMoreQueries: ['public library', 'reading room study hall'],
      },
      {
        id: 'coaching-centres',
        label: 'Coaching Centres',
        searchKeywords: ['coaching', 'tuition', 'training', 'neet', 'jee', 'competitive'],
        textQuery: 'coaching centre tuition',
        loadMoreQueries: ['tuition centre coaching', 'training institute'],
      },
    ],
  },
  {
    id: 'travel',
    label: 'Travel',
    shortLabel: 'Travel',
    description: 'Bus stations, railway stations, hotels, and travel agencies.',
    googleIncludedTypes: [
      'bus_station',
      'train_station',
      'subway_station',
      'hotel',
      'travel_agency',
    ],
    loadMoreQueries: [
      'bus stand depot',
      'railway station',
      'travel agency tour booking',
    ],
    searchPlaceholder: 'Search bus station, railway station, hotel, travel agency...',
    subcategories: [
      {
        id: 'all',
        label: 'All Travel',
        searchKeywords: ['travel', 'transport', 'journey', 'ticket', 'transit'],
        includedTypes: [
          'bus_station',
          'train_station',
          'subway_station',
          'hotel',
          'travel_agency',
        ],
        loadMoreQueries: ['bus stand', 'travel agency tours'],
      },
      {
        id: 'bus-stations',
        label: 'Bus Stations',
        searchKeywords: ['bus', 'bus station', 'bus stand', 'bus stop', 'apsrtc', 'tsrtc'],
        includedTypes: ['bus_station', 'bus_stop'],
        loadMoreQueries: ['bus stand', 'bus station depot'],
      },
      {
        id: 'railway-stations',
        label: 'Railway Stations',
        searchKeywords: ['railway', 'train', 'station', 'metro', 'junction'],
        includedTypes: ['train_station', 'subway_station'],
        loadMoreQueries: ['railway station', 'train junction metro station'],
      },
      {
        id: 'travel-hotels',
        label: 'Hotels & Lodges',
        searchKeywords: ['hotel', 'lodge', 'guest house', 'residency', 'inn'],
        includedTypes: ['hotel', 'lodging', 'guest_house'],
        loadMoreQueries: ['lodge guest house', 'budget hotel stay'],
      },
      {
        id: 'travel-agencies',
        label: 'Travel Agencies',
        searchKeywords: ['travel agency', 'tours', 'travels', 'ticket booking', 'cabs'],
        includedTypes: ['travel_agency'],
        loadMoreQueries: ['tours and travels agency', 'bus flight ticket booking'],
      },
    ],
  },
  {
    id: 'emergency',
    label: 'Emergency',
    shortLabel: 'Emergency',
    description:
      'Ambulance services, emergency hospitals, and public help centres.',
    googleIncludedTypes: [
      'hospital',
      'general_hospital',
      'police',
      'fire_station',
      'local_government_office',
    ],
    loadMoreQueries: [
      'ambulance service 24 hours',
      'emergency hospital trauma care',
      'police station fire station help centre',
    ],
    searchPlaceholder: 'Search ambulance, emergency hospital, police, help centre...',
    subcategories: [
      {
        id: 'all',
        label: 'All Emergency',
        searchKeywords: ['emergency', 'urgent', 'help', 'rescue', '24x7'],
        includedTypes: [
          'hospital',
          'general_hospital',
          'police',
          'fire_station',
          'local_government_office',
        ],
        loadMoreQueries: [
          'ambulance service',
          'emergency hospital trauma care',
          'public help centre police',
        ],
      },
      {
        id: 'ambulance',
        label: 'Ambulance Services',
        searchKeywords: ['ambulance', '108', 'patient transport', 'icu ambulance'],
        textQuery: 'ambulance service',
        loadMoreQueries: ['24 hour ambulance service', 'icu ambulance'],
      },
      {
        id: 'emergency-hospitals',
        label: 'Emergency Hospitals',
        searchKeywords: ['emergency hospital', 'trauma', 'casualty', 'icu', '24 hours hospital'],
        textQuery: 'emergency hospital 24 hours',
        loadMoreQueries: ['trauma emergency hospital', '24x7 hospital'],
      },
      {
        id: 'public-help-centres',
        label: 'Public Help Centres',
        searchKeywords: ['police', 'fire station', 'public help', 'helpline', 'meeseva', 'govt office'],
        includedTypes: ['police', 'fire_station', 'local_government_office'],
        loadMoreQueries: ['police station', 'fire station rescue', 'public help centre meeseva'],
      },
    ],
  },
];

export const CATEGORY_BY_ID: Record<string, NearbyServiceCategory> =
  Object.fromEntries(NEARBY_SERVICE_CATEGORIES.map((c) => [c.id, c]));

/** Maps legacy URL category slugs cleanly to the new 8-category + subcategory structure */
export const LEGACY_CATEGORY_ALIASES: Record<
  string,
  { categoryId: NearbyServiceCategoryId; subcategoryId: string }
> = {
  'food-restaurants': { categoryId: 'food-bakery', subcategoryId: 'restaurants' },
  'hotels-lodges': { categoryId: 'travel', subcategoryId: 'travel-hotels' },
  'bakeries-cafes': { categoryId: 'food-bakery', subcategoryId: 'bakeries' },
  'medical-services': { categoryId: 'medical', subcategoryId: 'all' },
  pharmacies: { categoryId: 'medical', subcategoryId: 'pharmacies' },
  'clinics-diagnostics': { categoryId: 'medical', subcategoryId: 'clinics' },
  'grocery-supermarkets': { categoryId: 'shopping', subcategoryId: 'grocery-stores' },
  'shopping-clothing': { categoryId: 'shopping', subcategoryId: 'clothing-shops' },
  'education-training': { categoryId: 'education', subcategoryId: 'all' },
  'transport-services': { categoryId: 'travel', subcategoryId: 'bus-stations' },
  'daily-needs-repair': { categoryId: 'daily-services', subcategoryId: 'repair-shops' },
  'government-services': { categoryId: 'emergency', subcategoryId: 'public-help-centres' },
};

export function resolveCategoryParam(rawCategory: string | null | undefined): {
  categoryId: NearbyServiceCategoryId;
  subcategoryId: string;
} {
  const key = (rawCategory || '').trim().toLowerCase();
  if (CATEGORY_BY_ID[key]) {
    return { categoryId: key as NearbyServiceCategoryId, subcategoryId: 'all' };
  }
  if (LEGACY_CATEGORY_ALIASES[key]) {
    return LEGACY_CATEGORY_ALIASES[key];
  }
  return { categoryId: 'food-bakery', subcategoryId: 'all' };
}

export function getTodayOpeningHoursLine(
  weekdayDescriptions: string[] | null | undefined,
): string | null {
  if (!Array.isArray(weekdayDescriptions) || weekdayDescriptions.length === 0) {
    return null;
  }
  const dayNames = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  const today = dayNames[new Date().getDay()];
  const match = weekdayDescriptions.find((line) =>
    line.toLowerCase().startsWith(today.toLowerCase()),
  );
  return match || weekdayDescriptions[0] || null;
}

export function isValidCoord(lat: unknown, lng: unknown): boolean {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return false;
  if (nLat === 0 && nLng === 0) return false;
  return true;
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function buildGoogleMapsDirectionsUrl(params: {
  destLat: number;
  destLng: number;
  destName?: string;
  originLat?: number | null;
  originLng?: number | null;
}): string {
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  if (
    params.originLat !== null &&
    params.originLat !== undefined &&
    params.originLng !== null &&
    params.originLng !== undefined &&
    isValidCoord(params.originLat, params.originLng)
  ) {
    url.searchParams.set('origin', `${params.originLat},${params.originLng}`);
  }
  url.searchParams.set('destination', `${params.destLat},${params.destLng}`);
  url.searchParams.set('travelmode', 'driving');
  return url.toString();
}

export function buildGoogleMapsPlaceUrl(
  lat: number,
  lng: number,
  name?: string,
): string {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', name ? `${name} ${lat},${lng}` : `${lat},${lng}`);
  return url.toString();
}

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
