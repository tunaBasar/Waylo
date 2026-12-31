'use client';

/**
 * Partner workspace state: which organization and hotel the user is currently managing.
 * Every /partner page reads the selection from here instead of fetching it itself.
 * The selection is remembered in localStorage so a reload keeps the same hotel.
 */
import { membershipStatusChanged } from './membership-refresh';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { partnerApi, type Membership, type PartnerHotel } from './partner';
import { type BusinessType } from './partner-car';
import { hotelsForMembership } from './partner-permissions';

const ORG_KEY = 'waylo_partner_org';
const HOTEL_KEY = 'waylo_partner_hotel';

interface PartnerContextValue {
  loading: boolean;
  error: string | null;
  memberships: Membership[];
  organizationId: string | null;
  membership: Membership | null;
  hotels: PartnerHotel[];
  hotelId: string | null;
  hotel: PartnerHotel | null;
  /** The selected membership's business type (HOTEL | CAR_RENTAL). */
  businessType: BusinessType | null;
  selectOrganization: (organizationId: string) => void;
  selectHotel: (hotelId: string) => void;
  /** Re-fetch memberships and hotels, e.g. after creating an organization or hotel. */
  reload: (preferred?: { organizationId?: string; hotelId?: string }) => Promise<void>;
  /** A page with unsaved edits sets this; the workspace selector is locked while it is true. */
  hasUnsavedChanges: boolean;
  setHasUnsavedChanges: (dirty: boolean) => void;
  /** True when the currently selected org is CAR_RENTAL. */
  isCarRentalOrg: boolean;
  /** True when the currently selected org is BUS. */
  isBusOrg: boolean;
  /** True when the currently selected org is TRAVEL_AGENCY (DECISIONS-3112 8). */
  isTourOrg: boolean;
}

const PartnerContext = createContext<PartnerContextValue | null>(null);

export function PartnerProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [hotels, setHotels] = useState<PartnerHotel[]>([]);
  const [hotelId, setHotelId] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const hotelRequest = useRef(0);
  const membershipsRef = useRef<Membership[]>([]);
  const workspaceRequest = useRef(0);
  const loadHotels = useCallback(async (orgId: string | null, preferredHotelId?: string) => {
    const request = ++hotelRequest.current;
    setHotels([]);
    setHotelId(null);
    if (!orgId) {
      setError(null);
      return;
    }
    try {
      const res = await partnerApi.hotelsByOrganization(orgId);
      if (request !== hotelRequest.current) return;
      const list = hotelsForMembership(membershipsRef.current.find(m => m.organizationId === orgId), res.data ?? []);
      setHotels(list);
      const stored = preferredHotelId ?? localStorage.getItem(HOTEL_KEY);
      const next = list.find(h => h.id === stored)?.id ?? list[0]?.id ?? null;
      setHotelId(next);
      if (next) localStorage.setItem(HOTEL_KEY, next);
      setError(null);
    } catch (e) {
      if (request === hotelRequest.current) setError(e instanceof Error ? e.message : 'Oteller yüklenemedi');
    }
  }, []);

  const fetchAll = useCallback(async (preferred?: { organizationId?: string; hotelId?: string }) => {
    const request = ++workspaceRequest.current;
    try {
      const res = await partnerApi.myMemberships();
      if (request !== workspaceRequest.current) return;
      const list = (res.data ?? []).filter(m => m.status === 'ACTIVE');
      setMemberships(list);
      membershipsRef.current = list;
      const stored = preferred?.organizationId ?? localStorage.getItem(ORG_KEY);
      const orgId = list.find(m => m.organizationId === stored)?.organizationId ?? list[0]?.organizationId ?? null;
      setOrganizationId(orgId);
      if (orgId) localStorage.setItem(ORG_KEY, orgId);
      await loadHotels(orgId, preferred?.hotelId);
    } catch (e) {
      if (request === workspaceRequest.current) setError(e instanceof Error ? e.message : 'İşletme bilgileri yüklenemedi');
    } finally {
      if (request === workspaceRequest.current) setLoading(false);
    }
  }, [loadHotels]);

  const reload = useCallback(async (preferred?: { organizationId?: string; hotelId?: string }) => {
    setLoading(true);
    setError(null);
    await fetchAll(preferred);
  }, [fetchAll]);

  useEffect(() => {
    // Initial load: state starts as loading=true, so only the async result updates state.
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return fetchAll(); });
    return () => { cancelled = true; };
  }, [fetchAll]);

  // A pending application is decided elsewhere (admin): ask again on return to the tab and every minute, so
  // "Başvurunuz inceleniyor" goes once it is approved. Only the memberships, the selection and hotels stay.
  const pending = memberships.some(m => m.organizationStatus === 'PENDING');
  useEffect(() => {
    if (!pending) return;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      void partnerApi.myMemberships().then(res => {
        const list = (res.data ?? []).filter(m => m.status === 'ACTIVE');
        if (!membershipStatusChanged(membershipsRef.current, list)) return;
        membershipsRef.current = list;
        setMemberships(list);
      }, () => {});
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [pending]);

  // Ignored while a page has unsaved edits. The selects are also disabled in the UI, but a disabled
  // control can still be changed programmatically, so the guard lives here where the state does.
  const selectOrganization = useCallback((orgId: string) => {
    if (hasUnsavedChanges || loading || orgId === organizationId || !memberships.some(m => m.organizationId === orgId)) return;
    workspaceRequest.current++;
    localStorage.setItem(ORG_KEY, orgId);
    localStorage.removeItem(HOTEL_KEY);
    setOrganizationId(orgId);
    void loadHotels(orgId);
  }, [loadHotels, hasUnsavedChanges, loading, organizationId, memberships]);

  const selectHotel = useCallback((id: string) => {
    if (hasUnsavedChanges || !hotels.some(h => h.id === id)) return;
    localStorage.setItem(HOTEL_KEY, id);
    setHotelId(id);
  }, [hasUnsavedChanges, hotels]);

  const membership = memberships.find(m => m.organizationId === organizationId) ?? null;

  const value = useMemo<PartnerContextValue>(() => ({
    loading,
    error,
    memberships,
    organizationId,
    membership,
    hotels,
    hotelId,
    hotel: hotels.find(h => h.id === hotelId) ?? null,
    businessType: membership?.organizationBusinessType ?? null,
    selectOrganization,
    selectHotel,
    reload,
    hasUnsavedChanges,
    setHasUnsavedChanges,
    isCarRentalOrg: membership?.organizationBusinessType === 'CAR_RENTAL',
    isBusOrg: membership?.organizationBusinessType === 'BUS',
    isTourOrg: membership?.organizationBusinessType === 'TRAVEL_AGENCY',
  }), [loading, error, memberships, organizationId, hotels, hotelId, membership, selectOrganization, selectHotel, reload, hasUnsavedChanges]);

  return <PartnerContext.Provider value={value}>{children}</PartnerContext.Provider>;
}

export function usePartner() {
  const ctx = useContext(PartnerContext);
  if (!ctx) throw new Error('usePartner must be used within PartnerProvider');
  return ctx;
}