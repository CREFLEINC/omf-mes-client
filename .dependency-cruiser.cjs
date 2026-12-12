const EXCLUDED_BUILD_OUTPUT = [
  '(^|/)dist/',
  '(^|/)android/(\\.gradle|build|app/build|app/src/main/assets)/',
].join('|');

module.exports = {
  forbidden: [
    {
      name: 'domain-depends-on-nothing',
      comment: 'domain은 프로젝트 내부 패키지에 의존하지 않는다',
      severity: 'error',
      from: { path: '(^|/)packages/domain/' },
      to: { path: '(^|/)packages/(api-client|ui|i18n)/|(^|/)apps/|^@omf-mes/(api-client|ui|i18n|web)' },
    },
    {
      name: 'api-client-only-domain',
      comment: 'api-client는 domain에만 의존할 수 있다',
      severity: 'error',
      from: { path: '(^|/)packages/api-client/' },
      to: { path: '(^|/)packages/(ui|i18n)/|(^|/)apps/|^@omf-mes/(ui|i18n|web)' },
    },
    {
      name: 'ui-is-presentation-only',
      comment: 'ui는 domain·api-client에 의존하지 않는다 — 데이터는 props로 받는다',
      severity: 'error',
      from: { path: '(^|/)packages/ui/' },
      to: { path: '(^|/)packages/(domain|api-client|i18n)/|(^|/)apps/|^@omf-mes/(domain|api-client|i18n|web)' },
    },
    {
      name: 'i18n-depends-on-nothing',
      comment: 'i18n은 아무것도 참조하지 않는다',
      severity: 'error',
      from: { path: '(^|/)packages/i18n/' },
      to: { path: '(^|/)packages/(domain|api-client|ui)/|(^|/)apps/|^@omf-mes/(domain|api-client|ui|web)' },
    },
    {
      name: 'no-cross-app',
      comment: 'apps 간 직접 의존 금지',
      severity: 'error',
      from: { path: '(^|/)apps/([^/]+)/' },
      to: { path: '(^|/)apps/', pathNot: '(^|/)apps/$2/' },
    },
    {
      name: 'app-inner-direction',
      comment: '앱 내부는 routes → screens → patterns 한 방향 — 역방향 참조 금지',
      severity: 'error',
      from: { path: '(^|/)apps/([^/]+)/src/(screens|patterns)/' },
      to: { path: '(^|/)apps/$2/src/(routes|app)/' },
    },
    {
      name: 'patterns-not-into-screens',
      comment: 'patterns는 특정 화면을 알지 않는다',
      severity: 'error',
      from: { path: '(^|/)apps/([^/]+)/src/patterns/' },
      to: { path: '(^|/)apps/$2/src/screens/' },
    },
  ],
  options: {
    exclude: { path: EXCLUDED_BUILD_OUTPUT },
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'types'],
    },
  },
};
