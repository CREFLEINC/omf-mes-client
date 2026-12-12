import { SHIPMENT_PROCESSING_PAGE_SIZE, type ShipmentProcessingCandidateFilters } from './queries';

export interface ShipmentProcessingFilterValues {
  shipDateFrom: string;
  shipDateTo: string;
  pickingCompleteOnly: boolean;
}

export interface ShipmentProcessingCandidateScreenState {
  appliedFilters: ShipmentProcessingFilterValues;
  page: number;
  pageSize?: number;
  selectedShipmentRequestId: number | null;
}

export type ShipmentProcessingCandidateSnapshot =
  | { kind: 'PENDING' }
  | { kind: 'FAILED' }
  | { kind: 'ABSENT' }
  | { kind: 'SETTLED'; candidateIds: readonly number[] };

export type ShipmentProcessingCandidateScreenAction =
  | { type: 'SEARCH'; filters: ShipmentProcessingFilterValues }
  | { type: 'RESET' }
  | { type: 'CHANGE_PAGE'; page: number }
  | { type: 'CHANGE_PAGE_SIZE'; pageSize: number }
  | { type: 'SELECT'; shipmentRequestId: number }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'CLEAR_MISSING_SELECTION'; snapshot: ShipmentProcessingCandidateSnapshot };

export const EMPTY_SHIPMENT_PROCESSING_FILTERS: ShipmentProcessingFilterValues = {
  shipDateFrom: '',
  shipDateTo: '',
  pickingCompleteOnly: true,
};

export const createShipmentProcessingCandidateScreenState =
  (): ShipmentProcessingCandidateScreenState => ({
    appliedFilters: { ...EMPTY_SHIPMENT_PROCESSING_FILTERS },
    page: 1,
    pageSize: SHIPMENT_PROCESSING_PAGE_SIZE,
    selectedShipmentRequestId: null,
  });

export const reduceShipmentProcessingCandidateScreen = (
  state: ShipmentProcessingCandidateScreenState,
  action: ShipmentProcessingCandidateScreenAction,
): ShipmentProcessingCandidateScreenState => {
  switch (action.type) {
    case 'SEARCH':
      return {
        appliedFilters: { ...action.filters },
        page: 1,
        pageSize: state.pageSize,
        selectedShipmentRequestId: null,
      };
    case 'RESET':
      return {
        appliedFilters: { ...EMPTY_SHIPMENT_PROCESSING_FILTERS },
        page: 1,
        pageSize: state.pageSize,
        selectedShipmentRequestId: null,
      };
    case 'CHANGE_PAGE':
      return { ...state, page: action.page, selectedShipmentRequestId: null };
    case 'CHANGE_PAGE_SIZE':
      return { ...state, pageSize: action.pageSize, page: 1, selectedShipmentRequestId: null };
    case 'SELECT':
      return { ...state, selectedShipmentRequestId: action.shipmentRequestId };
    case 'CLEAR_SELECTION':
      return state.selectedShipmentRequestId === null
        ? state
        : { ...state, selectedShipmentRequestId: null };
    case 'CLEAR_MISSING_SELECTION':
      if (
        action.snapshot.kind !== 'SETTLED' ||
        state.selectedShipmentRequestId === null ||
        action.snapshot.candidateIds.includes(state.selectedShipmentRequestId)
      ) {
        return state;
      }
      return { ...state, selectedShipmentRequestId: null };
  }
};

const optionalFilter = (value: string): string | null => (value === '' ? null : value);

export const toShipmentProcessingCandidateFilters = (
  state: ShipmentProcessingCandidateScreenState,
): ShipmentProcessingCandidateFilters => {
  const shipDateFrom = state.appliedFilters.shipDateFrom.trim();
  const shipDateTo = optionalFilter(state.appliedFilters.shipDateTo);
  const isValidRange = shipDateFrom === '' || shipDateTo === null || shipDateFrom <= shipDateTo;
  const canLoad = shipDateFrom !== '' && isValidRange;

  return {
    shipDateFrom: canLoad ? shipDateFrom : null,
    shipDateTo: canLoad ? shipDateTo : null,
    pickingCompleteOnly: state.appliedFilters.pickingCompleteOnly,
    page: state.page,
    size: state.pageSize,
  };
};
