export const preferencePanel = `
    <section id="preference" class="proposal" hidden style="margin-top:14px">
      <h2 id="preferenceLabel">この用件なら、どちらの案を使いたいですか？　任意</h2>
      <p class="small" style="margin:5px 0 10px">両方とも妥当でも、好みがあれば選べます。同じボタンをもう一度押すと選択を取り消せます。</p>
      <div class="options" role="group" aria-labelledby="preferenceLabel"></div>
    </section>`;

// 二案それぞれへの判定と、二案を比べたときの好みを別々に扱う。
// この関数は練習用 HTML と Node.js で同じものを使う。
export function withPreferences(makeState, validate) {
  function blankAnswers(form) {
    const base = makeState(form);
    return { ...base, preferences: form.pages.map(() => null) };
  }

  function validAnswers(form, state) {
    if (!state || !Array.isArray(state.preferences)) return false;
    const { preferences, ...rest } = state;
    return validate(form, rest) && preferences.length === form.pages.length &&
      form.pages.every((page, i) => preferences[i] === null ||
        (page.proposals.length === 2 && form.preferenceChoices.includes(preferences[i])));
  }
  return { blankAnswers, validAnswers };
}

export function showPreference(form, state, update) {
  const i = state.page - 1;
  const section = document.getElementById('preference');
  section.hidden = form.pages[i].proposals.length !== 2;
  if (section.hidden) return;
  const group = section.querySelector('.options');
  if (!group.childElementCount) {
    for (const text of form.preferenceChoices) {
      const b = document.createElement('button');
      b.textContent = text;
      b.type = 'button';
      group.append(b);
    }
  }
  for (const button of group.children) {
    const value = button.textContent;
    const active = state.preferences[i] === value;
    button.setAttribute('aria-pressed', String(active));
    button.onclick = () => update(active ? null : value);
  }
}
