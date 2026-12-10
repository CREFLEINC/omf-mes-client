import {
  Button,
  Checkbox,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  SearchInput,
  Skeleton,
  Table,
  useToast,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { SaveErrorBanner } from '../../patterns/master';
import { plantIdQuery, useMasterDataPlant } from '../../patterns/master-data-plant';
import { PageNav } from '../../patterns/page-nav';
import {
  ListAddButton,
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import {
  EMPTY_FILTERS,
  LIST_PAGE_SIZES,
  readFilters,
  readSelected,
  toSearchParams,
  type ListPageSize,
} from './filters';
import { isDirty, splitRowErrors, toReplaceBody, type GridDraft } from './grid-draft';
import { LoadErrorBanner } from './load-error-banner';
import {
  codeSelectOptions,
  lookupNote,
  processLabelOf,
  usePlantOptions,
  useProcessOptions,
  useTerminalCodeNames,
} from './lookups';
import { PagedSelectField } from './paged-select-field';
import { ProcessSection } from './process-section';
import {
  useProcessesReplace,
  useEquipmentLabel,
  useEquipmentPages,
  useWarehouseCode,
  useWarehouseLabel,
  useWarehousePages,
  useTerminalDetail,
  useTerminalProcesses,
  useLocateTerminal,
  useTerminals,
  useNextTerminalCode,
  useTerminalActivate,
  useTerminalDeactivate,
  useTerminalUpdate,
  useTokenIssue,
} from './queries';
import { SelectField } from './select-field';
import {
  EMPTY_TERMINAL,
  hasTerminalErrors,
  POP_TYPE,
  equipmentNeedsProcess,
  processRequired,
  codeUsesWarehouse,
  terminalCodeRule,
  toTerminalDraft,
  toUpdateBody,
  validateTerminal,
  type TerminalDraft,
  type TerminalErrors,
} from './terminal-draft';
import { TerminalCreateWizard } from './terminal-create-wizard';
import { TerminalForm } from './terminal-form';
import { typeIcon } from './terminal-form';
import { TokenDialog } from './token-dialog';
import {
  formatMoment,
  statusTextOf,
  type SelectOption,
  type TerminalView,
  type TokenView,
} from './types';
import './layout.css';

const t = messages.terminalProcessMap;
const EMPTY_ROWS: TerminalView[] = [];
const EMPTY_GRID: GridDraft = [];

/** 폼이 무엇을 하고 있는가. 닫힘·등록·수정 셋뿐이다. */
type FormMode = 'closed' | 'create' | 'edit';

/**
 * W-CO-06 컨테이너 — 어느 단말에서 어느 공정의 무엇을 열어 둘 것인가.
 *
 * ⭐ **저장은 단말 단위 한 트랜잭션이다.** 화면이 보내는 것은 「이 단말의 구성 전체」이고,
 * **표에서 뺀 공정은 지워진다.** 공정을 하나씩 저장하는 경로가 없다 — 그래서 그 사실을
 * 표 옆에 적고, 잠금 토큰을 **기능 구성 조회**에서 받아 「내가 본 표 위에 적는다」를 지킨다.
 *
 * ⭐ **8플래그는 보안이 아니라 오조작 방지다.** 보안 경계는 단말 토큰 하나뿐이고, 실제
 * 게이팅은 서버의 거부가 맡는다.
 *
 * ⭐ **0건이 정상인 단말이 있다** — 창고 전용 단말은 공정 행이 없다. 여덟 플래그가 전부
 * 생산 축이기 때문이고, 빈 결과를 오류로 그리지 않는다.
 *
 * ⭐⭐ 등록 토큰은 QR 또는 복사로 기기에 전달한다. 기기가 명부 수신 뒤 서버에 등록을
 * 확인한 상태를 별도 표시한다. 재발급은 이전 토큰 세대를 끊는다.
 *
 * **조회 조건과 고른 단말은 주소가 소유한다** — 새로고침·공유가 같은 화면을 연다.
 */
export const TerminalProcessMapScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  const selectedId = readSelected(searchParams);

  const [search, setSearch] = useState(filters.q);
  const searchRef = useFitPlaceholderWidth(t.filters.searchPlaceholder);
  const [formMode, setFormMode] = useState<FormMode>('closed');
  const [terminalDraft, setTerminalDraft] = useState<TerminalDraft>(EMPTY_TERMINAL);
  const [terminalErrors, setTerminalErrors] = useState<TerminalErrors>({});
  /**
   * 수정 창에서 고친 사용 공정 — 고치기 전에는 `null` 이고 저장된 구성을 그대로 보인다.
   * 저장 뒤 구성이 다시 와도 고치던 표를 덮지 않는다(창을 열고 닫을 때만 비운다).
   */
  const [gridEdit, setGridEdit] = useState<GridDraft | null>(null);
  /** 수정 창의 「어디서든 사용 가능한 단말」(omf-all-around#402 · 사용자 지시 2026-12-09). */
  const [editAnyProcess, setEditAnyProcess] = useState(false);
  const processNoteId = useId();
  const [token, setToken] = useState<TokenView | null>(null);
  /* 저장 · 중지 결과는 오른쪽 아래 알림으로(사용자 지시 2026-11-20 · #333). */
  const toast = useToast();
  const notify = (description: string): void => {
    toast.show({ variant: 'success', description });
  };

  /* 사용자 역할 권한 관리와 같은 배치 — 위 조회 묶음 · 아래 목록 | 상세(좌우 · 상하 배치, 폭 · 높이 끌기, 목록 접기). */
  const { splitRef, aboveRef } = useFitToViewport();
  /*
   * 목록을 넓게 — 설치 설비 · 창고 이름까지 가로로 굴리지 않고 보이게. 단말 정보는 한 줄 한 정보라 좁아도 된다
   * (사용자 지시 2026-12-04). 기본 비율을 바꾸며 저장 열쇠를 v2 로 — 예전에 끌어 둔 비율이 덮지 않게.
   */
  const split = usePaneSplit('omf-mes:terminal-process-map:split:v2', 0.69);
  const layout = useSplitOrientation('omf-mes:terminal-process-map:split-orientation');
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    detail: split.detail,
    layout: layout.control,
  };
  /** 서버 오류의 `items[i]` 를 공정으로 되짚을 «보낸» 순서 */
  const sentProcessIds = useRef<number[]>([]);
  /** 서버가 짚은 뒤 사람이 고친 줄 — 고친 줄에 옛 오류를 남기지 않는다 */
  const [editedSinceSave, setEditedSinceSave] = useState<ReadonlySet<number>>(new Set());

  const plants = usePlantOptions();
  const processes = useProcessOptions();
  const codeNames = useTerminalCodeNames();

  /*
   * 단말 유형을 고르면 단말 코드를 `유형-일련번호` 로 채운다 — 고칠 수 있다(사용자 지시 2026-11-20 · #333).
   * 칸이 비었거나 앞서 채운 값 그대로일 때만 바꾼다 — 사용자가 고친 코드는 덮지 않는다.
   * 유형을 고르기 전에는 코드 칸이 잠겨 있다 — 위에서 채운 코드가 유형을 고를 때 바뀌지 않게 칸을 맨 끝에 둔다.
   * 창고를 고른 POP 은 `POP-창고코드-01`, 같은 창고에 또 있으면 끝 번호에 1을 더한다(사용자 지시 2026-12-09).
   * PDA 도 창고를 고르면 `PDA-창고코드-01`(사용자 지시 2026-12-10).
   */
  const [autoCode, setAutoCode] = useState<string | null>(null);
  const draftWarehouseCode = useWarehouseCode(
    formMode === 'create' && codeUsesWarehouse(terminalDraft.terminalTypeCode)
      ? terminalDraft.warehouse
      : '',
  );
  const codeRule = terminalCodeRule(terminalDraft.terminalTypeCode, draftWarehouseCode);
  const codeSuggestion = useNextTerminalCode(
    formMode === 'create' ? codeRule.prefix : '',
    codeRule.digits,
  );
  if (
    formMode === 'create' &&
    codeSuggestion !== null &&
    codeSuggestion !== autoCode &&
    (terminalDraft.terminalCode === '' || terminalDraft.terminalCode === autoCode)
  ) {
    setAutoCode(codeSuggestion);
    setTerminalDraft({ ...terminalDraft, terminalCode: codeSuggestion });
    setTerminalErrors(({ terminalCode: _filled, ...rest }) => rest);
  }

  const terminals = useTerminals(filters);
  const locateTerminal = useLocateTerminal();
  const listPaneRef = useRef<HTMLElement>(null);
  /** 단계 창에서 만든 단말 — 그 줄이 그려지면 보이게 스크롤하고 비운다(omf-all-around#438). */
  const [revealId, setRevealId] = useState<number | null>(null);
  const plant = useMasterDataPlant();
  /* 조회 줄 설비도 창고처럼 위 줄 사업부의 공장 것만. */
  const equipmentPlantId =
    plant.plantIds === null ? undefined : plantIdQuery(plant.plantId).plantId;
  const fetchEquipments = useEquipmentPages(equipmentPlantId);
  const equipmentFilterLabel = useEquipmentLabel(filters.equipment);
  const fetchWarehouses = useWarehousePages();
  const warehouseFilterLabel = useWarehouseLabel(filters.warehouse);
  const detail = useTerminalDetail(selectedId);
  const processRows = useTerminalProcesses(selectedId);

  const original = processRows.data ?? EMPTY_GRID;
  const grid = gridEdit ?? original;

  /*
   * 새 단말 줄이 그려지면 보이는 자리로 — 목록이 길면 고른 줄이 화면 밖에 있어 어느 줄이 골라졌는지 찾아야
   * 했다(omf-all-around#438). 지금 쪽에 없으면 `onClose` 가 그 쪽으로 옮긴 뒤 여기 다시 온다.
   */
  useEffect(() => {
    if (revealId === null || revealId !== selectedId) return;
    if (!(terminals.data?.items ?? []).some((row) => row.terminalId === revealId)) return;

    listPaneRef.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest' });
    setRevealId(null);
  }, [revealId, selectedId, terminals.data]);

  /** 단말 추가 창을 열 때마다 새로 — 지난 등록의 단계 · 표 · 오류를 들고 오지 않는다. */
  const [wizardKey, setWizardKey] = useState(0);

  /*
   * 단말 정보와 사용 공정은 서버에서 같은 잠금(단말 version_no)을 쓴다. 둘 다 고쳤으면 단말 정보를 먼저
   * 보내고, 구성 조회가 새 잠금 토큰을 받아 온 뒤 공정을 보낸다 — 한꺼번에 보내면 뒤의 것이 막힌다.
   */
  /** 단말 정보 저장 뒤 보낼 공정 줄 — 보낼 것이 없으면 `null`. */
  const rowsToSave = useRef<GridDraft | null>(null);
  /** 단말 정보를 보낸 때의 구성 조회 시각 — 이보다 새 조회가 와야 공정을 보낸다. */
  const processesReadAt = useRef(0);
  const [awaitingLock, setAwaitingLock] = useState(false);

  const closeEdit = (): void => {
    setFormMode('closed');
    setGridEdit(null);
    rowsToSave.current = null;
    setAwaitingLock(false);
  };

  const update = useTerminalUpdate(selectedId, () => {
    if (rowsToSave.current !== null) {
      setAwaitingLock(true);
      return;
    }
    closeEdit();
    notify(t.terminal.saved);
  });

  /*
   * 사용 중지 · 재개 — 운영 상태(가동 · 중지)와 다른 축이다. 끄면 그 기기의 토큰이 막히고 다시 켜면 풀린다
   * (계약 Terminal.statusCode 설명 · 사용자 결정 2026-11-24). 수정 창 본문 맨 아래에 둔다.
   */
  const [isDeactivating, setDeactivating] = useState(false);
  const activate = useTerminalActivate(selectedId, () => {
    closeEdit();
    notify(t.terminal.activated);
  });
  const deactivate = useTerminalDeactivate(selectedId, () => {
    setDeactivating(false);
    notify(t.terminal.deactivated);
  });

  const replace = useProcessesReplace(selectedId, () => {
    closeEdit();
    notify(t.terminal.saved);
  });

  const sendProcesses = (rows: GridDraft): void => {
    rowsToSave.current = null;
    sentProcessIds.current = rows.map((row) => row.processId);
    setEditedSinceSave(new Set());
    replace.write(toReplaceBody(rows));
  };

  /* 단말 정보 저장 뒤 — 구성 조회가 새로 오면 공정을 보낸다. 조회가 실패하면 멈추고 창에 띠를 보인다. */
  useEffect(() => {
    if (!awaitingLock || processRows.isFetching) return;
    if (processRows.dataUpdatedAt > processesReadAt.current) {
      setAwaitingLock(false);
      if (rowsToSave.current !== null) sendProcesses(rowsToSave.current);
      return;
    }
    if (processRows.errorUpdatedAt > processesReadAt.current) setAwaitingLock(false);
  });

  const issueToken = useTokenIssue(selectedId, (issued) => {
    setToken(issued);
  });

  const rows = terminals.data?.items ?? EMPTY_ROWS;
  const selected = detail.data ?? null;
  /*
   * 상세 표의 공장 · 창고 — 단말 응답에는 공장 번호와 창고 이름만 있다. 공장은 이미 받은 공장 목록에서,
   * 창고는 창고 단건 조회로 「코드 이름」을 채운다(omf-all-around#431). 못 받으면 단말 응답 값 그대로.
   */
  const selectedPlantLabel =
    selected === null
      ? ''
      : (plants.entries.find((entry) => entry.value === String(selected.plantId))?.label ??
        String(selected.plantId));
  const selectedWarehouseLabel = useWarehouseLabel(
    selected?.warehouseId == null ? '' : String(selected.warehouseId),
  );

  const apply = (next: Partial<typeof filters>, keepSelection: boolean): void => {
    /* 조건이 바뀌면 첫 쪽으로 돌아간다 — 3쪽을 보던 채로 조건만 좁히면 빈 쪽이 나온다. */
    const merged = { ...filters, ...next, page: next.page ?? 1 };

    setSearchParams(toSearchParams(merged, keepSelection ? selectedId : null));
  };

  const selectTerminal = (terminalId: number | null): void => {
    setSearchParams(toSearchParams(filters, terminalId));
    closeEdit();
    update.reset();
    replace.reset();
    issueToken.reset();
  };

  const openCreate = (): void => {
    setTerminalDraft(EMPTY_TERMINAL);
    setAutoCode(null);
    setTerminalErrors({});
    setFormMode('create');
    setWizardKey((key) => key + 1);
    update.reset();
  };

  const openEdit = (): void => {
    if (selected === null) return;

    setTerminalDraft(toTerminalDraft(selected));
    setTerminalErrors({});
    setGridEdit(null);
    setEditAnyProcess(selected.isAnyProcess);
    rowsToSave.current = null;
    setFormMode('edit');
    update.reset();
    replace.reset();
  };

  /** 칸을 검사해 오류를 건다 — 넘어가도 되면 `true`. */
  const checkTerminal = (): boolean => {
    const errors = validateTerminal(terminalDraft, formMode === 'create');

    setTerminalErrors(errors);

    return !hasTerminalErrors(errors);
  };

  /*
   * [저장] 하나로 단말 정보 · 어디서든 사용 · 사용 공정을 함께 저장한다(사용자 지시 2026-12-09).
   * 바뀐 것만 보낸다 — 공정만 고쳤으면 공정만, 둘 다 고쳤으면 단말 정보 → 공정 차례로.
   */
  /** 설비를 고른 POP 은 사용 공정을 다 빼고 저장하지 않는다(omf-all-around#490) — 구성을 받은 뒤에만 센다. */
  const editNeedsProcess =
    selected !== null &&
    selected.terminalTypeCode === POP_TYPE &&
    processRows.isSuccess &&
    processRequired(terminalDraft, editAnyProcess, grid.length);

  const submitEdit = (): void => {
    if (selected === null || editNeedsProcess || !checkTerminal()) return;

    const isPop = selected.terminalTypeCode === POP_TYPE;
    const body = toUpdateBody(terminalDraft);
    const anyProcessChanged = isPop && editAnyProcess !== selected.isAnyProcess;
    const infoChanged =
      anyProcessChanged ||
      JSON.stringify(body) !== JSON.stringify(toUpdateBody(toTerminalDraft(selected)));
    const sendsProcesses = isPop && !editAnyProcess && isDirty(grid, original);

    if (!infoChanged && sendsProcesses) {
      sendProcesses(grid);
      return;
    }

    rowsToSave.current = sendsProcesses ? grid : null;
    processesReadAt.current = processRows.dataUpdatedAt;
    update.write(anyProcessChanged ? { ...body, isAnyProcess: editAnyProcess } : body);
  };

  const changeDraft = (patch: Partial<TerminalDraft>): void => {
    setTerminalDraft((prev) => ({ ...prev, ...patch }));
    /* 고친 칸의 「비었다」 오류는 바로 지운다 — 다 채웠는데 빨간 문구가 남지 않게(#333). */
    setTerminalErrors((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => !(key in patch))),
    );
  };

  /*
   * 운영 상태 — 등록을 확인하기 전에는 가동으로 보이지 않게 한다(statusTextOf).
   * 미등록은 「등록」 열이 이미 말하므로 여기서는 같은 말을 되풀이하지 않고 비워 둔다.
   */
  const operatingStatusOf = (terminal: TerminalView): string => {
    const text = statusTextOf(terminal, {
      unregistered: t.list.notAvailable,
      unknown: t.list.registrationUnknown,
    });

    return terminal.registrationStatusCode === 'REGISTERED' ? codeNames.status(text) : text;
  };

  /* 등록 · 사용 값은 Y · N 으로(사용자 지시 2026-12-04). N 칩은 빨강(2026-12-06). 등록을 아직 확인하지 못했으면 「확인 전」. */
  const registrationText = (terminal: TerminalView): string =>
    terminal.registrationStatusCode === 'REGISTERED'
      ? t.list.yes
      : terminal.registrationStatusCode === 'UNREGISTERED'
        ? t.list.no
        : t.list.registrationUnknown;

  const registrationChip = (terminal: TerminalView) => (
    <Chip
      size="sm"
      status={
        terminal.registrationStatusCode === 'REGISTERED'
          ? 'success'
          : terminal.registrationStatusCode === 'UNREGISTERED'
            ? 'error'
            : 'idle'
      }
    >
      {registrationText(terminal)}
    </Chip>
  );

  /*
   * 고른 줄을 다시 누르면 선택이 풀린다(사용자 역할 권한 관리 목록과 같다 · #333).
   * 저장하지 않은 기능 구성이 있으면 먼저 묻는다 — 다른 단말로 옮기면 그 구성이 사라진다.
   */
  const pickTerminal = (terminalId: number): void => {
    selectTerminal(terminalId === selectedId ? null : terminalId);
  };

  /* 유형 열을 맨 앞에(사용자 지시 2026-12-09). */
  const baseColumns: Column<TerminalView>[] = [
    {
      key: 'type',
      align: 'center',
      header: t.list.type,
      width: '88px',
      /* 단말 추가 창 유형 카드와 같은 아이콘을 글자 앞에 — 유형이 한눈에 갈린다(사용자 지시 2026-12-09). */
      render: (row) => (
        <span className="terminal-map-type-cell">
          <Icon name={typeIcon(row.terminalTypeCode)} size={18} aria-hidden />
          {codeNames.type(row.terminalTypeCode)}
        </span>
      ),
    },
    {
      key: 'code',
      header: t.list.code,
      width: '152px',
      /* 링크처럼 보이지 않는다 — 줄 아무 곳이나 눌러 고른다. 이 단추는 키보드·화면 낭독기의 자리다. */
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.terminalId === selectedId ? 'true' : undefined}
          onClick={() => {
            pickTerminal(row.terminalId);
          }}
        >
          {row.terminalCode}
        </button>
      ),
    },
    {
      key: 'active',
      align: 'center',
      header: t.list.activeHeader,
      width: '60px',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.isActive ? 'success' : 'error'}>
          {row.isActive ? t.list.yes : t.list.no}
        </Chip>
      ),
    },
    {
      key: 'registration',
      align: 'center',
      header: t.list.registration,
      width: '60px',
      render: (row) => registrationChip(row),
    },
    {
      key: 'equipment',
      header: t.list.equipment,
      width: '216px',
      render: (row) => row.equipmentLabel ?? t.list.notAvailable,
    },
    {
      key: 'warehouse',
      header: t.list.warehouse,
      width: '260px',
      /* 창고를 정하지 않았으면 유형과 관계없이 설치 설비 칸처럼 「—」(사용자 지시 2026-11-24). */
      render: (row) => row.warehouseName ?? t.list.notAvailable,
    },
  ];
  /*
   * 열 순서 · 폭은 사용자가 바꾸고 브라우저에 남는다(사용자 역할 권한 관리 목록과 같다).
   * 글자 열(코드 · 설비 · 창고)은 왼쪽 정렬에 넓게, 라벨 열은 라벨 폭만(사용자 지시 2026-11-24).
   * 폭은 지금 자료(MOBILE-002-WH31 · 설비 이름 · 베트남어 창고 이름)가 13px 글자로 잘리지 않는 만큼, 라벨 열은 Y · N 폭만
   * (사용자 지시 2026-12-04) — 목록 구획이 좁으면 표가 가로로 구른다.
   * 폭 기본값을 바꾸며 저장 열쇠를 v3 으로 — 예전에 끌어 둔 폭이 새 기본값을 덮지 않게.
   * 순서 열쇠도 유형 열을 맨 앞으로 옮기며 v2 로 — 예전에 끌어 둔 순서가 새 기본 순서를 덮지 않게.
   */
  const ordered = useColumnOrder('omf-mes:terminal-process-map:columns:order:v2', baseColumns);
  const resizable = useColumnWidths('omf-mes:terminal-process-map:columns:v4', ordered);
  const fit = useFitColumns(resizable.columns);

  const serverRowErrors = splitRowErrors(replace.error, sentProcessIds.current);
  const rowErrors = new Map(
    [...serverRowErrors.rows].filter(([processId]) => !editedSinceSave.has(processId)),
  );
  /** 수정 창이 저장하는 중 — 단말 정보 · 잠금 토큰 기다림 · 공정 어느 쪽이든. */
  const isEditSaving = update.isSaving || replace.isSaving || awaitingLock;

  /** 조회 실패 → 로딩 → 표 순서로 하나만 낸다. 실패했는데 빈 표를 함께 보이면 안 된다. */
  const listSlot = (): ReactNode => {
    if (terminals.isError) {
      return (
        <LoadErrorBanner
          error={terminals.error}
          onRetry={() => {
            void terminals.refetch();
          }}
        />
      );
    }

    if (terminals.isPending) return <Skeleton variant="rect" height="12rem" />;

    return (
      /* 줄 아무 곳이나 눌러도 고른다 — DS 표에 줄 클릭이 없어 눌린 줄의 단추로 넘긴다. */
      <div
        ref={fit.ref}
        className="users-roles-list inspection-queue-table terminal-map-list"
        style={resizable.style}
        onClick={(event) => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (target.closest('button, a, input, select, textarea') !== null) return;
          target
            .closest('tbody tr')
            ?.querySelector<HTMLButtonElement>('.users-roles-row-pick')
            ?.click();
        }}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={rows}
          getRowId={(row) => String(row.terminalId)}
          empty={<EmptyState size="sm" live title={t.list.emptyTitle} description={t.list.empty} />}
        />
      </div>
    );
  };

  /** 오른쪽 한 카드 — 단말 정보 위, 공정별 기능 구성 아래(사용자 결정 2026-11-20 · #333). */
  const renderSettings = (): ReactNode => {
    if (selectedId === null) {
      return (
        <EmptyState
          size="sm"
          className="users-roles-pick-empty"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="tablet_android" size={20} />
            </span>
          }
          title={
            terminals.data !== undefined && rows.length === 0
              ? t.grid.noTerminalTitle
              : t.grid.selectTerminalTitle
          }
          description={t.grid.selectTerminal}
        />
      );
    }

    if (detail.isError) {
      return (
        <LoadErrorBanner
          error={detail.error}
          onRetry={() => {
            void detail.refetch();
          }}
        />
      );
    }

    if (selected === null) return <Skeleton variant="rect" height="12rem" />;

    /* 단말 정보 표의 사용 공정 — 어디서든 사용이면 「전체 공정」, 아니면 「코드 · 이름」을 쉼표로(사용자 지시 2026-12-09). */
    const processesText = selected.isAnyProcess
      ? t.terminal.allProcesses
      : processRows.isError
        ? t.grid.loadFailed
        : processRows.isPending
          ? ''
          : original.length === 0
            ? t.list.notAvailable
            : original.map((row) => processLabelOf(processes.entries, row)).join(', ');

    return (
      <>
        <section className="terminal-map-settings-block" aria-label={t.panes.terminal}>
          {/* 제목 줄 오른쪽 위에 단말 조작 단추(사용자 지시 2026-11-20 · #333). */}
          <div className="terminal-map-settings-head">
            <h3 className="terminal-map-settings-title">{t.panes.terminal}</h3>
            <div className="terminal-map-info-actions">
              {/* 사용 중지 · 재개는 [단말 수정] 창 본문 맨 아래에(사용자 지시 2026-11-24). */}
              <Button
                variant="outlined"
                size="sm"
                leadingIcon={<Icon name="edit" size={18} aria-hidden />}
                onClick={openEdit}
              >
                {t.terminal.edit}
              </Button>
              <Button
                size="sm"
                leadingIcon={<Icon name="key" size={18} aria-hidden />}
                disabled={issueToken.isSaving}
                onClick={() => {
                  issueToken.write({});
                }}
              >
                {t.token.issue}
              </Button>
            </div>
          </div>
          <SaveErrorBanner error={issueToken.error} />
          <SaveErrorBanner error={deactivate.error} />
          <SaveErrorBanner error={activate.error} />
          {/*
           * 단말 정보 표 — 항목 | 값 두 칸, 한 줄에 정보 하나(사용자 지시 2026-12-04).
           * 코드 / 유형 / 운영 상태 / 등록 / 등록 일시 / 공장 / 설치 설비 / 창고.
           * 공장은 설계 「기본 정보」에 있다(omf-all-around#431).
           */}
          <table className="terminal-map-info-table">
            <tbody>
              <tr>
                <th scope="row">{t.terminal.code}</th>
                <td className="terminal-map-info-key">{selected.terminalCode}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.type}</th>
                <td>{codeNames.type(selected.terminalTypeCode)}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.status}</th>
                <td>{operatingStatusOf(selected)}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.registration}</th>
                {/* 표 안에서는 라벨 없이 글자로 — 다른 칸과 같게(사용자 지시 2026-11-24). */}
                <td>{registrationText(selected)}</td>
              </tr>
              <tr>
                {/* 등록과 등록 일시를 나눈다(사용자 지시 2026-11-20 · #333). */}
                <th scope="row">{t.terminal.registeredAt}</th>
                <td>
                  {selected.registrationConfirmedAt === null
                    ? t.list.notAvailable
                    : formatMoment(selected.registrationConfirmedAt)}
                </td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.plant}</th>
                <td>{selectedPlantLabel}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.equipment}</th>
                <td>{selected.equipmentLabel ?? t.terminal.unassigned}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.warehouse}</th>
                <td>
                  {selected.warehouseId === null
                    ? t.list.notAvailable
                    : selectedWarehouseLabel !== ''
                      ? selectedWarehouseLabel
                      : (selected.warehouseName ?? t.list.notAvailable)}
                </td>
              </tr>
              {/* 사용 공정은 POP 만 — 고치는 곳은 [단말 수정] 창(사용자 지시 2026-12-09). */}
              {selected.terminalTypeCode === POP_TYPE && (
                <tr>
                  <th scope="row">{t.panes.grid}</th>
                  <td>{processesText}</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      </>
    );
  };

  return (
    <>
      {/*
       * 사용자 역할 권한 관리와 같은 틀(omf-all-around#333) — 위 조회 묶음, 아래 목록 | 고른 단말의 한 카드.
       * 머리글(경로 · 화면 이름)은 두지 않는다 — 사이드바가 위치를 말한다.
       */}
      <div className="users-roles-workspace">
        {/* 조건 칸 바탕은 품목 · BOM 조회 묶음과 같은 공용 규칙(filter-field-surface · 사용자 지시 2026-11-24). */}
        <section
          ref={aboveRef}
          className="pane users-roles-search filter-field-surface"
          aria-label={t.panes.search}
        >
          <div className="filter-bar users-roles-filter-row">
            {/* 단말 유형 · 설치 설비 · 창고 · 단말 코드 검색 순(사용자 지시 2026-11-20 · #333). 고르는 즉시 적용한다. */}
            <SelectField
              label={t.filters.type}
              options={[
                { value: '', label: t.filters.all },
                ...codeSelectOptions(codeNames.typeLookup, filters.type),
              ]}
              value={filters.type}
              placeholder={t.filters.all}
              className="terminal-map-filter-field"
              onChange={(type) => {
                apply({ type }, true);
              }}
            />
            <div className="terminal-map-filter-field">
              <PagedSelectField
                label={t.filters.equipment}
                emptyLabel={t.filters.all}
                value={filters.equipment}
                valueLabel={equipmentFilterLabel}
                queryKey={['terminal-process-map', 'equipment-filter', equipmentPlantId]}
                fetchPage={fetchEquipments}
                onChange={(equipment) => {
                  apply({ equipment }, true);
                }}
              />
            </div>
            <div className="terminal-map-filter-field">
              <PagedSelectField
                label={t.filters.warehouse}
                emptyLabel={t.filters.all}
                value={filters.warehouse}
                valueLabel={warehouseFilterLabel}
                queryKey={['terminal-process-map', 'warehouse-filter', plant.plantId]}
                fetchPage={fetchWarehouses}
                onChange={(warehouse) => {
                  apply({ warehouse }, true);
                }}
              />
            </div>
            <SearchInput
              containerClassName={`users-roles-search-input ${FIT_PLACEHOLDER_CLASS}`}
              label={t.filters.search}
              value={search}
              placeholder={t.filters.searchPlaceholder}
              ref={searchRef}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              onSearch={(value) => {
                apply({ q: value }, true);
              }}
              clearLabel={messages.common.clear}
            />
            {/* 해제 축이라 누르는 즉시 적용한다. */}
            <div className="field-cell field-cell-unlabeled">
              <Checkbox
                checked={filters.includeInactive}
                onChange={(event) => {
                  const includeInactive = event.target.checked;
                  apply({ includeInactive }, true);
                }}
              >
                {t.filters.includeInactive}
              </Checkbox>
            </div>
            {/* 조회와 초기화는 짝이라 함께 둔다. 초기화는 조건이 처음 값과 다를 때만 보인다 — 쪽 · 쪽 크기는 조건이 아니다(#358). */}
            <div className="filter-actions field-cell-unlabeled">
              <Button
                onClick={() => {
                  apply({ q: search }, true);
                }}
              >
                {t.filters.apply}
              </Button>
              {hasChangedFilters(
                { ...EMPTY_FILTERS, page: filters.page, size: filters.size },
                { ...filters, q: search },
                filters,
              ) && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setSearch('');
                    setSearchParams(
                      toSearchParams({ ...EMPTY_FILTERS, size: filters.size }, selectedId),
                    );
                  }}
                >
                  {t.filters.clear}
                </Button>
              )}
            </div>
          </div>
        </section>

        <div
          ref={splitRef}
          className={`po-board-split inspection-split users-roles-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
          style={{ ...split.style, ...layout.style }}
          data-left-collapsed={split.collapsed ? 'true' : undefined}
        >
          <section
            ref={listPaneRef}
            className="pane users-roles-list-pane"
            aria-label={t.panes.list}
          >
            <PaneListHead
              title={t.panes.list}
              collapse={{ ...listCollapse, count: terminals.data?.page.total }}
              action={<ListAddButton label={t.terminal.addTarget} onClick={openCreate} />}
            />
            <div className="users-roles-list-body">{listSlot()}</div>
            {terminals.data !== undefined && (
              <PageNav<ListPageSize>
                meta={terminals.data.page}
                sizes={LIST_PAGE_SIZES}
                buttonSize="md"
                onChangePage={(page) => {
                  apply({ page }, true);
                }}
                onChangeSize={(size) => {
                  apply({ size }, true);
                }}
              />
            )}
          </section>

          <PaneSplitter
            label={messages.common.inspectionHub.splitter}
            ratio={split.ratio}
            onChange={split.commit}
            onReset={split.reset}
            collapse={{ ...listCollapse, count: terminals.data?.page.total }}
          />
          {layout.orientation === 'column' && (
            <PaneHeightSplitter
              label={messages.common.inspectionHub.heightSplitter}
              height={layout.listHeight}
              onChange={layout.changeListHeight}
              onReset={layout.resetListHeight}
              collapse={listCollapse}
            />
          )}

          <section
            className="pane users-roles-settings terminal-map-settings"
            aria-label={t.panes.settings}
          >
            {renderSettings()}
          </section>
        </div>
      </div>

      {/*
       * 단말 추가는 단계 창(단말 정보 → 공정 기능(POP만) → 기기 연결 · 사용자 결정 2026-11-24).
       * 닫히면 이 창에서 만든 단말을 고른다 — 오른쪽에서 이어 고칠 수 있다.
       */}
      <TerminalCreateWizard
        key={wizardKey}
        open={formMode === 'create'}
        draft={terminalDraft}
        errors={terminalErrors}
        codeIsAuto={autoCode !== null && terminalDraft.terminalCode === autoCode}
        plants={plants}
        processes={processes}
        codeNames={codeNames}
        onChange={changeDraft}
        validate={checkTerminal}
        onClose={(createdId, finished) => {
          setFormMode('closed');
          if (createdId === null) return;
          /* 다 마쳤으면 창이 이미 알렸다 — 알림은 한 자리에 하나. */
          if (!finished) notify(t.terminal.registered);
          selectTerminal(createdId);
          setRevealId(createdId);
          /* 코드 순 목록이라 지금 쪽에 없을 수 있다 — 그 쪽으로 옮긴다. 조건에 안 들면 그대로 둔다. */
          if (!rows.some((row) => row.terminalId === createdId)) {
            void locateTerminal(filters, createdId)
              .then((page) => {
                if (page === null) {
                  setRevealId(null);
                  return;
                }
                setSearchParams(toSearchParams({ ...filters, page }, createdId));
              })
              .catch(() => {
                setRevealId(null);
              });
          }
        }}
      />

      {/* 단말 수정은 팝업 하나(사용자 · 역할 수정과 같다 · #333). 고르던 단말과 기능 구성은 그대로 남는다. */}
      <Dialog
        open={formMode === 'edit'}
        size="lg"
        title={t.terminal.edit}
        className="dialog-icon-edit terminal-map-form-dialog"
        closeOnBackdropClick={false}
        /* 닫기는 [취소] 하나(사용자 지시 2026-11-20 · #333). */
        showCloseButton={false}
        onClose={closeEdit}
        footer={
          <>
            {isEditSaving && (
              <p className="field-note form-actions-secondary">{t.terminal.saving}</p>
            )}
            <Button variant="outlined" disabled={isEditSaving} onClick={closeEdit}>
              {t.terminal.cancel}
            </Button>
            <Button
              disabled={isEditSaving || editNeedsProcess}
              aria-describedby={editNeedsProcess ? processNoteId : undefined}
              onClick={submitEdit}
            >
              {t.terminal.save}
            </Button>
          </>
        }
      >
        {/* 창 폭은 좌우 가장자리 손잡이로(IQC 결과 입력 창과 같은 손잡이 · 사용자 지시 2026-12-09). */}
        <DialogWidthGrip
          label={t.terminal.widthGrip}
          storageKey="omf-mes:terminal-edit-dialog:width"
          minWidth={560}
        />
        <TerminalForm
          draft={terminalDraft}
          errors={terminalErrors}
          isNew={false}
          saveError={update.error}
          fieldErrors={update.fieldErrors}
          plants={plants}
          codeNames={codeNames}
          onChange={changeDraft}
          processRequired={editNeedsProcess}
          processNoteId={processNoteId}
        />
        {/*
         * 사용 공정 — POP 만, 단말 상세에서 옮겨 왔다(사용자 지시 2026-12-09). [저장] 하나가 함께 저장한다.
         * 창고에서 쓰는 단말(PDA 등)은 공정이 뜻이 없다(사용자 지시 2026-11-24).
         */}
        {selected !== null && selected.terminalTypeCode === POP_TYPE && (
          <>
            <SaveErrorBanner error={serverRowErrors.rest} />
            <ProcessSection
              anyProcess={editAnyProcess}
              onAnyProcessChange={setEditAnyProcess}
              grid={grid}
              onGridChange={setGridEdit}
              processes={processes}
              rowErrors={rowErrors}
              disabled={isEditSaving}
              required={equipmentNeedsProcess(terminalDraft) && !editAnyProcess}
              load={{
                isPending: processRows.isPending,
                error: processRows.isError ? processRows.error : null,
                onRetry: () => {
                  void processRows.refetch();
                },
              }}
            />
          </>
        )}
        {/* 사용 중지 · 재개 — 칸들과 구분선으로 가른 본문 맨 아래(사용자 지시 2026-11-24). */}
        {selected !== null && (
          <div className="terminal-map-edit-danger">
            {selected.isActive ? (
              <Button
                variant="outlined"
                leadingIcon={<Icon name="block" size={18} aria-hidden />}
                disabled={isEditSaving || deactivate.isSaving}
                onClick={() => {
                  closeEdit();
                  setDeactivating(true);
                }}
              >
                {t.terminal.deactivateAction}
              </Button>
            ) : (
              <Button
                variant="outlined"
                leadingIcon={<Icon name="restart_alt" size={18} aria-hidden />}
                loading={activate.isSaving}
                disabled={isEditSaving || activate.isSaving}
                onClick={() => {
                  activate.write({});
                }}
              >
                {t.terminal.activate}
              </Button>
            )}
          </div>
        )}
      </Dialog>

      <TokenDialog
        token={token}
        terminalCode={selected?.terminalCode ?? ''}
        onClose={() => {
          setToken(null);
        }}
      />

      {/* 사용 중지 확인 — 사용자 · 역할 사용 중지 창과 같은 모양(대상 · 질문 · 경고 · #333). */}
      <Dialog
        className="dialog-icon-block"
        open={isDeactivating}
        size="md"
        onClose={() => {
          setDeactivating(false);
        }}
        title={t.terminal.deactivateTitle}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          <>
            <Button
              variant="outlined"
              disabled={deactivate.isSaving}
              onClick={() => {
                setDeactivating(false);
              }}
            >
              {t.terminal.cancel}
            </Button>
            <Button
              loading={deactivate.isSaving}
              disabled={deactivate.isSaving}
              onClick={() => {
                deactivate.write({});
              }}
            >
              {t.terminal.deactivateConfirm}
            </Button>
          </>
        }
      >
        <div className="users-roles-worker-dialog">
          {selected !== null && (
            <div className="users-roles-worker-block">
              <span className="users-roles-worker-block-caption">
                {t.terminal.deactivateCaption}
              </span>
              <strong>{selected.terminalCode}</strong>
              <span>{t.terminal.deactivateMeta(codeNames.type(selected.terminalTypeCode))}</span>
            </div>
          )}
          <p>{t.terminal.deactivateQuestion}</p>
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
            <Icon name="warning" size={16} aria-hidden />
            {t.terminal.deactivateLead}
          </p>
        </div>
      </Dialog>
    </>
  );
};
