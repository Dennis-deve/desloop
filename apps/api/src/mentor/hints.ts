/** Used when the AI service cannot be reached, so a learner always gets some help. Mirrors services/ai/app/hints.py. */
const HINTS: Record<string, string[]> = {
  html: ['Check that every tag you opened is closed, like <p> ... </p>.', 'Read your code one line at a time and say what each line should show.'],
  css: ['Check the selector first: does it match the element you want to change?', 'Look for a missing semicolon or a missing closing brace } above the line that fails.'],
  javascript: ['Open the console and read the first error message. It names the line to look at.', 'Print the value with console.log to see what it really is.'],
  python: ['Read the last line of the error first. It says what went wrong, and the line above shows where.', 'Check your indentation: lines in the same block must line up.'],
};
const GENERIC = ['Take a short break, then explain the problem out loud, step by step.', 'Change one thing at a time and run it again to see what changed.'];

export function pickHint(topic: string | undefined, seed = 0): string {
  const pool = (topic && HINTS[topic]) || GENERIC;
  return pool[seed % pool.length];
}
