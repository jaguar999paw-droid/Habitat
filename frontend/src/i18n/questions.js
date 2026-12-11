/**
 * questions.js — localized journal prompts + emotion labels.
 *
 * The engine already detects EN / Kiswahili / Sheng. This file gives the
 * capture surfaces a matching UI so users can answer in the language they
 * actually think in.
 *
 * This is intentionally a small, maintained vocabulary — not a full i18n
 * framework. Add a language by adding one entry to each map.
 */

export const LANGUAGES = [
  { id: 'en',    label: 'English',  short: 'EN' },
  { id: 'sw',    label: 'Kiswahili', short: 'SW' },
  { id: 'sheng', label: 'Sheng',    short: 'SH' },
]

const PROMPTS = {
  en: [
    { q: 'Who are you NOT?',                         sub: 'Rejection clarifies essence. Start with what you refuse to be.' },
    { q: 'What are you carrying?',                   sub: "Name the weight. Don't explain it yet — just name it." },
    { q: 'When did you become this?',                sub: 'A moment, a year, an age. When did this version of you arrive?' },
    { q: 'Where does it hurt?',                      sub: 'Not metaphorically. Actually. What part of you is tender right now?' },
    { q: 'Why is this yours to carry?',              sub: 'Who gave it to you? Did you choose it, or was it chosen for you?' },
    { q: 'How do you defend yourself?',              sub: 'What is the armor? The deflection? The performance?' },
    { q: 'What would you say if no one could hear?', sub: 'Write it. No one can hear this but the engine.' },
  ],
  sw: [
    { q: 'Wewe SI nani?',                            sub: 'Kukataa hufafanua kiini. Anza na kile unachokataa kuwa.' },
    { q: 'Umeebeba nini?',                           sub: 'Taja mzigo. Usiueleze bado — taja tu.' },
    { q: 'Ulianza lini kuwa hivi?',                  sub: 'Wakati, mwaka, umri. Toleo hili lako liliwasili lini?' },
    { q: 'Ni wapi panakuuma?',                       sub: 'Sio kwa mfano. Kwa kweli. Sehemu gani yako inauma sasa?' },
    { q: 'Kwa nini ni jukumu lako kubeba hili?',     sub: 'Nani alikupa? Ulichagua mwenyewe, au ulichaguliwa?' },
    { q: 'Unajilinda vipi?',                         sub: 'Silaha ni nini? Kujiepusha? Maonyesho?' },
    { q: 'Ungesema nini kama hakuna anayesikia?',    sub: 'Andika. Hakuna anayesikia isipokuwa injini.' },
  ],
  sheng: [
    { q: 'Wewe SI nani?',                            sub: 'Kukataa huonyesha wewe ni nani. Anza na ile kitu hukubali kuwa.' },
    { q: 'Umechukua nini?',                          sub: 'Taja mzigo. Usi-explain bado — taja tu.' },
    { q: 'Ulianza lini kuwa hivi?',                  sub: 'Moment, mwaka, age. Hii version yako ilifika lini?' },
    { q: 'Inakuuma wapi?',                           sub: 'Sio metaphor. Real. Part gani yako inauma saa hii?' },
    { q: 'Mbona ni job yako kubeba hii?',            sub: 'Nani alikupa? Ulichagua, ama ulichaguliwa?' },
    { q: 'Unajidefend aje?',                         sub: 'Armor ni gani? Deflection? Performance?' },
    { q: 'Ungesema nini kama hakuna mtu anaskia?',   sub: 'Andika. Hakuna anaskia except engine.' },
  ],
}

const EMOTIONS = {
  en: {
    rage: 'Rage', sadness: 'Sadness', defiance: 'Defiance', peace: 'Peace',
    confusion: 'Confusion', hope: 'Hope', shame: 'Shame', longing: 'Longing',
  },
  sw: {
    rage: 'Hasira', sadness: 'Huzuni', defiance: 'Ukaidi', peace: 'Amani',
    confusion: 'Kuchanganyikiwa', hope: 'Matumaini', shame: 'Aibu', longing: 'Tamaa',
  },
  sheng: {
    rage: 'Hasira', sadness: 'Huzuni', defiance: 'Ukaidi', peace: 'Amani',
    confusion: 'Kuchanganyikiwa', hope: 'Matumaini', shame: 'Aibu', longing: 'Tamaa',
  },
}

const UI = {
  en: {
    journal: 'JOURNAL', entries: 'entries', write: 'Write', history: 'History',
    skip: 'Skip Journal →', different: 'Different prompt', start: 'Start Timer',
    tagWhileWriting: 'TAG WHILE WRITING →', save: 'Save Entry', saved: 'Saved',
    synthesize: 'Synthesize', words: 'words', time: 'TIME',
  },
  sw: {
    journal: 'JARIDA', entries: 'maingizo', write: 'Andika', history: 'Historia',
    skip: 'Ruka Jarida →', different: 'Swali lingine', start: 'Anza Muda',
    tagWhileWriting: 'WEKA HISIA UKIANDIKA →', save: 'Hifadhi Ingizo', saved: 'Imehifadhiwa',
    synthesize: 'Unganisha', words: 'maneno', time: 'MUDA',
  },
  sheng: {
    journal: 'JARIDA', entries: 'entries', write: 'Andika', history: 'History',
    skip: 'Ruka Jarida →', different: 'Swali ingine', start: 'Anza Timer',
    tagWhileWriting: 'WEKA HISIA UKIANDIKA →', save: 'Save Entry', saved: 'Saved',
    synthesize: 'Synthesize', words: 'words', time: 'TIME',
  },
}

export const EMOTION_ICONS = {
  rage: 'flame', sadness: 'longing', defiance: 'bolt', peace: 'peace',
  confusion: 'help', hope: 'hope', shame: 'shame', longing: 'wave',
}

export function getPrompts(lang) { return PROMPTS[lang] || PROMPTS.en }
export function getEmotions(lang) { return EMOTIONS[lang] || EMOTIONS.en }
export function getUI(lang) { return UI[lang] || UI.en }
