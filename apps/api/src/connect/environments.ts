import { GUIDES } from './tool-guides';
export type Band = '7-12' | '13-17' | 'adult';
export interface Tool {
  key: string; name: string; category: 'code' | 'game' | 'ai' | 'robotics' | 'security' | 'learn';
  url: string; summary: string; bands: Band[]; note?: string;
  /** Filled in from tool-guides.ts: how to use it, and where a new project starts. */
  newProjectUrl?: string; guide?: string[]; shareHint?: string; canShare?: boolean;
}
const KIDS: Band[] = ['7-12', '13-17', 'adult'], TEENS: Band[] = ['13-17', 'adult'], ADULT: Band[] = ['adult'];

/**
 * Outside tools we point learners to. They open in a new tab and are not run by desloop.
 * Age rules follow each site's own terms; security practice sites are for adults only, and only against targets the site provides.
 */
const BASE: Tool[] = [
  { key: 'vscode-web', name: 'VS Code for the Web', category: 'code', url: 'https://vscode.dev', summary: 'A full code editor in the browser. No install.', bands: TEENS },
  { key: 'code-server', name: 'Code-Server (VS Code in the cloud)', category: 'code', url: process.env.CODE_SERVER_URL || 'https://vscode.dev', summary: 'A full VS Code with a terminal in the browser, run by desloop or your school. Falls back to the plain browser editor if no Code-Server is set up.', bands: TEENS, note: 'Your teacher or desloop gives you the sign-in password. Never type a password from another site here.' },
  { key: 'github', name: 'GitHub', category: 'code', url: 'https://github.com', summary: 'Keep your projects safe and show them to the world. Use "Save to GitHub" on this page.', bands: TEENS, note: 'GitHub requires users to be 13 or older.' },
  { key: 'codespaces', name: 'GitHub Codespaces', category: 'code', url: 'https://github.com/codespaces', summary: 'A coding computer in the cloud, with free hours each month.', bands: ADULT },
  { key: 'replit', name: 'Replit', category: 'code', url: 'https://replit.com', summary: 'Write and run code in many languages in the browser.', bands: TEENS },
  { key: 'makecode-arcade', name: 'MakeCode Arcade', category: 'game', url: 'https://arcade.makecode.com', summary: 'Build retro games with blocks or JavaScript.', bands: KIDS },
  { key: 'scratch', name: 'Scratch', category: 'game', url: 'https://scratch.mit.edu', summary: 'Make stories, games and animations with blocks.', bands: KIDS },
  { key: 'godot-web', name: 'Godot web editor', category: 'game', url: 'https://editor.godotengine.org', summary: 'A real game engine that runs in the browser.', bands: TEENS },
  { key: 'gdevelop', name: 'GDevelop', category: 'game', url: 'https://editor.gdevelop.io', summary: 'Make 2D games with visual events instead of code. Works in the browser.', bands: KIDS },
  { key: 'unity-learn', name: 'Unity Learn', category: 'game', url: 'https://learn.unity.com', summary: 'Free lessons for the engine behind many mobile games.', bands: TEENS },
  { key: 'roblox-studio', name: 'Roblox Creator Hub', category: 'game', url: 'https://create.roblox.com', summary: 'Build and publish games on Roblox.', bands: TEENS, note: 'Roblox sets its own age rules. A parent should set up the account.' },
  { key: 'colab', name: 'Google Colab', category: 'ai', url: 'https://colab.research.google.com', summary: 'Run Python notebooks and train small AI models with free computing.', bands: ADULT },
  { key: 'jupyterlite', name: 'JupyterLite', category: 'ai', url: 'https://jupyter.org/try-jupyter/lab/', summary: 'Python notebooks that run in your browser.', bands: TEENS },
  { key: 'hf-spaces', name: 'Hugging Face Spaces', category: 'ai', url: 'https://huggingface.co/spaces', summary: 'Try and share small AI apps.', bands: TEENS },
  { key: 'kaggle-learn', name: 'Kaggle Learn', category: 'ai', url: 'https://www.kaggle.com/learn', summary: 'Short free courses on data and machine learning.', bands: TEENS },
  { key: 'teachable-machine', name: 'Teachable Machine', category: 'ai', url: 'https://teachablemachine.withgoogle.com', summary: 'Teach a computer to recognise pictures or sounds, no code.', bands: KIDS, note: 'Uses the camera or microphone. Ask a grown-up first.' },
  { key: 'microbit', name: 'micro:bit MakeCode', category: 'robotics', url: 'https://makecode.microbit.org', summary: 'Program the micro:bit board, with a simulator if you have no board.', bands: KIDS },
  { key: 'circuit-lab', name: 'desloop Circuit lab', category: 'robotics', url: '/learn/circuit-lab', summary: 'Our own virtual breadboard. Wire batteries, resistors, LEDs, buttons, light sensors, logic gates and a transistor, read volts and milliamps, and save the circuit to your projects. Works offline.', bands: KIDS },
  { key: 'tinkercad', name: 'Tinkercad Circuits', category: 'robotics', url: 'https://www.tinkercad.com/circuits', summary: 'Build and test Arduino circuits on screen.', bands: TEENS },
  { key: 'wokwi', name: 'Wokwi', category: 'robotics', url: 'https://wokwi.com', summary: 'Simulate Arduino, ESP32 and Raspberry Pi Pico projects.', bands: TEENS },
  { key: 'ros-docs', name: 'ROS 2 documentation', category: 'robotics', url: 'https://docs.ros.org', summary: 'The standard toolkit for real robots.', bands: ADULT },
  { key: 'picoctf', name: 'picoCTF', category: 'security', url: 'https://picoctf.org', summary: 'Capture-the-flag puzzles made for learners.', bands: TEENS },
  { key: 'cyberchef', name: 'CyberChef', category: 'security', url: 'https://gchq.github.io/CyberChef/', summary: 'Decode and transform data, a favourite of security people.', bands: TEENS },
  { key: 'tryhackme', name: 'TryHackMe', category: 'security', url: 'https://tryhackme.com', summary: 'Guided security rooms in a safe, provided lab.', bands: ADULT, note: 'Practise only on the machines the site gives you.' },
  { key: 'hackthebox', name: 'Hack The Box Academy', category: 'security', url: 'https://academy.hackthebox.com', summary: 'Structured security courses with provided labs.', bands: ADULT, note: 'Practise only on the machines the site gives you.' },
  { key: 'overthewire', name: 'OverTheWire wargames', category: 'security', url: 'https://overthewire.org/wargames/', summary: 'Learn command-line security one level at a time.', bands: ADULT },
];

export const TOOLS: Tool[] = BASE.map((t) => { const g = GUIDES[t.key]; return g ? { ...t, newProjectUrl: g.newProjectUrl, guide: g.guide, shareHint: g.shareHint, canShare: !!g.link } : t; });
export const toolByKey = (k: string) => TOOLS.find((t) => t.key === k);

export function toolsFor(band: Band): Tool[] { return TOOLS.filter((t) => t.bands.includes(band)); }
