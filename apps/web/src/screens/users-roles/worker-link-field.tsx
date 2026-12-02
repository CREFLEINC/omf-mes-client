import { Button, Chip, Dialog, Icon, TextField, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { sessionKeys } from '../../patterns/session';
import { FieldLabel } from './field-label';
import { describeLoadError, LoadErrorBanner } from './load-error-banner';

type AppUserWorker = components['schemas']['AppUserWorker'];

const t = messages.usersRoles.workerLink;

export const workerLinkKey = (appUserId: number) =>
  ['users-roles-users', 'worker', appUserId] as const;

const workerDetailKey = (workerId: number) =>
  ['users-roles-users', 'worker-detail', workerId] as const;

/** 서버가 연결 거부를 싣는 칸(`PUT /app/users/{id}/worker` · 400 `workerId`) — 입력칸 아래에 낸다. */
const WORKER_FIELD = 'workerId';

type PickMode = 'connect' | 'change';

type ApiClient = ReturnType<typeof useApiClient>['client'];

/**
 * 사번 → 연결할 수 있는 재직 작업자. 연결 모달과 사용자 추가 팝업이 같이 쓴다(사용자 지시 2026-11-20 · #333).
 * 못 찾았거나 다른 계정에 연결됐으면 입력칸 아래에 낼 문장을 돌려준다. `appUserId` 가 없으면(등록 전) 연결된 작업자는 모두 막는다.
 */
export const findLinkableWorker = async (
  client: ApiClient,
  workerNo: string,
  appUserId: number | null,
): Promise<{ workerId: number } | { error: string }> => {
  try {
    const response = await runRequest(() =>
      client.GET('/mdm/workers', {
        params: { query: { workerNo, includeInactive: false, page: 1, size: 2 } },
      }),
    );
    const found = response.items.find((worker) => worker.workerNo === workerNo);
    if (found === undefined) return { error: t.noActiveWorker };
    if (found.appUserId != null && found.appUserId !== appUserId)
      return { error: t.linkedElsewhere };
    return { workerId: found.workerId };
  } catch (error) {
    // 사번 조회 자체가 실패했다(통신·서버 오류) — 조용히 끝내지 않고 입력칸 아래에 원인을 낸다.
    return { error: describeLoadError(toApiError(error)) };
  }
};

/** 사번 칸 아래 안내 — 라벨 모양 한 줄, 왼쪽 정렬(사용자 지시 2026-11-20 · #333). */
export const WorkerNoError = ({ message }: { message: string }) => (
  <span
    className="iqc-inspection-action-note users-roles-dialog-note users-roles-worker-no-error"
    data-tone="warning"
  >
    <Icon name="warning" size={16} aria-hidden />
    {message}
  </span>
);

export interface WorkerLinkFieldProps {
  appUserId: number;
  /** 작업자의 부서 번호 → 이름. 사용자 정보의 부서 칸과 같은 목록에서 푼다. */
  departmentLabel: (departmentId: number) => string;
}

/** 모달 안의 「현재 작업자」 블록 — 변경 모달과 해제 확인 창이 같이 쓴다. */
const departmentMeta = (department: string): { label: string; value: string }[] => {
  const [code, ...rest] = department.split(' · ');
  if (rest.length === 0) return [{ label: t.metaLabels.department, value: department }];
  return [
    { label: t.metaLabels.departmentCode, value: code ?? '' },
    { label: t.metaLabels.departmentName, value: rest.join(' · ') },
  ];
};

const WorkerBlock = ({
  name,
  meta,
  caption,
}: {
  name: string;
  /** 사번 · 부서 코드 · 부서명 — 카드 요약 줄과 같은 이름표 + 세로 막대(사용자 지시 2026-11-20 · #333). */
  meta: readonly { label: string; value: string }[];
  /** 블록 위 작은 제목(작업자 변경 창 · 사용자 시안 2026-11-20 · #333). */
  caption?: string;
}) => (
  <div className="users-roles-worker-block">
    {caption !== undefined && <span className="users-roles-worker-block-caption">{caption}</span>}
    <strong>{name}</strong>
    <div className="users-roles-worker-block-meta">
      {meta.map(({ label, value }) => (
        <span key={label} className="users-roles-worker-link-meta">
          <span className="users-roles-worker-link-meta-label">{label}</span>
          {value}
        </span>
      ))}
    </div>
  </div>
);

/**
 * 계정 ↔ 작업자 연결 — 사용자 정보 카드 안의 「연결된 작업자」 구역(omf-all-around#104 · 서버 선행 P-38).
 *
 * 관리웹 IQC 판정은 계정에 연결된 작업자를 검사자로 남긴다 — 연결이 없으면 화면도 서버도 저장을 막는다.
 *
 * **카드는 조회만 한다**(담당자 결정 2026-10-16). 연결·변경은 작은 모달에서 사번을 받아 처리하고, 해제는 확인 창을
 * 거친다 — 버튼을 눌러도 카드의 크기·배치가 바뀌지 않는다.
 *
 * **사번으로 연결한다.** 재직자 중 그 사번을 찾아 그 작업자로 치환한다. 조회 응답의 `appUserId` 가 다른 계정이면
 * 보내지 않고 막는다(서버도 같은 경우를 400 `workerId` 로 막는다 — 경합으로 그 길에 들면 서버 문구를 입력칸 아래에 낸다).
 *
 * ⭐ 성공하면 세션을 다시 읽는다 — 자기 계정을 바꿨다면 IQC 판정 화면이 재로그인 없이 바로 잠기거나 풀린다.
 */
export const WorkerLinkField = ({ appUserId, departmentLabel }: WorkerLinkFieldProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const inputId = useId();
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pickMode, setPickMode] = useState<PickMode | null>(null);
  const [workerNo, setWorkerNo] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isUnlinkOpen, setIsUnlinkOpen] = useState(false);

  const link = useQuery({
    queryKey: workerLinkKey(appUserId),
    queryFn: () =>
      runRequest(() =>
        client.GET('/app/users/{appUserId}/worker', { params: { path: { appUserId } } }),
      ),
  });

  const current = link.data;
  const linkedId = current?.workerId ?? null;

  /* 부서는 연결 응답에 없다 — 연결된 작업자의 상세에서 읽는다. */
  const detail = useQuery({
    queryKey: workerDetailKey(linkedId ?? 0),
    enabled: linkedId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/workers/{workerId}', { params: { path: { workerId: linkedId ?? 0 } } }),
      ),
  });

  const departmentId = detail.data?.worker.departmentId ?? null;
  const department = departmentId === null ? t.noDepartment : departmentLabel(departmentId);

  const write = useMasterWrite<number | null, AppUserWorker>({
    request: (workerId, headers) =>
      client.PUT('/app/users/{appUserId}/worker', {
        params: { path: { appUserId }, header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: { workerId },
      }),
    etagPath: null,
    invalidateKeys: [],
    knownFields: [WORKER_FIELD],
    onSuccess: (saved) => {
      queryClient.setQueryData(workerLinkKey(appUserId), saved);
      void queryClient.invalidateQueries({ queryKey: sessionKeys.current });
      setPickMode(null);
      setIsUnlinkOpen(false);
      toast.show({
        variant: 'success',
        description:
          saved.workerId === null
            ? t.unlinkedToast
            : t.linkedToast(`${saved.workerNo ?? ''} · ${saved.workerName ?? ''}`),
      });
    },
  });

  const inputError = localError ?? write.fieldErrors[WORKER_FIELD];
  const isBusy = isLookingUp || write.isSaving;

  /* 오류가 서면 입력칸으로 돌아가 값을 골라 둔다 — 바로 고쳐 치게. */
  useEffect(() => {
    if (inputError === undefined) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [inputError]);

  /* 열 때마다 빈 입력에서 시작한다 — 취소한 값이 다음에 남지 않게. */
  const openPick = (mode: PickMode): void => {
    write.reset();
    setWorkerNo('');
    setLocalError(null);
    setPickMode(mode);
  };

  const closePick = (): void => {
    if (isBusy) return;
    write.reset();
    setPickMode(null);
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (isBusy) return;
    const trimmed = workerNo.trim();
    if (trimmed === '') {
      setLocalError(t.workerNoRequired);
      return;
    }
    setLocalError(null);
    write.reset();
    setIsLookingUp(true);
    try {
      const result = await findLinkableWorker(client, trimmed, appUserId);
      if ('error' in result) {
        setLocalError(result.error);
        return;
      }
      write.write(result.workerId);
    } finally {
      setIsLookingUp(false);
    }
  };

  const isLinked = current !== undefined && linkedId !== null;
  const linkedName = current?.workerName ?? '';
  const linkedNo = current?.workerNo ?? '';

  return (
    <section className="users-roles-worker-link" aria-label={t.title}>
      {/* 제목 줄 오른쪽 끝에 작업자 변경 · 연결 해제(연결)를 둔다(사용자 지시 2026-11-20 · #333). */}
      <div className="users-roles-worker-link-head">
        <h3 className="users-roles-worker-link-title">
          {current !== undefined && linkedId === null ? t.titleUnlinked : t.title}
        </h3>
        {current !== undefined && (
          <div className="users-roles-worker-link-actions">
            {isLinked ? (
              <>
                <Button
                  variant="outlined"
                  size="sm"
                  className="app-button-neutral"
                  leadingIcon={<Icon name="manage_accounts" size={18} />}
                  onClick={() => {
                    openPick('change');
                  }}
                >
                  {t.change}
                </Button>
                <Button
                  variant="outlined"
                  size="sm"
                  className="app-button-neutral"
                  leadingIcon={<Icon name="link_off" size={18} />}
                  onClick={() => {
                    write.reset();
                    setIsUnlinkOpen(true);
                  }}
                >
                  {t.unlink}
                </Button>
              </>
            ) : (
              <Button
                variant="outlined"
                size="sm"
                className="app-button-neutral"
                leadingIcon={<Icon name="link" size={18} />}
                onClick={() => {
                  openPick('connect');
                }}
              >
                {t.connect}
              </Button>
            )}
          </div>
        )}
      </div>

      {link.isError && <LoadErrorBanner error={link.error} onRetry={() => void link.refetch()} />}

      {current !== undefined && (
        <>
          <div className="users-roles-worker-link-row">
            <div className="users-roles-worker-link-summary">
              <Chip variant="status" size="sm" status={isLinked ? 'success' : 'idle'}>
                {isLinked ? t.linked : t.unlinked}
              </Chip>
              {isLinked ? (
                <>
                  <strong>{linkedName}</strong>
                  {/*
                   * 사번 | 부서 코드 | 부서명 — 세로 막대로 나누고, 값마다 무슨 정보인지 이름을 붙인다
                   * (사용자 지시 2026-11-20 · #333). 부서를 코드·이름으로 못 가르면(미지정 등) 「부서」 하나로 낸다.
                   */}
                  {[
                    { label: t.metaLabels.workerNo, value: linkedNo },
                    ...departmentMeta(department),
                  ].map(({ label, value }) => (
                    <span key={label} className="users-roles-worker-link-meta">
                      <span className="users-roles-worker-link-meta-label">{label}</span>
                      {value}
                    </span>
                  ))}
                </>
              ) : (
                /* 미연결이면 칩 옆에 왜 연결해야 하는지 — 라벨 모양 안내(사용자 지시 2026-11-20 · #333). */
                <span
                  className="iqc-inspection-action-note users-roles-dialog-note"
                  data-tone="info"
                >
                  <Icon name="info" size={16} aria-hidden />
                  {t.hintUnlinked}
                </span>
              )}
            </div>
          </div>
        </>
      )}

      {/*
       * 연결·변경 모달 — X 없음, 닫기는 [취소](처리 중이 아니면 Esc 도). 단추는 다른 팝업과 같이 Dialog footer 에 둔다
       * (팝업 통일 · omf-all-around#378). 제출 단추는 `form` 속성으로 본문 form 에 묶여 Enter 제출은 그대로다.
       */}
      <Dialog
        className={pickMode === 'change' ? 'dialog-icon-edit' : 'dialog-icon-link'}
        open={pickMode !== null}
        onClose={closePick}
        size="md"
        title={pickMode === 'change' ? t.change : t.connect}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          pickMode !== null && (
            <>
              <Button type="button" variant="outlined" disabled={isBusy} onClick={closePick}>
                {messages.common.cancel}
              </Button>
              <Button
                type="submit"
                form={formId}
                loading={isBusy}
                disabled={isBusy || workerNo.trim() === ''}
              >
                {pickMode === 'change' ? t.submitChange : t.submitConnectDialog}
              </Button>
            </>
          )
        }
      >
        {pickMode !== null && (
          <form
            id={formId}
            className="users-roles-worker-dialog"
            onSubmit={(event) => void submit(event)}
          >
            {write.error !== null && <SaveErrorBanner error={write.error} />}
            {pickMode === 'change' && (
              <WorkerBlock
                caption={t.currentCaption}
                name={linkedName}
                meta={[
                  { label: t.metaLabels.workerNo, value: linkedNo },
                  ...departmentMeta(department),
                ]}
              />
            )}
            <div className="users-roles-worker-dialog-field">
              <FieldLabel
                htmlFor={inputId}
                label={pickMode === 'change' ? t.inputLabelChange : t.inputLabelConnect}
                required
              />
              <TextField
                ref={inputRef}
                id={inputId}
                fullWidth
                autoFocus
                aria-required="true"
                placeholder={
                  pickMode === 'change' ? t.inputPlaceholderChange : t.inputPlaceholderConnect
                }
                value={workerNo}
                onChange={(event) => {
                  setWorkerNo(event.target.value);
                  // 고쳐 쓰는 동안 앞 제출의 오류를 남기지 않는다.
                  setLocalError(null);
                  if (write.error !== null) write.reset();
                }}
                disabled={isBusy}
                error={
                  inputError === undefined || inputError === null ? undefined : (
                    <WorkerNoError message={inputError} />
                  )
                }
              />
              {/* 연결 · 변경 창 모두 시안대로 보조 문구 없이(사용자 시안 2026-11-20 · #333). */}
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        className="dialog-icon-unlink"
        open={isUnlinkOpen}
        onClose={() => {
          if (!write.isSaving) setIsUnlinkOpen(false);
        }}
        size="md"
        title={t.unlinkConfirmTitle}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          isUnlinkOpen && (
            <>
              <Button
                variant="outlined"
                disabled={write.isSaving}
                onClick={() => {
                  setIsUnlinkOpen(false);
                }}
              >
                {messages.common.cancel}
              </Button>
              <Button
                loading={write.isSaving}
                disabled={write.isSaving}
                onClick={() => {
                  write.write(null);
                }}
              >
                {t.unlink}
              </Button>
            </>
          )
        }
      >
        {isUnlinkOpen && (
          <div className="users-roles-worker-dialog">
            {write.error !== null && <SaveErrorBanner error={write.error} />}
            {/* 시안대로 — 작은 제목 + 사번 표기, 영향은 경고 라벨 한 줄(사용자 시안 2026-11-20 · #333). */}
            <WorkerBlock
              caption={t.unlinkCaption}
              name={linkedName}
              meta={[
                { label: t.metaLabels.workerNo, value: linkedNo },
                ...departmentMeta(department),
              ]}
            />
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
              <Icon name="warning" size={16} aria-hidden />
              {t.unlinkImpact}
            </p>
          </div>
        )}
      </Dialog>
    </section>
  );
};
