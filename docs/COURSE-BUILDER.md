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
The curriculum is in `apps/api/src/studio/curriculum.ts`: 21 courses. Children follow a fixed order (9 original courses, then 7 from the Course Catalog & Curriculum Guide by age, then 5 advanced ones for ages 14+ that are also open to adults); adults choose their own order from 8 original courses plus the 5 advanced catalog courses. Each has weekly outcomes and a real tool for each week's practical. Only the first course on each path is free.
- **Learners and parents** see it at `/curriculum` (public page, "Live now" only once the course is switched on).
- **Admin → Content studio → Course builder → "Build from the curriculum":** pick a course and its targeted prompt is filled in (course goal, outcomes, the week-by-week plan, the tools, and the Ghana/Africa real-life rule). Edit it, press **Save my edit** (kept per course, can be reset to the built-in text) and **Build this course**. The prompt is passed to the planner as your extra instructions, and every lesson prompt carries it. Editing it later also updates an existing plan. The course keeps its place in the path and starts switched off; all lessons are still drafts.
- Limit: the builder's plan tracks are html, css, javascript or python, so non-web courses use the nearest track while the practical itself happens in the named tool.
- Not tested against a real model. The course texts are a starting point to review.

### Course Catalog & Curriculum Guide (Drive document)
All 12 courses of the document are in (codes 1.1 to 6.2 with their ages, studio tool, explanation, key projects and offline support) and shown on `/curriculum`. They sit on top of the existing courses. Their builder prompts include the explanation, key projects and the hint-first rule. The platform features in the document's last section (hint-first mentor with three hint levels, parent dashboard, weekly summaries, certificates, Paystack and Mobile Money) were already built; see FEATURE-COVERAGE.md.
Differences to know: the document's age bands (7-10, 11-14, 15+) are mapped to our three tool bands (7-12, 13-17, adult). GDevelop was added as a tool. Code-Server and the virtual circuit simulator are not built here: the browser VS Code and Tinkercad/Wokwi stand in for them. Ages 10 to 12 see Tinkercad only on the 13+ tool list.
