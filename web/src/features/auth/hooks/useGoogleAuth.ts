import { useMutation } from '@tanstack/react-query';

import {
  completeGoogleOidc,
  rememberPostLoginNext,
  startGoogleOidc,
} from '../lib/googleOidc';
import { goTo } from '../lib/redirect';

export function useGoogleAuthorize() {
  return useMutation({
    mutationFn: async (next: string | null) => {
      rememberPostLoginNext(next);
      return startGoogleOidc();
    },
    onSuccess: ({ url }) => {
      goTo(url);
    },
  });
}

export function useGoogleCallback() {
  return useMutation({
    mutationFn: completeGoogleOidc,
  });
}
