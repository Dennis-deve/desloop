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
