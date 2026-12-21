/** A lightweight text check, not a parser or proof that the learner's program works. */
export function checkExercise(required: readonly string[], code: string): { passed: boolean; missing: string[] } {
  const text = code.toLowerCase();
  const missing = required.filter((item) => !text.includes(item.toLowerCase()));
  return { passed: missing.length === 0, missing };
}
