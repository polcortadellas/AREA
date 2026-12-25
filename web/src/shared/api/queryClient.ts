import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { getGetMeQueryKey } from './generated/auth/auth';
import { ApiError } from './http';

export function createQueryClient() {
  // Forgetting the user on any 401 sends protected pages back to login.
  const onError = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      client.setQueryData(getGetMeQueryKey(), null);
    }
  };

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });
  return client;
}
