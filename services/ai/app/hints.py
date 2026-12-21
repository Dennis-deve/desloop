"""Pre-written help that works with no model at all. This is the last line of the availability chain."""

HINTS: dict[str, list[str]] = {
    "html": [
        "Check that every tag you opened is closed, like <p> ... </p>.",
        "Read your code one line at a time and say out loud what each line should show.",
    ],
    "css": [
        "Check the selector first: does it match the element you want to change?",
        "Look for a missing semicolon or a missing closing brace } above the line that fails.",
    ],
    "javascript": [
        "Open the console and read the first error message. It names the line to look at.",
        "Print the value with console.log to see what it really is.",
    ],
    "python": [
        "Read the last line of the error first. It says what went wrong, and the line above shows where.",
        "Check your indentation: lines in the same block must line up.",
    ],
}
GENERIC = [
    "Take a short break, then explain the problem out loud, step by step.",
    "Change one thing at a time and run it again to see what changed.",
]


def pick_hint(topic: str | None, seed: int = 0) -> str:
    pool = HINTS.get((topic or "").lower(), GENERIC)
    return pool[seed % len(pool)]
