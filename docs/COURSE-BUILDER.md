# Course builder: AI agents and the prompt integrator

**Where.** Admin → Content studio → "Course builder (AI agents)". Code: `services/ai/app/integrator.py`, `course_agents.py`; API `apps/api/src/studio/course-builder.*`.

## The prompt integrator
Every prompt is assembled from layers, always in this order, and shown to you before anything runs ("Show the prompt"):
1. House rules (accuracy, plain words, safe for children, Ghana/Africa examples, real-life use)
2. Audience and level (7-12, 13-17, adult or mixed)
3. Course context (title, goal, weeks, lessons already taught so nothing repeats)
4. The task for that component: course plan, lesson, read, try, quiz, practical, real-life text
5. Tools the model may choose (the real catalogue for that age group, with start steps), only for plans and practicals
6. The exact output format
7. Your extra instructions for the course, applied last (still under the house rules)

## The agents (LangGraph)
- **Planner**: brief → weekly parts → lessons; every week ends in a practical; tools must exist.
- **Author**: writes a lesson from the integrated prompt (reading, try, practical, quiz, real-life).
- **Reviewer**: plain rules (starts with read, ends with quiz, tools exist, a 7-year-old can do one option, no contact details or unsafe text, sentence length for 7-12, no duplicate choices), then a model critique. Problems go back to the author, up to two repairs. A lesson that still has open questions is saved with them listed.
- **Practical mentor**: after a learner saves a project, gives one warm, specific comment, checked by the same reply validator as the mentor. It never blocks saving.

## Safety
Everything is a draft. Nothing reaches a learner until you approve it in the review list. The new course is created switched off.

## Needs
A working AI key (AI_PRIMARY_*). With none, the builder says "No AI model is available" and nothing is written. Prompts can still be previewed. Not tested against a real model; the tests use scripted models.

## The curriculum and targeted prompts
The curriculum is in `apps/api/src/studio/curriculum.ts`: 17 courses after merging duplicates. Children follow a fixed order of 13 (the free Web start, then the Course Catalog courses by age); adults choose from 11: their own four (Modern web development free, AI apps, Cloud and DevOps, Tech entrepreneurship) plus the seven catalog courses for ages 10 and up that are open to everyone.
- **Learners and parents** see it at `/curriculum` (public page, "Live now" only once the course is switched on).
- **Admin → Content studio → Course builder → "Build from the curriculum":** pick a course and its targeted prompt is filled in (course goal, outcomes, the week-by-week plan, the tools, and the Ghana/Africa real-life rule). Edit it, press **Save my edit** (kept per course, can be reset to the built-in text) and **Build this course**. The prompt is passed to the planner as your extra instructions, and every lesson prompt carries it. Editing it later also updates an existing plan. The course keeps its place in the path and starts switched off; all lessons are still drafts.
- Limit: the builder's plan tracks are html, css, javascript or python, so non-web courses use the nearest track while the practical itself happens in the named tool.
- Not tested against a real model. The course texts are a starting point to review.

### Course Catalog & Curriculum Guide (Drive document)
All 12 courses of the document are in (codes 1.1 to 6.2 with their ages, studio tool, explanation, key projects and offline support) and shown on `/curriculum`. They sit on top of the existing courses. Their builder prompts include the explanation, key projects and the hint-first rule. The platform features in the document's last section (hint-first mentor with three hint levels, parent dashboard, weekly summaries, certificates, Paystack and Mobile Money) were already built; see FEATURE-COVERAGE.md.
Differences to know: the document's age bands (7-10, 11-14, 15+) are mapped to our three tool bands (7-12, 13-17, adult). GDevelop was added as a tool. Code-Server and the virtual circuit simulator are not built here: the browser VS Code and Tinkercad/Wokwi stand in for them. Ages 10 to 12 see Tinkercad only on the 13+ tool list.

### Merged courses
Where an original course and a catalog course covered the same ground, they were merged into the catalog course, keeping the original's extra topics:
Game maker into 1.1 Visual logic (MakeCode stretch task); AI explorers into 3.1 AI literacy (train picture and sound models); Micro makers into 4.1 Electronics (micro:bit week); Python first steps into 1.3; AI builders into 3.2 (Hugging Face demo stretch); Cyber safe into 6.1 and 6.2; Robotics with Wokwi into 4.2; JavaScript web apps into 1.2 and 1.4; and the adult Python and data, Cybersecurity, Game development and Robotics and IoT courses into 1.3 and 3.2, 6.2, 2.2 and 4.2 (those catalog courses are open to adults). Kept as separate: Web start and Modern web development for adults (the free first course on each path), AI apps for everyday work (builds with code, different from AI literacy), Cloud and DevOps, and Tech entrepreneurship. Course ids that were merged away only matter if you had already started building them in the Course builder; their plans still open, they just no longer appear in the curriculum list.

### Circuit lab and Code-Server
- **Circuit lab** (`/learn/circuit-lab`, module `circuit-lab`): our own virtual breadboard. Battery, resistor, dimmer, light sensor, LED, push button, switch, buzzer, capacitor, clock, traffic sequencer, AND/OR/NOT gates and an NPN transistor with gain (β=100). The solver (`apps/web/lib/circuit.ts`) does nodal analysis with time stepping: press **Run** and capacitors charge, clocks pulse and the traffic sequencer steps (blink, RC and traffic examples). LEDs burn out without a resistor; a short circuit is flagged. Eight challenges are checked by the solver itself and say what is still missing ("Check my circuit"). Tapping a wire selects it (Remove button); pins are big enough for fingers and the canvas scrolls sideways on phones. "Save to my projects" stores a picture of the circuit (with the circuit inside it, always under the 20,000 character limit). When opened from a lesson practical (`?lesson=&step=`) the project is linked to that step, and the lesson unlocks Next when it returns. Remaining limits: a simplified model (no inductors, AC, or analog gate delays, fixed 5 V logic), a 3-state sequencer only, and real hardware work stays on the micro:bit.
- **Code-Server** (`services/code-server/`): a Dockerfile, settings and a README. It is a paid-plan service, so it is left commented out in `render.yaml`. Set `CODE_SERVER_URL` on `desloop-api` to its address; until then the tool opens vscode.dev. A learner can run any command in the terminal, so run one instance per class or school with a teacher-held password and no desloop secrets in it.


## Courses from the Ghana, Cambridge and Oxford syllabi

`apps/api/src/studio/curriculum-extra.ts` holds 14 courses written for desloop from the public topic lists of Ghana NaCCA/GES Computing (Basic 1-9, SHS), Cambridge Primary, Lower Secondary and IGCSE Computer Science/ICT, and Oxford International Computing and OxfordAQA International GCSE Computer Science. The wording, projects and practicals are our own; each course has a `framework` line saying which syllabi it lines up with. They do not prepare for an exam on their own. Every course in the app is now six weeks (the shortest allowed is four, one month); the `EXTENSIONS` map adds extra weeks to the older courses. `KIDS_ORDER` and `ADULT_ORDER` set the order children follow and adults are offered. Review the AI-written lessons against the real syllabus before switching a course on.

## Video maker

The Video script writer (admin) now makes a video as well as a script. The script is split into scenes (`lib/script-scenes.ts`) and drawn on a canvas with animation and captions (`app/video-studio.tsx`). "Play with voice" uses the browser's voice. "Make video file" records a `.webm` file; if the Coqui voice server is switched on (`COQUI_URL` on the AI service) the file has the narrator's voice, otherwise it has captions and no sound. Needs a recent Chrome, Edge or Firefox to record.

## Tool courses (Tool studio)

One in-depth course per outside tool (25 tools), written in `apps/api/src/studio/tool-courses.ts` and `tool-courses-b.ts`.
Each runs 4 to 5 weeks. Every week has 3 to 5 click-by-click hands-on tasks (each ends with "→ what you should see") and one short quick check, so about 90% of the time is practice. A feature checklist makes sure the whole tool is used, and each course ends with a project.

- They show in the admin builder list like any course (ids start with `tool-`), with a prompt that enforces the 90% rule and the safety line for security tools. Run the builder, review the drafts, publish, then switch the course on.
- Learners see them on the **Tool studio** shelf (`GET /path` returns `tools`). They open in any order, only for the ages the tool allows, and need a subscription unless the course is marked free.
- The public page `/curriculum` has a "Tool studio" tab with every task, check, feature and project.
- Websites change their menus. The tasks name features rather than exact button positions, and the AI lessons are told to say "look for ... by name". A person must review the lessons before switching a course on.
- Security courses only use the challenges, rooms and machines each site provides.

### Modern web path (ages 13 and up, and adults)
Web courses for ages 13+ and adults go straight to modern tools instead of starting with HTML and CSS: modern JavaScript first, then React components, then Tailwind for styling, then publishing. Ages 7 to 12 keep the gentle first-page course (Web start). The full-stack course teaches TypeScript, React and Next.js.
- Teens (13-17): "Modern web: JavaScript, React and Tailwind" (`cat-web-foundations`), using the in-app JavaScript lab for week 1, then Replit or Code-Server.
- Adults: "Modern web development for adults" (`adult-web-start`, free first course), using the in-app lab, then GitHub Codespaces and GitHub Pages.
- Full-stack (`cat-fullstack-dev`): TypeScript, React and Next.js on Code-Server.
These courses were not built into lessons yet; run the Course builder on them. Learners still meet HTML and CSS, but inside the React and Tailwind work.
