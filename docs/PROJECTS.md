# Practicals, projects and tool guides

**Flow.** A lesson can contain a `practical` step. It lists options, each one saying how to do *this* project in *that* tool. The learner presses "Open <tool>" (a deep link to a new project), builds it, and brings the result back. Only tools allowed for the learner's age band are offered, and the built-in editor (`inapp`) is always an option and works offline until saving.

**What syncs automatically**
- Built-in editor projects: saved straight to the learner's projects.
- GitHub, Scratch and Hugging Face links: the server asks the site's public API whether the project exists and is public, and marks it "Checked". If the site cannot be reached the project is still saved, unchecked.

**What does not.** Other tools (MakeCode, Wokwi, Tinkercad, Colab and so on) cannot send anything to desloop. The learner pastes the share link, and we accept only the exact link shape of that tool (https, no logins or odd ports). Tools with no project page (picoCTF, TryHackMe and so on) take a written note instead, never flags or passwords.

**Who sees it.** Linked parents are notified when a child submits and can open all projects (Parent page, "What your children built"). A parent can switch on a public read-only page `/showcase/<token>` for a child, which says "A desloop learner" and nothing else personal. Adults switch on their own page, which shows their first name. Pages are noindex, can be switched off at any time, and switching off stops the old link working.

**How to use each tool** is in `apps/api/src/connect/tool-guides.ts` (start steps, "new project" link, share-link format). It shows on the Tools page and inside each practical.

**Authoring.** Add a `practical` step in the Content studio or `content/lessons.ts`. At least one option must be the built-in editor or a 7–12 tool. Sample: the HTML lesson ("Build your first project").

Not tested against the live GitHub, Scratch or Hugging Face APIs (stand-ins only).
