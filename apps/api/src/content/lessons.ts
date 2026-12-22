import { Lesson } from './content.types';

/** Bump when any lesson changes so devices know to refresh their saved copy. */
export const CONTENT_VERSION = 3;

export const LESSONS: Lesson[] = [
  {
    id: 'html-intro',
    title: 'HTML: your first page',
    track: 'html',
    order: 1,
    minutes: 10,
    realLife: {
      whatItIs: 'HTML is the set of building blocks that tells a web browser what is on a page: headings, words, pictures and buttons.',
      whatItDoes: 'Every time you open a website, your phone or computer reads HTML to know what to show and in what order.',
      whereUsed: [
        'Your school or church website',
        'A shop page where people order food or buy phone credit',
        'News and video sites',
        'The page where a parent pays school fees online',
      ],
      youCouldBuild: 'A page for your family shop, your football team, or your own school project.',
    },
    steps: [
      {
        type: 'read',
        title: 'What is HTML?',
        body: 'HTML is the language that gives every web page its structure. A page is made of elements. Most elements have an opening tag like <p> and a closing tag like </p>, with content in between.',
        why: 'Knowing what HTML is helps you understand every website you use, from games to banking.',
      },
      {
        type: 'try',
        title: 'Write a heading',
        instructions: 'Make a big heading that says Hello using the <h1> tag.',
        starter: '<!-- type your heading below -->\n',
        mustContain: ['<h1>', '</h1>', 'hello'],
        why: 'Headings are how news sites and shops show big titles, so people know what a page is about.',
      },
      { type: 'quiz', question: 'Which tag makes a paragraph?', choices: ['<p>', '<h1>', '<img>'], answer: 0, explain: '<p> holds a paragraph of text. <h1> is a heading and <img> shows a picture.' },
      {
        type: 'try',
        title: 'Add a paragraph',
        instructions: 'Under your heading, add a paragraph about yourself using <p>.',
        starter: '<h1>Hello</h1>\n',
        mustContain: ['<h1>', '<p>', '</p>'],
        why: 'Paragraphs are the words people read on every site: menus, stories and instructions.',
      },
      { type: 'quiz', question: 'What does the closing tag </p> do?', choices: ['Starts a paragraph', 'Ends the paragraph', 'Makes text bold'], answer: 1, explain: 'The slash means "end". Every opening tag needs its closing tag so the browser knows where the element stops.' },
      {
        type: 'practical',
        title: 'Build your first project',
        brief: 'Make a small project about something you like: a game, an animation or a page. It only needs to work. Then share it and paste the link here.',
        options: [
          { tool: 'scratch', steps: ['Open Scratch and press Create.', 'Choose a sprite and make it move when you press an arrow key.', 'Press the green flag to test it.', 'Press Share, then copy the address of your project page.'], deliverable: 'The Scratch project link' },
          { tool: 'makecode-arcade', steps: ['Open MakeCode Arcade and press New Project.', 'Add a player sprite and make it move with the controller blocks.', 'Test it in the simulator on the left.', 'Press Share, publish, and copy the link.'], deliverable: 'The MakeCode share link' },
          { tool: 'github', steps: ['Make a new public repository called my-first-site.', 'Add a file called index.html with a heading and a paragraph about you.', 'Commit it.', 'Copy the address of the repository.'], deliverable: 'The GitHub repository link' },
          { tool: 'inapp', steps: ['Write a heading and a paragraph about yourself.', 'Look at the preview to check it.', 'Press Save project.'], deliverable: 'A saved page', mustContain: ['<h1', '<p'], starter: '<h1>About me</h1>\n<p>Write something here.</p>' },
        ],
        why: 'Building something real in a real tool, then sharing it, is how every developer, game maker and engineer builds a portfolio.',
      },
    ],
  },
  {
    id: 'css-colors',
    title: 'CSS: colours and fonts',
    track: 'css',
    order: 2,
    minutes: 12,
    realLife: {
      whatItIs: 'CSS is the style language. It decides the colours, sizes and fonts that make a page look nice.',
      whatItDoes: 'Without CSS every website would be plain black words on white. CSS makes a brand easy to recognise and a page easy to read.',
      whereUsed: [
        'The colours in a mobile money app',
        'Menus in your favourite game',
        'A restaurant menu page',
        'Posters and notices shown on screens',
      ],
      youCouldBuild: 'A colourful page for a birthday invitation or an advert for a small business.',
    },
    steps: [
      {
        type: 'read',
        title: 'What is CSS?',
        body: 'CSS tells the browser how things should look. A rule has a selector, which says what to style, and declarations in braces, which say how. Example: h1 { color: blue; }',
        why: 'Every app and website you like uses CSS to look friendly. Designers use it to make things beautiful.',
      },
      { type: 'quiz', question: 'In h1 { color: blue; } what is the selector?', choices: ['color', 'h1', 'blue'], answer: 1, explain: 'The selector comes first. It says which elements get the style. Here it is every h1 heading.' },
      {
        type: 'try',
        title: 'Colour a heading',
        instructions: 'Change the heading colour to red by adding a style rule.',
        starter: '<style>\n  /* write your rule here */\n</style>\n<h1>My page</h1>\n',
        mustContain: ['h1', 'color', 'red'],
        why: 'Shops use colour to catch your eye. A red sale heading is noticed faster than a grey one.',
      },
      {
        type: 'read',
        title: 'Fonts',
        body: 'Use font-size to change how big text is, for example font-size: 32px; and font-family to choose a typeface, for example font-family: Arial, sans-serif;',
        why: 'Big, clear text helps everyone read, including grandparents and people with weak eyesight. Good designers think about this.',
      },
      {
        type: 'try',
        title: 'Change the font size',
        instructions: 'Make your paragraph text 24px.',
        starter: '<style>\n  p { }\n</style>\n<p>Big words</p>\n',
        mustContain: ['font-size', '24px'],
        why: 'Websites make important words bigger so you notice them, like prices, warnings and titles.',
      },
      { type: 'quiz', question: 'Which property changes the size of text?', choices: ['font-size', 'text-color', 'size-font'], answer: 0, explain: 'font-size sets the size. color sets the colour of text.' },
    ],
  },
  {
    id: 'js-first',
    title: 'JavaScript: first steps',
    track: 'javascript',
    order: 3,
    minutes: 15,
    realLife: {
      whatItIs: 'JavaScript makes pages do things: react when you tap, count, remember, and change what you see.',
      whatItDoes: 'It is the part that makes a page feel alive: a score going up in a game, a total at a shop checkout, or a quiz telling you that you are right.',
      whereUsed: [
        'Games you play in a browser',
        'The total that changes when you add items to a shopping cart',
        'Maps that move when you drag them',
        'The quiz you just took in this app',
      ],
      youCouldBuild: 'A tip calculator, a quiz game, or a counter for how many goals your team scored.',
    },
    steps: [
      {
        type: 'read',
        title: 'What is JavaScript?',
        body: 'JavaScript makes pages do things: react to clicks, do sums, and change what is on the screen. You will run your own JavaScript in the coding lab soon. For now, learn how to read it.',
        why: 'Almost every website and app you use has JavaScript making buttons work. Knowing it lets you build things people can use.',
      },
      {
        type: 'read',
        title: 'Variables',
        body: 'A variable is a labelled box that holds a value. let score = 10; makes a box called score holding 10. Later you can change it with score = 11;',
        why: 'A game stores your score in a variable. A shop stores how many items are in your basket the same way.',
      },
      { type: 'quiz', question: 'After let score = 10; score = score + 5; what is score?', choices: ['10', '15', '5'], answer: 1, explain: 'score started at 10, then we added 5 to it, so it holds 15.' },
      {
        type: 'read',
        title: 'Text and numbers',
        body: 'Text goes in quotes: "Ama". Numbers do not. "5" is text but 5 is a number, and they behave differently.',
        why: 'Apps must know the difference: you can add two prices, but you cannot add two names. A bank app cares a lot about this.',
      },
      { type: 'quiz', question: 'Which one is text?', choices: ['42', '"42"', 'let'], answer: 1, explain: 'Quotes turn anything into text, even digits.' },
      {
        type: 'read',
        title: 'Decisions',
        body: 'if lets code choose. if (score > 10) { show("Great!"); } only runs the part in braces when the test is true.',
        why: 'Apps make decisions all the time: "Is the password right? Is there enough airtime? Did the player win?"',
      },
      { type: 'quiz', question: 'When score is 3, does if (score > 10) { ... } run its braces?', choices: ['Yes', 'No'], answer: 1, explain: '3 is not bigger than 10, so the test is false and the braces are skipped.' },
      {
        type: 'read',
        title: 'Well done',
        body: 'You can now read simple JavaScript: variables, text versus numbers, and if. Next you will write it yourself.',
        why: 'These three ideas are the base of every program, from a calculator to a mobile money app.',
      },
    ],
  },
];
