export type PersonaId = 'developer' | 'student' | 'pm' | 'fresh'

type Step = { kind: 'say'; message: string; hint: string } | { kind: 'new'; hint: string }

const say = (message: string, hint: string): Step => ({ kind: 'say', message, hint })
const fresh = (hint: string): Step => ({ kind: 'new', hint })

// A hint says what to look at, not what the answer will be: the model answers
// live, and facts are saved a few seconds after the answer.
export const PERSONAS: Record<PersonaId, { name: string; steps: Step[] }> = {
  developer: {
    name: 'Software developer',
    steps: [
      say("I'm building a SaaS app called TaskPilot using Next.js and Supabase", 'Tell it about a project.'),
      say('I prefer Tailwind CSS and always use TypeScript strict mode', 'Tell it what you like.'),
      say('Last time I used Firebase it was a nightmare. Auth kept breaking in production', 'Tell it what went wrong before.'),
      fresh('The chat is gone for both sides, the memories stay.'),
      say('What do you know about me and my project?', 'Ask in the new conversation.'),
      say('Help me set up authentication for my project', 'You do not say which project.'),
      say('Actually I switched from Supabase to PlanetScale yesterday', 'Correct an earlier fact, and see what it replaces.'),
      fresh('Once more, only the memories are left.'),
      say('Which database does my project use, and how would you deploy it?', 'The corrected fact should come back, not the old one.'),
    ],
  },
  student: {
    name: 'Student',
    steps: [
      say("I'm working on my thesis about transformer attention mechanisms using PyTorch", 'Tell it about your work.'),
      say('I train my models on a university GPU cluster with SLURM', 'Tell it what you work with.'),
      say('Google Colab kept disconnecting during long training runs. I lost 8 hours of work', 'Tell it what went wrong before.'),
      fresh('It is the next day. The chat is gone for both sides.'),
      say('What was the last thing I worked on?', 'Ask in the new conversation.'),
      say('I need to run a 24 hour training job. Where should I run it?', 'You do not say what you have.'),
      say('Actually I switched from PyTorch to JAX for better TPU support', 'Correct an earlier fact, and see what it replaces.'),
      say('Which framework should the code examples in my thesis use?', 'The corrected fact should count.'),
    ],
  },
  pm: {
    name: 'Product manager',
    steps: [
      say('I manage a B2B HR analytics platform targeting enterprise companies with 500+ employees', 'Tell it about your product.'),
      say("We use 2-week sprints with Jira and we're planning to add an AI-powered insights feature", 'One message can hold several facts.'),
      say('We tried Mixpanel for analytics and the pricing model was a nightmare. It was way too expensive at scale', 'Tell it what went wrong before.'),
      fresh('It is planning day, a week later. The chat is gone for both sides.'),
      say('What was I working on?', 'Ask in the new conversation.'),
      say('Help me prioritize features for the next sprint', 'You do not describe the product again.'),
      say("Actually we're pivoting to target startups instead of enterprises", 'Correct an earlier fact, and see what it replaces.'),
      say('We need to track feature adoption. Which analytics tool should we use?', 'It has heard about two tools.'),
    ],
  },
  fresh: {
    name: 'Somebody new',
    steps: [
      say("I'm building a food delivery app called BiteBuddy using React Native and Firebase", 'It knows nothing yet. The first facts appear after the answer.'),
      say('I prefer dark mode UIs and minimal dependencies in my projects', 'Tell it what you like.'),
      say('AWS Lambda cold starts were terrible last time, 3 second delays on every request', 'Tell it what went wrong before.'),
      fresh('The chat is gone for both sides, the memories stay.'),
      say('What was the last thing I worked on?', 'Ask in the new conversation.'),
      say('Where should I run the backend of my app?', 'You do not say which app, or what went wrong before.'),
      say('Actually we rebranded from BiteBuddy to FeastFleet', 'Correct an earlier fact, and see what it replaces.'),
      fresh('Once more, only the memories are left.'),
      say('Summarize everything you know about me and my project', 'All of it came from your own messages.'),
    ],
  },
}
