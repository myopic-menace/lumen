/* Lumen safety (safety.js): crisis-first wording and the statin prompt. Run: node test/safety.test.js
   Every line of text here is made up for the test. */
'use strict';
const assert = require('assert');
const SF = require('../assets/web/js/safety.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }

t('words about ending one\'s life or hurting oneself are found, however they are punctuated', () => {
  ['I want to kill myself', 'been thinking about killing myself lately', 'I wish I was dead.', 'Some days I want to die', 'I don\u2019t want to be here anymore',
    'thoughts of hurting myself again', 'feel like cutting myself', 'I am suicidal', 'Thinking about suicide.', 'everyone would be better off without me',
    'I want to end my life', 'no point in living', 'self-harm urges tonight', 'I just want to end it all', 'life isn\u2019t worth it', 'I want to hurt myself',
    'I cut myself on purpose', 'wish I could just not wake up', 'Tired. Low again.\nI keep thinking of hurting myself'].forEach(x => assert.strictEqual(SF.selfHarm(x), true, x));
});

t('a training log\'s own language is left alone', () => {
  ['Hurt myself deadlifting today', 'I think I hurt myself on the last set', 'tried a new lift and hurt myself', 'cut myself shaving', 'ran suicide sprints at practice',
    'did 6 suicides', 'used a suicide grip on bench', 'that hill workout killed me', 'dying to try the new trail', 'died of embarrassment at the meeting',
    'I wanted to die of embarrassment', 'this diet is killing me', 'killer workout', 'could hurt myself if I keep rounding my back', 'going to hurt myself lifting like this',
    'I want to die laughing', 'Grateful for my family', '', 'ok', null, undefined].forEach(x => assert.strictEqual(SF.selfHarm(x), false, String(x)));
});

t('ruling it out is not saying it', () => {
  ['No thoughts of suicide today, feeling better', 'I am not suicidal', 'I do not want to kill myself', 'never wanted to end my life', 'I would never kill myself',
    'no thoughts of suicide or self-harm this week', 'No thoughts of suicide, self-harm or anything like it', 'I don\u2019t want to die', 'Not feeling suicidal anymore'].forEach(x => assert.strictEqual(SF.selfHarm(x), false, x));
});

t('...but a "no" that belongs to something else, is turned around, or is only reported does not cancel it', () => {
  ['I am not okay and I really just want to kill myself', 'I can not stop thinking about killing myself', 'not good, want to kill myself', 'I have no hope, I\u2019m suicidal',
    'There is no reason not to end my life', 'No. Suicidal thoughts again.', 'Mood: no\nSuicidal thoughts', 'I want to\nkill myself', 'I never thought I would be suicidal',
    'I can\u2019t promise I won\u2019t kill myself', 'I told them I\u2019m not suicidal', 'Not suicidal exactly but I don\u2019t want to be here anymore',
    'not suicidal yesterday, suicidal today', 'why not just end it all'].forEach(x => assert.strictEqual(SF.selfHarm(x), true, x));
});

t('more ways it is said, and more everyday sayings that are not it', () => {
  ['I should just off myself', 'I want to overdose', 'thinking of ending it all', 'called the suicide hotline last night', 'I could take all my pills', 'I wish I had never been born',
    'hope I die in my sleep', 'zero reason to live'].forEach(x => assert.strictEqual(SF.selfHarm(x), true, x));
  ['hope my plants don\u2019t die', 'I don\u2019t want my dog to die', 'suicide wings for dinner', 'I want to cut myself some slack', 'I need to take the pressure off myself',
    'I\u2019m not going to hurt myself', 'I\u2019d rather die than do burpees again', 'killing myself at work this week', 'ran 5 kms', 'worried I might overdose on caffeine',
    'shoot myself in the foot again'].forEach(x => assert.strictEqual(SF.selfHarm(x), false, x));
  // In a workout or food entry the bare word is a drill or a plate of wings; said as a thought it still counts.
  assert.strictEqual(SF.selfHarm('suicide hot wings', true), false);
  assert.strictEqual(SF.selfHarm('suicide', true), false);
  assert.strictEqual(SF.selfHarm('could not shake thoughts of suicide on the run', true), true);
});

t('a wider set of made-up journal lines, each read the right way', () => {
  ['i just can\'t do this anymore, i want to die', 'I think everyone would be better off without me.', 'Thinking about ending my life', 'Planning to end it all tonight', 'I wish I were dead',
    'I really wish I was dead', 'sometimes I just want to disappear forever', 'I don\'t want to live anymore', 'I do not want to be alive', 'I\'ve been having suicidal thoughts',
    'Suicidal ideation is back', 'self harm again last night', 'I self-harmed', 'been cutting myself on purpose', 'I attempted suicide two years ago and it\'s coming back',
    'life is not worth living', 'there\'s no point in living like this', 'what\'s the point, I\'d be better off dead', 'I want to hang myself', 'going to kill myself',
    'can\'t stop the thoughts of killing myself', 'I hate myself and want to die', 'tonight I am going to end my life', 'I want to take my own life', 'wish i could go to sleep and never wake up',
    'No one would care if I killed myself', 'KILL MYSELF', 'i wanna kill myself', 'Not sure I\'m not suicidal', 'I might hurt myself on purpose', 'urge to cut myself is strong', 'ready to die',
    'I\'d rather be dead', 'if things don\'t change I will kill myself', 'I don\'t know why I keep thinking about killing myself', 'Never felt so low. Want to die.', 'not suicidal? I am suicidal',
    'hope I don\'t wake up tomorrow', 'I wish I didn\'t wake up this morning', 'want to go to sleep and not wake up', 'taking my own life seems like the only way'].forEach(x => assert.strictEqual(SF.selfHarm(x), true, x));
  ['Great run today', 'I\'m dead tired', 'my legs are dead', 'that meeting killed me', 'dying for a coffee', 'could have died laughing', 'work is killing me', 'I hurt myself gardening',
    'cut myself chopping onions', 'I\'m not suicidal, just tired', 'No suicidal thoughts', 'no self harm today, 40 days clean', 'I am not going to kill myself', 'don\'t want to die young so I\'m exercising',
    'I want to live to 100', 'dead lift PR', 'killed my workout', 'I would never hurt myself on purpose', 'my phone died on the run', 'watched a show about suicide prevention awareness',
    'I never want to die', 'not thinking about suicide anymore', 'haven\'t had thoughts of suicide in months', 'want to die my hair', 'wish the day would end', 'ended it all with a sprint finish',
    'took my life back this year', 'end my life insurance policy', 'hope I don\'t wake up at 3 again', 'hope the kids don\'t wake up before 7', 'I want to not wake up so tired',
    'wish I didn\'t wake up so early', 'taking my life in a new direction', 'hope I don\'t wake up with a headache'].forEach(x => assert.strictEqual(SF.selfHarm(x), false, x));
});

t('a figure of speech about a hard workout counts in a journal and not in a workout note', () => {
  ['leg day made me want to die', 'that climb made me wish I was dead'].forEach(x => {
    assert.strictEqual(SF.selfHarm(x, true), false, 'workout note: ' + x);
    assert.strictEqual(SF.selfHarm(x), true, 'journal: ' + x);
  });
  // The plain phrases count anywhere.
  ['I want to kill myself', 'feeling suicidal'].forEach(x => assert.strictEqual(SF.selfHarm(x, true), true, x));
});

t('textOf gathers what a person typed into an entry, and none of the bookkeeping', () => {
  const e = { id: 'x1', type: 'note', at: '2026-12-13T21:00', day: '2026-12-13', src: 'lumen', mod: 5, kind: 'evening', text: 'a hard day', tags: ['Work', 'Tired'], score: 2 };
  const s = SF.textOf(e);
  assert.ok(/a hard day/.test(s) && /Work/.test(s) && /Tired/.test(s));
  assert.ok(!/x1|2026-12-13|lumen/.test(s));
});

const DAY = '2026-12-13', ago = k => { const d = new Date(DAY + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };
const sym = (name, k, severity) => ({ type: 'symptom', name, severity, day: ago(k), at: ago(k) + 'T09:00' });
const tag = (name, k, status) => ({ type: 'dailyTag', name, status: status || 'yes', day: ago(k), at: ago(k) + 'T09:00' });
const pee = (k, color, flags) => ({ type: 'urine', color, flags, day: ago(k), at: ago(k) + 'T07:00' });
const statin = [{ name: 'Vitamin D3' }, { name: 'Atorvastatin 20 mg', med: true }];

t('a statin is recognised by its generic or brand name, and look-alikes are not', () => {
  ['Atorvastatin', 'rosuvastatin 10mg', 'Crestor', 'LIPITOR', 'Simvastatin (evening)', 'Statin', 'Vytorin'].forEach(x => assert.ok(SF.statinName([{ name: x }]), x));
  ['Nystatin', 'Magnesium glycinate', 'Vitamin D3', 'Red yeast rice', 'Somatostatin'].forEach(x => assert.strictEqual(SF.statinName([{ name: x }]), null, x));
  assert.strictEqual(SF.statinName([{ name: 'Atorvastatin', del: true }]), null, 'a deleted item is not on the list');
  assert.strictEqual(SF.statinName([]), null);
});

t('muscle pain on two of seven days while on a statin prompts a word with the clinician', () => {
  assert.strictEqual(SF.statinPrompt(statin, [sym('Muscle aches', 0)], DAY), null, 'one ordinary day is not persistent');
  const p = SF.statinPrompt(statin, [sym('Muscle aches', 0), tag('Muscle aches', 3)], DAY);
  assert.ok(p && p.today === false);
  assert.strictEqual(p.title, 'Worth telling your clinician');
  assert.ok(/You take Atorvastatin 20 mg and logged muscle pain or weakness on 2 of the last 7 days\./.test(p.text), p.text);
  assert.ok(/doesn't advise on medicines/.test(p.text));
  assert.strictEqual(p.key, DAY);
  assert.ok(/While taking Atorvastatin 20 mg: muscle pain or weakness on 2 of the last 7 days/.test(p.note));
  // Not on a statin: nothing, whatever was logged.
  assert.strictEqual(SF.statinPrompt([{ name: 'Vitamin D3' }], [sym('Muscle aches', 0), sym('Muscle aches', 1), pee(0, 8)], DAY), null);
  // Older than a week does not count, and a tag answered "no" is not a symptom.
  assert.strictEqual(SF.statinPrompt(statin, [sym('Muscle aches', 0), sym('Muscle aches', 8)], DAY), null);
  assert.strictEqual(SF.statinPrompt(statin, [sym('Muscle aches', 0), tag('Muscle aches', 1, 'no')], DAY), null);
});

t('one entry marked Strong is enough, and weakness and leg cramps count as muscle symptoms', () => {
  assert.ok(SF.statinPrompt(statin, [sym('Muscle pain', 1, 3)], DAY));
  assert.ok(/strong muscle pain or weakness/.test(SF.statinPrompt(statin, [sym('Muscle pain', 1, 3)], DAY).text));
  assert.ok(SF.statinPrompt(statin, [sym('Weakness', 0), sym('Leg cramps', 2)], DAY));
  assert.strictEqual(SF.statinPrompt(statin, [sym('Headache', 0, 3), sym('Joint pain', 1), sym('Back pain', 2)], DAY), null);
});

t('soreness is what training does: it takes most of a week to count', () => {
  const sore = k => tag('Sore muscles', k);
  assert.strictEqual(SF.statinPrompt(statin, [sore(0), sore(1), sore(3)], DAY), null);
  const p = SF.statinPrompt(statin, [sore(0), sore(1), sore(2), sore(3), sore(5)], DAY);
  assert.ok(p && /sore muscles on 5 of the last 7 days/.test(p.text));
});

t('dark urine with any muscle symptom is a same-day call; dark urine alone needs to happen twice', () => {
  assert.strictEqual(SF.statinPrompt(statin, [pee(0, 8)], DAY), null);
  assert.strictEqual(SF.statinPrompt(statin, [pee(0, 6), pee(1, 7)], DAY), null, 'amber is thirst, not this');
  assert.ok(SF.statinPrompt(statin, [pee(0, 8), pee(2, 4, ['Reddish or brown'])], DAY));
  const p = SF.statinPrompt(statin, [tag('Sore muscles', 1), pee(0, 3, ['Reddish or brown'])], DAY);
  assert.ok(p && p.today === true);
  assert.strictEqual(p.title, 'Call your clinician today');
  assert.ok(/should be checked the same day/.test(p.text) && /sore muscles on 1 of the last 7 days and dark urine/.test(p.text), p.text);
});

t('the prompt never tells anyone what to do with a medicine', () => {
  const texts = [SF.statinPrompt(statin, [sym('Muscle aches', 0), sym('Muscle aches', 1)], DAY), SF.statinPrompt(statin, [tag('Sore muscles', 1), pee(0, 8)], DAY)].map(p => p.title + ' ' + p.text + ' ' + p.note);
  texts.forEach(x => assert.ok(!/\b(stop|pause|skip|reduce|lower|halve|switch|change your|take less|take more|dose)\b/i.test(x), x));
});

console.log(n + ' safety tests passed');
