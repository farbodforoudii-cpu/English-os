// Authored examples. The scored choice measures this task only.
export const GOALS = {
  balanced: 'Balanced English', daily: 'Everyday and travel', business: 'Business and trade',
  sport: 'Coaching and rehabilitation', tech: 'Technology and entrepreneurship',
};

export const TASKS = [
  { id: 'daily-shuttle-1', domain: 'daily', skill: 'Reading', level: 1,
    source: 'The airport shuttle leaves at 8:20 from Gate B. Please arrive fifteen minutes early.',
    question: 'When should you be at Gate B?', options: ['8:05', '8:20', '8:35'], answer: 0,
    explanation: 'Fifteen minutes before 8:20 is 8:05.',
    transfer: 'Tell a travel partner where and when to meet you.', production: 'speak',
    model: 'Let’s meet at Gate B at eight oh five.', check: 'Say the gate and the meeting time. Stress “Gate B” and “eight oh five”.' },
  { id: 'business-quote-1', domain: 'business', skill: 'Grammar', level: 2,
    source: 'You can accept a supplier’s quote only if it includes delivery.',
    question: 'Which reply states your condition?', options: ['We accept despite delivery.', 'We can accept provided that delivery is included.', 'We accept even if delivery is excluded.'], answer: 1,
    explanation: '“Provided that” introduces a condition that must be met.',
    transfer: 'Write two sentences to the supplier. Ask about the price and state your condition.', production: 'write',
    model: 'Could you confirm the quoted price? We can accept it provided that delivery is included.',
    check: 'Check for a polite price question and a clear condition.' },
  { id: 'sport-guidance-1', domain: 'sport', skill: 'Listening', level: 2,
    source: 'Please pause the exercise if you feel pain. We can review how it felt at your next check-in.',
    question: 'What should the client do if they feel pain?', options: ['Continue at the same pace.', 'Skip the next check-in.', 'Pause the exercise.'], answer: 2,
    explanation: '“Pause” means to stop temporarily.',
    transfer: 'Say the instruction aloud using “pause”. Then repeat it after the example.', production: 'speak',
    model: 'Please pause the exercise if it hurts.', check: 'Stress “pause” and “hurts”. End “pause” with a voiced z sound.' },
  { id: 'tech-pitch-1', domain: 'tech', skill: 'Vocabulary', level: 3,
    source: 'Our first users liked the prototype, but several abandoned setup before they saw the dashboard.',
    question: 'Which part of the product needs attention first?', options: ['Onboarding', 'Renewal', 'Invoicing'], answer: 0,
    explanation: 'Onboarding is how new users get started. Here, they leave during setup.',
    transfer: 'Give a short pitch explaining one improvement and how you would measure it.', production: 'speak',
    model: 'We can shorten onboarding to two steps. We’ll track how many new users reach the dashboard.',
    check: 'Name a specific change and a result you can count.' },
  { id: 'business-meeting-1', domain: 'business', skill: 'Listening', level: 3,
    source: 'The figures are preliminary. Let’s hold off on presenting them until we reconcile the shipping costs.',
    question: 'What does the speaker recommend?', options: ['Present before checking costs.', 'Wait until the shipping costs are reconciled.', 'Remove shipping costs from the report.'], answer: 1,
    explanation: '“Hold off on” means to delay an action.',
    transfer: 'Write a short meeting follow-up. Tell the team when you will share the revised figures and why.', production: 'write',
    model: 'I’ll share the revised figures on Friday, once we’ve reconciled the shipping costs.',
    check: 'Check that the team can tell when the figures will arrive and what needs to happen first.' },
];

const DAY = 86400000;

export function chooseTask({ goal = 'balanced', progress = {}, level = 2, now = new Date() } = {}) {
  return TASKS.map(task => {
    const attempt = Object.hasOwn(progress, task.id) ? progress[task.id] : undefined;
    const age = attempt ? (now - new Date(attempt.at)) / DAY : 0;
    const due = attempt && age >= (attempt.correct && !attempt.assisted ? 7 : 1);
    const score = (due ? 10 : attempt ? 0 : 5) + (task.domain === goal ? 2 : 0) -
      Math.abs(task.level - level) + Math.min(age, 30) / 30;
    return { task, score };
  }).sort((a, b) => b.score - a.score)[0].task;
}

export function attemptTask(task, choice, assisted, now = new Date()) {
  return { at: now.toISOString(), correct: choice === task.answer, assisted };
}
