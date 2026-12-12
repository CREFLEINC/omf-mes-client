import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const workflowStatePath = path.resolve(repoRoot, '.client-dev', 'state.json');

const readWorkflowState = () => {
  if (!existsSync(workflowStatePath)) {
    throw new Error('설계 고정 상태가 없습니다. pnpm workflow init을 먼저 실행하세요.');
  }

  return JSON.parse(readFileSync(workflowStatePath, 'utf8'));
};

const serverBaselineSpecRoot = (baseline) => {
  const source = path.isAbsolute(baseline.source)
    ? baseline.source
    : path.resolve(repoRoot, baseline.source);
  const manifestPath = path.join(source, 'manifest.json');

  if (!existsSync(manifestPath)) {
    throw new Error(
      `서버 구현 기준선의 manifest.json이 없습니다: ${manifestPath}\n` +
        'serverApiBaseline.source가 전달본 폴더를 가리키는지 확인하세요.',
    );
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const mismatched = manifest.files.filter((entry) => {
    const filePath = path.join(source, entry.file);
    if (!existsSync(filePath)) return true;

    return (
      createHash('sha256').update(readFileSync(filePath)).digest('hex') !== entry.generatedSha256
    );
  });

  if (mismatched.length > 0) {
    throw new Error(
      [
        `서버 구현 기준선이 manifest.json과 다릅니다 (${mismatched.length}건):`,
        ...mismatched.map((entry) => `  ${entry.file}`),
        '',
        '전달본을 다시 내려받으세요. 해시가 맞지 않는 계약으로 타입을 생성하면',
        '설계 확정본이 왔을 때 무엇과 대조해야 하는지가 사라집니다.',
      ].join('\n'),
    );
  }

  if (baseline.commit !== undefined && manifest.designContractCommit !== baseline.commit) {
    throw new Error(
      `서버 구현 기준선의 설계 커밋(${manifest.designContractCommit})이 ` +
        `serverApiBaseline.commit(${baseline.commit})과 다릅니다.`,
    );
  }

  process.stderr.write(
    [
      '',
      '⚠ 설계 확정본이 아니라 «서버 구현 기준선»으로 타입을 생성합니다.',
      `  전달본: ${baseline.source}`,
      `  서버: ${manifest.serverVersion} · ${manifest.serverCommit}`,
      `  바탕 설계 커밋: ${manifest.designContractCommit}`,
      `  근거: ${baseline.reason ?? '(없음)'}`,
      '  설계팀 확정본이 오면 이 기준선을 고치지 말고 확정본으로 «교체»한 뒤 차이를 다시 대조하세요.',
      '',
    ].join('\n'),
  );

  return path.resolve(source, 'openapi');
};

const pinnedSpecRoot = () => {
  const state = readWorkflowState();
  const source = state.designBaseline?.source;
  const commit = state.designBaseline?.commit;
  if (typeof source !== 'string' || !/^[0-9a-f]{40}$/i.test(String(commit ?? ''))) {
    throw new Error('설계 고정 상태가 올바르지 않습니다. pnpm workflow:check를 실행하세요.');
  }

  const designRoot = path.isAbsolute(source) ? source : path.resolve(repoRoot, source);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: designRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
    .trim()
    .toLowerCase();
  if (head !== commit.toLowerCase()) {
    throw new Error(
      `설계 참조 HEAD(${head})가 고정 커밋(${commit})과 다릅니다. 설계 변동 공지 없이 사용하지 마세요.`,
    );
  }

  return path.resolve(designRoot, 'design', 'wiki', 'api-contracts', 'openapi');
};

const DEFAULT_SPEC_FILES = [
  'mdm-기준정보.json',
  'logistics-01자재창고.json',
  'app-공통.json',
  'production-02생산실행.json',
  'quality-03품질.json',
  'shipment-04제품출하.json',
  'equipment-05설비툴.json',
];

const specRoot = () => {
  const baseline = readWorkflowState().serverApiBaseline;

  return baseline === undefined || baseline === null
    ? pinnedSpecRoot()
    : serverBaselineSpecRoot(baseline);
};

export const resolveSpecPaths = () => {
  const configured = process.env.OMF_SPEC_PATH;
  const specPaths =
    configured === undefined || configured.trim() === ''
      ? DEFAULT_SPEC_FILES.map((fileName) => path.resolve(specRoot(), fileName))
      : configured
          .split(',')
          .map((specPath) => specPath.trim())
          .filter((specPath) => specPath !== '');

  if (specPaths.length === 0) {
    throw new Error('OMF_SPEC_PATH 에 경로가 하나도 없습니다. 쉼표로 나눈 경로 목록을 지정하세요.');
  }

  const missing = specPaths.filter((specPath) => !existsSync(specPath));
  if (missing.length > 0) {
    throw new Error(
      [
        `OpenAPI 정본을 찾을 수 없습니다 (${missing.length}건):`,
        ...missing.map((specPath) => `  ${specPath}`),
        '',
        '정본은 설계 저장소(omf-mes)의 design/wiki/api-contracts/openapi/ 아래에 있습니다.',
        'pnpm workflow:check 로 팀별 설계 고정 상태를 먼저 확인하세요.',
        '격리된 도구 시험에서만 OMF_SPEC_PATH 로 별도 경로를 명시할 수 있습니다.',
      ].join('\n'),
    );
  }

  return specPaths;
};
