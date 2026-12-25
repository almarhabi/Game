import type { TaskName } from './people';

/** What people say when greeted, by what they are doing. Short, everyday, a little local. */
const L: Record<string, string[]> = {
  sweep: ['They drop it, I sweep it. Every night the same.', 'Watch the wet tiles there.', 'Five blocks done, three to go.'],
  wipe: ['The dust from the ring road never ends.', 'Careful, soap on the ground.', 'Salt from the sea. You wipe it, it comes back.'],
  polish: ['Real brass. My father made this one.', 'Hold it to the light, you will see your face.', 'Forty years I polish, still no holiday.'],
  carry: ['Coming through!', 'Heavy, heavy. Mind your feet.', 'Last one, inshallah.'],
  text: ['Hm? Sorry, one second.', 'My group chat is on fire tonight.', 'He says five minutes. He said that an hour ago.'],
  read: ['They want to raise the tram fare again.', 'Good evening. The crossword is impossible today.', 'I read this one three times already.'],
  eat: ['Try the garlic sauce. Trust me.', 'Sorry, mouth full.', 'Best in the city, and only eight riyals.'],
  sip: ['Tea? He makes it with fresh mint.', 'Sit, sit. The night is long.', 'Too much sugar. Exactly how I like it.'],
  cook: ['Two minutes, my friend, two minutes!', 'Careful, hot oil.', 'Spicy or normal?'],
  water: ['In this heat they drink more than I do.', 'The jasmine opens after sunset. Come back then.'],
  photo: ['One more, one more. Smile!', 'The light on the water is perfect right now.'],
  beads: ['Peace be upon you.', 'Welcome, welcome.', 'My grandson works in one of those towers.'],
  direct: ['Keep moving, please.', 'Use the crossing, thank you.', 'The main road is backed up to the sea.'],
  serve: ['Welcome! What can I get you?', 'Fresh today. Taste first, then decide.', 'For you, a good price.'],
  repair: ['Whoever wired this before me should be in prison.', 'Ten minutes. Maybe twenty.', 'Do not touch that cable.'],
  fish: ['Nothing for an hour. Then you talk to me and look, a bite.', 'Hammour, if God wills. Otherwise a plastic bag.', 'Quiet, they can hear you.'],
  pick: ['Are these from Taif?', 'Is this the best you have?', 'I only came for onions.'],
  type: ['Deadline at midnight. Pray for me.', 'The café wifi is better than my office.'],
  cold: ['Slow night.', 'We are open, come in, come in.'],
  call: ['One moment. Yes? Yes, I hear you.'], point: ['That one, the third from the left.'], wave: ['Over here!'],
  kid: ['Can you pass the ball?', 'I scored four times!', 'Is that your car?', 'My mum says five more minutes.'],
  game: ['Shoot! Shoot!', 'You can play, but you are in goal.', 'That was not out!'],
  run: ['Three more kilometres!', 'Cannot stop, my watch will judge me.'],
  rain: ['Finally some rain!', 'The drains on this street, every single time.', 'Take shelter under the awning, there is room.'],
  late: ['Still awake too?', 'The city is better at this hour.', 'Go home, my friend. Sleep.'],
  day: ['Hot today, no?', 'Good day to you.', 'Stay in the shade.'],
  evening: ['Good evening.', 'Peace be upon you.', 'Everyone is out tonight.', 'Lovely evening for a walk.', 'Try the tea in the souq, behind the main road.', 'You live in the Murjan? Nice balconies.', 'If you need work, look at the jobs on your phone.', 'The corniche is cooler than here.'],
};
const WHO: Record<string, string> = { sweeper: 'Street cleaner', worker: 'Worker', chef: 'Cook', guard: 'Guard', traffic: 'Traffic officer', gardener: 'Gardener', courier: 'Courier', boiler: 'Mechanic', carpenter: 'Handyman', pharmacist: 'Pharmacist', jogger: 'Runner', boy: 'Boy', girl: 'Girl', elder: 'Old man' };
const seen = new Map<string, number>();
export function smalltalk(look: string, task: TaskName, o: { kid: boolean; game: boolean; run: boolean; rain: boolean; hour: number; working: boolean }): [string, string] {
  const k = o.game ? 'game' : o.kid ? 'kid' : o.run ? 'run' : task && L[task] ? task : o.rain ? 'rain' : o.hour > 23.5 || o.hour < 4.5 ? 'late' : o.hour > 16.5 ? 'evening' : 'day'; const l = L[k]; const i = seen.get(k) ?? Math.floor(Math.random() * l.length); seen.set(k, i + 1);
  return [WHO[look] ?? (o.working && /serve|cook|pick|polish/.test(task) ? 'Stallholder' : 'Passer-by'), l[i % l.length]];
}
