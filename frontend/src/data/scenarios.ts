export interface ScenarioStep {
  user: string;
  hint: string;
  sessionBreak?: boolean; // If true, this step triggers a "New Session" instead of sending a message
}

export interface Scenario {
  id: string;
  description: string;
  steps: ScenarioStep[];
}

// A hint says what to look at, not what the answer will be: the model answers
// live, and facts are saved a few seconds after the answer.
//
// Each persona has its own scenario that tells a multi-session narrative
export const personaScenarios: Record<string, Scenario> = {
  developer: {
    id: 'developer',
    description: 'Tell it about your project, then ask again in a new session',
    steps: [
      {
        user: "I'm building a SaaS app called TaskPilot using Next.js and Supabase",
        hint: 'Watch Memory Activity. A few seconds after the answer, facts found in your message appear under Saved.',
      },
      {
        user: 'I prefer Tailwind CSS and always use TypeScript strict mode',
        hint: 'Preferences are saved like any other fact. Recalled shows which memories the agent received for this message.',
      },
      {
        user: 'Last time I used Firebase it was a nightmare. Auth kept breaking in production',
        hint: 'Bad experiences count too. Look under Saved to see how this one is written down.',
      },
      {
        user: '',
        hint: 'Now start a new conversation. The chat is cleared, the memories stay.',
        sessionBreak: true,
      },
      {
        user: 'What do you know about me and my project?',
        hint: 'A new conversation starts with what matters most about you and what was done last. Recalled shows what the agent received.',
      },
      {
        user: 'Help me set up authentication for my project',
        hint: 'You no longer say which project. Compare both answers, and open the recalled memories to see what the agent received.',
      },
      {
        user: 'Actually I switched from Supabase to PlanetScale yesterday',
        hint: 'You are correcting an earlier fact. Watch Saved for the new one. When the engine links it to an older fact, you see both under Replaced.',
      },
      {
        user: '',
        hint: 'Start one more conversation, so the agent has only its memory again.',
        sessionBreak: true,
      },
      {
        user: 'Based on everything you know about me, suggest a deployment strategy',
        hint: 'This question names no topic. A new conversation starts with what matters most about you and what was done last. Recalled shows what the agent received.',
      },
    ],
  },

  student: {
    id: 'student',
    description: 'Share your research, then come back the next day',
    steps: [
      {
        user: "I'm working on my thesis about transformer attention mechanisms using PyTorch",
        hint: 'Recalled shows what the agent already had about you. New facts from this message appear under Saved after the answer.',
      },
      {
        user: 'I train my models on a university GPU cluster with SLURM',
        hint: 'Watch Saved a few seconds after the answer.',
      },
      {
        user: 'Google Colab kept disconnecting during long training runs. I lost 8 hours of work',
        hint: 'A bad experience is worth keeping. Look under Saved to see how it is written down.',
      },
      {
        user: '',
        hint: 'Imagine it is the next day. The chat is cleared, the memories stay.',
        sessionBreak: true,
      },
      {
        user: 'What was the last thing I worked on?',
        hint: 'A new conversation starts with what matters most about you and what was done last. Recalled shows what the agent received.',
      },
      {
        user: 'I need to run a 24-hour training job. What platform should I use?',
        hint: 'You did not repeat your setup. Compare both answers, and check the recalled memories.',
      },
      {
        user: 'Actually I switched from PyTorch to JAX for better TPU support',
        hint: 'You are correcting an earlier fact. Watch Saved for the new one. When the engine links it to an older fact, you see both under Replaced.',
      },
      {
        user: 'Help me optimize my attention mechanism implementation',
        hint: 'Open the recalled memories to see which of your facts reached the agent for this question.',
      },
    ],
  },

  pm: {
    id: 'pm',
    description: 'Describe your product, then plan a sprint in a new session',
    steps: [
      {
        user: 'I manage a B2B HR analytics platform targeting enterprise companies with 500+ employees',
        hint: 'Recalled shows what the agent already had about your product. New facts appear under Saved after the answer.',
      },
      {
        user: "We use 2-week sprints with Jira and we're planning to add an AI-powered insights feature",
        hint: 'One message can hold several facts. Watch Saved a few seconds after the answer.',
      },
      {
        user: 'We tried Mixpanel for analytics and the pricing model was a nightmare. It was way too expensive at scale',
        hint: 'Look under Saved to see how this experience is written down.',
      },
      {
        user: '',
        hint: 'It is sprint planning next week. The chat is cleared, the memories stay.',
        sessionBreak: true,
      },
      {
        user: 'What was I working on?',
        hint: 'A new conversation starts with what matters most about you and what was done last. Recalled shows what the agent received.',
      },
      {
        user: 'Help me prioritize features for the next sprint',
        hint: 'You did not describe the product again. Compare both answers, and check the recalled memories.',
      },
      {
        user: "Actually we're pivoting to target startups instead of enterprises",
        hint: 'You are correcting an earlier fact. Watch Saved for the new one. When the engine links it to an older fact, you see both under Replaced.',
      },
      {
        user: 'We need an analytics tool for tracking feature adoption. What do you recommend?',
        hint: 'Check the recalled memories for the tools you named before, then compare both answers.',
      },
    ],
  },

  fresh: {
    id: 'fresh',
    description: 'Begin with an empty memory and fill it yourself',
    steps: [
      {
        user: "I'm building a food delivery app called BiteBuddy using React Native and Firebase",
        hint: 'The memory bank is empty. A few seconds after the answer, the first facts appear under Saved.',
      },
      {
        user: 'I prefer dark mode UIs and minimal dependencies in my projects',
        hint: 'Watch the number of memories at the bottom of Memory Activity.',
      },
      {
        user: 'AWS Lambda cold starts were terrible last time, 3 second delays on every request',
        hint: 'Look under Saved to see how this experience is written down.',
      },
      {
        user: '',
        hint: 'Now start a new conversation. The chat is cleared, the memories stay.',
        sessionBreak: true,
      },
      {
        user: 'What was the last thing I worked on?',
        hint: 'A new conversation starts with what matters most about you and what was done last. Recalled shows what the agent received.',
      },
      {
        user: 'I need to deploy my app. What hosting should I use?',
        hint: 'You no longer say which app. Compare both answers, and check the recalled memories.',
      },
      {
        user: 'Actually we rebranded from BiteBuddy to FeastFleet',
        hint: 'You are correcting an earlier fact. Watch Saved for the new one. When the engine links it to an older fact, you see both under Replaced.',
      },
      {
        user: '',
        hint: 'Start one more conversation, so the agent has only its memory again.',
        sessionBreak: true,
      },
      {
        user: 'Summarize everything you know about me and my project',
        hint: 'A new conversation starts with what matters most about you and what was done last. Recalled shows what the agent received. Every fact came from your own messages.',
      },
    ],
  },
};
