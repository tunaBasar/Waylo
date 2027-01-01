import { api } from './api';
import type { MinDecision } from './tour-min-decisions';

export const minDecisionApi = {
  list: () => api.get<MinDecision[]>('/api/admin/tours/departures/min-decisions'),
};
