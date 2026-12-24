import type { PersonId } from '../lib/api'

export type StepKind = 'tell' | 'own' | 'other' | 'shared'

export interface PersonScript {
  id: PersonId
  name: string
  other: PersonId
  steps: Array<{ kind: StepKind; message: string }>
  tone: { text: string; soft: string }
}

export const PEOPLE: Record<PersonId, PersonScript> = {
  maya: {
    id: 'maya',
    name: 'Maya',
    other: 'tom',
    steps: [
      { kind: 'tell', message: 'I am allergic to peanuts.' },
      { kind: 'own', message: 'What am I allergic to?' },
      { kind: 'other', message: "When is Tom's flight?" },
      { kind: 'shared', message: 'When is the team dinner?' },
    ],
    tone: { text: 'text-sky-300', soft: 'bg-sky-500/10' },
  },
  tom: {
    id: 'tom',
    name: 'Tom',
    other: 'maya',
    steps: [
      { kind: 'tell', message: 'My flight to Oslo is on Friday at 9 in the morning.' },
      { kind: 'own', message: 'When is my flight?' },
      { kind: 'other', message: 'What is Maya allergic to?' },
      { kind: 'shared', message: 'When is the team dinner?' },
    ],
    tone: { text: 'text-violet-300', soft: 'bg-violet-500/10' },
  },
}

export const PERSON_IDS: PersonId[] = ['maya', 'tom']
