import { useQueryClient } from '@tanstack/react-query';
import type { Policy } from '../../api';
import { qk, usePolicy, useUpdatePolicy } from '../../state/queries';

/**
 * Apply a change to the latest cached policy and PUT the whole thing.
 * Builds on the optimistic cache so quick successive edits compose.
 */
export function usePolicyEditor(childId: string) {
  const qc = useQueryClient();
  const query = usePolicy(childId);
  const mutation = useUpdatePolicy(childId);
  const save = (change: (p: Policy) => Policy) => {
    const cur = qc.getQueryData<Policy>(qk.policy(childId));
    if (!cur) return Promise.resolve(undefined);
    return mutation.mutateAsync(change(cur)).catch(() => undefined);
  };
  return { policy: query.data, query, save, saving: mutation.isPending };
}
