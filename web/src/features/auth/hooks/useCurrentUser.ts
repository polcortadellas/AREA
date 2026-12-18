import { queryOptions, useQuery } from '@tanstack/react-query';

import { getGetMeQueryKey, getMe } from '@/shared/api/generated/auth/auth';
import { ApiError } from '@/shared/api/http';

// The session cookie is HttpOnly, so asking /auth/me is the only way to know who is logged in.
export function currentUserQueryOptions() {
  return queryOptions({
    queryKey: getGetMeQueryKey(),
    queryFn: async ({ signal }) => {
      try {
        return await getMe({ signal });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
  });
}

export function useCurrentUser() {
  return useQuery(currentUserQueryOptions());
}
