import { Band, toolByKey } from '../connect/environments';
import { TOOL_COURSES_A, ToolCourse } from './tool-courses';
import { TOOL_COURSES_B } from './tool-courses-b';
import { ADULT_ORDER, EXTENSIONS, KIDS_ORDER, NEW_COURSES } from './curriculum-extra';

/** One week of a course: what is learned and the real tool used for that week's practical. */
export interface Week { title: string; goal: string; tool: string }
export interface CurriculumCourse {
  id: string; title: string; path: 'kids' | 'adult' | 'both';
  /** From the course catalog document: course code, the studio tool, age label, longer explanation, key projects and offline support. */
  code?: string; studio?: string; ages?: string; detail?: string; projects?: string[]; offline?: string; trackName?: string; /** The public curricula this course lines up with (our own wording, not copied). */ framework?: string; position: number; band: Band | 'all'; level: 'beginner' | 'improver' | 'builder';
  free: boolean; weeks: number; summary: string; goal: string; outcomes: string[]; outline: Week[]; track: string;
  /** Set on tool courses: they live on the Tool studio shelf, open any time, and are about one outside tool. */
  kind?: 'tool'; toolKey?: string;
  /** Tool courses only: the hands-on tasks of each week (outline[i] matches toolTasks[i]), the feature checklist and the final project. */
  toolTasks?: { tasks: string[]; check: string }[]; features?: string[]; finalProject?: string;
}

const w = (title: string, goal: string, tool: string): Week => ({ title, goal, tool });
const c = (x: Omit<CurriculumCourse, 'weeks'>): CurriculumCourse => ({ ...x, weeks: x.outline.length });

/**
 * The curriculum. Children follow the kids path in this order; adults choose their own order from the adult path.
 * Each week ends in a practical in a real tool (see connect/environments.ts), and the result syncs to the learner's projects.
 */
const BASE: CurriculumCourse[] = [
  // ---------------- children and teens, fixed order ----------------
  c({ id: 'web-start', title: 'Web start: your first pages', path: 'kids', position: 1, band: '7-12', level: 'beginner', free: true, track: 'html',
    summary: 'Build and style your first web pages and make them do something. The first course is free.',
    goal: 'Learners make a small personal website: a page about themselves, styled with colour and layout, with one button that reacts.',
    outcomes: ['Write a web page with headings, text, pictures and links', 'Change colours, fonts and layout with CSS', 'Make a button respond with a little JavaScript', 'Show the finished page to family'],
    outline: [w('Say hello with HTML', 'What a web page is; headings, paragraphs, pictures, links.', 'inapp'), w('Make it pretty with CSS', 'Colours, fonts, boxes and spacing.', 'inapp'), w('Make it move', 'A button that changes something on the page.', 'inapp'), w('Share your page', 'Put the finished page in a project and show it.', 'inapp')] }),

  // ---------------- from the Course Catalog & Curriculum Guide (added on top of the courses above) ----------------
  // Where an original course and a catalog course covered the same ground they were merged into the catalog course (its own content plus the original's extra topics).
  // Order for children follows age. Courses for ages 10+ that suit adults too are on both paths.
  c({ id: 'cat-safe-surfing', code: '6.1', trackName: 'Cybersecurity & Digital Citizenship', title: 'Safe surfing and digital literacy', path: 'kids', position: 2, band: '7-12', level: 'beginner', free: false, track: 'html',
    ages: 'Ages 7 to 11', studio: 'Interactive decision-tree modules and browser threat simulators', offline: 'Full (static client assets)',
    summary: 'Build safe online habits early: links, passwords, scams, privacy and kindness online.',
    goal: 'Learners judge suspicious links and messages, protect personal information, make strong passwords, recognise tricks and understand their digital footprint, with ethics and anti-bullying norms throughout.',
    detail: 'Establishes critical online habits early. Students learn how to evaluate suspicious links, safeguard personal information, construct strong mnemonic passwords, identify social engineering tricks and recognise digital footprints. Ethical norms and anti-cyberbullying frameworks are reinforced throughout.',
    projects: ['Personal cyber-safety checklist and home device audit guide', '"Spot the phish" interactive card game: deceptive sender addresses, urgent wording and spoofed links'],
    outcomes: ['Decide whether a link or message is safe', 'Make a strong password you can remember', 'Say what personal information must stay private', 'Know what to do about a scam or an unkind message'],
    outline: [w('Links, senders and tricks', 'Check a link, a sender and urgent wording before you click, using decision-tree practice.', 'inapp'), w('Passwords, accounts and privacy', 'Make mnemonic passwords, turn on two-step sign-in; what counts as personal information.', 'inapp'), w('Your digital footprint', 'What you leave behind online and how to be kind and respectful.', 'inapp'), w('Capstone: spot the phish', 'Build a card game that teaches others to spot a phish, plus a home-safety checklist.', 'inapp')] }),
  c({ id: 'cat-visual-logic', code: '1.1', trackName: 'Coding & Software Engineering', title: 'Visual logic and creative coding', path: 'kids', position: 3, band: '7-12', level: 'beginner', free: false, track: 'javascript',
    ages: 'Ages 7 to 10', studio: 'Scratch (offline-ready), with MakeCode Arcade for the stretch task', offline: 'Full (pre-cached bundle)',
    summary: 'Computational thinking with blocks: sequences, loops, conditions and variables, with no typing speed needed.',
    goal: 'Learners understand how instructions run in order, how loops save work and how conditions control the flow, and use coordinates, events and variables to make three projects. A stretch task turns the maze into an arcade game in MakeCode Arcade.',
    detail: 'Introduces computational thinking without the barrier of keyboard typing speed. Students learn how instructions execute sequentially, how loops create efficiency and how conditionals control flow. Through visual blocks, learners explore the coordinate plane, event listeners and variable state.',
    projects: ['Interactive digital greeting card with animated characters and recorded local-language audio', 'Maze escape game with collision detection, a timer and arrow-key controls', 'Virtual pet simulator with health and hunger bars and sprite reactions'],
    outcomes: ['Put instructions in the right order', 'Use loops and conditions to control a character', 'Use x and y coordinates, events and variables', 'Finish and share three small projects'],
    outline: [w('Sequences and coordinates', 'Instructions run in order; move a sprite around the x and y plane.', 'scratch'), w('Loops and events', 'Loops save effort; events react to keys and clicks. Build the greeting card.', 'scratch'), w('Conditions and collisions', 'If this, then that; detect a touch and add a timer. Build the maze escape game.', 'scratch'), w('Variables: the virtual pet', 'Variables remember things; health and hunger bars and reactions. Stretch: rebuild the maze as a retro arcade game in MakeCode Arcade.', 'scratch')] }),
  c({ id: 'cat-2d-game-design', code: '2.1', trackName: 'Game Development & Interactive Worlds', title: '2D game design fundamentals', path: 'kids', position: 4, band: '7-12', level: 'beginner', free: false, track: 'javascript',
    ages: 'Ages 9 to 14', studio: 'GDevelop (event-sheet game engine)', offline: 'Full (offline-ready engine)',
    summary: 'Design real 2D games with gravity, physics, collisions and scores, using visual events instead of code.',
    goal: 'Learners build a platformer, a space shooter and an endless runner using the event, condition and action workflow.',
    detail: 'Introduces the core principles of game architecture without needing syntax first. Students configure gravity, physics, platformer mechanics, hitbox collision rules, sound triggers and dynamic scoreboards through a visual event-condition-action workflow.',
    projects: ['Side-scrolling platformer with moving obstacles, collectible coins and variable jump gravity', 'Retro space shooter with random enemy waves, laser firing and explosions', 'Top-down endless runner with rising speed and a high score'],
    outcomes: ['Explain events, conditions and actions', 'Set up gravity, jumping and collisions', 'Add sound and a scoreboard', 'Finish and share three games'],
    outline: [w('Objects, events and movement', 'Scenes, objects and the event-condition-action idea.', 'gdevelop'), w('Platformer physics', 'Gravity, jumping, platforms and collectible coins. Build the platformer.', 'gdevelop'), w('Shooter and waves', 'Hitboxes, lasers, enemy waves and explosions. Build the space shooter.', 'gdevelop'), w('Endless runner and polish', 'Speed that grows, sound effects and a saved high score.', 'gdevelop')] }),
  c({ id: 'cat-ai-literacy', code: '3.1', trackName: 'Artificial Intelligence & Data Science', title: 'AI literacy and prompt engineering', path: 'kids', position: 5, band: '7-12', level: 'beginner', free: false, track: 'python',
    ages: 'Ages 8 to 14', studio: 'desloop AI mentor sandbox (safety-filtered)', offline: 'Intermittent (buffered gateway)',
    summary: 'See how AI predicts words, where it is biased or wrong, and how to use it as a helper, not an answer machine.',
    goal: 'Learners explain how a language model predicts the next word, spot bias and wrong answers, stay safe, and write clear prompts they improve step by step.',
    detail: 'Breaks down the mystery behind modern generative models. Learners unpack how language models predict tokens, explore real cases of algorithmic bias and set digital safety rules. Students master role prompts, few-shot examples and iterative refinement so AI is a thinking assistant, not an automatic answer generator.',
    projects: ['AI-assisted interactive storyboard with world-building prompts and branching story arcs', 'Fact-checking and hallucination challenge: where AI summaries fail, and how to check the truth', 'A custom study-assistant prompt that makes practice quizzes from lesson notes'],
    outcomes: ['Explain how AI predicts the next word', 'Find bias and made-up facts in AI answers', 'Write role-based, example-based prompts and improve them', 'Use AI to learn, not to copy'],
    outline: [w('How AI predicts', 'Tokens, prediction and why answers sound sure even when wrong.', 'inapp'), w('Teach a computer', 'Train your own picture and sound models, see how it learns from examples, and where it gets things wrong (bias and safety).', 'teachable-machine'), w('Prompting well', 'Roles, examples and improving a prompt. Build the storyboard.', 'inapp'), w('Check the facts', 'Hallucination challenge, then a study-assistant prompt.', 'inapp')] }),
  c({ id: 'cat-web-foundations', code: '1.2', trackName: 'Coding & Software Engineering', title: 'Modern web: JavaScript, React and Tailwind', path: 'kids', position: 6, band: '13-17', level: 'improver', free: false, track: 'javascript',
    ages: 'Ages 13 to 17', studio: 'Built-in JavaScript lab for week 1, then Replit or Code-Server (VS Code with a terminal) with Vite, React and Tailwind', offline: 'Partial (needs the internet once to install packages)',
    summary: 'Go straight to how professionals build the web today: modern JavaScript, React components and Tailwind styling, then publish.',
    goal: 'Learners build three real apps with modern JavaScript, React components, hooks and Tailwind CSS, with responsive layouts and a dark theme, and publish one online.',
    detail: 'Skips the old page-first route. Learners start with modern JavaScript (let and const, arrow functions, arrays, objects, modules, async and fetch), then build user interfaces from React components with JSX, props and hooks, and style them with Tailwind utility classes, responsive breakpoints and dark mode. HTML and CSS are learnt inside the work as the markup and styles the components produce, not as a separate first course.',
    projects: ['Personal portfolio built from React components and styled with Tailwind', 'Quiz app with state, score tracking and instant feedback', 'Habit tracker with create, read, update and delete saved in the browser, with a dark theme'],
    outcomes: ['Write modern JavaScript with modules, arrow functions, arrays, objects and fetch', 'Build interfaces from React components with props and state', 'Style responsive, dark-mode-ready screens with Tailwind', 'Save data in the browser and publish an app online'],
    outline: [w('Modern JavaScript', 'let and const, functions, arrays, objects, modules and fetch. Small programs that run at once.', 'inapp'), w('React components', 'JSX, props and building a screen from parts. Start the portfolio.', 'replit'), w('State and events', 'useState, handling clicks and forms. Build the quiz app.', 'replit'), w('Tailwind and saving data', 'Utility classes, responsive layout, dark mode and local storage. Build the habit tracker.', 'replit')] }),
  c({ id: 'cat-electronics', code: '4.1', trackName: 'Robotics & Embedded Systems', title: 'Electronics, logic circuits and simulations', path: 'both', position: 7, band: '7-12', level: 'beginner', free: false, track: 'javascript',
    ages: 'Ages 10+', studio: 'desloop Circuit lab (virtual breadboard and simulator) and micro:bit', offline: 'Full (client-side rendering)',
    summary: 'Hardware engineering with no parts to buy: voltage, current, resistance, logic gates, LEDs and sensors.',
    goal: 'Learners wire virtual breadboards and build a traffic-light system and a light-activated night light.',
    detail: 'Hands-on hardware engineering without expensive parts. Students learn voltage, current, resistance and Ohm\'s Law, then wire virtual breadboards with resistors, push buttons, potentiometers and logic gates (AND, OR, NOT) to control LEDs and buzzers.',
    projects: ['Timed smart traffic-light system with a pedestrian button override', 'Light-activated night light using a simulated light sensor (LDR) and a transistor switch'],
    outcomes: ['Explain voltage, current and resistance and use Ohm\'s Law', 'Wire a breadboard with LEDs, buttons and resistors', 'Use AND, OR and NOT gates', 'Program a micro:bit to sense and react', 'Build and test two real-life circuits'],
    outline: [w('Electricity basics', 'Voltage, current, resistance and Ohm\'s Law; light an LED safely.', 'circuit-lab'), w('Buttons and logic gates', 'Push buttons, AND, OR, NOT, and a light that needs two switches.', 'circuit-lab'), w('Timed traffic light', 'A tiny programmable computer: sequence LEDs with a pedestrian button on a micro:bit.', 'microbit'), w('Light-sensing night light', 'A light sensor and a transistor switch in the Circuit lab.', 'circuit-lab')] }),
  c({ id: 'cat-python-problem-solving', code: '1.3', trackName: 'Coding & Software Engineering', title: 'Python programming and problem solving', path: 'both', position: 8, band: '13-17', level: 'improver', free: false, track: 'python',
    ages: 'Ages 11+', studio: 'JupyterLite (Python in the browser, nothing to install)', offline: 'Full (in-browser runtime)',
    summary: 'Move from blocks to real Python: data types, functions, lists, dictionaries, errors and files.',
    goal: 'Learners write clean Python with functions, collections, exception handling and file input and output, and debug with method.',
    detail: 'Bridges visual blocks to professional text scripting. Students master basic data types, string formatting, custom functions, lists and dictionaries, exception handling and simple file input and output. The focus is clean syntax, algorithmic thinking and methodical debugging.',
    projects: ['Branching text adventure game with nested conditions and state tracking', 'Personal expense calculator with automatic percentage breakdowns', 'Grade converter and report generator that reads a list of simulated student records'],
    outcomes: ['Use types, strings and functions', 'Organise data in lists and dictionaries', 'Handle errors and read and write files', 'Debug step by step'],
    outline: [w('Types, strings and functions', 'The building blocks; format text; write functions.', 'jupyterlite'), w('Lists and dictionaries', 'Group and look up data. Build the expense calculator.', 'jupyterlite'), w('Decisions and state', 'Nested conditions and tracking state. Build the text adventure.', 'jupyterlite'), w('Errors and files', 'Exceptions and files. Build the grade report generator.', 'jupyterlite')] }),
  c({ id: 'cat-data-science-ml', code: '3.2', trackName: 'Artificial Intelligence & Data Science', title: 'Data science and machine learning basics', path: 'both', position: 9, band: '13-17', level: 'improver', free: false, track: 'python',
    ages: 'Ages 14+', studio: 'JupyterLite with Pandas, Matplotlib and scikit-learn', offline: 'Full (WebAssembly in the browser)',
    summary: 'Clean data, find patterns, draw charts and train your first models.',
    goal: 'Learners clean and summarise data, draw clear charts and build and judge simple regression and classification models.',
    detail: 'Empowers learners to make sense of real data. Students clean missing values, normalise tables, compute statistics and build clear charts. The course then covers introductory supervised machine learning: regression trends, classification trees and accuracy measures.',
    projects: ['Regional weather trend visualiser: seasonal rainfall and temperature over several years', 'Customer sentiment analyser that sorts short reviews into positive, negative and neutral', 'Student performance predictor that finds study habits linked to results, using a decision tree'],
    outcomes: ['Clean and summarise a dataset', 'Draw charts that tell the truth', 'Train a simple regression and a decision tree', 'Judge a model with accuracy, and say what it cannot do'],
    outline: [w('Clean the data', 'Missing values, normalising and summary statistics.', 'jupyterlite'), w('Charts that explain', 'Matplotlib. Build the weather trend visualiser.', 'jupyterlite'), w('Regression and trends', 'Predict a number and judge the fit.', 'jupyterlite'), w('Classification, trees and a demo', 'Sentiment analyser and the student performance predictor. Stretch: share a small model demo on Hugging Face Spaces.', 'jupyterlite')] }),
  c({ id: 'cat-fullstack-dev', code: '1.4', trackName: 'Coding & Software Engineering', title: 'Full-stack with TypeScript, React and Next.js', path: 'both', position: 10, band: '13-17', level: 'builder', free: false, track: 'javascript',
    ages: 'Ages 15+', studio: 'Code-Server (VS Code with a terminal in the browser)', offline: 'Hybrid (local workspace sync)',
    summary: 'The professional path: TypeScript, React components, Next.js routing and APIs, databases, sign-in and Git, finishing with two real apps.',
    goal: 'Learners build and publish a community noticeboard and a mini online shop, using TypeScript, React components, Next.js routing and route handlers, a SQL database, sessions and Git.',
    detail: 'A rigorous pathway for aspiring software professionals. Students learn component architecture, state, dynamic routing, using REST APIs, relational schema design with SQL, user session sign-in and Git version control workflows.',
    projects: ['Community noticeboard app: sign-up, categorised posts and threaded comments', 'Mini online shop: product filters, a basket, and a simulated Mobile Money payment flow'],
    outcomes: ['Structure an app with components and state', 'Add routes and call a REST API', 'Design a SQL schema and protect pages with sign-in', 'Use Git branches and ship an app'],
    outline: [w('TypeScript and components', 'Typed React components, props and state.', 'code-server'), w('Next.js routing and APIs', 'App Router pages, dynamic routes, route handlers and calling a REST API.', 'code-server'), w('Data and sign-in', 'SQL tables, sessions and a protected noticeboard.', 'code-server'), w('Git and shipping', 'Branches, pull requests, and the mini shop with a simulated Mobile Money flow.', 'github')] }),
  c({ id: 'cat-advanced-game', code: '2.2', trackName: 'Game Development & Interactive Worlds', title: 'Advanced game mechanics and publishing', path: 'both', position: 11, band: '13-17', level: 'builder', free: false, track: 'javascript',
    ages: 'Ages 14+', studio: 'GDevelop with JavaScript extensions and custom behaviours', offline: 'Full (offline-ready engine)',
    summary: 'Systems-level game design: enemy AI, custom physics, generated levels, performance and publishing.',
    goal: 'Learners build a multi-level action RPG and a turn-based puzzle strategy game, and publish them for the web and phones.',
    detail: 'Explores systems-level game design. Students implement state machines for enemy AI, write JavaScript behaviours for complex physics, build procedural tile-map levels, tune performance on mobile screens and build cross-platform web packages.',
    projects: ['Multi-level action RPG with quests, inventory, enemy health bars and melee hitboxes', 'Grid-based puzzle strategy game with turn-based rules and touch controls for phones'],
    outcomes: ['Build an enemy with a state machine', 'Write a custom JavaScript behaviour', 'Generate levels with tile maps', 'Tune a game for phones and publish it'],
    outline: [w('State machines and enemy AI', 'Patrol, chase and attack states.', 'gdevelop'), w('Custom behaviours', 'JavaScript extensions for physics and combat.', 'gdevelop'), w('Levels, quests and inventory', 'Procedural tile maps and an item system. Build the action RPG.', 'gdevelop'), w('Mobile, performance and publishing', 'Touch controls, speed, and a web package. Build the puzzle strategy game.', 'gdevelop')] }),
  c({ id: 'cat-iot-automation', code: '4.2', trackName: 'Robotics & Embedded Systems', title: 'Smart devices and IoT automation', path: 'both', position: 12, band: '13-17', level: 'builder', free: false, track: 'python',
    ages: 'Ages 14+', studio: 'Python and MicroPython workflows with local network emulators', offline: 'Full (local network simulation)',
    summary: 'Code meets hardware: sensors, Wi-Fi, MQTT and HTTP, low power and trigger-action automation.',
    goal: 'Learners program simulated boards that read sensors, talk over a network and act automatically, and build two community-focused projects.',
    detail: 'Teaches the meeting of software and physical computing. Learners explore how microcontrollers talk to sensors and network gateways over Wi-Fi, MQTT and HTTP, with an emphasis on local offline networking, low-power sleep and trigger-action automation.',
    projects: ['Smart energy monitor that reads simulated voltage spikes and sends limit alerts', 'Community battery saver that shares power by the solar reserve level'],
    outcomes: ['Read sensors with MicroPython', 'Send data with MQTT and HTTP', 'Use sleep to save power', 'Write trigger-action rules'],
    outline: [w('Boards and sensors', 'Program a real board in a simulator with MicroPython: blink, beep, read a sensor and drive a motor or servo.', 'wokwi'), w('Talking over a network', 'Wi-Fi, HTTP and MQTT with a local emulator.', 'wokwi'), w('Low power and triggers', 'Sleep states and trigger-action rules. Build the energy monitor.', 'wokwi'), w('Community battery saver', 'Share power by solar reserve.', 'wokwi')] }),
  c({ id: 'cat-ethical-hacking', code: '6.2', trackName: 'Cybersecurity & Digital Citizenship', title: 'Ethical hacking and network defence foundations', path: 'both', position: 13, band: '13-17', level: 'builder', free: false, track: 'python',
    ages: 'Ages 14+', studio: 'Guided web terminal and sandboxed network inspection canvas', offline: 'Full (sandboxed virtual shell)',
    summary: 'How the internet is defended: networks, DNS, HTTPS, encryption, common attacks and hardening, in a safe sandbox only.',
    goal: 'Learners explain how the internet works and how it is protected, and build two defensive tools. All practice is in a legal sandbox, never on real systems.',
    detail: 'Introduces the defensive architecture of the internet. Students demystify the OSI model, IP addressing, DNS and the TLS and HTTPS handshake. They study symmetric and asymmetric encryption, hash checks, common attack surfaces (SQL injection, cross-site scripting) and basic hardening.',
    projects: ['Password strength auditor and entropy calculator written in Python', 'Sandboxed packet inspector comparing readable and encrypted traffic'],
    outcomes: ['Explain the OSI model, IP addresses, DNS and HTTPS', 'Tell symmetric from asymmetric encryption and use hashes', 'Describe SQL injection and cross-site scripting and how to prevent them', 'Know the law and ethics: practise only where you have permission'],
    outline: [w('How the network works', 'OSI model, IP addresses and DNS.', 'inapp'), w('Secret codes, encryption and hashes', 'Encoding, ciphers, symmetric and asymmetric encryption, hashes and the HTTPS handshake.', 'cyberchef'), w('Attacks, puzzles and hardening', 'SQL injection and cross-site scripting, and how to defend; beginner capture-the-flag puzzles in a safe lab. Build the password auditor.', 'picoctf'), w('Packet inspector', 'Compare readable and encrypted traffic in the sandbox. Law and ethics.', 'inapp')] }),

  // ---------------- adults, chosen order ----------------
  c({ id: 'adult-web-start', title: 'Modern web development for adults', path: 'adult', position: 1, band: 'adult', level: 'beginner', free: true, track: 'javascript',
    summary: 'Go straight to the tools used today: JavaScript, React and Tailwind. Build and publish a real site for yourself or a small business. The first course is free.',
    goal: 'Adults learn modern JavaScript, build a small site from React components, style it with Tailwind so it works on a phone, and publish it online.',
    outcomes: ['Write and run modern JavaScript', 'Build a page from React components', 'Style it with Tailwind so it works on a phone', 'Publish and share the link'],
    outline: [w('JavaScript first steps', 'Variables, functions, lists and objects, run in the browser straight away.', 'inapp'), w('Build with React', 'Components, props and a first page made from parts.', 'codespaces'), w('Style with Tailwind', 'Utility classes, mobile-first layout and dark mode.', 'codespaces'), w('Publish it', 'Put it online and share the link.', 'github')] }),
  c({ id: 'adult-ai-apps', title: 'AI apps for everyday work', path: 'adult', position: 2, band: 'adult', level: 'improver', free: false, track: 'python',
    summary: 'Understand modern AI and build a small useful AI tool.',
    goal: 'Adults learn how AI models work, use them well and safely, and publish a small AI demo.',
    outcomes: ['Explain what AI can and cannot do', 'Write clear prompts', 'Use a model in code', 'Publish an AI demo and judge its risks'],
    outline: [w('How AI works', 'Models, data and limits.', 'colab'), w('Prompting well', 'Clear instructions and checking answers.', 'colab'), w('AI in code', 'Call a model from Python.', 'colab'), w('Publish a demo', 'A small AI tool on Hugging Face Spaces.', 'hf-spaces')] }),
  c({ id: 'adult-cloud-devops', title: 'Cloud and DevOps basics', path: 'adult', position: 3, band: 'adult', level: 'improver', free: false, track: 'javascript',
    summary: 'Use Git, cloud editors and automated builds to ship software.',
    goal: 'Adults version their work, use a cloud development machine and set up a simple automated check.',
    outcomes: ['Use Git and GitHub', 'Work in a cloud development environment', 'Automate a test or build', 'Explain how software reaches users'],
    outline: [w('Git and GitHub', 'Commits, branches, pull requests.', 'github'), w('A computer in the cloud', 'Codespaces for development.', 'codespaces'), w('Automate checks', 'A simple automated workflow.', 'github'), w('Ship it', 'Release a small project.', 'codespaces')] }),
  c({ id: 'adult-tech-business', title: 'Tech entrepreneurship', path: 'adult', position: 4, band: 'adult', level: 'builder', free: false, track: 'javascript',
    summary: 'Turn an idea into a tested product and a first customer.',
    goal: 'Adults pick a real local problem, build a simple prototype, test it with real people and write a one-page plan.',
    outcomes: ['Find a problem worth solving', 'Build a quick prototype', 'Test it with real users', 'Write a one-page plan and pricing'],
    outline: [w('Find the problem', 'Talk to people, choose one problem.', 'inapp'), w('Prototype fast', 'Build the smallest useful version.', 'replit'), w('Test with users', 'Learn from real feedback.', 'github'), w('Plan and launch', 'Pricing, plan and first customers.', 'inapp')] }),
];

/**
 * The finished list: the original courses plus the ones written from the Ghana (NaCCA/GES), Cambridge and Oxford computing syllabi,
 * with extra weeks added where a topic needs more than a month. Positions come from the order lists in curriculum-extra.ts:
 * children follow KIDS_ORDER (courses on both paths sit at their place in it), and adult-only courses take the lowest numbers the shared courses do not use.
 */
const joined = [...BASE, ...NEW_COURSES.map((x) => c({ ...x, position: 0, free: false }))].map((x) => {
  const more = EXTENSIONS[x.id];
  if (!more) return x;
  const outline = [...x.outline, ...more];
  return { ...x, outline, weeks: outline.length };
});
const shared = new Set(joined.filter((x) => x.path === 'both').map((x) => KIDS_ORDER.indexOf(x.id) + 1));
const freeSlots: number[] = []; for (let i = 1; freeSlots.length < ADULT_ORDER.length; i++) if (!shared.has(i)) freeSlots.push(i);
export const CURRICULUM: CurriculumCourse[] = joined.map((x) => ({
  ...x,
  position: x.path === 'adult' ? freeSlots[ADULT_ORDER.indexOf(x.id)] ?? 99 : KIDS_ORDER.indexOf(x.id) + 1,
}));

/** One in-depth course per outside tool, from tool-courses.ts. Positions start at 1000 so they never mix with the ordered path. */
export const TOOL_SPECS: ToolCourse[] = [...TOOL_COURSES_A, ...TOOL_COURSES_B];
const TRACK_BY_CATEGORY: Record<string, string> = { code: 'javascript', game: 'javascript', ai: 'python', robotics: 'python', security: 'python', learn: 'python' };
export const toolCourseId = (key: string) => `tool-${key}`;
export const TOOL_CURRICULUM: CurriculumCourse[] = TOOL_SPECS.flatMap((t, i) => {
  const tool = toolByKey(t.key);
  if (!tool) return [];
  const kids = tool.bands.includes('7-12');
  return [{
    id: toolCourseId(t.key), kind: 'tool' as const, toolKey: t.key, title: t.title, path: kids || tool.bands.includes('13-17') ? 'both' as const : 'adult' as const,
    position: 1000 + i, band: tool.bands[0], level: t.level, free: false, weeks: t.weeks.length, summary: t.summary, goal: t.goal,
    ages: tool.bands.includes('7-12') ? 'Ages 7 and up' : tool.bands.includes('13-17') ? 'Ages 13 and up' : 'Adults', trackName: 'Tool studio',
    track: TRACK_BY_CATEGORY[tool.category] ?? 'python', studio: undefined, offline: undefined,
    outcomes: [...t.features.slice(0, 3).map((f) => `Use ${f} with confidence`), `Finish a project: ${t.project}`].map((x) => x.slice(0, 240)),
    outline: t.weeks.map((w) => ({ title: w.title, goal: w.focus, tool: t.key })),
    toolTasks: t.weeks.map((w) => ({ tasks: w.tasks, check: w.check })), features: t.features, finalProject: t.project,
  }];
});

export const curriculumById = (id: string) => CURRICULUM.find((x) => x.id === id) ?? TOOL_CURRICULUM.find((x) => x.id === id);

const TOOL_NAME: Record<string, string> = {};
export const setToolNames = (m: Record<string, string>) => Object.assign(TOOL_NAME, m);

const AUDIENCE: Record<string, string> = {
  '7-12': 'children aged 7 to 12: very short sentences, everyday words, tiny steps, lots of doing, every concept tied to something they know at home or school',
  '13-17': 'teenagers aged 13 to 17: clear, respectful, project-led, with real-world uses they can relate to',
  adult: 'adult learners: practical, respectful of their time, tied to work, business or family income',
  all: 'a mixed audience: keep wording simple',
};

/**
 * The default targeted prompt for a course. It is what the Course builder receives as "extra instructions"
 * (the integrator adds house rules, audience, tools and output format around it). Admins can edit it and save their own version.
 */
function buildPrompt(course: CurriculumCourse, keep: { detail: boolean; projects: boolean; weekGoals: boolean; framework: boolean }): string {
  const weeks = course.outline.map((x, i) => `Week ${i + 1} - ${x.title}${keep.weekGoals ? `: ${x.goal}` : ''}. Practical in ${x.tool === 'inapp' ? 'the in-app lab' : x.tool}.`).join('\n');
  const text = [
    `COURSE: ${course.code ? `${course.code} ` : ''}${course.title}. For ${course.ages ? `${course.ages}: ` : ''}${AUDIENCE[course.band] ?? AUDIENCE.all}.`,
    `GOAL: ${course.goal}`,
    ...(keep.framework && course.framework ? [`ALIGNED WITH: ${course.framework}. Use our own examples and wording; do not copy those documents.`] : []),
    ...(keep.detail && course.detail ? [`COVER: ${course.detail}`] : []),
    ...(keep.projects && course.projects ? [`KEY PROJECTS (each ends in one the learner can show): ${course.projects.join('; ')}.`] : []),
    ...(course.studio ? [`STUDIO TOOL: ${course.studio}. Hints only: never give the full answer, give up to three escalating hints (concept, structure, then the exact spot).`] : []),
    `BY THE END THE LEARNER CAN: ${course.outcomes.join('; ')}.`,
    `WEEKLY PLAN (keep this order and one part per week):\n${weeks}`,
    `Each week: read, try, then a practical that makes something the learner can show, and a short quiz. Explain what it is, what it does and where it is used in real life in Ghana. Never repeat a lesson from an earlier week.`,
  ].join('\n');
  return text;
}

/** The builder prompt for a tool course: 90% hands-on, click-by-click, only features that are on the checklist. */
function toolPrompt(course: CurriculumCourse, keep: { tasks: boolean; features: boolean; goals: boolean }): string {
  const tool = course.toolKey ? toolByKey(course.toolKey)?.name ?? course.toolKey : '';
  const short = (t: string) => t.split(' → ')[0].replace(/\.$/, '').slice(0, 70);
  const weeks = course.outline.map((x, i) => `W${i + 1} ${x.title}${keep.goals ? ` (${x.goal})` : ''}${keep.tasks ? `: ${(course.toolTasks?.[i]?.tasks ?? []).map(short).join('; ')}` : ''}`).join('\n');
  return [
    `TOOL COURSE on ${tool}. For ${course.ages ?? ''}: ${AUDIENCE[course.band] ?? AUDIENCE.all}.`,
    `RULES: about 90% hands-on. Every lesson is click-by-click steps in ${tool} that end with "You should see ...". Only one short 5-question check per week. Say what a screen or button is called and what it does. Tell the learner to look for features by name, as menus change. Cover every feature on the checklist, invent none.`,
    `PLAN, one part a week:\n${weeks}`,
    ...(keep.features ? [`FEATURE CHECKLIST: ${(course.features ?? []).join(', ')}.`] : []),
    `FINAL PROJECT: ${course.finalProject ?? ''}`,
    ...(course.toolKey && ['tryhackme', 'hackthebox', 'overthewire', 'picoctf', 'cyberchef'].includes(course.toolKey) ? ['SAFETY: only the challenges, rooms and machines the site provides. Never other systems.'] : []),
  ].join('\n');
}

export function defaultPrompt(course: CurriculumCourse): string {
  if (course.kind === 'tool') {
    for (const keep of [{ tasks: true, features: true, goals: false }, { tasks: true, features: false, goals: false }, { tasks: false, features: true, goals: true }, { tasks: false, features: true, goals: false }, { tasks: false, features: false, goals: false }]) {
      const t = toolPrompt(course, keep); if (t.length <= 2000) return t;
    }
    return toolPrompt(course, { tasks: false, features: false, goals: false }).slice(0, 1997) + '...';
  }
  // Fit the 2,000 character limit of the builder by dropping the least important parts first, never the weekly plan.
  for (const keep of [
    { detail: true, projects: true, weekGoals: true, framework: true }, { detail: false, projects: true, weekGoals: true, framework: true },
    { detail: false, projects: false, weekGoals: true, framework: true }, { detail: false, projects: false, weekGoals: true, framework: false }, { detail: false, projects: false, weekGoals: false, framework: false },
  ]) { const t = buildPrompt(course, keep); if (t.length <= 2000) return t; }
  return buildPrompt(course, { detail: false, projects: false, weekGoals: false, framework: false }).slice(0, 1997) + '...';
}
