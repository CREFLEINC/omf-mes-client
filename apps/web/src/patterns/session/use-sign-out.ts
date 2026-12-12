import { useToast } from '@crefle/web-ui';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../api-context';
import { runRequest } from '../request';

import { forgetOtherQueries, useSession } from './session-context';

const t = messages.session;

export interface SignOutAction {
  signOut: () => void;
  isSigningOut: boolean;
}

export const useSignOut = (): SignOutAction => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const { signOut: forgetSession } = useSession();
  const toast = useToast();

  const mutation = useMutation({
    mutationFn: (idempotencyKey: string): Promise<void> =>
      runRequest(() =>
        client.DELETE('/app/sessions/current', {
          params: { header: { 'Idempotency-Key': idempotencyKey } },
        }),
      ),
    onSuccess: () => {
      forgetOtherQueries(queryClient);
      forgetSession();
    },
    onError: () => {
      toast.show({
        variant: 'error',
        title: t.signOutFailure.title,
        description: t.signOutFailure.body,
      });
    },
  });

  return {
    signOut: () => {
      if (mutation.isPending) return;

      mutation.mutate(createIdempotencyKey());
    },
    isSigningOut: mutation.isPending,
  };
};
