import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const MERGED_SPEC_PATH = path.join(
  repoRoot,
  'node_modules',
  '.cache',
  'omf-mes',
  'openapi-merged.json',
);

const ANNOTATION_KEYS = new Set(['description', 'example', 'examples']);

const isAnnotationKey = (key) => ANNOTATION_KEYS.has(key) || key.startsWith('x-');

const NAME_KEYED_FIELDS = new Set([
  'properties',
  'patternProperties',
  'dependentSchemas',
  '$defs',
  'content',
  'headers',
  'encoding',
]);

const FIELDS_WITH_OWN_RULE = new Set(['paths', 'components', 'tags']);

const FIELDS_ALLOWED_TO_DIFFER = new Set(['info', 'x-omf-server-baseline']);

const withoutAnnotations = (node, isNameKeyed = false) => {
  if (Array.isArray(node)) return node.map((item) => withoutAnnotations(item));
  if (node === null || typeof node !== 'object') return node;

  const stripped = {};
  for (const [key, value] of Object.entries(node)) {
    if (!isNameKeyed && isAnnotationKey(key)) continue;
    stripped[key] = withoutAnnotations(value, !isNameKeyed && NAME_KEYED_FIELDS.has(key));
  }
  return stripped;
};

const isSameShape = (left, right) =>
  isDeepStrictEqual(withoutAnnotations(left), withoutAnnotations(right));

const readDocument = (specPath) => {
  let raw;
  try {
    raw = readFileSync(specPath, 'utf-8');
  } catch (error) {
    throw new Error(`OpenAPI 문서를 읽을 수 없습니다: ${specPath}\n  ${error.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`OpenAPI 문서가 올바른 JSON 이 아닙니다: ${specPath}\n  ${error.message}`);
  }
};

const mergePathsInto = (merged, next, nextSpecPath) => {
  const nextPaths = next.paths ?? {};
  merged.paths ??= {};

  const collisions = Object.keys(nextPaths).filter((key) => Object.hasOwn(merged.paths, key));
  if (collisions.length > 0) {
    throw new Error(
      [
        `계약 병합 중단 — 경로가 겹칩니다 (${collisions.length}건): ${nextSpecPath}`,
        ...collisions.map((key) => `  ${key}`),
        '',
        '같은 경로를 두 계약이 각각 정의했습니다. 어느 쪽이 정본인지는 설계 저장소가 정합니다.',
        '정보 요청서를 만들어 사용자에게 전달을 부탁하세요.',
      ].join('\n'),
    );
  }

  Object.assign(merged.paths, nextPaths);
};

const mergeComponentsInto = (merged, next, nextSpecPath, foldedKeys) => {
  const nextComponents = next.components ?? {};
  merged.components ??= {};

  const conflicts = [];
  for (const [field, definitions] of Object.entries(nextComponents)) {
    merged.components[field] ??= {};
    const target = merged.components[field];

    for (const [name, definition] of Object.entries(definitions)) {
      if (!Object.hasOwn(target, name)) {
        target[name] = definition;
        continue;
      }
      if (isSameShape(target[name], definition)) {
        foldedKeys.push(`components.${field}.${name}`);
        continue;
      }
      conflicts.push(`components.${field}.${name}`);
    }
  }

  if (conflicts.length > 0) {
    throw new Error(
      [
        `계약 병합 중단 — 같은 이름의 컴포넌트가 형태까지 다릅니다 (${conflicts.length}건): ${nextSpecPath}`,
        ...conflicts.map((key) => `  ${key}`),
        '',
        '설명·예시만 다른 것은 접지만, 형태가 다르면 어느 쪽을 골라도 다른 계약의 타입이 틀어집니다.',
        '정보 요청서를 만들어 사용자에게 전달을 부탁하세요.',
      ].join('\n'),
    );
  }
};

const mergeTagsInto = (merged, next) => {
  if (next.tags === undefined) return;
  merged.tags ??= [];

  const knownNames = new Set(merged.tags.map((tag) => tag.name));
  for (const tag of next.tags) {
    if (knownNames.has(tag.name)) continue;
    merged.tags.push(tag);
    knownNames.add(tag.name);
  }
};

const mergeRemainingInto = (merged, next, nextSpecPath) => {
  const conflicts = [];

  for (const [key, value] of Object.entries(next)) {
    if (FIELDS_WITH_OWN_RULE.has(key)) continue;
    if (!Object.hasOwn(merged, key)) {
      merged[key] = value;
      continue;
    }
    if (FIELDS_ALLOWED_TO_DIFFER.has(key)) continue;
    if (isSameShape(merged[key], value)) continue;
    conflicts.push(key);
  }

  if (conflicts.length > 0) {
    throw new Error(
      [
        `계약 병합 중단 — 최상위 키의 값이 다릅니다 (${conflicts.length}건): ${nextSpecPath}`,
        ...conflicts.map((key) => `  ${key}`),
        '',
        '앞 계약의 값을 그대로 두면 뒤 계약의 값이 말없이 사라집니다.',
        'servers 가 다르면 그 계약의 경로 전부가 잘못된 base 로 서빙되고,',
        'openapi 버전이 다르면 생성 타입이 조용히 틀어집니다.',
        '정보 요청서를 만들어 사용자에게 전달을 부탁하세요.',
      ].join('\n'),
    );
  }
};

export const mergeSpecs = (specPaths) => {
  if (specPaths.length === 0) {
    throw new Error('병합할 OpenAPI 문서가 하나도 없습니다.');
  }

  const [firstSpecPath, ...restSpecPaths] = specPaths;
  const merged = readDocument(firstSpecPath);
  const foldedKeys = [];

  for (const specPath of restSpecPaths) {
    const next = readDocument(specPath);
    mergePathsInto(merged, next, specPath);
    mergeComponentsInto(merged, next, specPath, foldedKeys);
    mergeTagsInto(merged, next);
    mergeRemainingInto(merged, next, specPath);
  }

  return { document: merged, foldedKeys };
};

export const writeMergedSpec = (specPaths) => {
  const { document, foldedKeys } = mergeSpecs(specPaths);

  mkdirSync(path.dirname(MERGED_SPEC_PATH), { recursive: true });

  const temporaryPath = `${MERGED_SPEC_PATH}.${process.pid}.tmp`;
  try {
    writeFileSync(temporaryPath, `${JSON.stringify(document, null, 2)}\n`, 'utf-8');
    renameSync(temporaryPath, MERGED_SPEC_PATH);
  } finally {
    rmSync(temporaryPath, { force: true });
  }

  if (foldedKeys.length > 0) {
    console.log(`계약 병합: 같은 형태의 컴포넌트 ${foldedKeys.length}건을 선행 계약 쪽으로 접음`);
    for (const key of foldedKeys) console.log(`  ${key}`);
  }

  return MERGED_SPEC_PATH;
};

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const specPaths = process.argv.slice(2);
  if (specPaths.length === 0) {
    console.error('사용법: node tools/merge-spec.mjs <openapi.json> [openapi.json ...]');
    console.error('  앞에 오는 문서가 우선합니다(선행 우선).');
    process.exitCode = 1;
  } else {
    try {
      console.log(writeMergedSpec(specPaths));
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    }
  }
}
