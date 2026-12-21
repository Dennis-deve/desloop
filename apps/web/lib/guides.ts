export interface Guide { slug: string; title: string; description: string; level: string; sections: { h: string; p: string[] }[]; try?: string }

/** Public how-to guides. Real, accurate, useful pages for people who search the web, each pointing to the free first course. */
export const GUIDES: Guide[] = [
  {
    slug: 'what-is-html', title: 'What is HTML? A simple guide for beginners and kids', level: 'Beginner · ages 7+',
    description: 'HTML is the language that gives every web page its structure. Learn what it is, what tags are, and write your first page in five minutes.',
    sections: [
      { h: 'HTML in one sentence', p: ['HTML stands for HyperText Markup Language. It is the code that tells a browser what is on a web page: a heading, a paragraph, a picture, a link.', 'Think of a page as a house. HTML is the walls and rooms. CSS (colours and style) is the paint. JavaScript (behaviour) is the electricity.'] },
      { h: 'Tags: the building blocks', p: ['HTML is written with tags. A tag is a word inside angle brackets. Most tags come in pairs: one that opens and one that closes, with a slash.', 'For example <h1>Hello</h1> makes a big heading that says Hello. <p>My first page</p> makes a paragraph. If you forget the closing tag, the browser has to guess where the thing ends, and the page can look wrong.'] },
      { h: 'The parts of a page', p: ['Every page has a head (information about the page, like its title) and a body (everything people see). Headings go from <h1>, the biggest, down to <h6>. Links use the <a> tag with an href, which is the address to go to. Pictures use <img> with a src and a short alt description for people who cannot see the image.'] },
      { h: 'Where HTML is used in real life', p: ['Every website you have used is built on HTML: school portals, online shops, news sites, and the page that opens when you tap a link in WhatsApp. Even mobile apps often show HTML inside them. Learning it is the first step to making your own website, a shop page for a small business, or a portfolio.'] },
    ],
    try: '<h1>My first page</h1>\n<p>Hello! I am learning to build websites.</p>',
  },
  {
    slug: 'what-is-css', title: 'What is CSS? Colours, fonts and layout explained simply', level: 'Beginner · ages 7+',
    description: 'CSS controls how a web page looks. Learn what it does, how a rule is written, and how to change colours and text.',
    sections: [
      { h: 'CSS makes pages look good', p: ['CSS stands for Cascading Style Sheets. If HTML is the structure of a page, CSS is the style: colours, fonts, sizes, spacing and layout.', 'The same HTML can look plain or beautiful depending on its CSS.'] },
      { h: 'How a CSS rule is written', p: ['A rule has a selector (what to style) and declarations (how to style it) inside curly brackets. For example: h1 { color: blue; } turns every main heading blue.', 'Each declaration is a property, a colon, a value and a semicolon. background-color changes the background. font-size changes the size of text.'] },
      { h: 'Where CSS is used in real life', p: ['Every website you like the look of uses CSS. Brands use it to keep the same colours and fonts everywhere. It also makes pages adjust to small phone screens, which matters because most people in Africa browse on a phone.'] },
    ],
    try: 'h1 { color: blue; }\nbody { background-color: lightyellow; }',
  },
  {
    slug: 'what-is-javascript', title: 'What is JavaScript? Make web pages that do things', level: 'Beginner · ages 10+',
    description: 'JavaScript is the programming language of the web. Learn what a variable is and how to make a page respond to a click.',
    sections: [
      { h: 'JavaScript makes pages interactive', p: ['JavaScript is a programming language that runs in your browser. It makes a page respond: a menu opens when you tap it, a form checks your answers, a game moves when you press a key.'] },
      { h: 'Variables: boxes with names', p: ['A variable stores a value so you can use it later. In JavaScript you can write let name = "Ama"; and then use name anywhere. console.log(name) shows it in the browser console, a hidden panel developers use to see what their code is doing.'] },
      { h: 'Where JavaScript is used in real life', p: ['Online shops use it for carts and checking out. Mobile money web pages use it to check a number before you send. Maps, chat and video sites all use it. It is one of the most used programming languages in the world, so it is a strong first language for a career in tech.'] },
    ],
    try: 'let name = "Ama";\nconsole.log("Hello, " + name);',
  },
  {
    slug: 'what-is-ai', title: 'What is AI? A clear explanation for kids, parents and adults', level: 'Everyone',
    description: 'AI is software that learns patterns from examples. Learn what it can and cannot do, and how to use an AI tutor safely.',
    sections: [
      { h: 'AI in simple words', p: ['Artificial intelligence (AI) is software that learns patterns from lots of examples instead of following only fixed rules. A photo app that recognises faces, a phone that understands speech, and a chatbot that writes answers all use AI.'] },
      { h: 'What AI is good and bad at', p: ['AI is good at spotting patterns, summarising, translating and giving ideas. It can still be wrong, and it can say wrong things with confidence. It does not understand the world the way a person does. Always check important facts with a teacher, a book or a trusted website.'] },
      { h: 'Using an AI tutor safely', p: ['Never share your full name, address, school, phone number or passwords with any AI. Use it to learn, not to copy: ask for a hint, not the whole answer. Tell a trusted grown-up if something an AI says makes you feel uncomfortable.'] },
    ],
  },
];
export const guideBySlug = (s: string) => GUIDES.find((g) => g.slug === s);
