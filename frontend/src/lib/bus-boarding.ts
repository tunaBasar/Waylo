/** BUS-BOARDING-CONTRACT.md 5: the boarding endpoints of bus-service. */
import { api } from './api';
import type { BoardingList, BoardingRow, BoardingState, BoardingTrip } from './bus-boarding-rules';

const P = (orgId: string) => `/api/bus-partner/organizations/${encodeURIComponent(orgId)}`;

export const boardingApi = {
  trips: (orgId: string) => api.get<BoardingTrip[]>(`${P(orgId)}/boarding/trips`),
  list: (orgId: string, tripId: string) => api.get<BoardingList>(`${P(orgId)}/trips/${encodeURIComponent(tripId)}/boarding`),
  ticket: (orgId: string, ticketId: string, boarded: boolean) =>
    api.put<BoardingRow>(`${P(orgId)}/tickets/${encodeURIComponent(ticketId)}/boarding`, { boarded }),
  /** V14: one row with a state; company-sold seats go to the seat block. */
  state: (orgId: string, row: { ticketId: string; companySale?: boolean }, state: BoardingState) =>
    api.put<BoardingRow>(`${P(orgId)}/${row.companySale ? 'seat-blocks' : 'tickets'}/${encodeURIComponent(row.ticketId)}/boarding`, { state }),
  booking: (orgId: string, bookingId: string, boarded: boolean) =>
    api.put<BoardingRow[]>(`${P(orgId)}/bookings/${encodeURIComponent(bookingId)}/boarding`, { boarded }),
};
