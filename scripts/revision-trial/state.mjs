// この関数だけを判定画面にも埋め込む。回答は画面の表示順。未回答と判断保留を区別する。
export function validAnswers(form, state) {
  const exact = (o, names) => o && typeof o === 'object' && !Array.isArray(o)
    && Object.keys(o).length === names.length && names.every(n => Object.hasOwn(o, n));
  if (!exact(state, ['schema', 'version', 'page', 'answers']) ||
      state.schema !== form.schema || state.version !== form.version ||
      !Number.isInteger(state.page) || state.page < 1 || state.page > form.pages.length ||
      !Array.isArray(state.answers)) return false;
  const ids = form.pages.flatMap(p => p.proposals.map(a => a.id));
  return ids.length === state.answers.length && ids.every((id, i) => {
    const a = state.answers[i];
    return exact(a, ['id','decision']) && a.id === id &&
      (a.decision === null || form.choices.includes(a.decision));
  });
}

export function blankAnswers(form) {
  return {
    schema: form.schema, version: form.version, page: 1,
    answers: form.pages.flatMap(p => p.proposals.map(({ id }) => ({ id, decision: null }))),
  };
}
