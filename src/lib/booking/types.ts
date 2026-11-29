export interface BookingResource {
  externalId: string;
  name: string;
  typeId: string;
  typeName: string;
}

export interface BookingResourceType {
  id: string;
  name: string;
}

export interface BookingEntry {
  externalBookingId: string;
  externalCustomerId: string;
  bookingNumber: string;
  unitName: string;
  /** The booked resource's id in the booking system, when the feed shows it. */
  unitExternalId?: string;
  customerName: string;
  guestNames: string;
  email: string;
  phone: string;
  language: string;
  country: string;
  checkIn: string;   // YYYY-MM-DD
  checkOut: string;  // YYYY-MM-DD
  /** Everything the booking system sent for this row, for the master-data view. */
  raw?: RawBookingRow;
}

/**
 * One table row from the booking system, kept verbatim: every data-* attribute,
 * each cell's text and the links in the row. The typed fields above are parsed
 * from this; the raw form shows staff (and us) everything that is available.
 */
export interface RawBookingRow {
  attributes: Record<string, string>;
  cells: string[];
  links: string[];
}

/** A booking arriving in a date range (Danplanner's "Ankomster" list). */
export interface ArrivalEntry {
  bookingId: string | null;
  /** Needed to check the booking in on Danplanner (Checkin/OverviewPost). */
  bookingProductId: string | null;
  bookingNumber: string | null;
  unitName: string;
  productName: string;
  guestName: string;
  country: string;
  phone: string;
  arrival: string | null;   // YYYY-MM-DD
  departure: string | null; // YYYY-MM-DD
  /** The row itself says the guest is checked in (when the list shows all of the day's arrivals). */
  checkedIn: boolean;
  raw: RawBookingRow;
}

/** A resource on Danplanner's site map (Map/GetMapPoints). */
export interface MapPoint {
  id: string;
  name: string;
  /** Map coordinates as Danplanner sends them (Leaflet CRS.Simple: lat is negative). */
  lon: number;
  lat: number;
  raw: Record<string, unknown>;
}

export interface BookingProvider {
  name: string;
  testConnection(): Promise<{ ok: boolean; error?: string }>;
  getResourceTypes(): Promise<BookingResourceType[]>;
  getResources(typeId: string): Promise<BookingResource[]>;
  getBookings(productType?: "all" | "tourist" | "seasonal"): Promise<BookingEntry[]>;
  /** Bookings arriving between two dates (inclusive, YYYY-MM-DD). */
  getArrivals?(from: string, to: string): Promise<ArrivalEntry[]>;
  /** Check a booking in on the booking system (e.g. from the self check-in tablet). */
  checkInBooking?(bookingId: string, bookingProductId: string): Promise<{ ok: boolean; error?: string }>;
  /** Resources on the site map, optionally only those free for the given stay. */
  getMapPoints?(opts: { companyId: string; arrival: string; departure: string; productId?: string; onlyAvailable: boolean }): Promise<MapPoint[]>;
}

export interface BookingLoginResult {
  success: boolean;
  needs2FA: boolean;
  sessionToken?: string;
  approveFormData?: Record<string, string>;
  approveFormAction?: string;
  error?: string;
}

export interface BookingVerifyResult {
  success: boolean;
  sessionToken?: string;
  error?: string;
}
