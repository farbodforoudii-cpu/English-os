// Each item samples one objective in a practical English context.
export const ITEMS = [
  { skill: 'Reading for detail', prompt: 'The shuttle leaves at 6:40. Please arrive ten minutes early. When should you arrive?', options: ['6:40', '6:30', '6:50'], answer: 1 },
  { skill: 'Past events', prompt: 'Yesterday I ___ a new client and explained our plan.', options: ['met', 'meet', 'have met'], answer: 0 },
  { skill: 'Polite requests', prompt: 'Which would you write to a new supplier?', options: ['Send price now.', 'You send me price?', 'Could you send me a quote?'], answer: 2 },
  { skill: 'Trade vocabulary', prompt: 'The supplier says the lead time is three weeks. What does that describe?', options: ['The time needed to fulfill the order', 'The time you can use the product', 'The time available to request a refund'], answer: 0 },
  { skill: 'Conditions', prompt: 'You want to accept a quote only if shipping is included. Which reply expresses that?', options: ['We can accept, although shipping is included.', 'We can accept, provided that shipping is included.', 'We can accept, even if shipping is excluded.'], answer: 1 },
  { skill: 'Reading for inference', prompt: '“The proposal is promising, though I would hesitate to commit before seeing the trial results.” What does the speaker mean?', options: ['They have already approved it.', 'They think the trial is unnecessary.', 'They want more evidence before deciding.'], answer: 2 },
];

export function assess(answers) {
  if (answers.length !== ITEMS.length ||
      ITEMS.some((item, i) => !Number.isInteger(answers[i]) || !item.options[answers[i]])) return null;
  const correct = ITEMS.filter((item, i) => answers[i] === item.answer).length;
  return {
    version: 1,
    correct,
    level: correct < 3 ? 1 : correct < 5 ? 2 : 3,
    gaps: ITEMS.filter((item, i) => answers[i] !== item.answer).map(item => item.skill),
  };
}
