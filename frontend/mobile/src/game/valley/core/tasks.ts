/**
 * Activity catalogue for the three interest levels.
 *
 * The RIASEC category of each task lives ONLY in core/riasec/config.ts and is never shown to the student.
 * Every task has required steps (finishing them completes the activity) and optional "depth" steps.
 * Leaving early is always allowed. No step is timed and nothing can be failed.
 */
export type Glyph =
  | 'wheel' | 'lantern' | 'brush' | 'fire' | 'coins' | 'ledger'
  | 'pump' | 'flask' | 'poster' | 'book' | 'stall' | 'files'
  | 'wrench' | 'magnifier' | 'palette' | 'hands' | 'megaphone' | 'clipboard';

export interface Step {
  id: string;
  label: string;
  optional: boolean;
}

export interface TaskDef {
  id: string;
  place: string;
  /** what the student will do there, in plain words: this is what they choose between */
  job: string;
  glyph: Glyph;
  /** hue used for the card accent; colours are decorative and never the only cue */
  tint: string;
  steps: Step[];
  /** expected engaged time for one round, used only as a capped dwell ratio (speed is never scored) */
  expectedMs: number;
}

const req = (id: string, label: string): Step => ({ id, label, optional: false });
const opt = (id: string, label: string): Step => ({ id, label, optional: true });

// The words are simple English on purpose, and every label says what the hand really does on that step
// (game/minigames/kinds.ts). Ids, order and the required/optional split carry the evidence: never change those here.

// ---- Level 2: Crossroads Caravan (from the original level 10) ----------------------------------
export const CARAVAN_TASKS: TaskDef[] = [
  { id: 'wheel_workshop', place: 'The Wheel Yard', job: 'Fix a broken cart wheel', glyph: 'wheel', tint: '#C9874B', expectedMs: 30000,
    steps: [req('pull', 'Take out the broken piece'), req('fit', 'Put in a new piece'), req('spin', 'Spin the wheel to test it'), opt('bolts', 'Make the bolts tight'), opt('grease', 'Put oil on the wheel')] },
  { id: 'lantern_riddle', place: 'Lantern Hill', job: 'Find out why the lamps are weak', glyph: 'lantern', tint: '#5B8BC9', expectedMs: 30000,
    steps: [req('a', 'Put some oil in the lamp'), req('b', 'Test how well it burns'), req('note', 'Write down what you found'), opt('c', 'Test one more oil'), opt('log', 'Read the old notes')] },
  { id: 'mural_wall', place: 'The Painted Wall', job: 'Paint a picture on a wall', glyph: 'brush', tint: '#D2607F', expectedMs: 30000,
    steps: [req('t1', 'Paint the first tile'), req('t2', 'Paint the second tile'), req('t3', 'Paint the third tile'), opt('mix', 'Mix a new colour'), opt('motif', 'Add your own pattern')] },
  { id: 'fireside_circle', place: 'Fireside Camp', job: 'Help a tired traveller', glyph: 'fire', tint: '#E08A3C', expectedMs: 30000,
    steps: [req('listen', 'Listen to the traveller'), req('food', 'Share some food'), req('way', 'Show them the way'), opt('more', 'Help two more people'), opt('wood', 'Bring wood for the fire')] },
  { id: 'market_square', place: 'The Bazaar', job: 'Make a deal in the market', glyph: 'coins', tint: '#C2A23A', expectedMs: 30000,
    steps: [req('greet', 'Say hello to the shopkeeper'), req('price', 'Offer a fair price'), req('deal', 'Shake hands on the deal'), opt('pitch', 'Talk to the crowd'), opt('recruit', 'Ask for a helper')] },
  { id: 'ledger_tower', place: 'The Store House', job: 'Put the boxes in order', glyph: 'ledger', tint: '#5E9C8E', expectedMs: 30000,
    steps: [req('sort', 'Put the boxes on the shelf'), req('check', 'Check each box'), req('stamp', 'Stamp the record book'), opt('recount', 'Count them again'), opt('labels', 'Put a label on the shelf')] },
];

// ---- Level 4: The Makers' Workshop (from the original level 7) ---------------------------------
export const WORKSHOP_TASKS: TaskDef[] = [
  { id: 'repair_pump', place: 'Pump bench', job: 'Fix a water pump', glyph: 'pump', tint: '#C9874B', expectedMs: 25000,
    steps: [req('open', 'Open the pump'), req('seal', 'Put in a new part'), req('test', 'Test the water'), opt('oil', 'Make the handle tight')] },
  { id: 'plant_lab', place: 'Garden lab', job: 'Find out why a plant is weak', glyph: 'flask', tint: '#5B8BC9', expectedMs: 25000,
    steps: [req('measure', 'Put the soil in the test bottle'), req('soil', 'Test the soil'), req('conclude', 'Write down what you found'), opt('repeat', 'Test one more time')] },
  { id: 'poster_studio', place: 'Poster studio', job: 'Make a colourful poster', glyph: 'poster', tint: '#D2607F', expectedMs: 25000,
    steps: [req('colours', 'Colour the first part'), req('draw', 'Colour the second part'), req('letter', 'Colour the third part'), opt('variant', 'Mix a new colour')] },
  { id: 'teach_timetable', place: 'Learning corner', job: 'Help a younger student study', glyph: 'book', tint: '#E08A3C', expectedMs: 25000,
    steps: [req('ask', 'Listen to what is hard'), req('explain', 'Give them a study plan'), req('practise', 'Practise together'), opt('encourage', 'Tell them “well done”')] },
  { id: 'open_day_stall', place: 'Event desk', job: 'Get a shop to support our event', glyph: 'stall', tint: '#C2A23A', expectedMs: 25000,
    steps: [req('call', 'Say hello to the shop owner'), req('pitch', 'Show them your plan'), req('team', 'Shake hands on it'), opt('stretch', 'Talk to the crowd')] },
  { id: 'sort_records', place: 'Records office', job: 'Put the forms in order', glyph: 'files', tint: '#5E9C8E', expectedMs: 25000,
    steps: [req('sort', 'Put the forms on the shelf'), req('verify', 'Check each form'), req('file', 'Stamp the record book'), opt('index', 'Count them again')] },
];

// ---- Level 7: Riverside Park Day (simplified from the original level 8) --------------------------
export const PARK_TASKS: TaskDef[] = [
  { id: 'park_repair', place: 'Repair yard', job: 'Fix a broken bench', glyph: 'wrench', tint: '#C9874B', expectedMs: 15000,
    steps: [req('fix', 'Put a new part on the bench'), opt('extra', 'Make the bolts tight')] },
  { id: 'park_survey', place: 'Survey hut', job: 'Test the pond water', glyph: 'magnifier', tint: '#5B8BC9', expectedMs: 15000,
    steps: [req('sample', 'Look closely at the pond water'), opt('extra', 'Test one more time')] },
  { id: 'park_design', place: 'Design studio', job: 'Colour the welcome sign', glyph: 'palette', tint: '#D2607F', expectedMs: 15000,
    steps: [req('sign', 'Colour the sign'), opt('extra', 'Mix a new colour')] },
  { id: 'park_volunteers', place: 'Community room', job: 'Guide the new helpers', glyph: 'hands', tint: '#E08A3C', expectedMs: 15000,
    steps: [req('guide', 'Show a helper what to do'), opt('extra', 'Help two more people')] },
  { id: 'park_sponsors', place: 'Business office', job: 'Ask a shop for support', glyph: 'megaphone', tint: '#C2A23A', expectedMs: 15000,
    steps: [req('pitch', 'Make them an offer'), opt('extra', 'Talk to the crowd')] },
  { id: 'park_permits', place: 'Records office', job: 'Put the park forms in order', glyph: 'clipboard', tint: '#5E9C8E', expectedMs: 15000,
    steps: [req('forms', 'Put the forms on the shelf'), opt('extra', 'Count them again')] },
];

export interface RoleDef {
  id: string;
  label: string;
  description: string;
}

/** Park roles. A role is a light preference signal (role_vote_weight) and gives no gameplay advantage. */
export const PARK_ROLES: RoleDef[] = [
  { id: 'builder', label: 'Builder', description: 'Fix and make things with your hands.' },
  { id: 'researcher', label: 'Researcher', description: 'Find out facts and check what is true.' },
  { id: 'designer', label: 'Designer', description: 'Make the park look and feel special.' },
  { id: 'helper', label: 'Helper', description: 'Look after people and guide them.' },
  { id: 'organiser', label: 'Leader', description: 'Persuade people and lead the plan.' },
  { id: 'recordkeeper', label: 'Record keeper', description: 'Keep lists, forms and schedules right.' },
];

export const ALL_TASKS: Record<string, TaskDef> = Object.fromEntries(
  [...CARAVAN_TASKS, ...WORKSHOP_TASKS, ...PARK_TASKS].map((t) => [t.id, t]),
);
