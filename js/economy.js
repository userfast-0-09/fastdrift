// Credits follow completed drift chains. Repeated settlements cannot double pay.
export function creditsForScore(score, multiplier = 1) {
  return Math.floor(Math.max(0, score) * 0.35 * Math.max(0, multiplier));
}

export function settleRunCredits(state, run, totalScore, multiplier = 1) {
  const total = creditsForScore(totalScore, multiplier);
  const paid = run.creditsPaid || 0;
  const earned = Math.max(0, total - paid);
  state.money += earned;
  run.creditsPaid = Math.max(paid, total);
  return earned;
}
