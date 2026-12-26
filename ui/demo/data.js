// Sample content. Spec text comes from openspec/changes/kan-4-base-todo-api;
// the questions, defect, test totals and other tickets are invented for the demo.
const STAGES = ['Analyse', 'Approve spec', 'Build', 'Test', 'Review', 'Approve commit', 'Done'];

const TICKETS = [
  { key: 'KAN-4', title: 'Create the base Todo API with categories and subtasks', type: 'Story', priority: 'High', live: true },
  { key: 'KAN-5', title: 'Search and filter todos', type: 'Story', priority: 'Medium' },
  { key: 'KAN-6', title: 'Add pagination to the todo list', type: 'Story', priority: 'Medium' },
  { key: 'KAN-7', title: 'Rename a category', type: 'Task', priority: 'Low' },
];

const QUESTIONS = [
  { q: 'Can a todo be created with the status DONE?', why: 'The ticket lists DONE as a status but does not say if it is allowed on create.',
    options: ['Yes, allow it', 'No, a new todo always starts open'] },
  { q: 'Are due dates in the past allowed?', why: 'The ticket asks for a valid date but does not mention past dates.',
    options: ['Yes, allow past dates', 'No, reject them with an error'] },
];

const SPEC = {
  summary: 'Creates a new app in projects/todo-api with an API for categories, todos and subtasks. Data is kept after a restart.',
  changes: [
    'Create, list and delete categories',
    'Create, list, read, update and delete todos',
    'Create, update and delete the subtasks of a todo',
    'Return every error in one format',
    'One command to start the app and one to run the tests',
  ],
  outOfScope: 'UI, login, search, filters, pagination and deployment.',
  criteria: [
    ['AC1', 'Categories, todos and subtasks can be managed'],
    ['AC2', 'Default values are applied'],
    ['AC3', 'An update changes only the fields that were sent'],
    ['AC4', 'The three business rules are enforced'],
    ['AC5', 'Errors use the agreed status codes and messages'],
    ['AC6', 'Data survives a restart'],
    ['AC7', 'One command starts the app and one runs the tests'],
    ['AC8', 'All automated tests pass'],
  ],
  risks: [
    'There is no login, so anyone who can reach the port can change data. Run it locally only.',
    'The built-in database prints an experimental warning. It is harmless.',
  ],
  assumptions: [
    'Subtasks sent while creating a todo are ignored. They have their own endpoint.',
    'Subtask titles follow the same rules as todo titles.',
    'Changing a subtask also updates the time on its todo.',
  ],
};

const TASKS = [
  'Set up the app and its scripts', 'Create the database', 'Add error handling and start the server', 'Test the error format',
  'Add categories', 'Add todos', 'Add todo updates', 'Protect categories in use',
  'Add subtasks', 'Enforce the DONE rules', 'Test that data survives a restart', 'Add the commands to the README',
];

const REVIEW = ['Matches the approved spec', 'Correctness', 'Security', 'Performance', 'Easy to maintain'];

const FILES = [
  ['projects/todo-api/src/', '14 new files'], ['projects/todo-api/test/', '6 new files'],
  ['projects/todo-api/package.json', 'new'], ['openspec/specs/', '4 specs added'], ['README.md', 'start and test commands'],
];
const COMMIT_MSG = 'KAN-4: Create base Todo API with categories and subtasks';
const JIRA_MSG = 'The base Todo API is ready on branch KAN-4. All 8 criteria pass, with 58 automated tests.';

// The run, in order. app.js applies these one at a time.
const work = (stage, agent, items, extra = {}) => [
  { do: 'stage', stage, agent, items, ...extra },
  ...items.map(() => ({ do: 'tick', ms: extra.ms || 1500 })),
];
const criteriaItems = SPEC.criteria.map(([id, text]) => `${id}: ${text}`);

function buildScript() {
  return [
    ...work(0, 'Analyst', ['Read the ticket from Jira', 'Check the existing code', 'Look for unclear requirements']),
    { do: 'note', text: 'Analyst found 2 unclear points' },
    { do: 'gate', gate: 'question', q: 0, id: 'question' },
    { do: 'gate', gate: 'question', q: 1 },
    ...work(0, 'Analyst', ['Add your answers to the spec', 'Write the spec and tasks', 'Validate the spec']),
    { do: 'note', text: 'Spec is ready and passed validation', tone: 'good' },
    { do: 'gate', gate: 'spec', stage: 1, id: 'spec' },
    ...work(2, 'Developer', TASKS, { ms: 850, id: 'build' }),
    { do: 'note', text: 'Developer finished all 12 tasks', tone: 'good' },
    { do: 'stage', stage: 3, agent: 'Tester', items: ['Start the app', ...criteriaItems] },
    { do: 'wait', ms: 1400 },
    { do: 'gate', gate: 'blocked', id: 'blocked' },
    { do: 'tick', ms: 1200 },
    ...Array(4).fill({ do: 'tick', ms: 700 }),
    { do: 'fail', ms: 900, id: 'fail', text: 'Test found 1 defect: two category names that differ only in “É” and “é” are both accepted' },
    { do: 'wait', ms: 2400 },
    ...work(2, 'Developer', ['Fix the duplicate name check', 'Add a test for this case'], { round: 2 }),
    { do: 'note', text: 'Developer fixed the defect', tone: 'good' },
    ...work(3, 'Tester', ['Retest the defect', ...criteriaItems], { ms: 650 }),
    { do: 'note', text: 'All 58 tests pass', tone: 'good' },
    ...work(4, 'Reviewer', REVIEW, { ms: 1100 }),
    { do: 'note', text: 'Reviewer approved the change', tone: 'good' },
    { do: 'gate', gate: 'commit', stage: 5, id: 'commit' },
    { do: 'done', stage: 6, id: 'done' },
  ];
}
const revisionSteps = () => [
  ...work(0, 'Analyst', ['Read your change request', 'Update the spec', 'Validate the spec']),
  { do: 'note', text: 'Spec was updated and passed validation', tone: 'good' },
  { do: 'gate', gate: 'spec', stage: 1 },
];
const JUMPS = [['', 'Choose a screen'], ['question', 'Agent has a question'], ['spec', 'Approve spec'], ['build', 'Building'],
  ['blocked', 'Blocked'], ['fail', 'Test failed'], ['commit', 'Approve commit'], ['done', 'Done']];
