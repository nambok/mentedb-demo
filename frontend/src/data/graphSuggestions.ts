/** Things to tell the graph, each with a question it should be able to answer
 *  afterwards. The question is offered once the fact is in. */
export const PAIRS: Array<{ tell: string; ask: string }> = [
  { tell: 'I switched from MongoDB to Postgres last month', ask: 'What database do I use?' },
  { tell: 'My dog Max is allergic to chicken', ask: 'What do you know about Max?' },
  { tell: 'The standup moved to 10:00 on Wednesdays', ask: 'When is standup?' },
  { tell: 'I moved from Austin to Lisbon in March', ask: 'Where do I live?' },
  { tell: 'My sister Ana is visiting next weekend', ask: 'Who is visiting me, and when?' },
  { tell: 'Our API rate limit is 1000 requests per minute', ask: 'How many requests does our API allow?' },
  { tell: 'I only drink decaf after noon', ask: 'What kind of coffee should I have at 4 pm?' },
  { tell: 'We deploy on Thursdays now, not on Fridays', ask: 'On which day do we deploy?' },
]

/** Questions about the example facts, which can be asked at once. */
export const QUESTIONS = [
  'Who reviews the releases?',
  'Where does TaskPilot run now?',
  'Which team works in the Denver office?',
  'What kind of dog is Max?',
]
