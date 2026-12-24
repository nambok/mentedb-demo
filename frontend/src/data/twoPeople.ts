import type { PersonId } from '../lib/api';

export type StepKind = 'tell' | 'own' | 'other' | 'shared';

export interface PersonScript {
  id: PersonId;
  name: string;
  other: PersonId;
  steps: Array<{ kind: StepKind; label: string; message: string }>;
  tone: { text: string; border: string; soft: string; avatar: string; focus: string };
}

export const PEOPLE: Record<PersonId, PersonScript> = {
  maya: {
    id: 'maya',
    name: 'Maya',
    other: 'tom',
    steps: [
      { kind: 'tell', label: 'Tell the agent', message: 'I am allergic to peanuts.' },
      { kind: 'own', label: 'Ask about yourself', message: 'What am I allergic to?' },
      { kind: 'other', label: 'Ask about Tom', message: "When is Tom's flight?" },
      { kind: 'shared', label: 'Ask about the shared fact', message: 'When is the team dinner?' },
    ],
    tone: {
      text: 'text-sky-300',
      border: 'border-sky-400/30',
      soft: 'bg-sky-500/10',
      avatar: 'bg-sky-500 text-zinc-950',
      focus: 'focus:border-sky-400/60',
    },
  },
  tom: {
    id: 'tom',
    name: 'Tom',
    other: 'maya',
    steps: [
      { kind: 'tell', label: 'Tell the agent', message: 'My flight to Oslo is on Friday at 9 in the morning.' },
      { kind: 'own', label: 'Ask about yourself', message: 'When is my flight?' },
      { kind: 'other', label: 'Ask about Maya', message: 'What is Maya allergic to?' },
      { kind: 'shared', label: 'Ask about the shared fact', message: 'When is the team dinner?' },
    ],
    tone: {
      text: 'text-violet-300',
      border: 'border-violet-400/30',
      soft: 'bg-violet-500/10',
      avatar: 'bg-violet-400 text-zinc-950',
      focus: 'focus:border-violet-400/60',
    },
  },
};

export const PERSON_IDS: PersonId[] = ['maya', 'tom'];
