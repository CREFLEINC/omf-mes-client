import {
  isCancelledError,
  type FetchQueryOptions,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';

export const fetchQueryPastCancel = async <
  TQueryFnData,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  queryClient: QueryClient,
  options: FetchQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): Promise<TData> => {
  try {
    return await queryClient.fetchQuery(options);
  } catch (error) {
    if (!isCancelledError(error)) throw error;

    return queryClient.fetchQuery(options);
  }
};
