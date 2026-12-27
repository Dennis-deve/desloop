import type { Role } from '../auth/auth.types';

export type Group = 'Learning' | 'People' | 'Labs' | 'Growth';

export interface ModuleDef {
  key: string;
  name: string;
  group: Group;
  description: string;
  /** Who sees it in the app when it is on. */
  audience: Role[];
  /** Real code exists. Anything false is listed in the studio but cannot be switched on. */
  built: boolean;
  /** Cannot be switched off (the app does not work without it). */
  core?: boolean;
  /** Built but starts switched off: an admin turns it on on purpose (anything where people meet or money moves). */
  offByDefault?: boolean;
  /** Planned phase from the founder's roadmap: 1 is the MVP. */
  phase: 1 | 2 | 3 | 4 | 5;
}

const ALL: Role[] = ['student', 'parent', 'teacher', 'school_admin'];
const lab = (key: string, name: string, description: string, phase: ModuleDef['phase'] = 3): ModuleDef => ({
  key, name, group: 'Labs', description, audience: ['student'], built: false, phase,
});
const grow = (key: string, name: string, description: string, audience: Role[], phase: ModuleDef['phase'] = 4, built = false): ModuleDef => ({
  key, name, group: 'Growth', description, audience, built, phase, ...(built ? { offByDefault: true } : {}),
});

/**
 * Every branch named in the desloop planning documents (the ten products and the twenty practical environments).
 * `built` is the honest status: only built modules can be switched on.
 */
export const MODULES: ModuleDef[] = [
  // Learning and people: built
  { key: 'learn', name: 'desloop Learn', group: 'Learning', description: 'Courses, lessons, quizzes and offline learning.', audience: ['student'], built: true, core: true, phase: 1 },
  { key: 'code-studio', name: 'Code Studio', group: 'Labs', description: 'Browser coding lab. Python and JavaScript run on the device, even offline.', audience: ['student'], built: true, phase: 1 },
  { key: 'web-builder', name: 'Web Builder', group: 'Labs', description: 'Build real websites with HTML, CSS and JavaScript and a live phone and desktop preview. Works offline. (React and Next.js come later.)', audience: ['student'], built: true, phase: 2 },
  { key: 'ai-studio', name: 'AI Studio', group: 'Labs', description: 'Design your own AI helper by writing its instructions, then chat with it and see how the instructions change what it says.', audience: ['student'], built: true, phase: 2 },
  { key: 'game-studio', name: 'Game Studio', group: 'Labs', description: 'Change real, playable games (catch the mangoes, tap the targets) and see the result at once. Works offline. (3D games come later.)', audience: ['student'], built: true, phase: 3 },
  { key: 'robotics', name: 'Robotics Lab', group: 'Labs', description: 'Program a virtual robot with blocks, from simple moves to loops. Safe for every age, and offline. (Arduino and Raspberry Pi simulations come later.)', audience: ['student'], built: true, phase: 3 },
  { key: 'data-lab', name: 'Data Lab', group: 'Labs', description: 'Explore practice data or your own numbers: charts, averages and what they mean. Offline. (Notebooks and machine learning come later.)', audience: ['student'], built: true, phase: 3 },
  { key: 'competitions', name: 'Weekly challenges', group: 'Learning', description: 'Personal weekly goals (finish lessons, learn on different days, perfect quizzes). Private to each learner: no ranking of children. Team and public contests come later.', audience: ['student'], built: true, phase: 3 },
  { key: 'ml-lab', name: 'ML Lab', group: 'Labs', description: 'Teach a computer to tell things apart with your own examples (nearest neighbours), see how it decides and how often it is right. Offline. (Notebooks with scikit-learn come later.)', audience: ['student'], built: true, phase: 3 },
  { key: 'network-sim', name: 'Network Lab', group: 'Labs', description: 'Connect devices with cables and send packets; learn routes, backup roads and single points of failure. Offline. (Routers, switches and IP configuration come later.)', audience: ['student'], built: true, phase: 3 },
  { key: 'circuit-lab', name: 'Circuit lab', group: 'Labs', description: 'A virtual breadboard: wire batteries, resistors, LEDs, buttons, light sensors, logic gates and a transistor, and read the volts and milliamps. Challenges are checked by the simulator. Saves to projects. Offline.', audience: ['student'], built: true, phase: 3 },
  { key: 'design-studio', name: 'Design Studio', group: 'Labs', description: 'Make posters, logos and cards from shapes, words and stickers; download as PNG or SVG. Offline, saved and synced like other projects. (UI/UX design and accessibility reviews come later.)', audience: ['student'], built: true, phase: 3 },
  { key: 'careers', name: 'desloop Careers', group: 'Growth', description: 'CV and portfolio builder with privacy warnings, plus interview practice. Shown to 13 to 17 year olds only; everything stays on the device. (Internships and employer matching come later and need safeguarding review.)', audience: ['student'], built: true, phase: 4 },
  { key: 'creator-studio', name: 'Creator Studio', group: 'Labs', description: 'Stories, video scripts, social posts and announcements with guided sections, a checklist, a readability check and read-aloud. For every age band. (Video editing and audio production come later.)', audience: ['student'], built: true, phase: 4 },
  { key: 'cyber-range', name: 'Cyber Range', group: 'Labs', description: 'Defensive security practice on pretend systems, by age: passwords and scam spotting for everyone; ciphers and log reading from 13 (with an ethics promise); secure-code review for adults. No scanners, no exploit tools, nothing touches a real system. (Supervised team exercises come later.)', audience: ['student'], built: true, phase: 3 },
  { key: 'iot-lab', name: 'IoT Lab', group: 'Labs', description: 'A smart-farm simulator: write if-this-then-that rules for a fan, pump and shade and test them against a day of sensor readings. From age 13. (Real MQTT and Node-RED come later.)', audience: ['student'], built: true, phase: 4 },
  { key: 'mobile-studio', name: 'Mobile Studio', group: 'Labs', description: 'Design an app as screens and buttons, then tap through it in a phone frame. Saved and synced. (Real Flutter, React Native or Kotlin builds come later.)', audience: ['student'], built: true, phase: 4 },
  { key: 'cloud-lab', name: 'Cloud Lab', group: 'Labs', description: 'An autoscaling simulator for a shop\'s flash sale: balance turned-away visitors against the bill. From age 13. (Real virtual machines and containers come later.)', audience: ['student'], built: true, phase: 4 },
  { key: 'devops-lab', name: 'DevOps Lab', group: 'Labs', description: 'A pipeline simulator: build, test, deploy, why skipping tests ships bugs. From age 13. (Real Git and CI come later.)', audience: ['student'], built: true, phase: 4 },
  { key: 'product-studio', name: 'Product Studio', group: 'Labs', description: 'User stories scored for value and effort, a ranked \'do next\' list and a to-do, doing, done board. Saved and synced. From age 13.', audience: ['student'], built: true, phase: 4 },
  { key: 'startup-studio', name: 'Startup Studio', group: 'Labs', description: 'A nine-box business plan and a break-even calculator. Saved and synced. From age 13. (Market research and pitch decks come later.)', audience: ['student'], built: true, phase: 4 },
  { key: 'blockchain-lab', name: 'Blockchain Lab', group: 'Labs', description: 'See how a chain of hashed blocks makes tampering obvious, and why changing history is expensive. From age 13. No money, coins or wallets, by design. (Smart contracts come later.)', audience: ['student'], built: true, phase: 5 },
  { key: 'xr-studio', name: 'XR Studio', group: 'Labs', description: 'Build a 3D scene from cubes and pyramids and look around by dragging: how AR and VR turn 3D into pictures. (Real AR and VR headsets come later.)', audience: ['student'], built: true, phase: 5 },
  { key: 'simulation-lab', name: 'Simulation Lab', group: 'Labs', description: 'A rabbits-and-foxes ecosystem you can tune, to learn what simulations are for. (Digital twins of cities and factories come later.)', audience: ['student'], built: true, phase: 5 },
  { key: 'ai-mentor', name: 'AI Mentor and Coach', group: 'Learning', description: 'Ask the mentor, get coding help, and have the AI explain real-life uses.', audience: ['student'], built: true, phase: 1 },
  { key: 'gamification', name: 'XP, levels and badges', group: 'Learning', description: 'XP, levels, streaks and badges earned from real progress. Private to each learner.', audience: ['student'], built: true, phase: 2 },
  { key: 'parents', name: 'desloop Parents', group: 'People', description: 'Parents create children, see their progress and manage consent.', audience: ['parent'], built: true, core: true, phase: 1 },
  { key: 'schools', name: 'desloop Schools', group: 'People', description: 'Schools, classes, teacher views of consenting students, and school overviews.', audience: ['teacher', 'school_admin', 'parent'], built: true, phase: 2 },
  { key: 'billing', name: 'Family plans and payments', group: 'People', description: 'Paystack payments for family plans (mobile money and card).', audience: ['parent'], built: true, phase: 1 },

  // Products not built yet
  grow('social', 'desloop Social', 'Moderated communities, separate by age band. No direct messages. Children need a parent to switch it on; 7 to 12 post from a fixed list, teens are pre-moderated, everyone can report. ', ALL, 4, true),
  grow('marketplace', 'desloop Marketplace', 'Verified adults sell templates and projects after automatic and human review; adults buy. Children cannot buy or sell. Payouts to sellers are manual until Paystack split payments are set up.', ['student', 'parent', 'teacher'], 5, true),
  grow('ventures', 'desloop Ventures', 'Adults only: a readiness checklist, a venture profile and introductions to vetted mentors, only with the founder\'s consent. No shares or investments are offered.', ['student', 'parent', 'teacher'], 5, true),
  grow('clubs', 'Teams and clubs', 'Clubs led by two vetted adults, for one age band. Children need a parent to switch on Social and a leader to approve them. No private messages. Leaders keep the space safe but never post in a children\'s club.', ALL, 5, true),
  grow('market-agents', 'AI agents for sale', 'Adults sell and buy AI helpers (a name, a purpose and written instructions). Each one is checked automatically and read by a person, and runs through the same safety check as every AI chat. Adults only.', ['student', 'parent', 'teacher'], 5, true),
  grow('investors', 'Investor introductions', 'Adults only. Founders who finish most of the readiness checklist can ask a vetted investor for an introduction; both must agree. desloop offers no investments, holds no money and takes no fee.', ['student', 'parent', 'teacher'], 5, true),
  grow('talent', 'Talent and recruiters', 'Adults can list a short profile if they choose. Verified recruiters see a first name, a headline and skills, and can ask for contact; the learner decides. Nobody under 18 is ever listed.', ['student', 'parent', 'teacher'], 5, true),
  { key: 'olympiads', name: 'Olympiads', group: 'Learning', description: 'Timed quiz contests with an opening and closing time, run in separate age divisions. A child sees only their own score and a band such as "top quarter": no public ranking of children. Adults can opt in to a named leaderboard.', audience: ['student', 'parent', 'teacher', 'school_admin'], built: true, phase: 3 },
  { key: 'integrations', name: 'Tools and integrations', group: 'Labs', description: 'A guided list of outside tools (GitHub, VS Code for the web, game, AI, robotics and security practice sites), filtered by age. 7 to 12 sees only child-safe tools. Includes GitHub export for ages 13 and up.', audience: ['student', 'teacher', 'school_admin'], built: true, phase: 3 },
  { key: 'server-languages', name: 'Java, C++ and more', group: 'Labs', description: 'Run Java, C++, C, C#, Go, Rust, PHP, Ruby, Kotlin and TypeScript on a separate, locked-down code runner. Needs a Judge0 runner address in the settings.', audience: ['student', 'teacher', 'school_admin'], built: true, phase: 3 },
  grow('events', 'Events and masterclasses', 'A public event page with a countdown, packages, a registration form, a feedback form, a WhatsApp link and a map. The organiser contacts registrants about payment. No account is needed to register.', ALL, 5, true),
  grow('referrals', 'Earn by sharing', 'Adults share a link and earn a percentage of what the families they invite pay, for a limited time. One level only, held for refunds, paid by a person.', ['student', 'parent', 'teacher', 'school_admin'], 4, true),

  // Labs not built yet
];

export const MODULE_KEYS = new Set(MODULES.map((m) => m.key));
export const findModule = (key: string) => MODULES.find((m) => m.key === key);
