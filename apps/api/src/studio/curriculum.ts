import { Band } from '../connect/environments';

/** One week of a course: what is learned and the real tool used for that week's practical. */
export interface Week { title: string; goal: string; tool: string }
export interface CurriculumCourse {
  id: string; title: string; path: 'kids' | 'adult'; position: number; band: Band | 'all'; level: 'beginner' | 'improver' | 'builder';
  free: boolean; weeks: number; summary: string; goal: string; outcomes: string[]; outline: Week[]; track: string;
}

const w = (title: string, goal: string, tool: string): Week => ({ title, goal, tool });
const c = (x: Omit<CurriculumCourse, 'weeks'>): CurriculumCourse => ({ ...x, weeks: x.outline.length });

/**
 * The curriculum. Children follow the kids path in this order; adults choose their own order from the adult path.
 * Each week ends in a practical in a real tool (see connect/environments.ts), and the result syncs to the learner's projects.
 */
export const CURRICULUM: CurriculumCourse[] = [
  // ---------------- children and teens, fixed order ----------------
  c({ id: 'web-start', title: 'Web start: your first pages', path: 'kids', position: 1, band: '7-12', level: 'beginner', free: true, track: 'html',
    summary: 'Build and style your first web pages and make them do something. The first course is free.',
    goal: 'Learners make a small personal website: a page about themselves, styled with colour and layout, with one button that reacts.',
    outcomes: ['Write a web page with headings, text, pictures and links', 'Change colours, fonts and layout with CSS', 'Make a button respond with a little JavaScript', 'Show the finished page to family'],
    outline: [w('Say hello with HTML', 'What a web page is; headings, paragraphs, pictures, links.', 'inapp'), w('Make it pretty with CSS', 'Colours, fonts, boxes and spacing.', 'inapp'), w('Make it move', 'A button that changes something on the page.', 'inapp'), w('Share your page', 'Put the finished page in a project and show it.', 'inapp')] }),
  c({ id: 'game-maker', title: 'Game maker: Scratch and MakeCode', path: 'kids', position: 2, band: '7-12', level: 'beginner', free: false, track: 'javascript',
    summary: 'Build your own games with blocks, then peek at the code behind them.',
    goal: 'Learners build three small games and learn loops, variables, events and simple scoring.',
    outcomes: ['Use blocks to move, jump and score points', 'Understand loops, variables and events', 'Test and fix a game that does not work', 'Finish and share a playable game'],
    outline: [w('Characters that move', 'Sprites, events and movement.', 'scratch'), w('Scores and lives', 'Variables and simple rules.', 'scratch'), w('A retro arcade game', 'Build a full game with MakeCode Arcade.', 'makecode-arcade'), w('Test, fix and share', 'Play-test with a friend and improve the game.', 'makecode-arcade')] }),
  c({ id: 'ai-explorers', title: 'AI explorers: teach a computer', path: 'kids', position: 3, band: '7-12', level: 'beginner', free: false, track: 'python',
    summary: 'Find out how computers learn by teaching one to tell things apart.',
    goal: 'Learners train their own picture and sound models and learn where AI is used and where it gets things wrong.',
    outcomes: ['Explain in simple words how a computer learns from examples', 'Train a model to recognise pictures', 'Spot when an AI is wrong and why', 'Use AI helpers safely'],
    outline: [w('What is AI?', 'AI in everyday life, with African examples such as crop and health apps.', 'teachable-machine'), w('Teach it pictures', 'Collect examples and train an image model.', 'teachable-machine'), w('Teach it sounds', 'Train a sound model.', 'teachable-machine'), w('When AI gets it wrong', 'Fairness, mistakes and staying safe.', 'teachable-machine')] }),
  c({ id: 'micro-makers', title: 'Micro makers: circuits and robots', path: 'kids', position: 4, band: '7-12', level: 'beginner', free: false, track: 'javascript',
    summary: 'Program tiny computers that light up, sense and react.',
    goal: 'Learners program a micro:bit simulator with lights, buttons and sensors and invent a small device.',
    outcomes: ['Make lights and pictures on a micro:bit', 'Read a button and a sensor', 'Program a micro:bit to react to the world', 'Explain how a real device such as a smart light works'],
    outline: [w('Light it up', 'What a tiny computer is; show pictures on its lights.', 'microbit'), w('Press and react', 'Buttons and simple decisions.', 'microbit'), w('Sense the world', 'Temperature, light and movement sensors.', 'microbit'), w('A tiny invention', 'Design a device that solves a problem at home.', 'microbit')] }),
  c({ id: 'python-start', title: 'Python first steps', path: 'kids', position: 5, band: '13-17', level: 'beginner', free: false, track: 'python',
    summary: 'Write real Python: numbers, text, decisions, loops and functions.',
    goal: 'Learners write small Python programs and finish with a quiz or text game.',
    outcomes: ['Use variables, input and output', 'Make decisions with if and loops', 'Write and reuse functions', 'Build a small game or tool'],
    outline: [w('Talk to the computer', 'Print, variables and input.', 'replit'), w('Decisions and loops', 'If, else, for and while.', 'replit'), w('Functions and lists', 'Reusable code and collections.', 'replit'), w('Build a quiz game', 'Combine everything in one program.', 'replit')] }),
  c({ id: 'js-web-apps', title: 'JavaScript web apps', path: 'kids', position: 6, band: '13-17', level: 'improver', free: false, track: 'javascript',
    summary: 'Build interactive apps and keep them safe on GitHub.',
    goal: 'Learners build a small useful web app, learn version control and publish it.',
    outcomes: ['Use JavaScript to read and change a page', 'Store and show data', 'Save work with Git and GitHub', 'Publish a working app'],
    outline: [w('The page is alive', 'DOM, events and functions.', 'vscode-web'), w('Data and lists', 'Arrays, objects and rendering lists.', 'vscode-web'), w('Save it with Git', 'Commits and a GitHub repository.', 'github'), w('Ship your app', 'Finish, polish and publish.', 'github')] }),
  c({ id: 'ai-builders', title: 'AI builders: data and models', path: 'kids', position: 7, band: '13-17', level: 'improver', free: false, track: 'python',
    summary: 'Work with data, train a model and put it in a small app.',
    goal: 'Learners clean a small dataset, train a model and show it in a simple demo.',
    outcomes: ['Load and look at data', 'Train and test a simple model', 'Read results honestly, including mistakes', 'Share a demo'],
    outline: [w('Look at the data', 'Tables, charts and questions.', 'jupyterlite'), w('Train a model', 'Learn from examples and test it.', 'jupyterlite'), w('Make it better', 'Errors, bias and improvements.', 'kaggle-learn'), w('Share a demo', 'Publish a tiny AI demo.', 'hf-spaces')] }),
  c({ id: 'cyber-safe', title: 'Cyber safe: think like a defender', path: 'kids', position: 8, band: '13-17', level: 'beginner', free: false, track: 'python',
    summary: 'Learn how passwords, codes and scams work, in safe practice puzzles.',
    goal: 'Learners understand online safety and solve beginner capture-the-flag puzzles legally and safely.',
    outcomes: ['Make and keep strong passwords', 'Explain encoding and encryption', 'Recognise scams and phishing', 'Solve beginner puzzles in a safe lab only'],
    outline: [w('Passwords and accounts', 'Strong passwords, two-step sign-in.', 'cyberchef'), w('Secret codes', 'Encoding, ciphers and hashes.', 'cyberchef'), w('Scams and phishing', 'Spot and report them.', 'cyberchef'), w('Your first puzzles', 'Beginner capture-the-flag in a safe lab.', 'picoctf')] }),
  c({ id: 'robotics-wokwi', title: 'Robotics: programming real boards', path: 'kids', position: 9, band: '13-17', level: 'improver', free: false, track: 'javascript',
    summary: 'Program Arduino-style boards in a simulator: sensors, motors and displays.',
    goal: 'Learners wire and program a simulated board with sensors and an output, then plan a robot.',
    outcomes: ['Read a sensor in code', 'Drive LEDs, buzzers and servos', 'Debug a circuit', 'Plan a small robot'],
    outline: [w('Blink and beep', 'First board program.', 'wokwi'), w('Read the world', 'Sensors and thresholds.', 'wokwi'), w('Make it move', 'Servos and motors.', 'wokwi'), w('Robot plan', 'Design a robot that helps in a school or farm.', 'wokwi')] }),

  // ---------------- adults, chosen order ----------------
  c({ id: 'adult-web-start', title: 'Web basics for adults', path: 'adult', position: 1, band: 'adult', level: 'beginner', free: true, track: 'html',
    summary: 'Build and publish a real page for yourself or a small business. The first course is free.',
    goal: 'Adults build a one-page site for a person or small business and learn the basics of HTML, CSS and a little JavaScript.',
    outcomes: ['Build a page with HTML and CSS', 'Make it work on a phone', 'Add a contact button and simple behaviour', 'Publish and share the link'],
    outline: [w('Your first page', 'HTML structure and content.', 'inapp'), w('Style it', 'CSS, colour and layout.', 'inapp'), w('Mobile-friendly', 'Responsive layout for phones.', 'inapp'), w('Publish it', 'Put it online and share the link.', 'inapp')] }),
  c({ id: 'adult-python-data', title: 'Python and data for work', path: 'adult', position: 2, band: 'adult', level: 'beginner', free: false, track: 'python',
    summary: 'Use Python to clean data, answer questions and make charts for real work.',
    goal: 'Adults learn Python and use it on a small real dataset, such as sales or attendance records.',
    outcomes: ['Write Python scripts', 'Load, clean and summarise a table', 'Make clear charts', 'Automate a boring task'],
    outline: [w('Python from zero', 'Variables, loops, functions.', 'jupyterlite'), w('Working with tables', 'Load and clean data.', 'jupyterlite'), w('Charts that explain', 'Summaries and visuals.', 'colab'), w('Automate a task', 'A script that saves hours.', 'colab')] }),
  c({ id: 'adult-ai-apps', title: 'AI apps for everyday work', path: 'adult', position: 3, band: 'adult', level: 'improver', free: false, track: 'python',
    summary: 'Understand modern AI and build a small useful AI tool.',
    goal: 'Adults learn how AI models work, use them well and safely, and publish a small AI demo.',
    outcomes: ['Explain what AI can and cannot do', 'Write clear prompts', 'Use a model in code', 'Publish an AI demo and judge its risks'],
    outline: [w('How AI works', 'Models, data and limits.', 'colab'), w('Prompting well', 'Clear instructions and checking answers.', 'colab'), w('AI in code', 'Call a model from Python.', 'colab'), w('Publish a demo', 'A small AI tool on Hugging Face Spaces.', 'hf-spaces')] }),
  c({ id: 'adult-cyber', title: 'Cybersecurity foundations', path: 'adult', position: 4, band: 'adult', level: 'beginner', free: false, track: 'python',
    summary: 'Learn the defender mindset, the command line and legal practice labs.',
    goal: 'Adults learn core security ideas and practise in legal labs only, never on systems they do not own.',
    outcomes: ['Explain common attacks and defences', 'Use the Linux command line', 'Solve beginner labs', 'Know the law and ethics of security work'],
    outline: [w('The defender mindset', 'Threats, risk and ethics.', 'cyberchef'), w('The command line', 'Linux basics.', 'overthewire'), w('Web and passwords', 'How accounts get broken and protected.', 'tryhackme'), w('Practice labs', 'Capture-the-flag in a legal lab.', 'picoctf')] }),
  c({ id: 'adult-cloud-devops', title: 'Cloud and DevOps basics', path: 'adult', position: 5, band: 'adult', level: 'improver', free: false, track: 'javascript',
    summary: 'Use Git, cloud editors and automated builds to ship software.',
    goal: 'Adults version their work, use a cloud development machine and set up a simple automated check.',
    outcomes: ['Use Git and GitHub', 'Work in a cloud development environment', 'Automate a test or build', 'Explain how software reaches users'],
    outline: [w('Git and GitHub', 'Commits, branches, pull requests.', 'github'), w('A computer in the cloud', 'Codespaces for development.', 'codespaces'), w('Automate checks', 'A simple automated workflow.', 'github'), w('Ship it', 'Release a small project.', 'codespaces')] }),
  c({ id: 'adult-game-dev', title: 'Game development', path: 'adult', position: 6, band: 'adult', level: 'improver', free: false, track: 'javascript',
    summary: 'Design and build a small game with a real game engine.',
    goal: 'Adults design a small game, build it in a real engine and learn how games ship.',
    outcomes: ['Plan a small game', 'Use an engine scene, script and assets', 'Playtest and improve', 'Publish a playable game'],
    outline: [w('Game design', 'Idea, rules and scope.', 'godot-web'), w('Scenes and scripts', 'Build the core mechanic.', 'godot-web'), w('Polish and sound', 'Make it feel good.', 'unity-learn'), w('Playtest and publish', 'Test with others and release.', 'godot-web')] }),
  c({ id: 'adult-robotics-iot', title: 'Robotics and the internet of things', path: 'adult', position: 7, band: 'adult', level: 'improver', free: false, track: 'python',
    summary: 'Program boards and sensors and learn how robots are controlled.',
    goal: 'Adults program a simulated board with sensors and learn the ideas behind robot software.',
    outcomes: ['Wire and program a board', 'Read and log sensor data', 'Control motors', 'Explain how robot software is organised'],
    outline: [w('Boards and sensors', 'Wire and read a sensor.', 'wokwi'), w('Logging data', 'Send readings somewhere useful.', 'wokwi'), w('Motion', 'Motors and servos.', 'wokwi'), w('Robot software', 'How robots are organised, with ROS 2.', 'ros-docs')] }),
  c({ id: 'adult-tech-business', title: 'Tech entrepreneurship', path: 'adult', position: 8, band: 'adult', level: 'builder', free: false, track: 'javascript',
    summary: 'Turn an idea into a tested product and a first customer.',
    goal: 'Adults pick a real local problem, build a simple prototype, test it with real people and write a one-page plan.',
    outcomes: ['Find a problem worth solving', 'Build a quick prototype', 'Test it with real users', 'Write a one-page plan and pricing'],
    outline: [w('Find the problem', 'Talk to people, choose one problem.', 'inapp'), w('Prototype fast', 'Build the smallest useful version.', 'replit'), w('Test with users', 'Learn from real feedback.', 'github'), w('Plan and launch', 'Pricing, plan and first customers.', 'inapp')] }),
];

export const curriculumById = (id: string) => CURRICULUM.find((x) => x.id === id);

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
export function defaultPrompt(course: CurriculumCourse): string {
  const weeks = course.outline.map((x, i) => `Week ${i + 1} - ${x.title}: ${x.goal} Practical in ${x.tool === 'inapp' ? 'the in-app lab' : x.tool}.`).join('\n');
  const text = [
    `COURSE: ${course.title}. For ${AUDIENCE[course.band] ?? AUDIENCE.all}.`,
    `GOAL: ${course.goal}`,
    `BY THE END THE LEARNER CAN: ${course.outcomes.join('; ')}.`,
    `WEEKLY PLAN (keep this order and one part per week):\n${weeks}`,
    `Each week: read, try, then a practical that makes something the learner can show, and a short quiz. Explain what it is, what it does and where it is used in real life in Ghana and Africa. Never repeat a lesson from an earlier week.`,
  ].join('\n');
  return text.length <= 2000 ? text : text.slice(0, 1997) + '...';
}
