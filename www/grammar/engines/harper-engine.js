let linter = null;
let initPromise = null;
let SuggestionKindEnum = null;

function buildCpToUtf16Map(text) {
  const map = [0];
  let utf16 = 0;
  for (const ch of text) {
    utf16 += ch.length;
    map.push(utf16);
  }
  return map;
}

function mapAction(kind) {
  if (!SuggestionKindEnum) return 'replace';
  if (kind === SuggestionKindEnum.Remove) return 'remove';
  if (kind === SuggestionKindEnum.InsertAfter) return 'insert_after';
  return 'replace';
}

export async function initHarper(dialectName = 'American') {
  if (linter) return linter;
  if (!initPromise) {
    initPromise = (async () => {
      const [{ WorkerLinter, Dialect, SuggestionKind }, { binaryInlined }] = await Promise.all([
        import('../../vendor/harper/index.js'),
        import('../../vendor/harper/binaryInlined.js')
      ]);
      SuggestionKindEnum = SuggestionKind;
      const dialect = Dialect[dialectName] ?? Dialect.American;
      const instance = new WorkerLinter({ binary: binaryInlined, dialect });
      await instance.setup();
      linter = instance;
      return instance;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function checkWithHarper(text, options = {}) {
  if (!text || !text.trim()) return [];
  const instance = await initHarper(options.dialectName);
  const language = options.language || 'plaintext';
  const lints = await instance.lint(text, { language });
  const cpMap = buildCpToUtf16Map(text);
  const results = [];

  for (let i = 0; i < lints.length; i++) {
    const lint = lints[i];
    let span = null;
    try {
      span = lint.span();
      const rawStart = span.start;
      const rawEnd = span.end;
      const start = cpMap[rawStart] ?? rawStart;
      const end = cpMap[rawEnd] ?? rawEnd;
      const rawSugs = lint.suggestion_count() > 0 ? lint.suggestions() : [];
      const alternatives = [];

      for (const sug of rawSugs) {
        try {
          alternatives.push({
            action: mapAction(sug.kind()),
            text: sug.get_replacement_text()
          });
        } finally {
          sug?.free?.();
        }
      }

      const first = alternatives[0] || null;
      results.push({
        id: `harper_${rawStart}_${rawEnd}_${i}`,
        engine: 'harper',
        start,
        end,
        original: lint.get_problem_text(),
        action: first ? first.action : 'note',
        replacement: first ? first.text : null,
        alternatives,
        message: lint.message(),
        kind: lint.lint_kind()
      });
    } finally {
      span?.free?.();
      lint?.free?.();
    }
  }

  return results;
}

export async function disposeHarper() {
  const active = linter;
  linter = null;
  initPromise = null;
  if (active) await active.dispose();
}
